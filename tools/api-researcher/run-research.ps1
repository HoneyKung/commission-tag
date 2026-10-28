param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ResearchArgs
)

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$researchScript = Join-Path $scriptRoot 'research.py'
$localPython = Join-Path $scriptRoot '.venv\Scripts\python.exe'
$sharedPython = 'L:\ModSTD\tools\api-reviewer\.venv\Scripts\python.exe'

if (Test-Path -LiteralPath $localPython -PathType Leaf) {
    $python = $localPython
}
elseif (Test-Path -LiteralPath $sharedPython -PathType Leaf) {
    $python = $sharedPython
}
else {
    Write-Output 'ไม่พบ Python environment ที่ติดตั้ง claude-agent-sdk'
    Write-Output 'ติดตั้งได้จากรากโปรเจกต์ด้วยคำสั่ง:'
    Write-Output 'python -m venv .\tools\api-researcher\.venv'
    Write-Output '.\tools\api-researcher\.venv\Scripts\python.exe -m pip install claude-agent-sdk'
    exit 2
}

& $python $researchScript @ResearchArgs
exit $LASTEXITCODE
