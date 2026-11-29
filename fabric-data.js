/* ========================================
   MOFYCH Fabric Color Database
   สีผ้าสำหรับ commission ตุ๊กตา
   แยกหมวด: สีผิว (skin) / สีผม (hair) / ผ้าขนนุ่มพิเศษ (mochi fur) / ริบบิ้นกรอสเกรน (ribbon)
   ======================================== */

// ข้อมูลชุดนี้ยังไม่ใช่สีผ้าจริงของร้าน  รหัส ชื่อ และ hex ใส่ไว้ชั่วคราว  28 ก.ย. 2569
// หน้า fabrics.html ขึ้นป้ายข้อมูลตัวอย่างเมื่อค่านี้เป็น true  ใส่สีจริงแล้วเปลี่ยนเป็น false
// แต่ละสีใส่ photo เป็นพาธรูปผ้าจริงได้  หน้า fabrics.html ใช้รูปก่อน hex
const FABRIC_DATA_IS_SAMPLE = true;
// FABRIC_MOCHI_FUR กับ FABRIC_RIBBON เป็นสีตัวอย่างชั่วคราวเช่นกัน  เจ้าของจะทยอยใส่สีจริงทีหลัง  29 พ.ย. 2569

const FABRIC_SKIN = [
    { code: "SK-01", name: "สีขาว", hex: "#FFFFFF", available: true },
    { code: "SK-02", name: "สีขาวนวล", hex: "#FFF8F0", available: true },
    { code: "SK-03", name: "สีครีม", hex: "#FAEBD7", available: true },
    { code: "SK-04", name: "สีเนื้ออ่อน", hex: "#FFE4C9", available: true },
    { code: "SK-05", name: "สีเนื้อ", hex: "#F5C5A3", available: true },
    { code: "SK-06", name: "สีเนื้อเข้ม", hex: "#D4A574", available: true },
    { code: "SK-07", name: "สีน้ำตาลอ่อน", hex: "#C68E5B", available: true },
    { code: "SK-08", name: "สีน้ำตาล", hex: "#8B6914", available: true },
    { code: "SK-09", name: "สีน้ำตาลเข้ม", hex: "#6B4226", available: true },
    { code: "SK-10", name: "สีช็อคโกแลต", hex: "#3E2723", available: true },
    { code: "SK-11", name: "สีเทาอ่อน", hex: "#D5D5D5", available: false },
    { code: "SK-12", name: "สีเทา", hex: "#9E9E9E", available: false },
];

const FABRIC_HAIR = [
    { code: "HR-01", name: "สีขาว", hex: "#FFFFFF", available: true },
    { code: "HR-02", name: "สีครีม", hex: "#FFF8DC", available: true },
    { code: "HR-03", name: "สีเหลืองทอง", hex: "#FFD700", available: true },
    { code: "HR-04", name: "สีเหลืองอ่อน", hex: "#FFF176", available: true },
    { code: "HR-05", name: "สีส้ม", hex: "#FF8A3D", available: true },
    { code: "HR-06", name: "สีส้มอ่อน", hex: "#FFB74D", available: true },
    { code: "HR-07", name: "สีแดง", hex: "#E53935", available: true },
    { code: "HR-08", name: "สีแดงเข้ม", hex: "#B71C1C", available: true },
    { code: "HR-09", name: "สีชมพู", hex: "#F48FB1", available: true },
    { code: "HR-10", name: "สีชมพูเข้ม", hex: "#E91E63", available: true },
    { code: "HR-11", name: "สีม่วง", hex: "#9C27B0", available: true },
    { code: "HR-12", name: "สีม่วงอ่อน", hex: "#CE93D8", available: true },
    { code: "HR-13", name: "สีน้ำเงิน", hex: "#1565C0", available: true },
    { code: "HR-14", name: "สีฟ้า", hex: "#42A5F5", available: true },
    { code: "HR-15", name: "สีฟ้าอ่อน", hex: "#81D4FA", available: true },
    { code: "HR-16", name: "สีเขียว", hex: "#43A047", available: true },
    { code: "HR-17", name: "สีเขียวอ่อน", hex: "#A5D6A7", available: false },
    { code: "HR-18", name: "สีเทา", hex: "#9E9E9E", available: true },
    { code: "HR-19", name: "สีน้ำตาลอ่อน", hex: "#A1887F", available: true },
    { code: "HR-20", name: "สีน้ำตาล", hex: "#6D4C41", available: true },
    { code: "HR-21", name: "สีน้ำตาลเข้ม", hex: "#3E2723", available: true },
    { code: "HR-22", name: "สีดำ", hex: "#1A1A1A", available: true },
];

const FABRIC_MOCHI_FUR = [
    { code: "MF-01", name: "สีขาว", hex: "#FFFFFF", available: true },
    { code: "MF-02", name: "สีครีม", hex: "#FFF3DC", available: true },
    { code: "MF-03", name: "สีเหลืองอ่อน", hex: "#FFE082", available: true },
    { code: "MF-04", name: "สีส้ม", hex: "#FF8A3D", available: true },
    { code: "MF-05", name: "สีชมพู", hex: "#F48FB1", available: true },
    { code: "MF-06", name: "สีน้ำตาลอ่อน", hex: "#C68E5B", available: true },
    { code: "MF-07", name: "สีน้ำตาล", hex: "#8B5A2B", available: true },
    { code: "MF-08", name: "สีน้ำตาลเข้ม", hex: "#5D3A1A", available: true },
];

const FABRIC_RIBBON = [
    { code: "RB-01", name: "สีขาว", hex: "#FFFFFF", available: true },
    { code: "RB-02", name: "สีชมพู", hex: "#F06292", available: true },
    { code: "RB-03", name: "สีแดง", hex: "#D32F2F", available: true },
    { code: "RB-04", name: "สีส้ม", hex: "#FF8A3D", available: true },
    { code: "RB-05", name: "สีเหลือง", hex: "#FDD835", available: true },
    { code: "RB-06", name: "สีเขียว", hex: "#2E7D32", available: true },
    { code: "RB-07", name: "สีน้ำเงินเข้ม", hex: "#0E00A8", available: true },
    { code: "RB-08", name: "สีม่วง", hex: "#7B1FA2", available: true },
];
