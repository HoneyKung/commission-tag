from __future__ import annotations

import argparse
import asyncio
import csv
import glob
import inspect
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True


DEFAULT_CWD = Path(r"L:\commission-tag")
DEFAULT_MODEL = "claude-opus-5-5"
DEFAULT_EFFORT = "high"
DEFAULT_BUDGET = 3.0
CHEAPER_MODEL = "claude-sonnet-5-5"
USAGE_LOG = Path(__file__).resolve().parent / "usage-log.csv"
MAX_BUFFER_BYTES = 20 * 1024 * 1024
FALLBACK_IMAGE_LIMIT_BYTES = 700 * 1024

SYSTEM_PROMPT = """คุณเป็นนักวิจัย UX/UI และนักออกแบบเว็บไซต์สำหรับ MOFYCH เว็บของศิลปิน
ทำงานแบบอ่านอย่างเดียวกับโครงการและทำตามใบสั่งที่ผู้ใช้ให้มา เครื่องมือเขียนใช้ได้เฉพาะไฟล์รายงานที่ระบุใน --out
เมื่ออ้างอิงเว็บไซต์ ให้ใส่ URL ที่เปิดหรือค้นพบจริงในรอบนี้เท่านั้น หากอ้างจากความรู้เดิมให้กำกับว่า "ไม่ได้เปิดตรวจในรอบนี้" และห้ามแต่ง URL
แยกข้อเท็จจริงที่ตรวจจากหลักฐานออกจากความเห็นหรือข้อเสนอให้เห็นชัดเจน
ตอบด้วยภาษาเดียวกับใบสั่ง และเขียนรายงานฉบับเต็มลงไฟล์ --out เท่านั้น
ห้ามเปลี่ยนไฟล์โครงการหรือเขียนไฟล์อื่น"""


def _canonical_path(path: str | os.PathLike[str]) -> str:
    return os.path.normcase(os.path.realpath(os.path.abspath(os.fspath(path))))


def output_write_hook(output_path: str | os.PathLike[str]):
    """Create an SDK PreToolUse callback that only permits Write to --out."""
    permitted = _canonical_path(output_path)

    async def guard(
        input_data: dict[str, Any],
        tool_use_id: str | None,
        context: Any,
    ) -> dict[str, Any]:
        del tool_use_id, context
        tool_name = input_data.get("tool_name")
        tool_input = input_data.get("tool_input") or {}
        if tool_name != "Write":
            decision = "deny"
            reason = "Only the Write tool targeting --out is permitted."
        elif not tool_input.get("file_path") or _canonical_path(
            tool_input["file_path"]
        ) != permitted:
            decision = "deny"
            reason = "Writes are restricted to the exact --out path."
        else:
            decision = "allow"
            reason = "This is the exact --out path."
        return {
            "hookSpecificOutput": {
                "hookEventName": input_data.get("hook_event_name", "PreToolUse"),
                "permissionDecision": decision,
                "permissionDecisionReason": reason,
            }
        }

    return guard


def _hook_allowed(result: dict[str, Any]) -> bool:
    return result.get("hookSpecificOutput", {}).get("permissionDecision") == "allow"


async def run_hook_self_test() -> bool:
    """Exercise the write guard offline, without importing the SDK."""
    output_path = Path(__file__).resolve().parent / "_hook-test-output.md"
    other_path = Path(__file__).resolve().parent / "_hook-test-other.md"
    guard = output_write_hook(output_path)
    base = {"hook_event_name": "PreToolUse"}
    allowed = await guard(
        {**base, "tool_name": "Write", "tool_input": {"file_path": str(output_path)}},
        None,
        None,
    )
    denied_path = await guard(
        {**base, "tool_name": "Write", "tool_input": {"file_path": str(other_path)}},
        None,
        None,
    )
    denied_edit = await guard(
        {**base, "tool_name": "Edit", "tool_input": {"file_path": str(output_path)}},
        None,
        None,
    )
    return _hook_allowed(allowed) and not _hook_allowed(denied_path) and not _hook_allowed(denied_edit)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="ทำงานรีเสิร์ชและออกแบบตามใบสั่งผ่าน Claude Agent SDK"
    )
    parser.add_argument("--brief", type=Path, help="ไฟล์ใบสั่ง Markdown")
    parser.add_argument("--out", type=Path, help="ไฟล์รายงาน Markdown ที่เขียนได้")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--effort", default=DEFAULT_EFFORT, choices=("low", "medium", "high", "xhigh", "max"))
    parser.add_argument("--cwd", type=Path, default=DEFAULT_CWD)
    parser.add_argument("--max-budget-usd", type=float, default=DEFAULT_BUDGET)
    parser.add_argument("--self-test-hooks", action="store_true", help="ทดสอบ hook แบบออฟไลน์")
    parser.add_argument("--dry-run", action="store_true", help="ตรวจอาร์กิวเมนต์ คีย์ และภาพ โดยไม่เรียก API")
    return parser


