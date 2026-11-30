/* ========================================
   MOFYCH Admin Dashboard — Script
   Product-based notifications, no queue system
   ======================================== */

// ============ Email Templates ============
const EMAIL_TEMPLATES = [
    {
        name: 'นับถอยหลัง',
        subject: '✦ MOFYCH — เปิดรับ "{product}" รอบใหม่เร็วๆ นี้!',
        body: `สวัสดีค่ะ คุณ {name}

จะเปิดรับ "{product}" รอบใหม่วันที่ {date}

เตรียมตัวไว้ได้เลย จะเปิดรับเร็วๆ นี้
ติดตามรายละเอียดเพิ่มเติมได้ที่เฟสบุ๊ค MOFYCH ในกลุ่มคอมมิชชั่น

— MOFYCH Team`
    },
    {
        name: 'เปิดรับวันนี้',
        subject: '✦ MOFYCH — เปิดรับ "{product}" แล้ววันนี้!',
        body: `สวัสดีค่ะ คุณ {name}

วันนี้เปิดรับ "{product}" แล้ว!

รีบมาจองกันนะคะ จำนวนจำกัด
ติดตามได้ที่เฟสบุ๊ค MOFYCH ในกลุ่มคอมมิชชั่น

— MOFYCH Team`
    }
];

function getRegistrations() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.registrations) || '[]'); }
function saveRegistrations(registrations) { localStorage.setItem(STORAGE_KEYS.registrations, JSON.stringify(registrations)); }

function fetchRegistrationRows(productName) {
    return postToRegistrationBackend({ action: 'getRegistrations', productName: productName || '' })
        .then(result => {
            if (!result || result.success !== true || !Array.isArray(result.data)) throw new Error('รูปแบบข้อมูลจาก Google Sheets ไม่ถูกต้อง');
            return result.data;
        });
}

function applyRegistrationRows(rows) {
    const products = getProducts();
    const newRegs = rows.map(row => {
        const product = products.find(product => product.name === row['สินค้า']);
        return {
            id: generateId(), name: row['ชื่อ'], email: row['Email'],
            productId: product ? product.id : row['สินค้า'],
            createdAt: row['วันที่'] || new Date().toISOString()
        };
    });
    saveRegistrations(newRegs);
    renderRegistrations();
    updateStats();
    updateNotifyCount();
}

function fetchRegistrations() {
    if (!sessionStorage.getItem('mofych_admin_key')) return Promise.resolve(null);
    return fetchRegistrationRows().then(rows => {
        applyRegistrationRows(rows);
        return rows;
    }).catch(error => {
        console.error('Error fetching registrations:', error);
        return null;
    });
}

// ============ Init ============
document.addEventListener('DOMContentLoaded', () => {
    initData();
    if (sessionStorage.getItem('mofych_admin_logged')) {
        validateAdminSession().then(valid => {
            if (!valid) return;
            fetchRegistrations().then(() => {
                if (sessionStorage.getItem('mofych_admin_key')) showAdmin();
            });
        });
    }
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    // Toggle label update
    const toggle = document.getElementById('productStatusToggle');
    if (toggle) {
        toggle.addEventListener('change', () => {
            document.getElementById('toggleLabel').textContent = toggle.checked ? 'เปิดรับ' : 'ปิดรับ';
        });
    }
    // Load default template
    selectTemplate(0);
    // Track owner's draft edits when not locked by an active campaign
    ['emailSubject', 'emailBody', 'notifyOpenDate'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', syncNotifyDraftFromInputs);
            el.addEventListener('change', syncNotifyDraftFromInputs);
        }
    });
});

async function handleLogin(e) {
    e.preventDefault();
    const key = document.getElementById('loginPassword').value;
    const results = await verifyAdminKey(key);
    const failed = results.filter(result => !result.success).map(result => result.service);
    if (failed.length) {
        showToast('ตรวจรหัสไม่ผ่าน: ' + failed.join(' และ ') + ' กรุณาตั้ง ADMIN_KEY ใน Apps Script', 'error');
        return;
    }
    sessionStorage.setItem('mofych_admin_key', key);
    sessionStorage.setItem('mofych_admin_logged', 'true');
    await fetchRegistrations();
    if (!sessionStorage.getItem('mofych_admin_key')) return;
    showAdmin();
}

function showAdmin() {
    document.getElementById('loginOverlay').style.display = 'none';
    document.getElementById('adminLayout').style.display = 'flex';
    updateStats();
    renderAdminProducts();
    renderRegistrations();
    populateNotifyProductSelect();
    updateNotifyCount();
    populateQueueProductSelect();
}

// ============ Tab Switching ============
function switchTab(name) {
    document.querySelectorAll('.admin-tab').forEach(t => t.style.display = 'none');
    document.getElementById('tab-' + name).style.display = 'block';
    document.querySelectorAll('.sidebar-link[data-tab]').forEach(l => l.classList.remove('active'));
    const active = document.querySelector(`[data-tab="${name}"]`);
    if (active) active.classList.add('active');
    if (name === 'registrations') renderRegistrations();
    if (name === 'notify') { showNotifySelector(); }
    if (name === 'queues') { showQueueSelector(); }
    if (name === 'pricing' && window.refreshAdminPricing) window.refreshAdminPricing();
    if (name === 'colors') {
        if (window.colorReportRenderSwatches) window.colorReportRenderSwatches();
        if (window.colorReportRenderFabricCards) window.colorReportRenderFabricCards();
    }
}

// ============ Admin Product Selector ============
function renderSelectorGrid(gridId, onSelectFn) {
    const grid = document.getElementById(gridId);
    if (!grid) return;
    const products = getProducts();

    grid.innerHTML = products.map(product => {
        const imageHTML = product.image
            ? `<div class="selector-card-img"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}"></div>`
            : `<div class="selector-card-img"><img src="logo/Logo.png" alt="" style="width:40px;height:40px;opacity:0.15;object-fit:contain;"></div>`;

        return `
            <div class="selector-card" onclick="${onSelectFn}('${product.id}')">
                ${imageHTML}
                <div class="selector-card-body">
                    <div class="selector-card-name">${escapeHtml(product.name)}</div>
                    <div class="selector-card-artist">โดย <span>${escapeHtml(product.artist)}</span></div>
                    <span class="selector-card-btn">
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5l7 7-7 7"/></svg>
                        เลือก
                    </span>
                </div>
            </div>`;
    }).join('');
}

// --- Queue tab: selector → content ---
function showQueueSelector() {
    document.getElementById('queueProductSelector').style.display = 'block';
    document.getElementById('queueContentArea').style.display = 'none';
    renderSelectorGrid('queueSelectorGrid', 'selectProductForQueue');
}

async function selectProductForQueue(productId) {
    document.getElementById('queueProductSelector').style.display = 'none';
    document.getElementById('queueContentArea').style.display = 'block';

    // Set dropdown and load data
    populateQueueProductSelect();
    const select = document.getElementById('queueProductSelect');
    if (select) select.value = productId;
    adminQueueProductId = productId;

    const localQueues = getQueuesByProduct(adminQueueProductId);
    if (localQueues.length === 0 && adminQueueProductId) {
        await fetchQueuesFromSheet();
    } else {
        renderAdminQueueTable();
    }
}

// --- Notify tab: selector → content ---
function showNotifySelector() {
    document.getElementById('notifyProductSelector').style.display = 'block';
    document.getElementById('notifyContentArea').style.display = 'none';
    notifyBroadcastState.selectedProductId = '';
    notifyBroadcastState.requestSeq += 1;
    notifyBroadcastState.loading = false;
    notifyBroadcastState.status = null;
    notifyBroadcastState.notice = null;
    notifyBroadcastState.runResult = null;
    notifyBroadcastState.unknownAction = false;
    unlockNotifyCampaignMessage();
    renderSelectorGrid('notifySelectorGrid', 'selectProductForNotify');
}

function selectProductForNotify(productId) {
    document.getElementById('notifyProductSelector').style.display = 'none';
    document.getElementById('notifyContentArea').style.display = 'block';

    // Set dropdown and update count
    populateNotifyProductSelect();
    const select = document.getElementById('notifyProductSelect');
    if (select) select.value = productId;
    notifyBroadcastState.selectedProductId = productId || '';
    notifyBroadcastState.notice = null;
    notifyBroadcastState.runResult = null;
    updateNotifyCount();
}

function updateStats() {
    const products = getProducts();
    const regs = getRegistrations();
    document.getElementById('statProducts').textContent = products.length;
    document.getElementById('statRegistrations').textContent = regs.length;
}

