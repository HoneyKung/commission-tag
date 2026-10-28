# ใบ 07 — เครื่องมือรีเสิร์ช/ออกแบบผ่าน API ของ commission-tag (ผู้เขียน Luna / ผู้ตรวจ Gemini agy / 2026-10-28)

คุณคือ Luna ลงมือทำงานโดยตรง ห้ามเรียก codex exec ซ้อน
ไฟล์ที่เขียนได้: โฟลเดอร์ใหม่ `L:\commission-tag\tools\api-researcher\` เท่านั้น (`research.py`, `run-research.ps1`, `README.md`) และ `.gitignore` (เพิ่มบรรทัด `tools/api-researcher/usage-log.csv` กับ `tools/api-researcher/.venv/`)
ห้ามแตะ: `push.txt`, ทุกไฟล์เว็บ, `L:\ModSTD\**` (อ่านได้ ห้ามแก้)
อ่านก่อน (บังคับ): `L:\ModSTD\tools\api-reviewer\review.py` ทั้งไฟล์, `run-review.ps1`, `README.md` (ต้นแบบที่ทำงานได้แล้ว), `L:\commission-tag\CLAUDE.md`
กฎ: UTF-8 ไม่มี BOM (ps1 ให้มี BOM แบบต้นแบบถ้าจำเป็นต่อภาษาไทยใน PowerShell 5.1 — ระบุว่าเลือกแบบไหน), grep ไม่พบเครื่องหมายคำถามสี่ตัวติดกัน, **ห้ามเรียก API จริง** (เสียเงินเจ้าของ) ทดสอบแบบออฟไลน์เท่านั้น

## เหตุ
- `api-reviewer` ของมอดฝัง system prompt เป็นผู้ตรวจ diff (INSTALL/FIX FIRST + กฎ Core) ใช้ทำรีเสิร์ช/ออกแบบไม่ได้ และปิด WebSearch/WebFetch (`review.py:22-35`, options ราวบรรทัด 203-216)
- รันจริงแล้วเจอปัญหา 2 อย่าง: (1) แชตที่เปิดก่อน `setx` ไม่เห็น `ANTHROPIC_API_KEY` (2) ภาพ PNG 1.9MB ทำให้ SDK ล้ม `JSON message exceeded maximum buffer size of 1048576 bytes`

## ต้องทำ
1. `research.py` โครงเดียวกับ `review.py` (argparse, async query, hook จำกัดการเขียน, usage log, ไม่พิมพ์ข้อมูลลับ) แต่:
   - `DEFAULT_CWD = L:\commission-tag`, model ค่าเริ่ม `claude-opus-5-5`, effort `high`, งบค่าเริ่ม 3.0
   - เครื่องมือ: `Read, Grep, Glob, WebSearch, WebFetch, Write` — Write ได้เฉพาะไฟล์ `--out` (ใช้ hook แบบต้นแบบ) ปิด `Bash, Edit, NotebookEdit, Task, AskUserQuestion`
   - system prompt ใหม่: นักวิจัย UX/UI และนักออกแบบเว็บสำหรับเว็บศิลปิน MOFYCH อ่านอย่างเดียว, ทำตามใบสั่ง, **อ้างอิงเว็บต้องมี URL ที่เปิดหรือค้นเจอจริงในรอบนั้น ถ้ามาจากความรู้ให้กำกับ "ไม่ได้เปิดตรวจ" ห้ามแต่ง URL**, แยกข้อเท็จจริง/ความเห็น, ตอบภาษาเดียวกับใบสั่ง, เขียนรายงานลงไฟล์ `--out` เท่านั้น — ห้ามมีคำว่า INSTALL/FIX FIRST หรือกฎ Core
   - prompt ผู้ใช้: "ทำงานรีเสิร์ช/ออกแบบตามใบสั่ง ... บันทึกรายงานลงไฟล์ ..." ไม่ใช่ "ตรวจงาน"
   - **คีย์:** ถ้า `os.environ` ไม่มี `ANTHROPIC_API_KEY` ให้อ่านจาก Windows User environment (`winreg` HKCU\Environment) ใส่ให้ process นี้ ห้ามพิมพ์ค่าหรือความยาวคีย์ ถ้ายังไม่มีให้บอกวิธีตั้งแบบต้นแบบ
   - **ขนาดข้อความ:** ตรวจว่า `ClaudeAgentOptions` ในรุ่นที่ติดตั้งมีพารามิเตอร์ `max_buffer_size` หรือไม่ (อ่านจาก source ใน venv ด้วย file tool) ถ้ามี ตั้ง 20 MB ถ้าไม่มี ให้ preflight: หาไฟล์ภาพ (.png .jpg .jpeg .webp) ที่ path ปรากฏในใบสั่ง ถ้าเกิน 700 KB ให้หยุดก่อนเรียก API พร้อมบอกไฟล์ที่ต้องย่อ
   - option `--self-test-hooks` ทดสอบ hook การเขียนแบบออฟไลน์ (แบบต้นแบบ) และ `--dry-run` ที่ตรวจอาร์กิวเมนต์ คีย์ (แค่ว่ามี/ไม่มี) และ preflight ภาพ โดยไม่เรียก API
2. `run-research.ps1`: หา python จาก `tools\api-researcher\.venv\Scripts\python.exe` ก่อน ถ้าไม่มีใช้ `L:\ModSTD\tools\api-reviewer\.venv\Scripts\python.exe` (มี claude-agent-sdk แล้ว) ถ้าไม่มีทั้งคู่ให้บอกวิธีติดตั้ง
3. `README.md` ภาษาไทยสั้น: ใช้ทำอะไร (รีเสิร์ช/ออกแบบ ไม่ใช่ตรวจ diff), คำสั่งตัวอย่าง, ค่าใช้จ่าย/งบ, ข้อจำกัดภาพ, ที่อยู่ usage log
4. ทดสอบ: `--self-test-hooks` และ `--dry-run` กับใบ `L:\commission-tag\orders\รีเสิร์ช01-โชว์ผลงานและรีวิวUXUI.md` ต้องผ่านโดยไม่เรียก API; `python -m py_compile research.py`

## ห้ามทำ
- ห้ามเรียก API จริง ห้ามพิมพ์คีย์ ห้ามแก้ไฟล์ใน L:\ModSTD ห้าม commit / push ห้ามทำให้ภาษาเสีย

## ส่งมอบ
- ไฟล์ที่สร้าง/แก้ + ไฟล์:บรรทัดของ system prompt, hook, การอ่านคีย์, buffer/preflight
- ผล self-test, dry-run, py_compile (คัดบรรทัดจริง)
- ระบุชัดว่ายังไม่ได้เรียก API จริง
