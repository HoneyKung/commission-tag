const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const KEY = require('node:crypto').randomBytes(32).toString('hex');
const PRODUCTS = ['Cotton Doll ตุ๊กตาไอดอล', 'Cookie 3D Print'];

class Sheet {
  constructor(rows = []) { this.rows = rows.map(row => row.slice()); }
  getDataRange() { return { getValues: () => this.rows.map(row => row.slice()) }; }
  appendRow(row) { this.rows.push(row.slice()); }
  deleteRow(index) { this.rows.splice(index - 1, 1); }
  getLastRow() { return this.rows.length; }
  getRange(row, col) {
    const sheet = this;
    return {
      setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; },
      setValue(value) { if (sheet.rows[row - 1]) sheet.rows[row - 1][col - 1] = value; return this; },
      setValues(values) { values.forEach((valuesRow, offset) => { sheet.rows[row - 1 + offset] = valuesRow.slice(); }); return this; }
    };
  }
  setColumnWidth() {}
  setFrozenRows() {}
}
function env(seed = {}) {
  const sheets = new Map(Object.entries(seed).map(([name, rows]) => [name, new Sheet(rows)]));
  const state = {
    opens: 0, mail: [], key: null, properties: {}, serviceUrl: 'https://script.google.com/macros/s/test-deployment/exec',
    mailFailure: false, cache: new Map(), now: Date.now(), uuidCount: 0,
    lockWaits: [], lockReleases: 0
  };
  const book = {
    getSheetByName(name) { return sheets.get(name) || null; },
    insertSheet(name) { const sheet = new Sheet(); sheets.set(name, sheet); return sheet; }
  };
  const sandbox = {
    SpreadsheetApp: { openByUrl() { state.opens++; return book; } },
    PropertiesService: { getScriptProperties() {
      return { getProperty(name) { return name === 'ADMIN_KEY' ? state.key : (state.properties[name] || null); } };
    } },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput(content) { return { content, setMimeType() { return this; } }; } },
    MailApp: { sendEmail(mail) { if (state.mailFailure) throw new Error('mail failure'); state.mail.push(mail); }, getRemainingDailyQuota() { return 100; } },
    CacheService: { getScriptCache() {
      return {
        get(key) {
          const entry = state.cache.get(key);
          if (!entry) return null;
          if (entry.expiresAt <= state.now) { state.cache.delete(key); return null; }
          return entry.value;
        },
        put(key, value, ttlSeconds) { state.cache.set(key, { value, expiresAt: state.now + Number(ttlSeconds) * 1000 }); },
        remove(key) { state.cache.delete(key); }
      };
    } },
    Utilities: { getUuid() { state.uuidCount++; return '00000000-0000-4000-8000-' + String(state.uuidCount).padStart(12, '0'); } },
    ScriptApp: { getService() { return { getUrl() { return state.serviceUrl; } }; } },
    HtmlService: { createHtmlOutput(content) {
      return { content, title: '', setTitle(title) { this.title = title; return this; }, getContent() { return this.content; } };
    } },
    LockService: { getScriptLock() {
      return {
        waitLock(timeoutMs) { state.lockWaits.push(timeoutMs); },
        releaseLock() { state.lockReleases++; }
      };
    } },
    Logger: { log() {} }, Date, JSON, Object, Array, String, Number, Math, Error, RegExp, parseInt, isNaN
  };
  return { sandbox, state, sheets };
}
function load(file, seed, mutate) {
  let source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (mutate) source = source.replace(/if \(!e\.postData \|\| !e\.postData\.contents \|\| !isAuthorized_?\(data\)\) \{/g, 'if (false) {');
  const app = env(seed);
  const initialGlobals = new Set(Object.keys(app.sandbox));
  vm.createContext(app.sandbox);
  vm.runInContext(source, app.sandbox, { filename: file });
  app.globals = Object.keys(app.sandbox)
    .filter(name => !initialGlobals.has(name) && typeof app.sandbox[name] === 'function')
    .sort();
  return app;
}
function post(app, data, options = {}) {
  return JSON.parse(app.sandbox.doPost({
    postData: options.noBody ? undefined : { contents: JSON.stringify(data) },
    parameter: options.parameter || {}
  }).content);
}
function get(app, parameter = {}) { return JSON.parse(app.sandbox.doGet({ parameter }).content); }
function callConfirm(app, token) { return JSON.parse(JSON.stringify(app.sandbox.confirmCancelToken(token))); }
function denied(actual) { assert.deepEqual(actual, { success: false, error: 'UNAUTHORIZED' }); }

const registrationSeed = {
  'ฝากแทค': [['ชื่อ', 'Email', 'สินค้า', 'วันที่'], ['Alice Example', 'alice.one@example.test', PRODUCTS[0], '2026-09-01'], ['Bob Example', 'bob.two@example.test', 'mnlpjt1xshaa6', '2026-09-02']],
  'ฝากแทค-Cookie3DPrint': [['ชื่อ', 'Email', 'สินค้า', 'วันที่'], ['Alice Example', 'alice.one@example.test', PRODUCTS[1], '2026-09-03'], ['Cara Example', 'cara.three@example.test', PRODUCTS[1], '2026-09-04']]
};
const cottonHeaders = ['productId', 'queueNumber', 'workType', 'materialStatus', 'designStatus', 'faceEmbroidery', 'bodySewing', 'overallStatus', 'shipping', 'paymentNote', 'isRush', 'isDone', 'createdAt'];
const queueSeed = {
  'คิวงาน': [cottonHeaders, ['mnlpjt1xshaa6', 1, 'งานเย็บ', 'รอผ้าจัดส่ง', 'ยังไม่เริ่ม', 'ยังไม่เริ่ม', 'ยังไม่เริ่ม', 'ยังไม่เริ่ม', 'ยังไม่จัดส่ง', 'ยังไม่จ่าย', 'FALSE', 'FALSE', '2026-09-01T00:00:00.000Z']],
  'ประเภทงาน': [['productId', 'workTypeName'], ['mnlpjt1xshaa6', 'งานเย็บ']]
};
function run(mutate = false) {
  let assertions = 0;
  const check = fn => { fn(); assertions++; };
  const fixed = load('google-apps-script-fixed.js', registrationSeed, mutate);
  check(() => assert.deepEqual(fixed.globals.filter(name => !name.endsWith('_')), ['confirmCancelToken', 'doGet', 'doPost']));
  const fixedActions = [
    { action: 'verifyAdmin' }, { action: 'getRegistrations' },
    { action: 'broadcast', productName: PRODUCTS[0], emailSubject: 'Test', emailBody: 'Test' }
  ];
  for (const action of fixedActions) {
    check(() => denied(post(fixed, action)));
    check(() => denied(post(fixed, { ...action, adminKey: 'invalid-' + KEY })));
    assert.equal(fixed.state.opens, 0);
    assert.equal(fixed.state.mail.length, 0);
  }
  fixed.state.key = KEY;
  check(() => assert.deepEqual(post(fixed, { action: 'verifyAdmin', adminKey: KEY }), { success: true }));
  check(() => denied(post(fixed, { action: 'getRegistrations', adminKey: KEY }, { noBody: true, parameter: { action: 'getRegistrations', adminKey: KEY } })));
  check(() => denied(post(fixed, { action: 'getRegistrations' }, { parameter: { action: 'getRegistrations', adminKey: KEY } })));
  check(() => assert.equal(get(fixed, { action: 'getRegistrations', adminKey: KEY }).data, undefined));
  const registrations = post(fixed, { action: 'getRegistrations', adminKey: KEY });
  check(() => assert.equal(registrations.data.length, 4));
  const broadcast = post(fixed, { action: 'broadcast', adminKey: KEY, productName: PRODUCTS[0], emailSubject: 'Test', emailBody: 'Test' });
  check(() => assert.equal(broadcast.count, 2));
  check(() => assert.equal(fixed.state.mail.length, 2));

  const unset = load('google-apps-script-fixed.js', registrationSeed, mutate);
  for (const action of fixedActions) check(() => denied(post(unset, { ...action, adminKey: KEY })));
  assert.equal(unset.state.opens, 0);
  assert.equal(unset.state.mail.length, 0);

  const counts = post(fixed, { action: 'getCounts' });
  check(() => assert.deepEqual(counts.counts, { [PRODUCTS[0]]: 2, [PRODUCTS[1]]: 2 }));
  check(() => assert.equal(JSON.stringify(counts).includes('@'), false));
  const byEmail = post(fixed, { action: 'lookupByEmail', email: 'ALICE.ONE@example.test' });
  check(() => assert.equal(byEmail.data.length, 2));
  check(() => assert.deepEqual(Object.keys(byEmail.data[0]).sort(), ['date', 'productName']));
  const byName = post(fixed, { action: 'lookupByName', name: 'alice' });
  check(() => assert.deepEqual(byName.emails, ['al***@example.test']));
  check(() => assert.equal(JSON.stringify(byName).includes('alice.one'), false));
  for (const params of [{ action: 'getRegistrations' }, { action: 'broadcast' }, { action: 'anything' }]) {
    const response = get(fixed, params);
    check(() => assert.equal(JSON.stringify(response).includes('Alice Example'), false));
    check(() => assert.equal(JSON.stringify(response).includes('alice.one@example.test'), false));
  }

  const beforeMail = fixed.state.mail.length;
  const beforeRows = fixed.sheets.get('ฝากแทค').rows.length;
  const newReg = { action: 'register', name: 'New Customer', email: 'NEW@example.test', productNames: PRODUCTS };
  const saved = post(fixed, newReg);
  check(() => assert.deepEqual(saved.saved, PRODUCTS));
  check(() => assert.deepEqual(saved.duplicates, []));
  check(() => assert.equal(fixed.state.mail.length, beforeMail + 1));
  const duplicate = post(fixed, { ...newReg, email: 'new@example.test' });
  check(() => assert.deepEqual(duplicate.saved, []));
  check(() => assert.deepEqual(duplicate.duplicates, PRODUCTS));
  check(() => assert.equal(fixed.sheets.get('ฝากแทค').rows.length, beforeRows + 1));
  check(() => assert.equal(fixed.state.mail.length, beforeMail + 1));

  const attackName = '<img src=x onerror=1>';
  const cancelSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      [attackName, ' alice.one@example.test ', PRODUCTS[0], '2026-09-01'],
      [attackName, 'ALICE.ONE@example.test', 'mnlpjt1xshaa6', '2026-09-02']
    ],
    'ฝากแทค-Cookie3DPrint': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['Cara Example', 'cara.three@example.test', PRODUCTS[1], '2026-09-04']
    ]
  };
  const cancelApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  const cancelRowsBefore = cancelApp.sheets.get('ฝากแทค').rows.length;
  const cancelRequest = { action: 'deleteReg', email: ' ALICE.ONE@example.test ', productName: PRODUCTS[0] };
  const pending = post(cancelApp, cancelRequest);
  check(() => assert.deepEqual(pending, { success: true, pending: true }));
  check(() => assert.equal(cancelApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore));
  check(() => assert.equal(cancelApp.state.mail.length, 1));
  const confirmationMail = cancelApp.state.mail[0];
  check(() => assert.equal(confirmationMail.subject, 'MOFYCH — ยืนยันการยกเลิกฝากแทค'));
  check(() => assert.equal(confirmationMail.htmlBody.includes('action=confirmCancel&amp;token='), true));
  check(() => assert.equal(confirmationMail.htmlBody.includes(attackName), false));
  check(() => assert.equal(confirmationMail.htmlBody.includes('&lt;img src=x onerror=1&gt;'), true));
  check(() => assert.equal(confirmationMail.htmlBody.includes('ลิงก์นี้ใช้ได้ 1 ชั่วโมง'), true));
  check(() => assert.equal(confirmationMail.htmlBody.includes('ถ้าคุณไม่ได้ขอยกเลิก ไม่ต้องทำอะไร รายการของคุณยังอยู่'), true));
  const tokenMatch = /action=confirmCancel&amp;token=([a-f0-9]+)/.exec(confirmationMail.htmlBody);
  check(() => assert.ok(tokenMatch && tokenMatch[1].length >= 32));
  const token = tokenMatch[1];

  const repeatedCancel = post(cancelApp, { ...cancelRequest, email: 'alice.one@example.test' });
  check(() => assert.deepEqual(repeatedCancel, { success: true, pending: true }));
  check(() => assert.equal(cancelApp.state.mail.length, 1));
  const missingCancel = post(cancelApp, { action: 'deleteReg', email: 'missing@example.test', productName: PRODUCTS[0] });
  check(() => assert.deepEqual(missingCancel, { success: true, pending: true }));
  check(() => assert.equal(cancelApp.state.mail.length, 1));
  const invalidAdminKey = post(cancelApp, { ...cancelRequest, adminKey: 'invalid-' + KEY });
  check(() => denied(invalidAdminKey));
  check(() => assert.equal(cancelApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore));
  check(() => assert.equal(cancelApp.state.mail.length, 1));

  const confirmationPage = cancelApp.sandbox.doGet({ parameter: { action: 'confirmCancel', token: token } }).getContent();
  check(() => assert.equal(confirmationPage.includes(PRODUCTS[0]), true));
  check(() => assert.equal(confirmationPage.includes('>ยืนยันยกเลิก</button>'), true));
  check(() => assert.equal(cancelApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore));
  const confirmed = callConfirm(cancelApp, token);
  check(() => assert.deepEqual(confirmed, { success: true, removed: 2 }));
  check(() => assert.equal(cancelApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore - 2));
  check(() => assert.equal(cancelApp.state.lockWaits[0], 10000));
  check(() => assert.equal(cancelApp.state.lockReleases, 1));
  check(() => assert.equal(cancelApp.state.mail.length, 2));
  check(() => assert.equal(cancelApp.state.mail[1].htmlBody.includes(attackName), false));
  check(() => assert.equal(cancelApp.state.mail[1].htmlBody.includes('&lt;img src=x onerror=1&gt;'), true));
  check(() => assert.deepEqual(callConfirm(cancelApp, token), { success: false, expired: true }));
  check(() => assert.equal(cancelApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore - 2));
  check(() => assert.deepEqual(callConfirm(cancelApp, 'wrong-token'), { success: false, expired: true }));
  const expiredPage = cancelApp.sandbox.doGet({ parameter: { action: 'confirmCancel', token: token } }).getContent();
  check(() => assert.equal(expiredPage.includes('ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว'), true));

  const expiryApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  post(expiryApp, cancelRequest);
  const expiryMail = expiryApp.state.mail[0].htmlBody;
  const expiryToken = /action=confirmCancel&amp;token=([a-f0-9]+)/.exec(expiryMail)[1];
  const expiryRowsBefore = expiryApp.sheets.get('ฝากแทค').rows.length;
  expiryApp.state.now += 3601 * 1000;
  check(() => assert.deepEqual(callConfirm(expiryApp, expiryToken), { success: false, expired: true }));
  check(() => assert.equal(expiryApp.sheets.get('ฝากแทค').rows.length, expiryRowsBefore));
  check(() => assert.equal(expiryApp.state.lockReleases, 1));

  const adminDeleteApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  adminDeleteApp.state.key = KEY;
  const adminRowsBefore = adminDeleteApp.sheets.get('ฝากแทค').rows.length;
  const adminDelete = post(adminDeleteApp, { ...cancelRequest, adminKey: KEY });
  check(() => assert.deepEqual(adminDelete, { success: true, message: 'ลบสำเร็จ', removed: 2 }));
  check(() => assert.equal(adminDeleteApp.sheets.get('ฝากแทค').rows.length, adminRowsBefore - 2));
  check(() => assert.equal(adminDeleteApp.state.lockWaits[0], 10000));
  check(() => assert.equal(adminDeleteApp.state.lockReleases, 1));
  check(() => assert.equal(adminDeleteApp.state.mail.length, 1));
  check(() => assert.equal(adminDeleteApp.state.mail[0].subject.includes('ยืนยันการยกเลิกฝากแทค'), false));

  const payloadAdminApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  payloadAdminApp.state.key = KEY;
  const payloadAdminRows = payloadAdminApp.sheets.get('ฝากแทค').rows.length;
  const payloadAdmin = post(payloadAdminApp, { ...cancelRequest, adminKey: KEY }, {
    noBody: true,
    parameter: { payload: JSON.stringify({ ...cancelRequest, adminKey: KEY }) }
  });
  check(() => denied(payloadAdmin));
  check(() => assert.equal(payloadAdminApp.sheets.get('ฝากแทค').rows.length, payloadAdminRows));
  check(() => assert.equal(payloadAdminApp.state.mail.length, 0));

  const mailFailureApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  mailFailureApp.state.mailFailure = true;
  const failedMailWithRow = post(mailFailureApp, cancelRequest);
  const failedMailWithoutRow = post(mailFailureApp, { action: 'deleteReg', email: 'missing@example.test', productName: PRODUCTS[0] });
  check(() => assert.deepEqual(failedMailWithRow, { success: true, pending: true }));
  check(() => assert.deepEqual(failedMailWithoutRow, failedMailWithRow));
  check(() => assert.equal(mailFailureApp.sheets.get('ฝากแทค').rows.length, cancelRowsBefore));
  check(() => assert.equal(mailFailureApp.state.cache.size, 0));

  const configuredUrlApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  configuredUrlApp.state.properties.CANCEL_CONFIRM_URL = 'https://script.google.com/macros/s/configured/exec';
  configuredUrlApp.state.serviceUrl = 'https://script.google.com/macros/s/preview/dev';
  post(configuredUrlApp, cancelRequest);
  check(() => assert.equal(configuredUrlApp.state.mail[0].htmlBody.includes('https://script.google.com/macros/s/configured/exec?action=confirmCancel&amp;token='), true));

  const fallbackUrlApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  fallbackUrlApp.state.serviceUrl = 'https://script.google.com/macros/s/fallback/exec';
  post(fallbackUrlApp, cancelRequest);
  check(() => assert.equal(fallbackUrlApp.state.mail[0].htmlBody.includes('https://script.google.com/macros/s/fallback/exec?action=confirmCancel&amp;token='), true));

  const invalidUrlApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  invalidUrlApp.state.serviceUrl = 'https://script.google.com/macros/s/preview/dev';
  const invalidUrlResponse = post(invalidUrlApp, cancelRequest);
  check(() => assert.deepEqual(invalidUrlResponse, { success: true, pending: true }));
  check(() => assert.equal(invalidUrlApp.state.mail.length, 0));
  check(() => assert.equal(invalidUrlApp.state.cache.size, 0));

  const missingUrlApp = load('google-apps-script-fixed.js', cancelSeed, mutate);
  missingUrlApp.state.serviceUrl = null;
  const missingUrlResponse = post(missingUrlApp, cancelRequest);
  check(() => assert.deepEqual(missingUrlResponse, { success: true, pending: true }));
  check(() => assert.equal(missingUrlApp.state.mail.length, 0));

  const htmlApp = load('google-apps-script-fixed.js', {}, mutate);
  post(htmlApp, { action: 'register', name: attackName, email: 'attack@example.test', productNames: [PRODUCTS[0]] });
  check(() => assert.equal(htmlApp.state.mail[0].htmlBody.includes(attackName), false));
  check(() => assert.equal(htmlApp.state.mail[0].htmlBody.includes('&lt;img src=x onerror=1&gt;'), true));
  htmlApp.sandbox.sendBroadcastEmail_('attack@example.test', attackName, attackName, 'Test', '<p>{name} {product}</p>');
  check(() => assert.equal(htmlApp.state.mail[1].htmlBody.includes(attackName), false));
  check(() => assert.equal(htmlApp.state.mail[1].htmlBody.includes('<p>&lt;img src=x onerror=1&gt; &lt;img src=x onerror=1&gt;</p>'), true));

  const queue = load('google-apps-script-queue.js', queueSeed, mutate);
  const queueActions = [
    { action: 'addQueue', productId: 'mnlpjt1xshaa6' },
    { action: 'updateQueue', productId: 'mnlpjt1xshaa6', queueNumber: 1 },
    { action: 'deleteQueue', productId: 'mnlpjt1xshaa6', queueNumber: 1 },
    { action: 'bulkUpdate', productId: 'mnlpjt1xshaa6', queues: [] },
    { action: 'addWorkType', productId: 'mnlpjt1xshaa6', workTypeName: 'Sample' },
    { action: 'deleteWorkType', productId: 'mnlpjt1xshaa6', workTypeName: 'งานเย็บ' }
  ];
  for (const action of queueActions) {
    check(() => denied(post(queue, action)));
    check(() => denied(post(queue, { ...action, adminKey: 'wrong' })));
    assert.equal(queue.state.opens, 0);
  }
  queue.state.key = KEY;
  check(() => assert.deepEqual(post(queue, { action: 'verifyAdmin', adminKey: KEY }), { success: true }));
  check(() => denied(post(queue, { action: 'bulkUpdate', productId: 'mnlpjt1xshaa6', queues: [] }, { parameter: { action: 'getRegistrations', adminKey: KEY } })));
  const queues = get(queue, { action: 'getQueues', productId: 'mnlpjt1xshaa6' });
  check(() => assert.deepEqual(Object.keys(queues.data[0]).sort(), cottonHeaders.slice().sort()));
  check(() => assert.equal(queues.data[0].queueNumber, 1));
  check(() => assert.deepEqual(get(queue, { action: 'getWorkTypes', productId: 'mnlpjt1xshaa6' }), { success: true, data: [{ productId: 'mnlpjt1xshaa6', workTypeName: 'งานเย็บ' }] }));
  for (const action of [
    { action: 'addQueue', productId: 'mnlpjt1xshaa6' },
    { action: 'updateQueue', productId: 'mnlpjt1xshaa6', queueNumber: 1, designStatus: 'เสร็จแล้ว' },
    { action: 'deleteQueue', productId: 'mnlpjt1xshaa6', queueNumber: 1 },
    { action: 'bulkUpdate', productId: 'mnlpjt1xshaa6', queues: [] },
    { action: 'addWorkType', productId: 'mnlpjt1xshaa6', workTypeName: 'Sample Type' },
    { action: 'deleteWorkType', productId: 'mnlpjt1xshaa6', workTypeName: 'Sample Type' }
  ]) {
    const response = post(queue, { ...action, adminKey: KEY });
    check(() => assert.equal(response.success, true, action.action + ' should succeed with the configured key'));
  }
  const queueUnset = load('google-apps-script-queue.js', queueSeed, mutate);
  for (const action of queueActions) check(() => denied(post(queueUnset, { ...action, adminKey: KEY })));
  assert.equal(queueUnset.state.opens, 0);

  if (mutate) throw new Error('authorization mutation unexpectedly passed the denial assertions');
  return assertions;
}
try {
  const assertions = run(process.argv.includes('--mutate-auth'));
  process.stdout.write('Apps Script access tests passed (' + assertions + ' assertions).\n');
} catch (error) {
  process.stderr.write('Apps Script access tests failed: ' + error.message + '\n');
  process.exitCode = 1;
}

