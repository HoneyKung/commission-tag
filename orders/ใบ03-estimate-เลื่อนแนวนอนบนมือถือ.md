# ใบ 03 — หน้า estimate เลื่อนแนวนอนได้บนมือถือ 375 px (ผู้เขียน Luna / ผู้ตรวจ Gemini agy / 2026-10-28)

คุณคือ Luna ลงมือทำงานโดยตรง ห้ามเรียก codex exec ซ้อน
ไฟล์ที่เขียนได้: `estimate-style.css`, `estimate.html`, `fabrics.html`, `policy.html` (สามหน้าหลังแก้เฉพาะ `?v=` ของ estimate-style.css)
ห้ามแตะ: `push.txt`, `index.html`, `index.template.html`, ไฟล์ Apps Script, ไฟล์ JS ทั้งหมด
อ่านก่อน (บังคับ): `CLAUDE.md`, `estimate-style.css:805-826` และ `:1155-1165`, `estimate.html:130-140`
สถานะตั้งต้น: commit 08d0949
กฎ: UTF-8 ไม่มี BOM, grep ไม่พบเครื่องหมายคำถามสี่ตัวติดกัน, ห้ามเปลี่ยนหน้าตาที่จอกว้าง, ห้ามเพิ่ม transition/animation

## เหตุและหลักฐาน (หัวงานวัดในเบราว์เซอร์จำลองมือถือ 375×812 แล้ว)

- `document.documentElement.scrollWidth` = 446 ที่จอ 375 → เลื่อนแนวนอนได้ 71px
- ต้นเหตุคือ `.rings` (`estimate.html:135`, `estimate-style.css:805-815` และ media query `:1160-1164` → `right:-70px; width:220px`) เป็นงานอาร์ตตกแต่ง `position:absolute` ภายใน `aside.est-doll-wrap` < `div.est-layout` < `main.est-main` (ทั้งหมด position static, overflow visible) ยื่นเลยขอบขวาถึง x=445
- พิสูจน์: ซ่อน `.rings` แล้ว scrollWidth = 375 พอดี และแถบราคาล่าง `.est-bar__in` กลับมาอยู่ในจอ (ปุ่ม × เดิมไปอยู่ที่ x 388-434 นอกจอ เพราะ layout viewport ถูกยืดเป็น 446)
- หน้า fabrics / policy / queue / index ที่ 375 = scrollWidth 375 อยู่แล้ว ไม่ต้องแก้

## ต้องทำ

1. ตัดส่วนที่ยื่นของ `.rings` ที่ขอบหน้า โดย **ไม่ย้ายและไม่ย่อ** `.rings` (ให้วงแหวนยังโผล่จากขอบขวาเหมือนเดิม แค่ส่วนที่เลยจอถูกตัด) ใช้ `overflow-x: clip` บน container ที่เหมาะสม (เช่น `.est-main` หรือ `.est-layout`) ห้ามใช้ `overflow: hidden` บน container ที่มีลูก `position: sticky` (ตรวจก่อนว่า container ที่เลือกมีลูก sticky ไหม และถ้ามี clip ต้องไม่ทำให้ sticky พัง) ห้ามใส่ overflow บน `html`/`body` ถ้าแก้ที่ container ได้
2. ตรวจว่า container ที่เลือกไม่ตัดอย่างอื่นที่ตั้งใจให้ล้นแนวตั้ง (clip แค่แกน x)
3. บวก `estimate-style.css?v=14` ใน `estimate.html`, `fabrics.html`, `policy.html`

## ห้ามทำ
- ห้ามเปลี่ยนตำแหน่ง/ขนาด/ความทึบของ `.rings` หรือชิ้นอื่น
- ห้ามผ่อนเกณฑ์ ห้ามทำให้ภาษา/encoding เสีย ห้าม commit / push

## ส่งมอบ
- ไฟล์:บรรทัดที่แก้ + เหตุผลที่เลือก container นั้น และผลตรวจ sticky
- `node Test/security-access.test.js` ผ่าน, grep เครื่องหมายคำถามสี่ตัวติดกัน = 0
- ระบุชัดว่ายังไม่ได้เปิดดูในเบราว์เซอร์ (หัวงานวัดซ้ำเอง)