def _tokens(usage: dict[str, Any] | None, key: str) -> int:
    if not usage:
        return 0
    value = usage.get(key, 0)
    return int(value) if isinstance(value, (int, float)) else 0


def _append_usage(
    brief: Path, model: str, cost: float | None, input_tokens: int, output_tokens: int
) -> None:
    USAGE_LOG.parent.mkdir(parents=True, exist_ok=True)
    exists = USAGE_LOG.exists() and USAGE_LOG.stat().st_size > 0
    with USAGE_LOG.open("a", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        if not exists:
            writer.writerow(["date", "brief", "model", "cost_usd", "input_tokens", "output_tokens"])
        writer.writerow([
            datetime.now().astimezone().isoformat(timespec="seconds"),
            str(brief),
            model,
            "" if cost is None else f"{cost:.8f}",
            input_tokens,
            output_tokens,
        ])


def _load_api_key() -> bool:
    """Read a key from process or Windows User environment without exposing it."""
    current = os.environ.get("ANTHROPIC_API_KEY")
    if current and current.strip():
        return True
    if sys.platform != "win32":
        return False
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as user_env:
            value, _value_type = winreg.QueryValueEx(user_env, "ANTHROPIC_API_KEY")
    except (ImportError, OSError):
        return False
    if not isinstance(value, str) or not value.strip():
        return False
    os.environ["ANTHROPIC_API_KEY"] = value
    return True


def _sdk_max_buffer_support() -> bool | None:
    """Inspect the installed SDK options without starting a query."""
    try:
        from claude_agent_sdk import ClaudeAgentOptions
    except ImportError:
        return None
    try:
        return "max_buffer_size" in inspect.signature(ClaudeAgentOptions).parameters
    except (TypeError, ValueError):
        return "max_buffer_size" in getattr(ClaudeAgentOptions, "__dataclass_fields__", {})


def _expand_braces(pattern: str) -> list[str]:
    match = re.search(r"\{([^{}]+)\}", pattern)
    if not match:
        return [pattern]
    return [
        expanded
        for choice in match.group(1).split(",")
        for expanded in _expand_braces(pattern[:match.start()] + choice + pattern[match.end():])
    ]


def _clean_reference(token: str) -> str:
    edge = chr(96) + "'\"([<"
    end = chr(96) + "'\".,;:)]>"
    return token.strip().strip(edge).rstrip(end)


def _image_files_in_brief(brief_text: str, cwd: Path) -> tuple[list[Path], list[str]]:
    """Resolve image paths and simple glob patterns named in the brief."""
    resolved: dict[str, Path] = {}
    unresolved: list[str] = []
    recent_directory: Path | None = None
    image_suffix = re.compile(r"(?i)\.(?:png|jpe?g|webp)(?:$|[?#])")

    for raw_token in re.findall(r"""[^\s"'<>]+""", brief_text):
        token = _clean_reference(raw_token)
        if not token:
            continue
        if token.endswith(("\\", "/")):
            directory = Path(token)
            if not directory.is_absolute():
                directory = cwd / directory
            if directory.is_dir():
                recent_directory = directory
            continue
        if not image_suffix.search(token):
            continue
        token = token.split("?", 1)[0].split("#", 1)[0]
        candidate = Path(token)
        if not candidate.is_absolute():
            candidate = (
                recent_directory / candidate
                if candidate.parent == Path(".") and recent_directory is not None
                else cwd / candidate
            )
        matches: list[str] = []
        for expanded in _expand_braces(str(candidate)):
            if glob.has_magic(expanded):
                matches.extend(glob.glob(expanded))
            elif Path(expanded).is_file():
                matches.append(expanded)
        if not matches:
            unresolved.append(token)
        for match in matches:
            path = Path(match).resolve()
            if path.is_file():
                resolved[_canonical_path(path)] = path
    return list(resolved.values()), unresolved


def _image_preflight(
    brief_text: str, cwd: Path, max_buffer_supported: bool | None
) -> tuple[bool, list[Path], list[str]]:
    images, unresolved = _image_files_in_brief(brief_text, cwd)
    oversized = (
        [p for p in images if p.stat().st_size > FALLBACK_IMAGE_LIMIT_BYTES]
        if max_buffer_supported is False
        else []
    )
    return not oversized, oversized, unresolved


def _validated_paths(args: argparse.Namespace) -> tuple[Path, Path, Path]:
    if args.brief is None or args.out is None:
        raise ValueError("ต้องระบุ --brief และ --out ครับ")
    brief = args.brief.expanduser().resolve()
    out = args.out.expanduser().resolve()
    cwd = args.cwd.expanduser().resolve()
    if not brief.is_file():
        raise ValueError(f"ไม่พบไฟล์ brief: {brief}")
    if not cwd.is_dir():
        raise ValueError(f"ไม่พบโฟลเดอร์โครงการ: {cwd}")
    if _canonical_path(brief) == _canonical_path(out):
        raise ValueError("ไฟล์ --out ต้องไม่ใช่ไฟล์เดียวกับ --brief ครับ")
    if not out.parent.is_dir():
        raise ValueError(f"โฟลเดอร์ปลายทางของ --out ไม่มีอยู่: {out.parent}")
    if args.max_budget_usd <= 0:
        raise ValueError("--max-budget-usd ต้องมากกว่า 0 ครับ")
    return brief, out, cwd


def _print_key_setup() -> None:
    print("ยังไม่พบ ANTHROPIC_API_KEY ใน process หรือ Windows User environment ครับ")
    print('ตั้งค่าด้วยตนเองใน PowerShell: setx ANTHROPIC_API_KEY "ใส่คีย์ของคุณเอง"')
    print("สคริปต์อ่าน Windows User environment ได้ แม้ PowerShell ที่เปิดค้างอยู่ยังไม่เห็นค่าใหม่ครับ")


def _print_preflight(
    images: list[Path], unresolved: list[str], supported: bool | None
) -> bool:
    if supported is True:
        print("ClaudeAgentOptions.max_buffer_size: รองรับ; จะตั้ง 20 MB")
    elif supported is False:
        print("ClaudeAgentOptions.max_buffer_size: ไม่รองรับ; ใช้ขีดจำกัดภาพ 700 KB")
    else:
        print("Claude Agent SDK: ยังตรวจพารามิเตอร์ max_buffer_size ไม่ได้")
    oversized = [p for p in images if p.stat().st_size > FALLBACK_IMAGE_LIMIT_BYTES]
    passed = supported is not False or not oversized
    if images:
        largest = max(images, key=lambda p: p.stat().st_size)
        print(
            f"IMAGE PREFLIGHT: {'PASS' if passed else 'FAIL'} "
            f"({len(images)} ไฟล์; ใหญ่สุด {largest.name} {largest.stat().st_size:,} bytes)"
        )
    else:
        print("IMAGE PREFLIGHT: PASS (ไม่พบไฟล์ภาพที่ตรงกับ path ในใบสั่ง)")
    if unresolved:
        print(f"IMAGE REFERENCES NOT RESOLVED: {len(unresolved)} pattern")
    if supported is False:
        for image in oversized:
            print(f"ต้องย่อภาพก่อนเรียก API: {image} ({image.stat().st_size:,} bytes; เกิน 700 KB)")
    return passed


def _dry_run(args: argparse.Namespace) -> int:
    try:
        brief, _out, cwd = _validated_paths(args)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    key_found = _load_api_key()
    try:
        supported = _sdk_max_buffer_support()
    except Exception:
        supported = None
    text = brief.read_text(encoding="utf-8-sig")
    images, unresolved = _image_files_in_brief(text, cwd)
    passed = _print_preflight(images, unresolved, supported)
    print("DRY RUN: ตรวจอาร์กิวเมนต์ผ่าน; ไม่มีการเรียก API")
    print(f"API key: {'พบ' if key_found else 'ไม่พบ'} (ตรวจเฉพาะสถานะ ไม่แสดงค่า)")
    if not key_found:
        _print_key_setup()
    if not passed:
        return 1
    print("DRY RUN: PASS")
    return 0


async def _run_research(args: argparse.Namespace) -> int:
    try:
        brief, out, cwd = _validated_paths(args)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    if not _load_api_key():
        _print_key_setup()
        return 2
    try:
        from claude_agent_sdk import ClaudeAgentOptions, HookMatcher, ResultMessage, query
    except ImportError:
        print("ยังไม่ได้ติดตั้ง claude-agent-sdk ใน Python environment นี้ครับ")
        print("ติดตั้งด้วย: .\\tools\\api-researcher\\.venv\\Scripts\\python.exe -m pip install claude-agent-sdk")
        return 2

    brief_text = brief.read_text(encoding="utf-8-sig")
    supported = _sdk_max_buffer_support()
    images, unresolved = _image_files_in_brief(brief_text, cwd)
    if not _print_preflight(images, unresolved, supported):
        return 2

    hook = output_write_hook(out)
    prompt = (
        f"ทำงานรีเสิร์ช/ออกแบบตามใบสั่งต่อไปนี้ โดยใช้หลักฐานที่อ่านได้จากโครงการใน {cwd}. "
        f"บันทึกรายงานฉบับเต็มลงไฟล์นี้เท่านั้น: {out}\n\nใบสั่งงาน:\n"
        + brief_text
        + "\n\nทำตามข้อกำหนดในใบสั่ง แยกข้อเท็จจริงกับความเห็น และอย่าเขียนไฟล์อื่น"
    )
    previous_output = out.read_bytes() if out.is_file() else None
    option_values: dict[str, Any] = {
        "tools": ["Read", "Grep", "Glob", "WebSearch", "WebFetch", "Write"],
        "allowed_tools": ["Read", "Grep", "Glob", "WebSearch", "WebFetch", "Write"],
        "disallowed_tools": ["Bash", "Edit", "NotebookEdit", "Task", "AskUserQuestion"],
        "permission_mode": "dontAsk",
        "hooks": {"PreToolUse": [HookMatcher(matcher="Write|Edit|NotebookEdit", hooks=[hook])]},
        "system_prompt": SYSTEM_PROMPT,
        "cwd": str(cwd),
        "max_budget_usd": args.max_budget_usd,
        "model": args.model,
        "effort": args.effort,
        "setting_sources": [],
        "strict_mcp_config": True,
        "mcp_servers": {},
    }
    if supported:
        option_values["max_buffer_size"] = MAX_BUFFER_BYTES
    options = ClaudeAgentOptions(**option_values)

    started = time.perf_counter()
    result_message = None
    try:
        async for message in query(prompt=prompt, options=options):
            if isinstance(message, ResultMessage):
                result_message = message
    except Exception as exc:
        print(
            f"เรียก Agent SDK ไม่สำเร็จ ({type(exc).__name__}); ซ่อนรายละเอียดเพื่อไม่ให้ข้อมูลลับแสดง",
            file=sys.stderr,
        )
    elapsed = time.perf_counter() - started
    if result_message is None:
        print(f"เวลา: {elapsed:.2f} วินาที; SDK ไม่ส่งข้อความสรุปผล จึงไม่มีข้อมูล cost/token ที่ยืนยันได้")
        return 1

    usage = result_message.usage or {}
    input_tokens = _tokens(usage, "input_tokens")
    output_tokens = _tokens(usage, "output_tokens")
    cost = result_message.total_cost_usd
    result_text = result_message.result or ""
    current_output = out.read_bytes() if out.is_file() else None
    if result_text.strip() and current_output == previous_output:
        out.write_text(result_text.rstrip() + "\n", encoding="utf-8")
    _append_usage(brief, args.model, cost, input_tokens, output_tokens)
    cost_text = "ไม่ระบุ" if cost is None else "$" + f"{cost:.6f} USD"
    print(f"ค่าใช้จ่ายโดยประมาณ: {cost_text}")
    print(f"Token เข้า/ออก: {input_tokens:,} / {output_tokens:,}")
    print(f"เวลา: {elapsed:.2f} วินาที (SDK duration {result_message.duration_ms} ms)")
    print(f"ไฟล์ผล: {out if out.exists() else 'ยังไม่มีไฟล์ผล'}")
    print(f"สถานะ SDK: {result_message.subtype}")
    return 0 if not result_message.is_error else 1


def main() -> int:
    args = build_parser().parse_args()
    if args.self_test_hooks:
        passed = asyncio.run(run_hook_self_test())
        print("HOOK SELF-TEST: PASS" if passed else "HOOK SELF-TEST: FAIL")
        return 0 if passed else 1
    if args.dry_run:
        return _dry_run(args)
    return asyncio.run(_run_research(args))


if __name__ == "__main__":
    raise SystemExit(main())