// ============ Product Management ============
function renderAdminProducts() {
    const products = getProducts();
    const list = document.getElementById('adminProductsList');
    const regs = getRegistrations();
    if (products.length === 0) {
        list.innerHTML = '<div style="text-align:center;padding:48px;color:var(--gray-400);"><p>ยังไม่มีสินค้า กดปุ่มเพิ่มสินค้าด้านบน</p></div>';
        return;
    }
    list.innerHTML = products.map(p => {
        const count = regs.filter(r => r.productId === p.id).length;
        const statusBadge = p.status === 'open'
            ? '<span class="product-card-status status-open" style="margin:0;"><span class="status-dot"></span> เปิดรับ</span>'
            : '<span class="product-card-status status-closed" style="margin:0;"><span class="status-dot"></span> ปิดรับ</span>';
        const imgInfo = p.image ? `<span style="font-size:0.78rem;color:var(--gray-400);"> | รูป: ${escapeHtml(p.image).substring(0, 30)}...</span>` : '';
        return `
            <div class="admin-list-item">
                <div class="item-info">
                    <h4>${escapeHtml(p.name)} ${statusBadge}</h4>
                    <p>โดย ${escapeHtml(p.artist)} &middot; ${count} คนฝากแทค${imgInfo}</p>
                </div>
                <div class="item-actions">
                    <button class="btn-icon" onclick="editProduct('${p.id}')">แก้ไข</button>
                    <button class="btn-icon danger" onclick="deleteProduct('${p.id}')">ลบ</button>
                </div>
            </div>`;
    }).join('');
}

function showAddProduct() {
    document.getElementById('addProductForm').style.display = 'block';
    document.getElementById('productFormTitle').textContent = 'เพิ่มสินค้าใหม่';
    document.getElementById('editProductId').value = '';
    document.getElementById('productName').value = '';
    document.getElementById('productArtist').value = '';
    document.getElementById('productImage').value = '';
    document.getElementById('productStatusToggle').checked = true;
    document.getElementById('toggleLabel').textContent = 'เปิดรับ';
    resetImagePreview();
    document.getElementById('productName').focus();
}

function hideAddProduct() { document.getElementById('addProductForm').style.display = 'none'; }

function editProduct(id) {
    const p = getProducts().find(p => p.id === id);
    if (!p) return;
    document.getElementById('addProductForm').style.display = 'block';
    document.getElementById('productFormTitle').textContent = 'แก้ไขสินค้า';
    document.getElementById('editProductId').value = id;
    document.getElementById('productName').value = p.name;
    document.getElementById('productArtist').value = p.artist;
    document.getElementById('productImage').value = p.image || '';
    document.getElementById('productStatusToggle').checked = p.status === 'open';
    document.getElementById('toggleLabel').textContent = p.status === 'open' ? 'เปิดรับ' : 'ปิดรับ';
    // แสดง preview รูปถ้ามี
    if (p.image) {
        document.getElementById('imagePreviewImg').src = p.image;
        document.getElementById('imagePreviewImg').style.display = 'block';
        document.getElementById('imagePlaceholder').style.display = 'none';
    } else {
        resetImagePreview();
    }
    document.getElementById('productName').focus();
}

// ===== Image Upload =====
function handleImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
        showToast('ไฟล์รูปใหญ่เกิน 2MB', 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = function (e) {
        document.getElementById('productImage').value = e.target.result;
        document.getElementById('imagePreviewImg').src = e.target.result;
        document.getElementById('imagePreviewImg').style.display = 'block';
        document.getElementById('imagePlaceholder').style.display = 'none';
    };
    reader.readAsDataURL(file);
}

function resetImagePreview() {
    document.getElementById('imagePreviewImg').src = '';
    document.getElementById('imagePreviewImg').style.display = 'none';
    document.getElementById('imagePlaceholder').style.display = 'flex';
    document.getElementById('imageFileInput').value = '';
}

function saveProduct() {
    const name = document.getElementById('productName').value.trim();
    const artist = document.getElementById('productArtist').value.trim();
    const image = document.getElementById('productImage').value.trim();
    const status = document.getElementById('productStatusToggle').checked ? 'open' : 'closed';
    const editId = document.getElementById('editProductId').value;
    if (!name || !artist) { showToast('กรุณากรอกชื่อสินค้าและชื่ออาร์ติสท์', 'error'); return; }

    const products = getProducts();
    if (editId) {
        const p = products.find(p => p.id === editId);
        if (p) { p.name = name; p.artist = artist; p.image = image; p.status = status; }
    } else {
        products.push({ id: generateId(), name, artist, image, status, createdAt: new Date().toISOString() });
    }
    localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
    hideAddProduct();
    renderAdminProducts();
    updateStats();
    showToast(editId ? 'แก้ไขสินค้าสำเร็จ' : 'เพิ่มสินค้าสำเร็จ', 'success');
}

function deleteProduct(id) {
    if (!confirm('ต้องการลบสินค้านี้?')) return;
    const products = getProducts().filter(p => p.id !== id);
    localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
    renderAdminProducts();
    updateStats();
    showToast('ลบสินค้าสำเร็จ', 'info');
}

// ============ Registrations ============
function renderRegistrations() {
    const search = (document.getElementById('searchReg')?.value || '').toLowerCase();
    const filterProduct = document.getElementById('filterRegProduct')?.value || '';
    let regs = getRegistrations();
    const products = getProducts();

    // Populate product filter dropdown
    const filterSelect = document.getElementById('filterRegProduct');
    if (filterSelect && filterSelect.options.length <= 1) {
        products.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name;
            filterSelect.appendChild(opt);
        });
    }

    // Filter by product
    if (filterProduct) regs = regs.filter(r => r.productId === filterProduct);
    // Filter by search text
    if (search) regs = regs.filter(r => r.name.toLowerCase().includes(search) || r.email.toLowerCase().includes(search));
    regs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const tbody = document.getElementById('regTableBody');

    if (regs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:48px;color:var(--gray-400);">${search || filterProduct ? 'ไม่พบผลลัพธ์' : 'ยังไม่มีรายการฝากแทค'}</td></tr>`;
        return;
    }
    tbody.innerHTML = regs.map(r => {
        const product = products.find(p => p.id === r.productId);
        const pName = product ? product.name : '(ลบแล้ว)';
        const date = formatThaiDate(r.createdAt);
        const action = `<button class="btn-icon danger" onclick="adminDeleteReg('${r.id}')">ลบ</button>`;
        return `<tr><td><strong>${escapeHtml(r.name)}</strong></td><td>${escapeHtml(r.email)}</td><td>${escapeHtml(pName)}</td><td>${date}</td><td>${action}</td></tr>`;
    }).join('');
}

function adminDeleteReg(id) {
    if (!confirm('ต้องการลบรายการฝากแทคนี้?')) return;
    const reg = getRegistrations().find(r => r.id === id);
    if (!reg) return;
    const productName = getCanonicalRegistrationProductName(reg.productId);
    if (!productName) { showToast('ระบบไม่รู้จักสินค้าของรายการนี้', 'error'); return; }

    postToRegistrationBackend({ action: 'deleteReg', email: reg.email, productName: productName })
        .then(res => {
            if (!res || res.success !== true) throw new Error((res && res.error) || 'ลบไม่สำเร็จ');
            return fetchRegistrations().then(() => {
                showToast('ลบรายการสำเร็จ (พร้อมส่งอีเมลแจ้งยกเลิก)', 'info');
            });
        })
        .catch(err => {
            console.error('Delete on Sheets failed:', err);
            showToast(err.message || 'ลบใน Google Sheets ไม่สำเร็จ กรุณาตรวจสอบ', 'error');
        });
}

// ============ Email Notifications (Per-Product Batch Broadcast) ============
const BROADCAST_RESERVE_FALLBACK = 10;
const BROADCAST_TIME_RISK_THRESHOLD = 20;
const THAI_MONTH_NAMES = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];

const notifyDraft = { subject: '', body: '', openDate: '' };
const notifyBroadcastState = {
    selectedProductId: '',
    requestSeq: 0,
    loading: false,
    inFlight: false,
    inFlightProductId: '',
    inFlightProductName: '',
    messageLocked: false,
    unknownAction: false,
    status: null,
    notice: null,
    runResult: null
};

function populateNotifyProductSelect() {
    const select = document.getElementById('notifyProductSelect');
    if (!select) return;
    const products = getProducts();
    select.innerHTML = products.map(p =>
        `<option value="${p.id}">${escapeHtml(p.name)}</option>`
    ).join('');
    if (products.length === 0) {
        select.innerHTML = '<option value="">ยังไม่มีสินค้า</option>';
    }
}

