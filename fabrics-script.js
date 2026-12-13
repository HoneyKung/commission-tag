/* ========================================
   MOFYCH  หน้าเลือกสีผ้าสำหรับลูกค้า
   อ่าน FABRIC_SKIN FABRIC_HAIR FABRIC_HAIR_V2 FABRIC_MOCHI_FUR FABRIC_MOCHI_FUR_SHORT FABRIC_RIBBON และ FABRIC_SAMPLE_GROUPS จาก fabric-data.js ชุดเดียวกับหน้าแอดมิน colors.html
   หน้านี้ไม่มีรหัสแอดมิน เพราะข้อมูลสีผ้าเสิร์ฟสาธารณะอยู่แล้ว
   ======================================== */
(function () {
    'use strict';

    // ราคาเพิ่มตามหน้าประเมินราคา  pricing-data.js สีผมมากกว่า 1 สี  estimate-script.js เพิ่มสีผิวสีละ 50  สีผมขนแน่นพิเศษ +50/สี
    var EXTRA_HAIR_PRICE = 100;
    var EXTRA_HAIR2_PRICE = 50;
    var EXTRA_SKIN_PRICE = 50;
    var MAX_COMPARE = 4;

    // ลำดับของ GROUP_KEYS คือลำดับแท็บ แถบสรุป และข้อความคัดลอก  suffix ใช้ประกอบ id ใน fabrics.html
    // ผ้าขนนุ่มพิเศษ ผ้าขนนุ่มพิเศษขนสั้น และริบบิ้นกรอสเกรนไม่มีผลกับราคาในหน้านี้
    var GROUP_KEYS = ['skin', 'hair', 'hair2', 'mochiFur', 'mochiFurShort', 'ribbon'];
    var groups = {
        skin: { label: 'สีผิว', suffix: 'Skin', list: typeof FABRIC_SKIN !== 'undefined' ? FABRIC_SKIN : [], picked: [] },
        hair: { label: 'สีผม', suffix: 'Hair', list: typeof FABRIC_HAIR !== 'undefined' ? FABRIC_HAIR : [], picked: [] },
        hair2: { label: 'สีผมขนแน่นพิเศษ', suffix: 'Hair2', list: typeof FABRIC_HAIR_V2 !== 'undefined' ? FABRIC_HAIR_V2 : [], picked: [] },
        mochiFur: { label: 'ผ้าขนนุ่มพิเศษ', suffix: 'MochiFur', list: typeof FABRIC_MOCHI_FUR !== 'undefined' ? FABRIC_MOCHI_FUR : [], picked: [] },
        mochiFurShort: { label: 'ผ้าขนนุ่มพิเศษขนสั้น', suffix: 'MochiFurShort', list: typeof FABRIC_MOCHI_FUR_SHORT !== 'undefined' ? FABRIC_MOCHI_FUR_SHORT : [], picked: [] },
        ribbon: { label: 'ริบบิ้นกรอสเกรน', suffix: 'Ribbon', list: typeof FABRIC_RIBBON !== 'undefined' ? FABRIC_RIBBON : [], picked: [] }
    };

    var TONES = [
        { key: 'all', label: 'ทั้งหมด' },
        { key: 'red', label: 'แดง' },
        { key: 'pink', label: 'ชมพู' },
        { key: 'orange', label: 'ส้ม/แสด' },
        { key: 'yellow', label: 'เหลือง' },
        { key: 'green', label: 'เขียว' },
        { key: 'blue', label: 'ฟ้า/น้ำเงิน' },
        { key: 'purple', label: 'ม่วง' },
        { key: 'brown', label: 'น้ำตาล/ครีม' },
        { key: 'neutral', label: 'ขาว เทา ดำ' }
    ];
    var activeTone = 'all';
    var compareList = [];
    var cmpCollapsed = false;
    var cmpUserChoice = null;

    function isNarrowCompare() {
        return window.matchMedia && window.matchMedia('(max-width: 560px)').matches;
    }

    function byCode(group, code) {
        return groups[group].list.filter(function (f) { return f.code === code; })[0] || null;
    }

    // ชื่อที่ลูกค้าเห็นและที่คัดลอก  รหัสนำหน้าชื่อ แบบที่ลูกค้าในคอมพิมพ์ในบรีฟ
    function labelOf(f) {
        return f.name ? f.code + ' ' + f.name : f.code;
    }

    function zhOf(f) {
        return f && typeof FABRIC_ZH !== 'undefined' && FABRIC_ZH && Object.prototype.hasOwnProperty.call(FABRIC_ZH, f.code)
            ? FABRIC_ZH[f.code]
            : '';
    }

    function briefLabelOf(f) {
        var zh = zhOf(f);
        return zh ? labelOf(f) + ' (' + zh + ')' : labelOf(f);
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

    function compareIndex(group, code) {
        for (var i = 0; i < compareList.length; i++) {
            if (compareList[i].group === group && compareList[i].code === code) return i;
        }
        return -1;
    }

    function renderTones() {
        var wrap = document.getElementById('fabTones');
        wrap.textContent = '';
        TONES.forEach(function (t) {
            var on = activeTone === t.key;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'fab-tone' + (on ? ' is-on' : '');
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            btn.textContent = t.label;
            btn.addEventListener('click', function () {
                if (activeTone === t.key) return;
                activeTone = t.key;
                renderTones();
                GROUP_KEYS.forEach(renderGrid);
            });
            wrap.appendChild(btn);
        });
    }

    function renderGrid(group) {
        var grid = document.getElementById('grid' + groups[group].suffix);
        grid.textContent = '';
        var list = ordered(groups[group].list);
        if (activeTone !== 'all') {
            list = list.filter(function (f) { return f.tone === activeTone; });
        }
        if (!list.length) {
            var empty = document.createElement('p');
            empty.className = 'fab-empty';
            empty.textContent = 'ยังไม่มีสีในหมวดนี้';
            grid.appendChild(empty);
            return;
        }
        list.forEach(function (f) {
            var cell = document.createElement('div');
            cell.className = 'fab-cell';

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

            var zh = zhOf(f);
            if (zh) {
                var zhEl = document.createElement('span');
                zhEl.className = 'fab-chip__name';
                zhEl.lang = 'zh-Hans';
                zhEl.textContent = zh;
                btn.appendChild(zhEl);
            }

            btn.addEventListener('click', function () { toggle(group, f.code); });
            cell.appendChild(btn);

            if (f.available) {
                var cmpOn = compareIndex(group, f.code) >= 0;
                var cmpBtn = document.createElement('button');
                cmpBtn.type = 'button';
                cmpBtn.className = 'fab-cmp-btn' + (cmpOn ? ' is-on' : '');
                cmpBtn.setAttribute('aria-pressed', cmpOn ? 'true' : 'false');
                cmpBtn.setAttribute('aria-label', 'เทียบสี ' + groups[group].label + ' ' + labelOf(f));
                cmpBtn.textContent = cmpOn ? 'เทียบอยู่' : '+ เทียบ';
                cmpBtn.addEventListener('click', function () { toggleCompare(group, f.code); });
                cell.appendChild(cmpBtn);
            }

            grid.appendChild(cell);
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

    function toggleCompare(group, code) {
        var idx = compareIndex(group, code);
        if (idx >= 0) {
            compareList.splice(idx, 1);
        } else {
            if (compareList.length >= MAX_COMPARE) {
                toast('เทียบได้สูงสุด 4 สี');
                return;
            }
            if (!compareList.length) {
                cmpCollapsed = cmpUserChoice !== null ? cmpUserChoice : isNarrowCompare();
            }
            compareList.push({ group: group, code: code });
        }
        renderGrid(group);
        renderCompare();
    }

    function toggleCompareCollapsed() {
        cmpCollapsed = !cmpCollapsed;
        cmpUserChoice = cmpCollapsed;
        renderCompare();
    }

    function moveCompare(idx, delta) {
        var next = idx + delta;
        if (next < 0 || next >= compareList.length) return;
        var tmp = compareList[idx];
        compareList[idx] = compareList[next];
        compareList[next] = tmp;
        renderCompare();
    }

    function removeCompare(idx) {
        var removed = compareList.splice(idx, 1)[0];
        if (removed) renderGrid(removed.group);
        renderCompare();
    }

    function clearCompare() {
        compareList = [];
        GROUP_KEYS.forEach(renderGrid);
        renderCompare();
    }

    function renderCompare() {
        var box = document.getElementById('fabCompare');
        if (!compareList.length) {
            box.hidden = true;
            return;
        }
        box.hidden = false;
        box.classList.toggle('is-collapsed', cmpCollapsed);
        document.getElementById('cmpTitle').textContent = 'เทียบสี (' + compareList.length + '/' + MAX_COMPARE + ')';
        var toggleBtn = document.getElementById('cmpToggle');
        toggleBtn.textContent = cmpCollapsed ? 'ดู' : 'ย่อ';
        toggleBtn.setAttribute('aria-expanded', cmpCollapsed ? 'false' : 'true');

        var grid = document.getElementById('cmpGrid');
        var listEl = document.getElementById('cmpList');
        grid.hidden = cmpCollapsed;
        listEl.hidden = cmpCollapsed;
        grid.textContent = '';
        for (var i = 0; i < MAX_COMPARE; i++) {
            var entry = compareList[i];
            var item = entry ? byCode(entry.group, entry.code) : null;
            var slot = document.createElement('div');
            slot.className = 'fab-cmp__slot' + (item ? '' : ' is-empty');
            if (item) slot.setAttribute('style', swatchStyle(item));

            var num = document.createElement('span');
            num.className = 'fab-cmp__num';
            num.textContent = String(i + 1);
            slot.appendChild(num);
            grid.appendChild(slot);
        }

        listEl.textContent = '';
        compareList.forEach(function (entry, idx) {
            var item = byCode(entry.group, entry.code);
            if (!item) return;

            var li = document.createElement('li');
            li.className = 'fab-cmp__item';

            var text = document.createElement('span');
            text.className = 'fab-cmp__text';
            text.textContent = (idx + 1) + ' · ' + groups[entry.group].label + ' · ' + labelOf(item);
            li.appendChild(text);

            var btns = document.createElement('span');
            btns.className = 'fab-cmp__btns';

            var upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'fab-cmp__act';
            upBtn.textContent = '‹';
            upBtn.disabled = idx === 0;
            upBtn.setAttribute('aria-label', 'เลื่อนขึ้น ' + labelOf(item));
            upBtn.addEventListener('click', function () { moveCompare(idx, -1); });
            btns.appendChild(upBtn);

            var downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'fab-cmp__act';
            downBtn.textContent = '›';
            downBtn.disabled = idx === compareList.length - 1;
            downBtn.setAttribute('aria-label', 'เลื่อนลง ' + labelOf(item));
            downBtn.addEventListener('click', function () { moveCompare(idx, 1); });
            btns.appendChild(downBtn);

            var delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'fab-cmp__act';
            delBtn.textContent = '×';
            delBtn.setAttribute('aria-label', 'เอาออก ' + labelOf(item));
            delBtn.addEventListener('click', function () { removeCompare(idx); });
            btns.appendChild(delBtn);

            li.appendChild(btns);
            listEl.appendChild(li);
        });

        syncTrayHeight();
    }

    function pickedItems(group) {
        return groups[group].picked.map(function (code) { return byCode(group, code); }).filter(Boolean);
    }

    function pickedLabels(group) {
        return pickedItems(group).map(labelOf);
    }

    function briefText() {
        var lines = [];
        GROUP_KEYS.forEach(function (g) {
            var labels = pickedItems(g).map(briefLabelOf);
            if (labels.length) lines.push(groups[g].label + ' : ' + labels.join(', '));
        });
        return lines.join('\n');
    }

    function hintText() {
        var hints = [];
        var skinExtra = Math.max(0, groups.skin.picked.length - 1);
        var hairTotal = groups.hair.picked.length + groups.hair2.picked.length;
        var hair2Count = groups.hair2.picked.length;
        if (skinExtra) hints.push('เพิ่มสีผิว ' + skinExtra + ' สี +' + (skinExtra * EXTRA_SKIN_PRICE) + ' บาท');
        if (hairTotal > 1) hints.push('สีผมมากกว่า 1 สี +' + EXTRA_HAIR_PRICE + ' บาท');
        if (hair2Count) hints.push('สีผมขนแน่นพิเศษ ' + hair2Count + ' สี +' + (hair2Count * EXTRA_HAIR2_PRICE) + ' บาท');
        return hints.join(' · ');
    }

    function syncTrayHeight() {
        var tray = document.getElementById('fabTray');
        if (tray) document.documentElement.style.setProperty('--fab-tray-h', tray.offsetHeight + 'px');
    }

    function renderTray() {
        var count = 0;
        GROUP_KEYS.forEach(function (g) {
            var labels = pickedLabels(g);
            count += labels.length;
            document.getElementById('tray' + groups[g].suffix).textContent = labels.length ? labels.join(', ') : 'ยังไม่ได้เลือก';
            // แถวผิวกับผมแสดงเสมอ  แถวผมขนแน่นพิเศษ กลุ่มผ้าขนนุ่มพิเศษ และริบบิ้นซ่อนจนกว่าจะเลือกสี
            if (g === 'hair2' || g === 'mochiFur' || g === 'mochiFurShort' || g === 'ribbon') {
                document.getElementById('row' + groups[g].suffix).hidden = !labels.length;
            }
        });
        var hint = hintText();
        var hintEl = document.getElementById('trayHint');
        hintEl.textContent = hint;
        hintEl.hidden = !hint;
        var any = count > 0;
        document.getElementById('trayCopy').disabled = !any;
        document.getElementById('trayClear').disabled = !any;
        syncTrayHeight();
    }

    var toastTimer = null;
    function toast(text) {
        var el = document.getElementById('trayToast');
        el.textContent = text;
        el.hidden = false;
        syncTrayHeight();
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            el.hidden = true;
            syncTrayHeight();
        }, 2200);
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
        document.getElementById('fabHair2Note').hidden = group !== 'hair2';
    }

    function init() {
        GROUP_KEYS.forEach(function (g) {
            document.getElementById('tab' + groups[g].suffix).addEventListener('click', function () { selectGroup(g); });
        });
        document.getElementById('cmpToggle').addEventListener('click', toggleCompareCollapsed);
        document.getElementById('cmpClear').addEventListener('click', clearCompare);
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
                syncTrayHeight();
                toast('คัดลอกอัตโนมัติไม่ได้ กดค้างที่ข้อความด้านล่างเพื่อคัดลอก หรือแคปหน้าจอส่งมาแทน');
            });
        });
        var tray = document.getElementById('fabTray');
        if (tray && 'ResizeObserver' in window) {
            new ResizeObserver(syncTrayHeight).observe(tray);
        }
        window.addEventListener('resize', syncTrayHeight);

        renderTones();
        selectGroup('skin');
        GROUP_KEYS.forEach(renderGrid);
        renderTray();
        renderCompare();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
