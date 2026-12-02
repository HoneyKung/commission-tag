/* ========================================
   MOFYCH  หน้าเลือกสีผ้าสำหรับลูกค้า
   อ่าน FABRIC_SKIN FABRIC_HAIR FABRIC_MOCHI_FUR FABRIC_RIBBON และ FABRIC_SAMPLE_GROUPS จาก fabric-data.js ชุดเดียวกับหน้าแอดมิน colors.html
   หน้านี้ไม่มีรหัสแอดมิน เพราะข้อมูลสีผ้าเสิร์ฟสาธารณะอยู่แล้ว
   ======================================== */
(function () {
    'use strict';

    // ราคาเพิ่มตามหน้าประเมินราคา  pricing-data.js สีผมมากกว่า 1 สี  estimate-script.js เพิ่มสีผิวสีละ 50
    var EXTRA_HAIR_PRICE = 100;
    var EXTRA_SKIN_PRICE = 50;

    // ลำดับของ GROUP_KEYS คือลำดับแท็บ แถบสรุป และข้อความคัดลอก  suffix ใช้ประกอบ id ใน fabrics.html
    // ผ้าขนนุ่มพิเศษกับริบบิ้นกรอสเกรนไม่มีผลกับราคาในหน้านี้
    var GROUP_KEYS = ['skin', 'hair', 'mochiFur', 'ribbon'];
    var groups = {
        skin: { label: 'สีผิว', suffix: 'Skin', list: typeof FABRIC_SKIN !== 'undefined' ? FABRIC_SKIN : [], picked: [] },
        hair: { label: 'สีผม', suffix: 'Hair', list: typeof FABRIC_HAIR !== 'undefined' ? FABRIC_HAIR : [], picked: [] },
        mochiFur: { label: 'ผ้าขนนุ่มพิเศษ', suffix: 'MochiFur', list: typeof FABRIC_MOCHI_FUR !== 'undefined' ? FABRIC_MOCHI_FUR : [], picked: [] },
        ribbon: { label: 'ริบบิ้นกรอสเกรน', suffix: 'Ribbon', list: typeof FABRIC_RIBBON !== 'undefined' ? FABRIC_RIBBON : [], picked: [] }
    };

    function byCode(group, code) {
        return groups[group].list.filter(function (f) { return f.code === code; })[0] || null;
    }

    // ชื่อที่ลูกค้าเห็นและที่คัดลอก  รหัสนำหน้าชื่อ แบบที่ลูกค้าในคอมพิมพ์ในบรีฟ
    function labelOf(f) {
        return f.name ? f.code + ' ' + f.name : f.code;
    }

    // มีของก่อน หมดไว้ท้าย  ในกลุ่มเดียวกันคงลำดับจากไฟล์ข้อมูล
    function ordered(list) {
        var avail = list.filter(function (f) { return f.available; });
        var out = list.filter(function (f) { return !f.available; });
        return avail.concat(out);
    }

    function swatchStyle(f) {
        if (f.photo) return 'background-image:url(' + JSON.stringify(String(f.photo)) + ')';
        return 'background-color:' + (/^#[0-9a-f]{3,8}$/i.test(f.hex || '') ? f.hex : '#ffffff');
    }

    function renderGrid(group) {
        var grid = document.getElementById('grid' + groups[group].suffix);
        grid.textContent = '';
        ordered(groups[group].list).forEach(function (f) {
            var picked = groups[group].picked.indexOf(f.code) >= 0;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'fab-chip' + (picked ? ' is-picked' : '') + (f.available ? '' : ' is-out');
            btn.disabled = !f.available;
            btn.setAttribute('aria-pressed', picked ? 'true' : 'false');
            btn.setAttribute('aria-label', groups[group].label + ' ' + labelOf(f) + (f.available ? '' : ' หมด'));

            var sw = document.createElement('span');
            sw.className = 'fab-chip__swatch';
            sw.setAttribute('style', swatchStyle(f));
            if (!f.available) {
                var out = document.createElement('span');
                out.className = 'fab-chip__out';
                out.textContent = 'หมด';
                sw.appendChild(out);
            }
            btn.appendChild(sw);

            var code = document.createElement('span');
            code.className = 'fab-chip__code';
            code.textContent = f.code;
            btn.appendChild(code);

            if (f.name) {
                var name = document.createElement('span');
                name.className = 'fab-chip__name';
                name.textContent = f.name;
                btn.appendChild(name);
            }

            btn.addEventListener('click', function () { toggle(group, f.code); });
            grid.appendChild(btn);
        });
    }

    function toggle(group, code) {
        var picked = groups[group].picked;
        var at = picked.indexOf(code);
        if (at >= 0) picked.splice(at, 1);
        else picked.push(code);
        renderGrid(group);
        renderTray();
    }

    function pickedLabels(group) {
        return groups[group].picked.map(function (code) { return byCode(group, code); })
            .filter(Boolean).map(labelOf);
    }

    function briefText() {
        var lines = [];
        GROUP_KEYS.forEach(function (g) {
            var labels = pickedLabels(g);
            if (labels.length) lines.push(groups[g].label + ' : ' + labels.join(', '));
        });
        return lines.join('\n');
    }

    function hintText() {
        var hints = [];
        var skinExtra = Math.max(0, groups.skin.picked.length - 1);
        if (skinExtra) hints.push('เพิ่มสีผิว ' + skinExtra + ' สี +' + (skinExtra * EXTRA_SKIN_PRICE) + ' บาท');
        if (groups.hair.picked.length > 1) hints.push('สีผมมากกว่า 1 สี +' + EXTRA_HAIR_PRICE + ' บาท');
        return hints.join(' · ');
    }

    function renderTray() {
        var count = 0;
        GROUP_KEYS.forEach(function (g) {
            var labels = pickedLabels(g);
            count += labels.length;
            document.getElementById('tray' + groups[g].suffix).textContent = labels.length ? labels.join(', ') : 'ยังไม่ได้เลือก';
            // แถวผิวกับผมแสดงเสมอ  แถวของสองกลุ่มโมจิซ่อนจนกว่าจะเลือกสี
            if (g === 'mochiFur' || g === 'ribbon') document.getElementById('row' + groups[g].suffix).hidden = !labels.length;
        });
        var hint = hintText();
        var hintEl = document.getElementById('trayHint');
        hintEl.textContent = hint;
        hintEl.hidden = !hint;
        var any = count > 0;
        document.getElementById('trayCopy').disabled = !any;
        document.getElementById('trayClear').disabled = !any;
    }

    var toastTimer = null;
    function toast(text) {
        var el = document.getElementById('trayToast');
        el.textContent = text;
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
    }

    // วิธีเก่า เลือกข้อความใน textarea ที่ซ่อนไว้แล้วสั่งคัดลอก  ใช้ได้ในเบราว์เซอร์ในแอปหลายตัวที่ไม่ให้ใช้คลิปบอร์ดแบบใหม่
    function copyWithTextarea(text) {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, text.length);
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        document.body.removeChild(area);
        return ok;
    }

    // คลิปบอร์ดแบบใหม่ใช้ได้เฉพาะหน้า https กับ localhost และบางเบราว์เซอร์ในแอปปฏิเสธหรือค้าง
    // ปฏิเสธหรือไม่ตอบใน 1.5 วินาที ลองวิธีเก่าต่อ
    function copyText(text) {
        return new Promise(function (resolve, reject) {
            var done = false;
            function fallback() {
                if (done) return;
                done = true;
                if (copyWithTextarea(text)) resolve(); else reject(new Error('copy_failed'));
            }
            if (!(navigator.clipboard && window.isSecureContext)) { fallback(); return; }
            var timer = setTimeout(fallback, 1500);
            navigator.clipboard.writeText(text).then(function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve();
            }, function () {
                clearTimeout(timer);
                fallback();
            });
        });
    }

    function selectGroup(group) {
        GROUP_KEYS.forEach(function (g) {
            var tab = document.getElementById('tab' + groups[g].suffix);
            var panel = document.getElementById('panel' + groups[g].suffix);
            var on = g === group;
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            tab.classList.toggle('is-on', on);
            panel.hidden = !on;
        });
        var sampleGroups = typeof FABRIC_SAMPLE_GROUPS !== 'undefined' && Array.isArray(FABRIC_SAMPLE_GROUPS) ? FABRIC_SAMPLE_GROUPS : [];
        document.getElementById('fabSample').hidden = sampleGroups.indexOf(group) < 0;
    }

    function init() {
        GROUP_KEYS.forEach(function (g) {
            document.getElementById('tab' + groups[g].suffix).addEventListener('click', function () { selectGroup(g); });
        });
        document.getElementById('trayClear').addEventListener('click', function () {
            GROUP_KEYS.forEach(function (g) {
                groups[g].picked = [];
                renderGrid(g);
            });
            document.getElementById('trayManual').hidden = true;
            renderTray();
        });
        document.getElementById('trayCopy').addEventListener('click', function () {
            var text = briefText();
            if (!text) return;
            var manual = document.getElementById('trayManual');
            copyText(text).then(function () {
                manual.hidden = true;
                toast('คัดลอกแล้ว วางในแชตได้เลย');
            }, function () {
                manual.value = text;
                manual.hidden = false;
                manual.focus();
                manual.select();
                toast('คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความด้านล่างเพื่อคัดลอก หรือแคปหน้าจอส่งมาแทน');
            });
        });
        selectGroup('skin');
        GROUP_KEYS.forEach(renderGrid);
        renderTray();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