function formatThaiOpenDate(isoDateStr) {
    const match = String(isoDateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return '';
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    const dt = new Date(year, monthIndex, day);
    if (isNaN(dt.getTime()) || dt.getFullYear() !== year || dt.getMonth() !== monthIndex || dt.getDate() !== day) {
        return '';
    }
    return `${dt.getDate()} ${THAI_MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear() + 543}`;
}

function replaceNotifyPlaceholders(text, values) {
    return String(text || '')
        .replace(/{name}/g, () => values.name)
        .replace(/{product}/g, () => values.product)
        .replace(/{date}/g, () => values.date);
}

function syncNotifyDraftFromInputs() {
    if (notifyBroadcastState.messageLocked) return;
    const subjectEl = document.getElementById('emailSubject');
    const bodyEl = document.getElementById('emailBody');
    const dateEl = document.getElementById('notifyOpenDate');
    if (subjectEl) notifyDraft.subject = subjectEl.value;
    if (bodyEl) notifyDraft.body = bodyEl.value;
    if (dateEl) notifyDraft.openDate = dateEl.value;
    refreshNotifyPreviewIfOpen();
}

function lockNotifyCampaignMessage(subject, body) {
    const subjectEl = document.getElementById('emailSubject');
    const bodyEl = document.getElementById('emailBody');
    const dateEl = document.getElementById('notifyOpenDate');
    if (!notifyBroadcastState.messageLocked) {
        if (subjectEl) notifyDraft.subject = subjectEl.value;
        if (bodyEl) notifyDraft.body = bodyEl.value;
        if (dateEl) notifyDraft.openDate = dateEl.value;
        notifyBroadcastState.messageLocked = true;
    }
    if (subjectEl) {
        subjectEl.value = subject || '';
        subjectEl.readOnly = true;
    }
    if (bodyEl) {
        bodyEl.value = body || '';
        bodyEl.readOnly = true;
    }
}

function unlockNotifyCampaignMessage() {
    const subjectEl = document.getElementById('emailSubject');
    const bodyEl = document.getElementById('emailBody');
    const dateEl = document.getElementById('notifyOpenDate');
    if (notifyBroadcastState.messageLocked) {
        if (subjectEl) subjectEl.value = notifyDraft.subject;
        if (bodyEl) bodyEl.value = notifyDraft.body;
        if (dateEl) dateEl.value = notifyDraft.openDate;
        notifyBroadcastState.messageLocked = false;
    }
    if (subjectEl) subjectEl.readOnly = false;
    if (bodyEl) bodyEl.readOnly = false;
}

function selectTemplate(index) {
    if (notifyBroadcastState.messageLocked || notifyBroadcastState.inFlight) return;
    const tpl = EMAIL_TEMPLATES[index];
    if (!tpl) return;
    document.getElementById('emailSubject').value = tpl.subject;
    document.getElementById('emailBody').value = tpl.body;
    document.querySelectorAll('.template-tab').forEach((t, i) => {
        t.classList.toggle('active', i === index);
    });
    syncNotifyDraftFromInputs();
}

function refreshNotifyPreviewIfOpen() {
    const prev = document.getElementById('emailPreview');
    if (!prev || prev.style.display === 'none') return;
    const select = document.getElementById('notifyProductSelect');
    const selectedProduct = select?.options[select.selectedIndex]?.text || 'สินค้าตัวอย่าง';
    const dateText = formatThaiOpenDate(document.getElementById('notifyOpenDate')?.value) || '(ยังไม่ได้เลือกวันที่)';
    const values = { name: 'ชื่อลูกค้าตัวอย่าง', product: selectedProduct, date: dateText };
    const subject = replaceNotifyPlaceholders(document.getElementById('emailSubject')?.value, values);
    const body = replaceNotifyPlaceholders(document.getElementById('emailBody')?.value, values);
    prev.textContent = `หัวเรื่อง: ${subject}\n\n${body}`;
}

function togglePreview() {
    const prev = document.getElementById('emailPreview');
    if (!prev) return;
    if (prev.style.display === 'none') {
        prev.style.display = 'block';
        refreshNotifyPreviewIfOpen();
    } else {
        prev.style.display = 'none';
    }
}

function isNotifyProductSelected() {
    const contentArea = document.getElementById('notifyContentArea');
    const select = document.getElementById('notifyProductSelect');
    return Boolean(
        sessionStorage.getItem('mofych_admin_key') &&
        contentArea &&
        contentArea.style.display !== 'none' &&
        select &&
        select.value
    );
}

function getSelectedCanonicalProductName() {
    const select = document.getElementById('notifyProductSelect');
    if (!select || !select.value) return '';
    const selectedLabel = select.options[select.selectedIndex]?.text || '';
    return getCanonicalRegistrationProductName(select.value) || selectedLabel;
}

function ensureStatusMatchesSelectedProduct() {
    const status = notifyBroadcastState.status;
    const expectedProductName = getSelectedCanonicalProductName();
    if (!status || !expectedProductName || status.productName !== expectedProductName) {
        notifyBroadcastState.notice = {
            text: 'ข้อมูลสถานะไม่ตรงกับสินค้าที่เลือก กำลังโหลดสถานะใหม่',
            tone: 'warning'
        };
        loadNotifyBroadcastStatus({ preserveFeedback: true });
        return false;
    }
    return true;
}

function getNotifyBatchProjection(status) {
    const quotaLeft = Math.max(0, Number(status.quotaLeft) || 0);
    const reserve = typeof status.reserve === 'number' ? status.reserve : BROADCAST_RESERVE_FALLBACK;
    const sendable = typeof status.sendable === 'number'
        ? Math.max(0, status.sendable)
        : Math.max(0, quotaLeft - reserve);
    const campaign = status.lastCampaign;
    const isActive = Boolean(campaign && campaign.state === 'active');
    const targetCount = isActive
        ? Math.max(0, Number(campaign.remaining) || 0)
        : Math.max(0, Number(status.total) || 0);
    const batchCount = Math.max(0, Math.min(targetCount, sendable));
    const remainAfter = Math.max(0, targetCount - batchCount);
    const mayHitTimeLimit = batchCount >= BROADCAST_TIME_RISK_THRESHOLD;
    const sendPart = mayHitTimeLimit ? `สูงสุด ${batchCount} คน` : `${batchCount} คน`;
    const remainPart = mayHitTimeLimit && remainAfter > 0
        ? `อย่างน้อย ${remainAfter} คน`
        : `${remainAfter} คน`;
    return {
        quotaLeft,
        reserve,
        sendable,
        isActive,
        targetCount,
        batchCount,
        remainAfter,
        quotaLine: `โควตาเหลือ ${quotaLeft} คน (กันไว้ ${reserve} คนสำหรับเมลฝากแทคและยกเลิก)`,
        batchLine: `รอบนี้ส่งได้ ${sendPart} · จะเหลืออีก ${remainPart}`
    };
}

function translateBroadcastError(errorCode) {
    const code = String(errorCode || '').trim();
    const map = {
        'Unknown action': 'ต้องอัปเดต Apps Script ก่อนส่งเมล',
        'BUSY': 'ระบบกำลังส่งเมลชุดอื่นอยู่ กรุณารอสักครู่แล้วกดเช็กสถานะ',
        'STATE_CHANGED': 'สถานะรอบส่งเมลมีการเปลี่ยนแปลงแล้ว กรุณาตรวจสอบสถานะล่าสุด',
        'ACTIVE_EXISTS': 'มีรอบส่งเมลที่ยังไม่จบอยู่แล้ว กรุณาส่งต่อหรือจบรอบเดิมก่อน',
        'NOT_FOUND': 'ไม่พบข้อมูลรอบส่งเมลหรือรายชื่อที่เลือก กรุณาเช็กสถานะล่าสุด',
        'NOT_ACTIVE': 'รอบส่งเมลนี้จบหรือถูกปิดไปแล้ว กรุณาเช็กสถานะล่าสุด',
        'NO_RECIPIENTS': 'ไม่มีรายชื่อผู้รับสำหรับสินค้านี้ใน Google Sheets',
        'NO_QUOTA': 'โควตาส่งเมลไม่เพียงพอ กรุณารอโควตากลับมา หลังเริ่มใช้ครบ 24 ชั่วโมง',
        'INVALID_MESSAGE': 'หัวเรื่องหรือเนื้อหาไม่ถูกต้อง (ห้ามว่าง หัวเรื่องห้ามขึ้นบรรทัดใหม่/เกิน 250 ตัวอักษร และต้องไม่มี {date} ค้างอยู่)',
        'INVALID_DECISION': 'คำสั่งจัดการรายชื่อไม่ถูกต้อง กรุณาเลือกใหม่อีกครั้ง',
        'UNKNOWN_PRODUCT': 'ระบบไม่รู้จักสินค้านี้ กรุณาเลือกสินค้าใหม่อีกครั้ง',
        'REFRESH_REQUIRED': 'คำสั่งส่งแบบเดิมถูกปิดแล้ว กรุณาเช็กสถานะและส่งผ่านระบบใหม่'
    };
    return map[code] || (code ? `ไม่สามารถดำเนินการได้ (${code}) กรุณาเช็กสถานะล่าสุด` : 'ไม่สามารถดำเนินการได้ กรุณาเช็กสถานะล่าสุด');
}

function buildRunResultFeedback(run, status) {
    const sentThisRun = Math.max(0, Number(run && run.sent) || 0);
    const needsCheckThisRun = Math.max(0, Number(run && run.needsCheck) || 0);
    const stopReason = String((run && run.stopReason) || '');
    const reasonTextMap = {
        complete: 'ส่งเมลรอบนี้ครบทุกคนแล้ว',
        needsCheck: 'ส่งรายชื่อที่ส่งได้หมดแล้ว แต่ยังมีรายชื่อที่ต้องเช็ก',
        quota: 'หยุดชั่วคราวเนื่องจากโควตาเมลถึงขีดจำกัด กรุณารอโควตากลับมา หลังเริ่มใช้ครบ 24 ชั่วโมงแล้วกด "ส่งต่อ"',
        time: 'หยุดชั่วคราวเนื่องจากใกล้ครบเวลาทำงานของเซิร์ฟเวอร์ กด "ส่งต่อ" เพื่อส่งชุดถัดไป',
        errors: 'หยุดชั่วคราวเนื่องจากพบข้อผิดพลาดระหว่างส่งหรือบันทึก กรุณาตรวจสอบรายการที่ต้องเช็กก่อนกด "ส่งต่อ"'
    };
    const reasonText = reasonTextMap[stopReason] || 'ดำเนินการส่งชุดนี้เสร็จสิ้น';
    let detailText = '';
    if (status && status.lastCampaign) {
        const remaining = Math.max(0, Number(status.lastCampaign.remaining) || 0);
        const totalNeedsCheck = Array.isArray(status.lastCampaign.needsCheck)
            ? status.lastCampaign.needsCheck.length
            : needsCheckThisRun;
        detailText = `ส่งครั้งนี้ ${sentThisRun} คน · ยังไม่ส่ง ${remaining} คน · ต้องเช็ก ${totalNeedsCheck} คน`;
    } else {
        detailText = `ส่งครั้งนี้ ${sentThisRun} คน · ต้องเช็กครั้งนี้ ${needsCheckThisRun} คน`;
    }
    const tone = stopReason === 'complete' ? 'success' : (stopReason === 'errors' ? 'error' : 'partial');
    return { text: `${reasonText} (${detailText})`, tone };
}

function renderNotifyNeedsCheckList(campaignId, needsCheck, controlsLocked) {
    const box = document.getElementById('notifyNeedsCheckBox');
    const listEl = document.getElementById('notifyNeedsCheckList');
    if (!box || !listEl) return;
    listEl.textContent = '';

    if (!Array.isArray(needsCheck) || needsCheck.length === 0) {
        box.hidden = true;
        return;
    }

    box.hidden = false;
    needsCheck.forEach(item => {
        const row = document.createElement('div');
        row.className = 'notify-check-item';

        const person = document.createElement('div');
        person.className = 'notify-check-person';

        const nameEl = document.createElement('div');
        nameEl.className = 'notify-check-name';
        nameEl.textContent = item.name ? String(item.name) : '(ไม่ระบุชื่อ)';

        const emailEl = document.createElement('div');
        emailEl.className = 'notify-check-email';
        emailEl.textContent = item.email ? String(item.email) : '';

        person.appendChild(nameEl);
        person.appendChild(emailEl);

        const actions = document.createElement('div');
        actions.className = 'notify-check-actions';

        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn btn-outline btn-sm';
        skipBtn.textContent = 'ไม่ต้องส่งซ้ำ';
        skipBtn.disabled = controlsLocked;
        skipBtn.addEventListener('click', () => resolveNotifyRecipient(campaignId, item.key, 'skip', item));

        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn btn-outline btn-sm';
        retryBtn.textContent = 'ส่งใหม่';
        retryBtn.disabled = controlsLocked;
        retryBtn.addEventListener('click', () => resolveNotifyRecipient(campaignId, item.key, 'retry', item));

        actions.appendChild(skipBtn);
        actions.appendChild(retryBtn);

        row.appendChild(person);
        row.appendChild(actions);
        listEl.appendChild(row);
    });
}

function renderNotifyState() {
    const countEl = document.getElementById('notifyCount');
    const quotaEl = document.getElementById('notifyQuotaInfo');
    const batchEl = document.getElementById('notifyBatchInfo');
    const summaryEl = document.getElementById('notifyLastCampaignSummary');
    const activePanel = document.getElementById('notifyActivePanel');
    const activeStats = document.getElementById('notifyActiveStats');
    const noticeEl = document.getElementById('notifyStatusNotice');
    const runResultEl = document.getElementById('notifyRunResult');
    const statusActionsEl = document.getElementById('notifyStatusActions');
    const checkStatusBtn = document.getElementById('notifyCheckStatusBtn');
    const closeBtn = document.getElementById('closeCampaignBtn');
    const sendBtn = document.getElementById('sendNotifyBtn');
    const selectEl = document.getElementById('notifyProductSelect');
    const dateEl = document.getElementById('notifyOpenDate');
    const subjectEl = document.getElementById('emailSubject');
    const bodyEl = document.getElementById('emailBody');
    const previewBtn = document.getElementById('notifyPreviewBtn');
    const templateBtns = document.querySelectorAll('.template-tab');

    const status = notifyBroadcastState.status;
    const isBusy = notifyBroadcastState.inFlight;
    const isLoading = notifyBroadcastState.loading;
    const isRunning = Boolean(status && status.running);
    const campaign = status && status.lastCampaign ? status.lastCampaign : null;
    const isActive = Boolean(campaign && campaign.state === 'active');

    if (countEl) {
        if (status) countEl.textContent = String(status.total);
        else if (isLoading) countEl.textContent = '...';
        else countEl.textContent = isNotifyProductSelected() ? '-' : '0';
    }

    if (isActive) {
        lockNotifyCampaignMessage(campaign.subject, campaign.body);
    } else {
        unlockNotifyCampaignMessage();
    }

    if (selectEl) selectEl.disabled = isBusy;
    if (previewBtn) previewBtn.disabled = isBusy;
    if (subjectEl) subjectEl.disabled = isBusy;
    if (bodyEl) bodyEl.disabled = isBusy;
    if (dateEl) dateEl.disabled = isBusy || isActive;
    templateBtns.forEach(btn => { btn.disabled = isBusy || isActive; });

    let canSend = false;
    let effectiveNotice = notifyBroadcastState.notice;
    const proj = status ? getNotifyBatchProjection(status) : null;

    if (proj) {
        if (proj.sendable <= 0 && !effectiveNotice) {
            effectiveNotice = {
                text: 'ส่งรอบนี้ได้ 0 คน กรุณารอโควตากลับมา หลังเริ่มใช้ครบ 24 ชั่วโมง',
                tone: 'warning'
            };
        }
        canSend = Boolean(!isBusy && !isLoading && !notifyBroadcastState.unknownAction && !isRunning && proj.sendable > 0 && proj.targetCount > 0);
    }

    if (quotaEl && batchEl) {
        if (isLoading && !status) {
            quotaEl.textContent = 'กำลังเช็กโควตาและสถานะจากเซิร์ฟเวอร์...';
            quotaEl.hidden = false;
            batchEl.hidden = true;
        } else if (proj) {
            quotaEl.textContent = proj.quotaLine;
            quotaEl.hidden = false;
            batchEl.textContent = proj.batchLine;
            batchEl.hidden = false;
        } else {
            quotaEl.hidden = true;
            batchEl.hidden = true;
        }
    }

    if (summaryEl) {
        if (campaign && (campaign.state === 'done' || campaign.state === 'closed')) {
            const dateLabel = campaign.createdAt ? formatThaiDate(campaign.createdAt) : '-';
            const stateLabel = campaign.state === 'done' ? 'ส่งครบแล้ว' : 'จบรอบแล้ว';
            const skippedPart = campaign.skipped > 0 ? ` · ข้าม ${campaign.skipped} คน` : '';
            summaryEl.textContent = `รอบล่าสุด (${dateLabel}) · ${campaign.subject} · ส่งแล้ว ${campaign.sent} คน${skippedPart} · สถานะ: ${stateLabel}`;
            summaryEl.hidden = false;
        } else {
            summaryEl.hidden = true;
            summaryEl.textContent = '';
        }
    }

    if (activePanel && activeStats) {
        if (isActive && campaign) {
            const needsCheckList = Array.isArray(campaign.needsCheck) ? campaign.needsCheck : [];
            const skippedPart = campaign.skipped > 0 ? ` · ข้าม ${campaign.skipped} คน` : '';
            activeStats.textContent = `ส่งแล้ว ${campaign.sent} คน · ยังไม่ส่ง ${campaign.remaining} คน · ต้องเช็ก ${needsCheckList.length} คน${skippedPart}`;
            activePanel.hidden = false;
            renderNotifyNeedsCheckList(campaign.id, isRunning ? [] : needsCheckList, isBusy || isLoading || isRunning);
        } else {
            activePanel.hidden = true;
            activeStats.textContent = '';
            renderNotifyNeedsCheckList('', [], true);
        }
    }

    if (isRunning) {
        effectiveNotice = {
            text: 'ระบบกำลังส่งอยู่ รอสักครู่แล้วกดเช็กสถานะ',
            tone: 'info'
        };
    }

    if (noticeEl) {
        if (effectiveNotice && effectiveNotice.text) {
            noticeEl.textContent = effectiveNotice.text;
            noticeEl.className = `notify-alert is-${effectiveNotice.tone || 'info'}`;
            noticeEl.hidden = false;
        } else {
            noticeEl.hidden = true;
            noticeEl.textContent = '';
        }
    }

    if (runResultEl) {
        const runRes = notifyBroadcastState.runResult;
        if (runRes && runRes.text) {
            runResultEl.textContent = runRes.text;
            runResultEl.className = runRes.tone === 'success'
                ? 'notify-run-result'
                : `notify-run-result is-${runRes.tone}`;
            runResultEl.hidden = false;
        } else {
            runResultEl.hidden = true;
            runResultEl.textContent = '';
        }
    }

    const showCheckBtn = Boolean(
        isRunning ||
        (proj && proj.sendable <= 0) ||
        (notifyBroadcastState.notice && notifyBroadcastState.notice.tone === 'error' && !notifyBroadcastState.unknownAction) ||
        (!status && !isLoading && !notifyBroadcastState.unknownAction)
    );
    const showCloseBtn = Boolean(isActive);

    if (checkStatusBtn) {
        checkStatusBtn.hidden = !showCheckBtn;
        checkStatusBtn.disabled = isBusy || isLoading;
    }
    if (closeBtn) {
        closeBtn.hidden = !showCloseBtn;
        closeBtn.disabled = isBusy || isLoading || isRunning || notifyBroadcastState.unknownAction;
        if (!isBusy) closeBtn.textContent = 'จบรอบนี้';
    }
    if (statusActionsEl) {
        statusActionsEl.hidden = !(showCheckBtn || showCloseBtn);
    }

    if (sendBtn) {
        sendBtn.disabled = !canSend;
        if (!isBusy) {
            sendBtn.textContent = isActive ? 'ส่งต่อ' : 'ส่ง Email แจ้งเตือน';
        }
    }

    refreshNotifyPreviewIfOpen();
}

function loadNotifyBroadcastStatus(options) {
    const opts = options || {};
    if (!isNotifyProductSelected()) {
        const countEl = document.getElementById('notifyCount');
        if (countEl) countEl.textContent = '0';
        const sendBtn = document.getElementById('sendNotifyBtn');
        if (sendBtn) sendBtn.disabled = true;
        return Promise.resolve(null);
    }

    const select = document.getElementById('notifyProductSelect');
    const productId = select.value;
    const selectedLabel = select.options[select.selectedIndex]?.text || '';
    const canonicalProductName = getCanonicalRegistrationProductName(productId) || selectedLabel;
    const reqSeq = ++notifyBroadcastState.requestSeq;

    notifyBroadcastState.selectedProductId = productId;
    notifyBroadcastState.loading = true;
    notifyBroadcastState.status = null;
    notifyBroadcastState.unknownAction = false;
    if (!opts.preserveFeedback) {
        notifyBroadcastState.notice = null;
        notifyBroadcastState.runResult = null;
    }
    renderNotifyState();

    return postToRegistrationBackend({ action: 'broadcastStatus', productName: canonicalProductName })
        .then(res => {
            if (reqSeq !== notifyBroadcastState.requestSeq || notifyBroadcastState.selectedProductId !== productId || !isNotifyProductSelected()) {
                return null;
            }
            notifyBroadcastState.loading = false;
            if (!res || res.success !== true) {
                const errCode = res && res.error;
                if (String(errCode || '').trim() === 'Unknown action') {
                    notifyBroadcastState.unknownAction = true;
                    notifyBroadcastState.notice = { text: 'ต้องอัปเดต Apps Script ก่อนส่งเมล', tone: 'error' };
                } else {
                    notifyBroadcastState.notice = { text: translateBroadcastError(errCode), tone: 'error' };
                }
                notifyBroadcastState.status = null;
                renderNotifyState();
                return null;
            }
            notifyBroadcastState.status = res.status;
            if (opts.afterDisconnect) {
                if (res.status && res.status.running) {
                    notifyBroadcastState.notice = null;
                } else {
                    notifyBroadcastState.notice = {
                        text: 'เช็กสถานะแล้ว ดูจำนวนล่าสุดก่อนทำต่อ',
                        tone: 'info'
                    };
                }
            } else if (!opts.preserveFeedback) {
                notifyBroadcastState.notice = null;
            }
            renderNotifyState();
            return res.status;
        })
        .catch(error => {
            if (!sessionStorage.getItem('mofych_admin_key')) return null;
            if (reqSeq !== notifyBroadcastState.requestSeq || notifyBroadcastState.selectedProductId !== productId || !isNotifyProductSelected()) {
                return null;
            }
            console.error('Status check failed:', error);
            notifyBroadcastState.loading = false;
            notifyBroadcastState.status = null;
            notifyBroadcastState.notice = {
                text: 'ไม่สามารถเช็กสถานะจากเซิร์ฟเวอร์ได้ กรุณากด "เช็กสถานะ"',
                tone: 'error'
            };
            renderNotifyState();
            return null;
        });
}

function updateNotifyCount() {
    if (!isNotifyProductSelected()) {
        const countEl = document.getElementById('notifyCount');
        if (countEl) countEl.textContent = '0';
        const sendBtn = document.getElementById('sendNotifyBtn');
        if (sendBtn) sendBtn.disabled = true;
        return;
    }
    const select = document.getElementById('notifyProductSelect');
    if (notifyBroadcastState.inFlight) {
        notifyBroadcastState.selectedProductId = select.value;
        notifyBroadcastState.status = null;
        notifyBroadcastState.runResult = null;
        notifyBroadcastState.notice = {
            text: 'กำลังทำคำสั่งก่อนหน้า รอสักครู่',
            tone: 'info'
        };
        renderNotifyState();
        return;
    }
    const switchedProduct = notifyBroadcastState.selectedProductId !== select.value;
    loadNotifyBroadcastStatus({ preserveFeedback: !switchedProduct && Boolean(notifyBroadcastState.runResult) });
}

function checkNotifyStatus() {
    if (notifyBroadcastState.inFlight || notifyBroadcastState.loading) return;
    loadNotifyBroadcastStatus({ preserveFeedback: false });
}

function getMutationOriginContext() {
    const select = document.getElementById('notifyProductSelect');
    const productId = (select && select.value) || notifyBroadcastState.selectedProductId || '';
    const selectedLabel = select && select.selectedIndex >= 0
        ? (select.options[select.selectedIndex]?.text || '')
        : '';
    const productName = selectedLabel || getCanonicalRegistrationProductName(productId) || 'สินค้าที่เลือก';
    return { productId, productName };
}

function handleBroadcastMutationSuccess(res, fallbackToast, origin) {
    const isSameOpenProduct = isNotifyProductSelected() && notifyBroadcastState.selectedProductId === origin.productId;
    const runFeedback = res.run ? buildRunResultFeedback(res.run, res.status) : null;
    const toastMessage = runFeedback ? runFeedback.text : fallbackToast;
    const toastType = runFeedback
        ? (runFeedback.tone === 'success' ? 'success' : (runFeedback.tone === 'error' ? 'error' : 'info'))
        : 'success';

    if (!isSameOpenProduct) {
        if (toastMessage) showToast(`${origin.productName}: ${toastMessage}`, toastType);
        if (isNotifyProductSelected()) {
            notifyBroadcastState.notice = null;
            return loadNotifyBroadcastStatus({ preserveFeedback: false });
        }
        return Promise.resolve(null);
    }

    if (runFeedback) notifyBroadcastState.runResult = runFeedback;
    notifyBroadcastState.notice = null;
    if (res.status) {
        notifyBroadcastState.status = res.status;
        renderNotifyState();
        if (toastMessage) showToast(toastMessage, toastType);
        return Promise.resolve(res.status);
    }
    // หลังส่งเสร็จ status อาจเป็น null ให้แสดงผลจาก run แล้วเช็กสถานะหนึ่งครั้ง
    notifyBroadcastState.status = null;
    renderNotifyState();
    if (toastMessage) showToast(toastMessage, runFeedback && runFeedback.tone === 'error' ? 'error' : 'info');
    return loadNotifyBroadcastStatus({ preserveFeedback: true });
}

function handleBroadcastMutationFailure(res, origin) {
    const errCode = res && res.error;
    const isUnknownAction = String(errCode || '').trim() === 'Unknown action';
    const msg = isUnknownAction ? 'ต้องอัปเดต Apps Script ก่อนส่งเมล' : translateBroadcastError(errCode);
    const isSameOpenProduct = isNotifyProductSelected() && notifyBroadcastState.selectedProductId === origin.productId;

    if (!isSameOpenProduct) {
        showToast(`${origin.productName}: ${msg}`, 'error');
        if (isNotifyProductSelected()) {
            notifyBroadcastState.notice = null;
            return loadNotifyBroadcastStatus({ preserveFeedback: false });
        }
        return Promise.resolve(null);
    }

    if (isUnknownAction) {
        notifyBroadcastState.unknownAction = true;
        notifyBroadcastState.status = null;
        notifyBroadcastState.notice = { text: msg, tone: 'error' };
        renderNotifyState();
        showToast(msg, 'error');
        return Promise.resolve(null);
    }
    notifyBroadcastState.notice = { text: msg, tone: 'error' };
    showToast(msg, 'error');
    return loadNotifyBroadcastStatus({ preserveFeedback: true });
}

function handleBroadcastDisconnect(error, origin) {
    if (!sessionStorage.getItem('mofych_admin_key')) return Promise.resolve(null);
    console.error('Broadcast request error:', error);
    const isSameOpenProduct = isNotifyProductSelected() && notifyBroadcastState.selectedProductId === origin.productId;

    if (!isSameOpenProduct) {
        showToast(`ยังไม่รู้ผลของ "${origin.productName}" กรุณาเปิดสินค้านั้นเพื่อเช็กสถานะ`, 'error');
        if (isNotifyProductSelected()) {
            notifyBroadcastState.notice = null;
            return loadNotifyBroadcastStatus({ preserveFeedback: false });
        }
        return Promise.resolve(null);
    }

    // ห้ามยิงคำสั่งส่งซ้ำเอง และห้ามขึ้นว่า "กรุณาลองใหม่"
    notifyBroadcastState.runResult = null;
    notifyBroadcastState.notice = { text: 'ยังไม่รู้ผลการส่ง กำลังเช็กสถานะ', tone: 'warning' };
    showToast('ยังไม่รู้ผลการส่ง กำลังเช็กสถานะ', 'info');
    renderNotifyState();
    return loadNotifyBroadcastStatus({ afterDisconnect: true });
}

function beginBroadcastMutation(origin) {
    notifyBroadcastState.requestSeq += 1;
    notifyBroadcastState.inFlight = true;
    notifyBroadcastState.inFlightProductId = origin.productId;
    notifyBroadcastState.inFlightProductName = origin.productName;
    notifyBroadcastState.notice = null;
}

function endBroadcastMutation() {
    notifyBroadcastState.inFlight = false;
    notifyBroadcastState.inFlightProductId = '';
    notifyBroadcastState.inFlightProductName = '';
}

function submitBroadcastSend(payload, fallbackToast, origin) {
    const btn = document.getElementById('sendNotifyBtn');
    beginBroadcastMutation(origin);
    notifyBroadcastState.runResult = null;
    if (btn) btn.textContent = 'กำลังส่ง...';
    renderNotifyState();

    return postToRegistrationBackend(payload)
        .then(res => {
            endBroadcastMutation();
            if (!res || res.success !== true) return handleBroadcastMutationFailure(res, origin);
            return handleBroadcastMutationSuccess(res, fallbackToast, origin);
        })
        .catch(error => {
            endBroadcastMutation();
            return handleBroadcastDisconnect(error, origin);
        });
}

function sendNotification() {
    if (notifyBroadcastState.inFlight || notifyBroadcastState.loading || notifyBroadcastState.unknownAction) return;
    const select = document.getElementById('notifyProductSelect');
    if (!isNotifyProductSelected() || !select || !select.value) {
        showToast('กรุณาเลือกสินค้าที่จะแจ้งเตือน', 'error');
        return;
    }

    const status = notifyBroadcastState.status;
    if (!status || status.running) return;
    if (!ensureStatusMatchesSelectedProduct()) return;

    const proj = getNotifyBatchProjection(status);
    if (proj.sendable <= 0) {
        showToast('โควตาส่งรอบนี้เต็มแล้ว กรุณารอโควตากลับมา หลังเริ่มใช้ครบ 24 ชั่วโมง', 'error');
        return;
    }
    if (proj.targetCount <= 0) {
        showToast('ไม่มีรายชื่อที่ต้องส่งในรอบนี้', 'error');
        return;
    }

    const selectedProductId = select.value;
    const selectedProductName = select.options[select.selectedIndex].text;
    const canonicalProductName = getCanonicalRegistrationProductName(selectedProductId) || selectedProductName;
    const origin = { productId: selectedProductId, productName: selectedProductName };

    if (proj.isActive) {
        const campaign = status.lastCampaign;
        const confirmText =
            `ยืนยันส่งต่อรอบปัจจุบัน?\n` +
            `สินค้า: ${selectedProductName}\n` +
            `หัวเรื่อง: ${campaign.subject}\n` +
            `${proj.batchLine}`;
        if (!confirm(confirmText)) return;

        submitBroadcastSend({
            action: 'broadcastContinue',
            campaignId: campaign.id
        }, 'ส่งชุดนี้เสร็จสิ้น', origin);
        return;
    }

    const rawSubject = document.getElementById('emailSubject').value;
    const rawBody = document.getElementById('emailBody').value;
    const openDateVal = document.getElementById('notifyOpenDate')?.value || '';
    const formattedDate = formatThaiOpenDate(openDateVal);

    if ((rawSubject.includes('{date}') || rawBody.includes('{date}')) && !formattedDate) {
        showToast('กรุณาเลือกวันที่เปิดรอบก่อนส่ง', 'error');
        document.getElementById('notifyOpenDate')?.focus();
        return;
    }

    const resolvedSubject = rawSubject
        .replace(/{date}/g, () => formattedDate)
        .replace(/{product}/g, () => canonicalProductName);
    const resolvedBody = rawBody.replace(/{date}/g, () => formattedDate);

    if (!resolvedSubject.trim() || /[\r\n\u2028\u2029]/.test(resolvedSubject) || resolvedSubject.length > 250) {
        showToast('กรุณากรอกหัวเรื่อง Email ให้ถูกต้อง (ห้ามว่าง ห้ามขึ้นบรรทัดใหม่ และไม่เกิน 250 ตัวอักษร)', 'error');
        return;
    }
    if (!resolvedBody.trim() || resolvedBody.length > 10000) {
        showToast('กรุณากรอกเนื้อหา Email ให้ถูกต้อง (ห้ามว่าง และไม่เกิน 10,000 ตัวอักษร)', 'error');
        return;
    }

    const prevRoundNote = status.lastCampaign
        ? '\nหมายเหตุ: การเริ่มเมลใหม่จะส่งให้ทุกคนตั้งแต่ต้น รวมคนที่ได้รับฉบับก่อนด้วย'
        : '';
    const confirmText =
        `ยืนยันส่ง Email แจ้งเตือน?\n` +
        `สินค้า: ${selectedProductName}\n` +
        `หัวเรื่อง: ${resolvedSubject}\n` +
        `${proj.batchLine}${prevRoundNote}`;
    if (!confirm(confirmText)) return;

    submitBroadcastSend({
        action: 'broadcastStart',
        productName: canonicalProductName,
        emailSubject: resolvedSubject,
        emailBody: resolvedBody,
        lastCampaignId: status.lastCampaign ? status.lastCampaign.id : ''
    }, 'ส่งชุดแรกเสร็จสิ้น', origin);
}

function resolveNotifyRecipient(campaignId, recipientKey, decision, item) {
    if (notifyBroadcastState.inFlight || notifyBroadcastState.loading || notifyBroadcastState.unknownAction) return;
    const status = notifyBroadcastState.status;
    if (!status || status.running) return;
    if (!ensureStatusMatchesSelectedProduct()) return;

    if (decision === 'retry') {
        const label = (item && (item.name || item.email)) || 'รายชื่อนี้';
        if (!confirm(`ยืนยันให้ "${label}" กลับเข้าคิวส่งใหม่?\nหากส่งออกไปแล้วก่อนหน้านี้ คนนี้อาจได้รับเมลซ้ำ\n(ระบบจะยังไม่ส่งทันที จะส่งเมื่อกด "ส่งต่อ")`)) {
            return;
        }
    }

    const origin = getMutationOriginContext();
    beginBroadcastMutation(origin);
    renderNotifyState();

    postToRegistrationBackend({
        action: 'broadcastResolve',
        campaignId: campaignId,
        recipientKey: recipientKey,
        decision: decision
    })
        .then(res => {
            endBroadcastMutation();
            if (!res || res.success !== true) return handleBroadcastMutationFailure(res, origin);
            const msg = decision === 'retry'
                ? 'บันทึกให้ส่งใหม่แล้ว (ยังไม่ได้ส่งทันที จะส่งเมื่อกด "ส่งต่อ")'
                : 'บันทึกว่าไม่ต้องส่งซ้ำแล้ว';
            return handleBroadcastMutationSuccess(res, msg, origin);
        })
        .catch(error => {
            endBroadcastMutation();
            return handleBroadcastDisconnect(error, origin);
        });
}

function closeNotifyCampaign() {
    if (notifyBroadcastState.inFlight || notifyBroadcastState.loading || notifyBroadcastState.unknownAction) return;
    const status = notifyBroadcastState.status;
    if (!status || status.running || !status.lastCampaign || status.lastCampaign.state !== 'active') return;
    if (!ensureStatusMatchesSelectedProduct()) return;

    if (!confirm('ต้องการจบรอบนี้ใช่ไหม?\nคนที่เหลือจะไม่ได้รับเมลฉบับนี้ และถ้าเริ่มส่งเมลใหม่จะส่งทุกคนตั้งแต่ต้น รวมคนที่ได้รับฉบับนี้แล้ว')) {
        return;
    }

    const origin = getMutationOriginContext();
    const closeBtn = document.getElementById('closeCampaignBtn');
    beginBroadcastMutation(origin);
    if (closeBtn) closeBtn.textContent = 'กำลังจบรอบ...';
    renderNotifyState();

    postToRegistrationBackend({
        action: 'broadcastClose',
        campaignId: status.lastCampaign.id
    })
        .then(res => {
            endBroadcastMutation();
            if (!res || res.success !== true) return handleBroadcastMutationFailure(res, origin);
            notifyBroadcastState.runResult = null;
            return handleBroadcastMutationSuccess(res, 'จบรอบส่งเมลนี้แล้ว', origin);
        })
        .catch(error => {
            endBroadcastMutation();
            return handleBroadcastDisconnect(error, origin);
        });
}

// ============ Admin Queue Management ============
let adminQueueProductId = null;

function populateQueueProductSelect() {
    const select = document.getElementById('queueProductSelect');
    if (!select) return;
    const products = getProducts();
    select.innerHTML = products.map(p =>
        `<option value="${p.id}">${escapeHtml(p.name)}</option>`
    ).join('');
    if (products.length === 0) {
        select.innerHTML = '<option value="">ยังไม่มีสินค้า</option>';
    }
}

async function adminSelectQueueProduct() {
    const select = document.getElementById('queueProductSelect');
    adminQueueProductId = select?.value || null;

    // Ensure content area is showing (user might have used selector first)
    document.getElementById('queueProductSelector').style.display = 'none';
    document.getElementById('queueContentArea').style.display = 'block';

    // ถ้าไม่มีคิวใน localStorage สำหรับ product นี้ → ดึงจาก Google Sheets อัตโนมัติ
    const localQueues = getQueuesByProduct(adminQueueProductId);
    if (localQueues.length === 0 && adminQueueProductId) {
        await fetchQueuesFromSheet();
    } else {
        renderAdminQueueTable();
    }
}

function showAddQueueForm() {
    if (!adminQueueProductId) { showToast('กรุณาเลือกสินค้าก่อน', 'error'); return; }
    document.getElementById('addQueueForm').style.display = 'block';

    // Show/hide work type select based on product type
    const workTypeGroup = document.getElementById('newQueueWorkType')?.closest('.form-group');
    if (isCookie3D(adminQueueProductId)) {
        // Cookie 3D Print ไม่มีประเภทงาน
        if (workTypeGroup) workTypeGroup.style.display = 'none';
    } else {
        // Cotton Doll — แสดงประเภทงาน
        if (workTypeGroup) workTypeGroup.style.display = 'block';
        const types = getWorkTypes(adminQueueProductId);
        const select = document.getElementById('newQueueWorkType');
        select.innerHTML = types.map(t => `<option value="${t}">${escapeHtml(t)}</option>`).join('');
    }

    document.getElementById('newQueueRush').checked = false;
}

function hideAddQueueForm() {
    document.getElementById('addQueueForm').style.display = 'none';
}

function addNewQueue() {
    if (!adminQueueProductId) return;

    const isRush = document.getElementById('newQueueRush').checked;

    const queues = getQueues();
    const productQueues = queues.filter(q => q.productId === adminQueueProductId);
    const maxQ = productQueues.reduce((max, q) => Math.max(max, q.queueNumber || 0), 0);

    const statusOpts = getStatusOptionsForProduct(adminQueueProductId);
    const newQueue = {
        id: generateId(),
        productId: adminQueueProductId,
        queueNumber: maxQ + 1,
        isRush: isRush,
        isDone: false,
        createdAt: new Date().toISOString()
    };

    // Set initial values for all status fields of this product type
    Object.keys(statusOpts).forEach(key => {
        newQueue[key] = statusOpts[key][0]; // first option = initial value
    });

    // Cotton Doll also has workType
    if (!isCookie3D(adminQueueProductId)) {
        const workType = document.getElementById('newQueueWorkType').value;
        newQueue.workType = workType;
    }

    queues.push(newQueue);
    saveQueues(queues);
    hideAddQueueForm();
    renderAdminQueueTable();
    showToast(`เพิ่มคิว Q${newQueue.queueNumber} สำเร็จ`, 'success');
}

function renderAdminQueueTable() {
    if (!adminQueueProductId) return;

    const queues = getQueuesByProduct(adminQueueProductId);
    const tbody = document.getElementById('adminQueueTableBody');
    const tableWrap = document.querySelector('#tab-queues .admin-table-wrap');
    const emptyDiv = document.getElementById('adminQueueEmpty');
    const columns = getQueueColumns(adminQueueProductId);

    // Render dynamic table headers
    const thead = document.getElementById('adminQueueTableHead');
    if (thead) {
        thead.innerHTML = `<th>Q</th>` +
            columns.map(col => `<th>${escapeHtml(col.shortLabel)}</th>`).join('') +
            `<th>🔥</th><th>✓</th><th></th>`;
    }

    if (queues.length === 0) {
        tableWrap.style.display = 'none';
        emptyDiv.style.display = 'block';
        return;
    }

    tableWrap.style.display = 'block';
    emptyDiv.style.display = 'none';

    tbody.innerHTML = queues.map(q => {
        // Build cells dynamically
        const cells = columns.map(col => {
            if (col.isText) {
                if (col.key === 'workType') {
                    // Work type select (Cotton Doll only)
                    return `<td data-label="${escapeHtml(col.shortLabel)}">${adminWorkTypeSelect(q)}</td>`;
                }
                // Generic text input (e.g. quantity for Cookie 3D Print)
                return `<td data-label="${escapeHtml(col.shortLabel)}">
                    <input type="text" class="form-input" value="${escapeHtml(q[col.key] || '')}"
                        onchange="updateQueueTextField('${q.id}','${col.key}',this.value)"
                        style="width:70px;padding:4px 8px;font-size:0.85rem;text-align:center;">
                </td>`;
            }
            return `<td data-label="${escapeHtml(col.shortLabel)}">${adminSelect(col.key, q)}</td>`;
        }).join('');

        return `
        <tr data-queue-id="${q.id}" style="${q.isDone ? 'background:rgba(165,180,252,0.12);' : ''}${q.isRush ? 'border-left:3px solid var(--purple-soft);' : ''}">
            <td class="admin-q-cell"><strong>Q${q.queueNumber}</strong>
                <button class="btn-icon danger" onclick="deleteQueue('${q.id}')" title="ลบคิว" style="font-size:0.78rem;padding:4px 10px;">✕</button>
            </td>
            ${cells}
            <td data-label="คิวเร่ง" class="admin-toggle-cell">
                <label class="toggle-switch" style="transform:scale(0.75);">
                    <input type="checkbox" ${q.isRush ? 'checked' : ''} onchange="toggleQueueField('${q.id}','isRush',this.checked)">
                    <span class="toggle-slider"></span>
                </label>
            </td>
            <td data-label="เสร็จ" class="admin-toggle-cell">
                <label class="toggle-switch" style="transform:scale(0.75);">
                    <input type="checkbox" ${q.isDone ? 'checked' : ''} onchange="toggleQueueDone('${q.id}',this.checked)">
                    <span class="toggle-slider"></span>
                </label>
            </td>
            <td class="admin-actions-cell"></td>
        </tr>`;
    }).join('');
}

function adminSelect(field, queue) {
    const statusOpts = getStatusOptionsForProduct(adminQueueProductId);
    const options = statusOpts[field];
    if (!options) return escapeHtml(queue[field] || '');

    const badgeClass = STATUS_BADGE_MAP[queue[field]] || 'q-badge-idle';

    return `<select class="form-input admin-q-select ${badgeClass}" style="font-size:0.78rem;padding:4px 6px;min-width:80px;"
        onchange="updateQueueField('${queue.id}','${field}',this.value); updateSelectColor(this);">
        ${options.map(o => `<option value="${o}" ${queue[field] === o ? 'selected' : ''}>${o}</option>`).join('')}
    </select>`;
}

function adminWorkTypeSelect(queue) {
    const types = getWorkTypes(adminQueueProductId);
    return `<select class="form-input admin-q-select" style="font-size:0.78rem;padding:4px 6px;min-width:70px;"
        onchange="updateQueueField('${queue.id}','workType',this.value)">
        ${types.map(t => `<option value="${t}" ${queue.workType === t ? 'selected' : ''}>${t}</option>`).join('')}
    </select>`;
}

// อัปเดตสี select หลังเปลี่ยนค่า
function updateSelectColor(selectEl) {
    // ลบ class สีเก่า
    selectEl.classList.remove('q-badge-idle', 'q-badge-progress', 'q-badge-partial', 'q-badge-done');
    // เพิ่ม class สีใหม่
    const newClass = STATUS_BADGE_MAP[selectEl.value] || 'q-badge-idle';
    selectEl.classList.add(newClass);
}

function updateQueueField(queueId, field, value) {
    const queues = getQueues();
    const q = queues.find(q => q.id === queueId);
    if (q) {
        q[field] = value;
        saveQueues(queues);
    }
}

function toggleQueueField(queueId, field, value) {
    const queues = getQueues();
    const q = queues.find(q => q.id === queueId);
    if (q) {
        q[field] = value;
        saveQueues(queues);
        renderAdminQueueTable();
    }
}

function updateQueueTextField(queueId, field, value) {
    const queues = getQueues();
    const q = queues.find(q => q.id === queueId);
    if (q) {
        q[field] = value;
        saveQueues(queues);
        // Don't re-render to avoid losing input focus
    }
}

function toggleQueueDone(queueId, isDone) {
    const queues = getQueues();
    const q = queues.find(q => q.id === queueId);
    if (q) {
        q.isDone = isDone;
        if (isDone) {
            // Set all fields to done state — ใช้ done values ตาม product
            const doneVals = getDoneValuesForProduct(adminQueueProductId);
            Object.keys(doneVals).forEach(key => {
                q[key] = doneVals[key];
            });
        }
        saveQueues(queues);
        renderAdminQueueTable();
    }
}

function deleteQueue(queueId) {
    if (!confirm('ต้องการลบคิวนี้?')) return;
    const queues = getQueues().filter(q => q.id !== queueId);
    saveQueues(queues);
    renderAdminQueueTable();
    showToast('ลบคิวสำเร็จ', 'info');
}

// ============ Fetch from Google Sheets ============
async function fetchQueuesFromSheet() {
    if (!adminQueueProductId) { showToast('กรุณาเลือกสินค้าก่อน', 'error'); return; }

    const btn = document.getElementById('fetchQueueBtn');
    btn.disabled = true;
    btn.textContent = '⏳ กำลังดึงข้อมูล...';

    try {
        const url = `${QUEUE_API_URL}?action=getQueues&productId=${encodeURIComponent(adminQueueProductId)}`;
        const response = await fetch(url);
        const result = await response.json();

        if (result.success && Array.isArray(result.data)) {
            // ลบคิวเก่าของ product นี้ออกจาก localStorage
            let queues = getQueues().filter(q => q.productId !== adminQueueProductId);

            // แปลงข้อมูลจาก Sheet ให้อยู่ในรูปแบบ localStorage
            const statusOpts = getStatusOptionsForProduct(adminQueueProductId);
            const sheetQueues = result.data.map(row => {
                const q = {
                    id: generateId(),
                    productId: row.productId || adminQueueProductId,
                    queueNumber: parseInt(row.queueNumber) || 0,
                    isRush: row.isRush === true || row.isRush === 'TRUE',
                    isDone: row.isDone === true || row.isDone === 'TRUE',
                    createdAt: row.createdAt || new Date().toISOString()
                };
                // Map status fields dynamically based on product type
                Object.keys(statusOpts).forEach(key => {
                    q[key] = row[key] || statusOpts[key][0]; // fallback to first option
                });
                // Cotton Doll also has workType
                if (!isCookie3D(adminQueueProductId)) {
                    q.workType = row.workType || '';
                }
                // Cookie 3D Print also has quantity (free-text, not in statusOpts)
                if (isCookie3D(adminQueueProductId)) {
                    q.quantity = row.quantity || '';
                }
                return q;
            });

            // รวมคิวจาก sheet เข้ากับคิว product อื่นที่มีอยู่
            queues = queues.concat(sheetQueues);
            saveQueues(queues);

            renderAdminQueueTable();
            showToast(`ดึงข้อมูล ${sheetQueues.length} คิว จาก Sheets สำเร็จ ✦`, 'success');
        } else {
            showToast('ไม่พบข้อมูลคิวใน Sheet หรือ Sheet ว่าง', 'info');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        showToast('เกิดข้อผิดพลาดในการดึงข้อมูล กรุณาลองใหม่', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '↓ ดึงจาก Google Sheets';
    }
}

// ============ Sync to Google Sheets ============
function syncQueuesToSheet() {
    if (!adminQueueProductId) { showToast('กรุณาเลือกสินค้าก่อน', 'error'); return; }

    const queues = getQueuesByProduct(adminQueueProductId);
    const btn = document.getElementById('syncQueueBtn');
    btn.disabled = true;
    btn.textContent = '⏳ กำลัง Sync...';

    const statusOpts = getStatusOptionsForProduct(adminQueueProductId);
    const payload = {
        action: 'bulkUpdate',
        productId: adminQueueProductId,
        queues: queues.map(q => {
            const data = {
                queueNumber: q.queueNumber,
                isRush: q.isRush,
                isDone: q.isDone,
                createdAt: q.createdAt
            };
            // Include all status fields for this product type
            Object.keys(statusOpts).forEach(key => {
                data[key] = q[key];
            });
            // Cotton Doll also has workType
            if (!isCookie3D(adminQueueProductId)) {
                data.workType = q.workType;
            }
            // Cookie 3D Print also has quantity (free-text, not in statusOpts)
            if (isCookie3D(adminQueueProductId)) {
                data.quantity = q.quantity;
            }
            return data;
        })
    };

    postBackendRequest(QUEUE_API_URL, payload, sessionStorage.getItem('mofych_admin_key'))
        .then(result => {
            if (!result || result.success !== true) throw new Error((result && result.error) || 'Sync ไม่สำเร็จ');
            btn.disabled = false;
            btn.textContent = '↑ Sync ไป Google Sheets';
            showToast(`Sync ${queues.length} คิว ไป Sheets สำเร็จ ✦`, 'success');
        })
        .catch(error => {
            console.error('Sync error:', error);
            btn.disabled = false;
            btn.textContent = '↑ Sync ไป Google Sheets';
            showToast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'error');
        });
}
