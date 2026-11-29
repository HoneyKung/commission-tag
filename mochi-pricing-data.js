(function () {
    'use strict';

    /* ข้อมูลหน้า mochi.html — ราคาส่วนเพิ่มของพวงกุญแจสัตว์โมจิ
       โครงเดียวกับ pricing-data.js เฉพาะค่าที่ estimate-script.js ใช้
       ห้ามมีข้อมูลแอดมิน (targetMargin, wageComparisons, internalNote) และแอดมินไม่โหลดไฟล์นี้ */
    window.MOFYCH_PRICING = {
        version: 'mochi-addons-v1',
        modelName: 'สัตว์โมจิ',
        basePrice: 0,
        // หน้านี้แสดงเฉพาะส่วนเพิ่ม: ขั้นต่ำ 0 + ยังประเมินไม่จบ = "รอประเมินราคา"
        addOnOnly: true,
        cardTypeLabel: 'พวงกุญแจ',
        hairBands: {
            0: { min: 0, max: 0, label: 'ผมเสยหลัง/สกินเฮด' },
            1: { min: 200, max: 200, label: 'หน้าม้าเรียบ' },
            2: { min: 300, max: 300, label: 'หน้าม้าช่อหญ้า' },
            3: { min: 400, max: 400, label: 'หน้าม้าแสก/โคนผมลึก' },
            4: { min: 500, max: null, label: 'ทรงผมพิเศษ' }
        },
        // ราคาหน้าม้ารวมงาน 2.5D แล้ว จึงไม่มี bangAttach
        frontHair: [
            {
                id: 'bald', tier: 0, title: 'ผมเสยหลัง/สกินเฮด', image: 'images/pricing/hair-bald.svg',
                description: 'ไม่บวกเพิ่ม · ทรงที่เปิดช่วงหน้าผาก',
                cardDescription: 'เปิดหน้าผาก ไม่มีชิ้นหน้าม้า',
                publicDescription: 'เปิดใบหน้าได้ชัด เหมาะกับทรงเสยหรือดีไซน์ที่เน้นรายละเอียดบนใบหน้า'
            },
            {
                id: 'full', tier: 1, title: 'หน้าม้าเต็มแบบเรียบ', image: 'images/pricing/hair-bangs.svg',
                description: '+200 บาท · ขอบหน้าม้าเรียบหรือมีโค้งเดียว ดูสะอาดตา',
                cardDescription: 'เย็บชิ้นหน้าม้าแต่เส้นน้อย',
                publicDescription: 'ให้กรอบหน้าดูนุ่มและเรียบสะอาด เข้ากับตัวละครได้หลายสไตล์'
            },
            {
                id: 'pointed', tier: 2, title: 'หน้าม้าช่อหญ้า', image: 'images/pricing/hair-detail.svg',
                description: '+300 บาท · ปลายผมเป็นช่อ โดยร่องระหว่างช่อไม่ลึกถึงโคนผม',
                cardDescription: 'เย็บชิ้นหน้าม้าแต่เส้นมาก',
                publicDescription: 'ปลายผมเป็นช่อช่วยเพิ่มจังหวะและบุคลิก โดยยังคงทรงหน้าม้าที่กระชับ'
            },
            {
                id: 'parted', tier: 3, title: 'หน้าม้าแสก/โคนผมลึก', image: 'images/pricing/hair-parted.svg',
                description: '+400 บาท · มีแนวแสกหรือร่องแบ่งช่อยาวเกือบถึงโคนผม เห็นทิศทางของเส้นผมชัดเจน',
                cardDescription: 'เย็บชิ้นหน้าม้าแยกหรือแสกสูง',
                publicDescription: 'แนวแสกและช่อลึกช่วยกำหนดกรอบหน้า และถ่ายทอดทิศทางของเส้นผมได้ชัดขึ้น'
            },
            {
                id: 'curled', tier: 4, title: 'หน้าม้าหยักศก/ม้วน', image: 'images/pricing/hair-special.svg',
                description: 'เริ่ม +500 บาท · มีเส้นโค้ง ม้วน หรือลอนที่เป็นส่วนสำคัญของทรงผม',
                cardDescription: 'เย็บแบบเส้นโค้งหรือลอน',
                publicDescription: 'เส้นโค้งและลอนช่วยเพิ่มมิติและเอกลักษณ์ให้ทรงผม โดยอ้างอิงรูปทรงจากดีไซน์ตัวละคร'
            }
        ],
        hairDetailBundle: {
            label: 'มิติเพิ่มของทรงผม',
            prices: { 0: 0, 1: 100, 2: 180, 3: 250 }
        },
        hairDetails: [
            {
                id: 'side-locks', tier: 2, bundleEligible: true, title: 'ปอยผมข้างหู', image: 'images/pricing/hair-side-locks.svg',
                description: 'เติมกรอบหน้าด้านข้าง ช่วยให้ทรงผมดูต่อเนื่องและมีมิติมากขึ้น',
                cardDescription: 'ชิ้นผมข้างใบหน้าหรือหลังใบหู',
                publicDescription: 'เติมกรอบหน้าด้านข้าง ช่วยให้ทรงผมดูต่อเนื่องและมีมิติมากขึ้น'
            },
            {
                id: 'crown-layer', tier: 2, bundleEligible: true, title: 'ชั้นผมบนหัว', image: 'images/pricing/hair-crown.svg',
                description: 'เพิ่มระดับของเส้นผมเหนือหน้าม้า ช่วยให้ทรงดูมีน้ำหนักและความลึก',
                cardDescription: 'เพิ่มมิติของผมเย็บเพิ่มอีกชิ้น',
                publicDescription: 'เพิ่มระดับของเส้นผมเหนือหน้าม้า ช่วยให้ทรงดูมีน้ำหนักและความลึก'
            },
            {
                id: 'hair-frame', tier: 3, bundleEligible: true, title: 'กรอบผมล้อมใบหน้า', image: 'images/pricing/hair-frame.svg',
                description: 'โอบกรอบใบหน้าและเชื่อมทรงผมด้านหน้า–ด้านข้างให้ดูสมบูรณ์ขึ้น',
                cardDescription: 'ชิ้นผมตามไลน์ผมรอบหัวตลค.',
                publicDescription: 'โอบกรอบใบหน้าและเชื่อมทรงผมด้านหน้า–ด้านข้างให้ดูสมบูรณ์ขึ้น'
            },
            {
                id: 'special-structure', tier: 0, customPrice: true, title: 'เปีย/มวย/ลอน/มัด', image: 'images/pricing/hair-special.svg',
                description: 'ประเมินราคา · รูปทรงผมเฉพาะจะประเมินตามภาพอ้างอิงของแต่ละแบบ',
                cardDescription: 'ชิ้นผมขึ้นรูปทรงพิเศษ',
                publicDescription: 'รูปทรงผมเฉพาะจะประเมินตามภาพอ้างอิง เพื่อให้ใกล้เคียงดีไซน์ของตัวละคร'
            }
        ],
        backHair: [
            { id: 'short', tier: 0, price: 0, title: 'ผมหลังสั้น', description: '', cardDescription: 'ผมหลังสั้น ตัดแต่งได้', publicDescription: '' },
            {
                id: 'wig-long', tier: 0, price: 270, title: 'ต่อวิกผมยาว',
                cardDescription: 'เย็บวิกผมยาวในชั้นผมผ้า',
                publicDescription: 'เพิ่มความยาวและการทิ้งตัวของเส้นผม เหมาะกับตัวละครที่มีผมยาวพลิ้ว'
            },
            {
                id: 'fabric-long', tier: 0, price: 0, customPrice: true, title: 'ผมยาวจากผ้าทั้งชิ้น',
                cardDescription: 'ชิ้นผ้าผมยาวตามรูป',
                publicDescription: 'ให้ทรงผมยาวเป็นชิ้นผ้าเต็มรูป พร้อมปรับน้ำหนักและการตกตัวตามดีไซน์'
            }
        ],
        patchwork: [
            { id: 'none', price: 0, title: 'ไม่มีงานต่อลาย', publicDescription: '' },
            {
                id: 'simple', price: 100, title: 'ต่อลายผ้าแบบง่าย',
                publicDescription: 'เพิ่มตำแหน่งสีด้วยการต่อผ้า เหมาะกับลายที่มีรูปทรงชัดเจน'
            },
            {
                id: 'multi', price: 200, title: 'ต่อลายหลายปื้น',
                publicDescription: 'รองรับลายหลายตำแหน่งและการจัดวางสีที่ต่อเนื่องกันทั้งสองด้าน'
            },
            {
                id: 'custom', price: 0, custom: true, customPrice: true, title: 'ลายซับซ้อน',
                publicDescription: 'ลายที่มีรูปทรงหรือการจัดวางเฉพาะ จะประเมินจากภาพอ้างอิงของแต่ละแบบ'
            }
        ],
        exactExtras: {
            extraHairColor: {
                label: 'สีผมมากกว่า 1 สี', price: 100,
                publicDescription: 'เพิ่มสีผมเพื่อถ่ายทอดลายและเอกลักษณ์ของตัวละคร'
            },
            extraEmbroidery: {
                label: 'ปักนอกเหนือจากลายเริ่มต้น', price: 50,
                publicDescription: 'ลายเริ่มต้นคือหน้าสัตว์ อุ้งมือ และหน้าตัว'
            },
            // ปีกไม่มีราคาตายตัว: ยังไม่กรอก = ยังประเมินไม่จบ (ไม่บวกเงิน ยอดเป็น "เริ่ม" หรือ "รอประเมินราคา")
            wings: {
                label: 'ปีก', price: 0, customPrice: true,
                publicDescription: 'ประเมินราคาจากภาพอ้างอิง'
            }
        },
        // ของเสริมที่นับเป็นจำนวน: ราคา = จำนวน x price (ช่อง data-count-extra ใน mochi.html)
        countExtras: {
            extraEars: {
                label: 'หูเพิ่ม', price: 160, unit: 'คู่',
                publicDescription: 'เพิ่มหูนอกเหนือจากหู 1 คู่'
            },
            horns: {
                label: 'เขา', price: 160, unit: 'คู่',
                publicDescription: 'เพิ่มเขา คิดราคาเป็นคู่'
            },
            extraTails: {
                label: 'หางเพิ่ม', price: 80, unit: 'หาง',
                publicDescription: 'เพิ่มหางนอกเหนือจากหาง 1 หาง'
            }
        }
    };
}());
