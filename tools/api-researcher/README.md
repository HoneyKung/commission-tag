# เครื่องมือรีเสิร์ชและออกแบบผ่าน API

ใช้ทำรีเสิร์ช UX/UI และออกแบบตามใบสั่งของ MOFYCH ไม่ใช่เครื่องมือตรวจ diff รายงานจะเขียนได้เฉพาะไฟล์ที่ระบุด้วย **--out**

## ใช้งาน

    .\tools\api-researcher\run-research.ps1 --brief .\orders\ใบสั่ง.md --out .\orders\ผลรีเสิร์ช.md

ค่าเริ่มคือโมเดล **claude-opus-5-5**, effort **high** และงบสูงสุด SDK $3 ต่อครั้ง ตัวเลือกประหยัด:

    .\tools\api-researcher\run-research.ps1 --brief .\orders\ใบสั่ง.md --out .\orders\ผล.md --model claude-sonnet-5-5 --max-budget-usd 1.5

งบเป็นเพดานที่ SDK รายงาน ไม่ใช่การรับประกันยอดเรียกเก็บ สคริปต์บันทึกค่าใช้จ่ายและ token เมื่อ SDK ส่งสรุปผลการเรียก

ตั้งคีย์ด้วยตนเองใน PowerShell:

    setx ANTHROPIC_API_KEY "ใส่คีย์ของคุณเอง"

สคริปต์อ่านจาก Windows User environment เมื่อ process ปัจจุบันยังไม่เห็นคีย์ และไม่แสดงค่าหรือความยาวคีย์

## ตรวจออฟไลน์

    .\tools\api-researcher\run-research.ps1 --self-test-hooks
    .\tools\api-researcher\run-research.ps1 --brief .\orders\ใบสั่ง.md --out .\orders\ผล.md --dry-run

ตัวเลือก --dry-run ตรวจอาร์กิวเมนต์ สถานะคีย์ และ path ภาพในใบสั่ง โดยไม่เรียก API

## ข้อจำกัดภาพและบันทึก

ถ้า SDK รองรับ max_buffer_size จะตั้งไว้ 20 MB; ถ้าไม่รองรับ จะหยุดก่อนเรียกเมื่อพบภาพที่อ้างในใบสั่งและมีขนาดเกิน 700 KB ให้ย่อภาพนั้นก่อน

บันทึกการใช้ API อยู่ที่ tools\api-researcher\usage-log.csv และถูกยกเว้นจาก Git

ถ้าไม่มี Python environment ที่ใช้ SDK ได้ สร้าง environment เฉพาะเครื่องมือนี้แล้วติดตั้ง:

    python -m venv .\tools\api-researcher\.venv
    .\tools\api-researcher\.venv\Scripts\python.exe -m pip install claude-agent-sdk

ไฟล์ PowerShell บันทึกเป็น UTF-8 พร้อม BOM เพื่อให้ข้อความไทยแสดงได้ใน Windows PowerShell 5.1
