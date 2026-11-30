const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const KEY = crypto.randomBytes(32).toString('hex');
const PRODUCTS = ['Cotton Doll ตุ๊กตาไอดอล', 'Cookie 3D Print'];

class Sheet {
  constructor(rows = []) {
    this.rows = rows.map(row => row.slice());
    this._unflushedSnapshot = null;
  }
  _ensureSnapshot() {
    if (this._unflushedSnapshot === null) {
      this._unflushedSnapshot = this.rows.map(row => row.slice());
    }
  }
  _commit() { this._unflushedSnapshot = null; }
  _rollback() {
    if (this._unflushedSnapshot !== null) {
      this.rows = this._unflushedSnapshot;
      this._unflushedSnapshot = null;
    }
  }
  getDataRange() { return { getValues: () => this.rows.map(row => row.slice()) }; }
  appendRow(row) {
    this._ensureSnapshot();
    this.rows.push(row.slice());
  }
  deleteRow(index) {
    this._ensureSnapshot();
    this.rows.splice(index - 1, 1);
  }
  getLastRow() { return this.rows.length; }
  getRange(row, col) {
    const sheet = this;
    return {
      setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; },
      setValue(value) {
        if (row < 1 || col < 1 || row > sheet.rows.length) {
          throw new Error('Range out of bounds: row ' + row);
        }
        sheet._ensureSnapshot();
        while (sheet.rows[row - 1].length < col) sheet.rows[row - 1].push('');
        sheet.rows[row - 1][col - 1] = value;
        return this;
      },
      setValues(values) {
        if (row < 1 || col < 1 || row + values.length - 1 > sheet.rows.length) {
          throw new Error('Range out of bounds: row ' + row);
        }
        sheet._ensureSnapshot();
        values.forEach((valuesRow, rOffset) => {
          const targetRow = sheet.rows[row - 1 + rOffset];
          while (targetRow.length < col - 1 + valuesRow.length) targetRow.push('');
          valuesRow.forEach((cell, cOffset) => {
            targetRow[col - 1 + cOffset] = cell;
          });
        });
        return this;
      }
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
    lockWaits: [], lockReleases: 0, lockDepth: 0, lockTimeout: false,
    quota: 100, flushes: 0, flushFailure: false,
    beforeSendEmail: null, mailSendLockStates: [], logs: []
  };
  const book = {
    getSheetByName(name) { return sheets.get(name) || null; },
    insertSheet(name) { const sheet = new Sheet(); sheets.set(name, sheet); return sheet; }
  };
  function FakeDate(...args) {
    if (!new.target) return new Date(state.now).toString();
    return args.length === 0 ? new Date(state.now) : new Date(...args);
  }
  FakeDate.now = () => state.now;
  FakeDate.parse = Date.parse;
  FakeDate.UTC = Date.UTC;
  FakeDate.prototype = Date.prototype;
  const sandbox = {
    SpreadsheetApp: {
      openByUrl() { state.opens++; return book; },
      flush() {
        state.flushes++;
        const shouldFail = typeof state.flushFailure === 'function'
          ? state.flushFailure(state)
          : state.flushFailure;
        if (shouldFail) {
          sheets.forEach(sheet => sheet._rollback());
          throw new Error('flush failure');
        }
        sheets.forEach(sheet => sheet._commit());
      }
    },
    PropertiesService: { getScriptProperties() {
      return {
        getProperty(name) {
          if (name === 'ADMIN_KEY') return state.key;
          return Object.prototype.hasOwnProperty.call(state.properties, name) ? state.properties[name] : null;
        },
        setProperty(name, value) {
          if (name === 'ADMIN_KEY') state.key = String(value);
          else state.properties[name] = String(value);
        },
        deleteProperty(name) {
          if (name === 'ADMIN_KEY') state.key = null;
          else delete state.properties[name];
        }
      };
    } },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput(content) { return { content, setMimeType() { return this; } }; } },
    MailApp: {
      sendEmail(mail) {
        state.mailSendLockStates.push(state.lockDepth > 0);
        if (state.beforeSendEmail) state.beforeSendEmail(mail, state);
        const shouldFail = typeof state.mailFailure === 'function'
          ? state.mailFailure(mail, state)
          : state.mailFailure;
        if (shouldFail) throw new Error('mail failure: ' + mail.to);
        if (state.quota <= 0) throw new Error('quota exceeded');
        state.quota--;
        state.mail.push(mail);
      },
      getRemainingDailyQuota() { return state.quota; }
    },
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
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      getUuid() { state.uuidCount++; return '00000000-0000-4000-8000-' + String(state.uuidCount).padStart(12, '0'); },
      computeHmacSha256Signature(value, key) {
        const digest = crypto
          .createHmac('sha256', Buffer.from(String(key), 'utf8'))
          .update(Buffer.from(String(value), 'utf8'))
          .digest();
        return Array.from(digest, byte => (byte > 127 ? byte - 256 : byte));
      }
    },
    ScriptApp: { getService() { return { getUrl() { return state.serviceUrl; } }; } },
    HtmlService: { createHtmlOutput(content) {
      return { content, title: '', setTitle(title) { this.title = title; return this; }, getContent() { return this.content; } };
    } },
    LockService: { getScriptLock() {
      return {
        waitLock(timeoutMs) {
          state.lockWaits.push(timeoutMs);
          if (state.lockTimeout) throw new Error('Lock timeout');
          state.lockDepth++;
        },
        releaseLock() {
          state.lockReleases++;
          if (state.lockDepth > 0) state.lockDepth--;
        }
      };
    } },
    Logger: { log(message) { state.logs.push(String(message)); } },
    Date: FakeDate, JSON, Object, Array, String, Number, Math, Error, RegExp, parseInt, isNaN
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
function commitAll(app) { app.sheets.forEach(sheet => sheet._commit()); }
function post(app, data, options = {}) {
  commitAll(app);
  return JSON.parse(app.sandbox.doPost({
    postData: options.noBody ? undefined : { contents: JSON.stringify(data) },
    parameter: options.parameter || {}
  }).content);
}
function get(app, parameter = {}) {
  commitAll(app);
  return JSON.parse(app.sandbox.doGet({ parameter }).content);
}
function callConfirm(app, token) {
  commitAll(app);
  return JSON.parse(JSON.stringify(app.sandbox.confirmCancelToken(token)));
}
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
  check(() => assert.equal(fixed.globals.includes('sendConfirmEmail_'), false));
  check(() => assert.equal(fixed.globals.includes('sendCancelEmail_'), false));
  check(() => assert.equal(fixed.sandbox.sendConfirmEmail_, undefined));
  check(() => assert.equal(fixed.sandbox.sendCancelEmail_, undefined));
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
  check(() => assert.deepEqual(broadcast, { success: false, error: 'REFRESH_REQUIRED' }));
  check(() => assert.equal(fixed.state.mail.length, 0));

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
  check(() => assert.equal(fixed.state.mail.length, beforeMail));
  const duplicate = post(fixed, { ...newReg, email: 'new@example.test' });
  check(() => assert.deepEqual(duplicate.saved, []));
  check(() => assert.deepEqual(duplicate.duplicates, PRODUCTS));
  check(() => assert.equal(fixed.sheets.get('ฝากแทค').rows.length, beforeRows + 1));
  check(() => assert.equal(fixed.state.mail.length, beforeMail));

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
  check(() => assert.equal(cancelApp.state.mail.length, 1));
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
  check(() => assert.equal(adminDeleteApp.state.mail.length, 0));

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
  htmlApp.sandbox.sendBroadcastEmail_('attack@example.test', attackName, attackName, 'Test', '<p>{name} {product}</p>');
  check(() => assert.equal(htmlApp.state.mail.length, 1));
  check(() => assert.equal(htmlApp.state.mail[0].htmlBody.includes(attackName), false));
  check(() => assert.equal(htmlApp.state.mail[0].htmlBody.includes('<p>&lt;img src=x onerror=1&gt; &lt;img src=x onerror=1&gt;</p>'), true));

  for (const noMailMode of ['mailFailure', 'zeroQuota']) {
    const noMailSeed = {
      'ฝากแทค': [
        ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
        ['Alice Example', 'alice.one@example.test', PRODUCTS[0], '2026-09-01'],
        ['Bob Example', 'bob.two@example.test', PRODUCTS[0], '2026-09-02']
      ]
    };
    const noMailApp = load('google-apps-script-fixed.js', noMailSeed, mutate);
    noMailApp.state.key = KEY;
    const reqCancelRes = post(noMailApp, { action: 'deleteReg', email: 'alice.one@example.test', productName: PRODUCTS[0] });
    check(() => assert.deepEqual(reqCancelRes, { success: true, pending: true }));
    check(() => assert.equal(noMailApp.state.mail.length, 1));
    const existingToken = /action=confirmCancel&amp;token=([a-f0-9]+)/.exec(noMailApp.state.mail[0].htmlBody)[1];

    const mailCallsBefore = noMailApp.state.mailSendLockStates.length;
    const mailLenBefore = noMailApp.state.mail.length;
    if (noMailMode === 'mailFailure') noMailApp.state.mailFailure = true;
    else noMailApp.state.quota = 0;

    const regRes = post(noMailApp, { action: 'register', name: 'Cara Example', email: 'cara@example.test', productNames: [PRODUCTS[0]] });
    check(() => assert.deepEqual(regRes.saved, [PRODUCTS[0]]));
    check(() => assert.equal(noMailApp.sheets.get('ฝากแทค').rows.length, 4));
    check(() => assert.equal(noMailApp.state.mailSendLockStates.length, mailCallsBefore));
    check(() => assert.equal(noMailApp.state.mail.length, mailLenBefore));

    const confirmRes = callConfirm(noMailApp, existingToken);
    check(() => assert.deepEqual(confirmRes, { success: true, removed: 1 }));
    check(() => assert.equal(noMailApp.sheets.get('ฝากแทค').rows.length, 3));
    check(() => assert.equal(noMailApp.state.mailSendLockStates.length, mailCallsBefore));
    check(() => assert.equal(noMailApp.state.mail.length, mailLenBefore));

    const admDelRes = post(noMailApp, { action: 'deleteReg', adminKey: KEY, email: 'bob.two@example.test', productName: PRODUCTS[0] });
    check(() => assert.deepEqual(admDelRes, { success: true, message: 'ลบสำเร็จ', removed: 1 }));
    check(() => assert.equal(noMailApp.sheets.get('ฝากแทค').rows.length, 2));
    check(() => assert.equal(noMailApp.state.mailSendLockStates.length, mailCallsBefore));
    check(() => assert.equal(noMailApp.state.mail.length, mailLenBefore));
  }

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

function expectedRecipientKey(email, campaignId) {
  const normalized = String(email || '').trim().toLowerCase();
  return 'r_' + crypto.createHmac('sha256', campaignId).update(normalized, 'utf8').digest('hex');
}

function runBroadcastTests(check, mutate) {
  // 1. ทุกคำสั่งใหม่: ไม่มีคีย์ คีย์ผิด ไม่มี body และยังไม่ตั้ง ADMIN_KEY ต้องถูกปฏิเสธก่อนเปิดชีต
  const broadcastActions = [
    { action: 'broadcastStatus', productName: PRODUCTS[0] },
    { action: 'broadcastStart', productName: PRODUCTS[0], emailSubject: 'เปิดรอบ', emailBody: 'รายละเอียด', lastCampaignId: '' },
    { action: 'broadcastContinue', campaignId: 'c_missing' },
    { action: 'broadcastResolve', campaignId: 'c_missing', recipientKey: 'r_missing', decision: 'skip' },
    { action: 'broadcastClose', campaignId: 'c_missing' }
  ];
  const broadcastUnset = load('google-apps-script-fixed.js', registrationSeed, mutate);
  for (const act of broadcastActions) {
    check(() => denied(post(broadcastUnset, { ...act, adminKey: KEY })));
    check(() => assert.equal(broadcastUnset.state.opens, 0));
    check(() => assert.equal(broadcastUnset.state.mail.length, 0));
  }
  const broadcastAuth = load('google-apps-script-fixed.js', registrationSeed, mutate);
  broadcastAuth.state.key = KEY;
  for (const act of broadcastActions) {
    check(() => denied(post(broadcastAuth, act)));
    check(() => denied(post(broadcastAuth, { ...act, adminKey: 'invalid-' + KEY })));
    check(() => denied(post(broadcastAuth, { ...act, adminKey: KEY }, { noBody: true, parameter: { action: act.action, adminKey: KEY } })));
    check(() => denied(post(broadcastAuth, { ...act, adminKey: KEY }, { noBody: true, parameter: { payload: JSON.stringify({ ...act, adminKey: KEY }) } })));
    check(() => denied(post(broadcastAuth, act, { parameter: { action: act.action, adminKey: KEY } })));
    check(() => assert.equal(broadcastAuth.state.opens, 0));
    check(() => assert.equal(broadcastAuth.state.mail.length, 0));
  }
  const oldBroadcast = post(broadcastAuth, { action: 'broadcast', adminKey: KEY, productName: PRODUCTS[0], emailSubject: 'Test', emailBody: 'Test' });
  check(() => assert.deepEqual(oldBroadcast, { success: false, error: 'REFRESH_REQUIRED' }));
  check(() => assert.equal(broadcastAuth.state.opens, 0));
  check(() => assert.equal(broadcastAuth.state.mail.length, 0));

  // 2. status ไม่สร้างแท็บ เขียนข้อมูล หรือส่งเมล และสินค้าที่ไม่รู้จักได้ UNKNOWN_PRODUCT
  const statusApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  statusApp.state.key = KEY;
  const regSnapshot = JSON.stringify(statusApp.sheets.get('ฝากแทค').rows);
  const statusRes = post(statusApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
  check(() => assert.deepEqual(statusRes, {
    success: true,
    status: {
      productName: PRODUCTS[0], quotaLeft: 100, reserve: 10, sendable: 90,
      total: 2, running: false, lastCampaign: null
    }
  }));
  const aliasStatusRes = post(statusApp, { action: 'broadcastStatus', adminKey: KEY, productName: 'mnlpjt1xshaa6' });
  check(() => assert.equal(aliasStatusRes.success, true));
  check(() => assert.equal(aliasStatusRes.status.productName, PRODUCTS[0]));
  check(() => assert.equal(aliasStatusRes.status.total, 2));
  check(() => assert.equal(statusApp.sheets.has('รอบส่งเมล'), false));
  check(() => assert.equal(statusApp.sheets.has('บันทึกส่งเมล'), false));
  check(() => assert.equal(JSON.stringify(statusApp.sheets.get('ฝากแทค').rows), regSnapshot));
  check(() => assert.equal(Object.keys(statusApp.state.properties).length, 0));
  check(() => assert.equal(statusApp.state.mail.length, 0));

  const emptyStatusApp = load('google-apps-script-fixed.js', {}, mutate);
  emptyStatusApp.state.key = KEY;
  const emptyStatus = post(emptyStatusApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
  check(() => assert.equal(emptyStatus.success, true));
  check(() => assert.equal(emptyStatus.status.total, 0));
  check(() => assert.equal(emptyStatusApp.sheets.size, 0));

  check(() => assert.deepEqual(post(statusApp, { action: 'broadcastStatus', adminKey: KEY, productName: 'Unknown' }), { success: false, error: 'UNKNOWN_PRODUCT' }));
  check(() => assert.deepEqual(post(statusApp, { action: 'broadcastStart', adminKey: KEY, productName: 'Unknown', emailSubject: 'Hi', emailBody: 'Body', lastCampaignId: '' }), { success: false, error: 'UNKNOWN_PRODUCT' }));
  check(() => assert.equal(statusApp.sheets.has('รอบส่งเมล'), false));
  check(() => assert.equal(statusApp.state.mail.length, 0));

  // 3. 148 คน โควตา 100: ชุดแรก 90 เหลือโควตา 10 เมื่อโควตากลับเป็น 100 ชุดสองส่งอีก 58 ทุกคนได้เมลหนึ่งฉบับ รอบเป็น done และ continue ซ้ำไม่ส่งเมล
  const batchRows = [['ชื่อ', 'Email', 'สินค้า', 'วันที่']];
  for (let i = 1; i <= 148; i++) {
    batchRows.push(['User ' + i, 'user' + String(i).padStart(3, '0') + '@example.test', PRODUCTS[0], '2026-11-01']);
  }
  const batchApp = load('google-apps-script-fixed.js', { 'ฝากแทค': batchRows }, mutate);
  batchApp.state.key = KEY;
  batchApp.state.quota = 100;
  const batchStart = post(batchApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'เปิดรอบ {product}', emailBody: 'สวัสดี {name} เปิด 10 ธันวาคม 2569', lastCampaignId: ''
  });
  check(() => assert.equal(batchStart.success, true));
  check(() => assert.deepEqual(batchStart.run, { sent: 90, needsCheck: 0, stopReason: 'quota' }));
  check(() => assert.equal(batchStart.status.quotaLeft, 10));
  check(() => assert.equal(batchStart.status.sendable, 0));
  check(() => assert.equal(batchStart.status.total, 148));
  check(() => assert.equal(batchStart.status.running, false));
  check(() => assert.equal(batchStart.status.lastCampaign.state, 'active'));
  check(() => assert.equal(batchStart.status.lastCampaign.sent, 90));
  check(() => assert.equal(batchStart.status.lastCampaign.remaining, 58));
  check(() => assert.equal(batchStart.status.lastCampaign.skipped, 0));
  check(() => assert.deepEqual(batchStart.status.lastCampaign.needsCheck, []));
  check(() => assert.equal(batchApp.state.mail.length, 90));
  check(() => assert.equal(batchApp.state.quota, 10));

  const batchCid = batchStart.status.lastCampaign.id;
  batchApp.state.quota = 100;
  const batchCont = post(batchApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: batchCid });
  check(() => assert.equal(batchCont.success, true));
  check(() => assert.deepEqual(batchCont.run, { sent: 58, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(batchCont.status.quotaLeft, 42));
  check(() => assert.equal(batchCont.status.sendable, 32));
  check(() => assert.equal(batchCont.status.lastCampaign.state, 'done'));
  check(() => assert.equal(batchCont.status.lastCampaign.sent, 148));
  check(() => assert.equal(batchCont.status.lastCampaign.remaining, 0));
  check(() => assert.deepEqual(batchCont.status.lastCampaign.needsCheck, []));
  check(() => assert.equal(batchApp.state.mail.length, 148));
  check(() => assert.equal(new Set(batchApp.state.mail.map(m => m.to)).size, 148));

  const batchContAgain = post(batchApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: batchCid });
  check(() => assert.deepEqual(batchContAgain, { success: false, error: 'NOT_ACTIVE' }));
  check(() => assert.equal(batchApp.state.mail.length, 148));

  // 4. start ซ้ำด้วย lastCampaignId เดิมได้ STATE_CHANGED ไม่ส่งเมล รอบที่ยัง active ได้ ACTIVE_EXISTS และข้อความของชุดสองเหมือนชุดแรกแม้ continue ส่งข้อความอื่นมา
  const dupStartSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['R1', 'r1@example.test', PRODUCTS[0], '2026-11-01'],
      ['R2', 'r2@example.test', PRODUCTS[0], '2026-11-01'],
      ['R3', 'r3@example.test', PRODUCTS[0], '2026-11-01']
    ],
    'ฝากแทค-Cookie3DPrint': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['C1', 'c1@example.test', PRODUCTS[1], '2026-11-01']
    ]
  };
  const dupStartApp = load('google-apps-script-fixed.js', dupStartSeed, mutate);
  dupStartApp.state.key = KEY;
  dupStartApp.state.quota = 11;
  const firstStart = post(dupStartApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'หัวเรื่องจริง {product}', emailBody: 'เนื้อหาจริง {name}', lastCampaignId: ''
  });
  check(() => assert.equal(firstStart.success, true));
  check(() => assert.deepEqual(firstStart.run, { sent: 1, needsCheck: 0, stopReason: 'quota' }));
  const firstCid = firstStart.status.lastCampaign.id;

  const staleStart = post(dupStartApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'หัวเรื่องใหม่', emailBody: 'เนื้อหาใหม่', lastCampaignId: ''
  });
  check(() => assert.deepEqual(staleStart, { success: false, error: 'STATE_CHANGED' }));
  check(() => assert.equal(dupStartApp.state.mail.length, 1));
  check(() => assert.equal(dupStartApp.sheets.get('รอบส่งเมล').rows.length, 2));

  const activeExistsStart = post(dupStartApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'หัวเรื่องใหม่', emailBody: 'เนื้อหาใหม่', lastCampaignId: firstCid
  });
  check(() => assert.deepEqual(activeExistsStart, { success: false, error: 'ACTIVE_EXISTS' }));
  check(() => assert.equal(dupStartApp.state.mail.length, 1));
  check(() => assert.equal(dupStartApp.sheets.get('รอบส่งเมล').rows.length, 2));

  dupStartApp.state.quota = 100;
  const tamperedCont = post(dupStartApp, {
    action: 'broadcastContinue', adminKey: KEY, campaignId: firstCid,
    productName: PRODUCTS[1], emailSubject: 'หัวเรื่องปลอม', emailBody: 'เนื้อหาปลอม'
  });
  check(() => assert.equal(tamperedCont.success, true));
  check(() => assert.deepEqual(tamperedCont.run, { sent: 2, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(dupStartApp.state.mail.length, 3));
  check(() => assert.equal(dupStartApp.state.mail[1].to, 'r2@example.test'));
  check(() => assert.equal(dupStartApp.state.mail[2].to, 'r3@example.test'));
  check(() => assert.equal(dupStartApp.state.mail[1].subject, 'หัวเรื่องจริง ' + PRODUCTS[0]));
  check(() => assert.equal(dupStartApp.state.mail[1].htmlBody.includes('เนื้อหาจริง R2'), true));
  check(() => assert.equal(dupStartApp.state.mail[1].htmlBody.includes('เนื้อหาปลอม'), false));
  check(() => assert.equal(tamperedCont.status.lastCampaign.state, 'done'));

  // 5. อีเมลซ้ำที่ต่างแค่ตัวพิมพ์หรือช่องว่างได้ฉบับเดียว คนที่ยกเลิกไม่ได้เมล (รวมคนที่ยกเลิกระหว่างชุด) และคนใหม่ระหว่างรอบได้เมล แต่รอบที่ done ไม่เปิดใหม่
  const dynamicSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['Alice A', '  Alice.One@Example.Test ', PRODUCTS[0], '2026-11-01'],
      ['Alice B', 'alice.one@example.test', 'mnlpjt1xshaa6', '2026-11-02'],
      ['Bob', 'bob@example.test', PRODUCTS[0], '2026-11-03'],
      ['Cara', 'cara@example.test', PRODUCTS[0], '2026-11-04'],
      ['Dan', 'dan@example.test', PRODUCTS[0], '2026-11-05']
    ]
  };
  const dynApp = load('google-apps-script-fixed.js', dynamicSeed, mutate);
  dynApp.state.key = KEY;
  const dynStatus = post(dynApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
  check(() => assert.equal(dynStatus.status.total, 4));

  dynApp.state.quota = 11;
  const dynStart = post(dynApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'เปิดรอบแล้ว', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.deepEqual(dynStart.run, { sent: 1, needsCheck: 0, stopReason: 'quota' }));
  check(() => assert.equal(dynApp.state.mail[0].to, 'alice.one@example.test'));
  const dynCid = dynStart.status.lastCampaign.id;

  const delBob = post(dynApp, { action: 'deleteReg', adminKey: KEY, email: 'BOB@example.test', productName: PRODUCTS[0] });
  check(() => assert.equal(delBob.removed, 1));
  const regEve = post(dynApp, { action: 'register', name: 'Eve', email: 'eve@example.test', productNames: [PRODUCTS[0]] });
  check(() => assert.deepEqual(regEve.saved, [PRODUCTS[0]]));

  const mailCountBeforeDynCont = dynApp.state.mail.length;
  dynApp.state.quota = 100;
  let removedDanMidBatch = false;
  dynApp.state.beforeSendEmail = mail => {
    if (!removedDanMidBatch && mail.to === 'cara@example.test') {
      removedDanMidBatch = true;
      const regSheet = dynApp.sheets.get('ฝากแทค');
      regSheet.rows = regSheet.rows.filter(r => String(r[1]).trim().toLowerCase() !== 'dan@example.test');
    }
  };
  const dynCont = post(dynApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: dynCid });
  dynApp.state.beforeSendEmail = null;
  check(() => assert.equal(dynCont.success, true));
  check(() => assert.deepEqual(dynCont.run, { sent: 2, needsCheck: 0, stopReason: 'complete' }));
  const dynContMails = dynApp.state.mail.slice(mailCountBeforeDynCont).map(m => m.to);
  check(() => assert.deepEqual(dynContMails, ['cara@example.test', 'eve@example.test']));
  check(() => assert.equal(dynCont.status.lastCampaign.state, 'done'));
  check(() => assert.equal(dynCont.status.lastCampaign.sent, 3));

  post(dynApp, { action: 'register', name: 'Frank', email: 'frank@example.test', productNames: [PRODUCTS[0]] });
  const afterDoneStatus = post(dynApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
  check(() => assert.equal(afterDoneStatus.status.total, 4));
  check(() => assert.equal(afterDoneStatus.status.lastCampaign.state, 'done'));
  check(() => assert.equal(afterDoneStatus.status.lastCampaign.remaining, 0));
  check(() => assert.deepEqual(afterDoneStatus.status.lastCampaign.needsCheck, []));
  const mailBeforeReopenTry = dynApp.state.mail.length;
  check(() => assert.deepEqual(post(dynApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: dynCid }), { success: false, error: 'NOT_ACTIVE' }));
  check(() => assert.equal(dynApp.state.mail.length, mailBeforeReopenTry));

  // 6. flush ก่อนส่งล้ม = ไม่ส่งเมลคนนั้น · ส่งสำเร็จแต่เขียน sent ไม่ได้ = ต้องเช็กและไม่ส่งซ้ำ · เมล throw = check และ 3 คนติดกันแล้วหยุด · ครบ 4 นาทีแล้วหยุด
  const preFlushSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['P1', 'p1@example.test', PRODUCTS[0], '2026-11-01'],
      ['P2', 'p2@example.test', PRODUCTS[0], '2026-11-02']
    ]
  };
  const preFlushApp = load('google-apps-script-fixed.js', preFlushSeed, mutate);
  preFlushApp.state.key = KEY;
  preFlushApp.state.flushFailure = s => s.flushes === 2;
  const preFlushRes = post(preFlushApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  preFlushApp.state.flushFailure = false;
  check(() => assert.equal(preFlushRes.success, true));
  check(() => assert.deepEqual(preFlushRes.run, { sent: 0, needsCheck: 0, stopReason: 'errors' }));
  check(() => assert.equal(preFlushApp.state.mail.length, 0));
  check(() => assert.equal(preFlushRes.status.lastCampaign.remaining, 2));
  check(() => assert.deepEqual(preFlushRes.status.lastCampaign.needsCheck, []));
  const preFlushCont = post(preFlushApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: preFlushRes.status.lastCampaign.id });
  check(() => assert.deepEqual(preFlushCont.run, { sent: 2, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(preFlushApp.state.mail.length, 2));

  const postFlushApp = load('google-apps-script-fixed.js', preFlushSeed, mutate);
  postFlushApp.state.key = KEY;
  postFlushApp.state.flushFailure = s => s.flushes === 3;
  const postFlushRes = post(postFlushApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  postFlushApp.state.flushFailure = false;
  check(() => assert.equal(postFlushRes.success, true));
  check(() => assert.deepEqual(postFlushRes.run, { sent: 1, needsCheck: 1, stopReason: 'errors' }));
  check(() => assert.equal(postFlushApp.state.mail.length, 1));
  check(() => assert.equal(postFlushApp.state.mail[0].to, 'p1@example.test'));
  check(() => assert.equal(postFlushRes.status.lastCampaign.state, 'active'));
  check(() => assert.equal(postFlushRes.status.lastCampaign.sent, 0));
  check(() => assert.equal(postFlushRes.status.lastCampaign.remaining, 1));
  check(() => assert.equal(postFlushRes.status.lastCampaign.needsCheck.length, 1));
  check(() => assert.equal(postFlushRes.status.lastCampaign.needsCheck[0].email, 'p1@example.test'));
  check(() => assert.equal(postFlushApp.sheets.get('บันทึกส่งเมล').rows[1][2], 'sending'));

  const postFlushCont = post(postFlushApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: postFlushRes.status.lastCampaign.id });
  check(() => assert.equal(postFlushCont.success, true));
  check(() => assert.deepEqual(postFlushCont.run, { sent: 1, needsCheck: 0, stopReason: 'needsCheck' }));
  check(() => assert.equal(postFlushApp.state.mail.length, 2));
  check(() => assert.equal(postFlushApp.state.mail[1].to, 'p2@example.test'));
  check(() => assert.equal(postFlushCont.status.lastCampaign.state, 'active'));
  check(() => assert.equal(postFlushCont.status.lastCampaign.needsCheck.length, 1));

  const fiveRows = [['ชื่อ', 'Email', 'สินค้า', 'วันที่']];
  for (let i = 1; i <= 5; i++) fiveRows.push(['M' + i, 'm' + i + '@example.test', PRODUCTS[0], '2026-11-01']);
  const errApp = load('google-apps-script-fixed.js', { 'ฝากแทค': fiveRows }, mutate);
  errApp.state.key = KEY;
  let mailAttempts = 0;
  errApp.state.mailFailure = () => {
    mailAttempts++;
    return mailAttempts <= 3;
  };
  const errStart = post(errApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.equal(errStart.success, true));
  check(() => assert.deepEqual(errStart.run, { sent: 0, needsCheck: 3, stopReason: 'errors' }));
  check(() => assert.equal(errApp.state.mail.length, 0));
  check(() => assert.equal(errApp.sheets.get('บันทึกส่งเมล').rows.length, 4));
  check(() => assert.deepEqual(errApp.sheets.get('บันทึกส่งเมล').rows.slice(1).map(r => r[2]), ['check', 'check', 'check']));
  check(() => assert.equal(errStart.status.lastCampaign.needsCheck.length, 3));
  check(() => assert.equal(errStart.status.lastCampaign.remaining, 2));

  const nonConsecApp = load('google-apps-script-fixed.js', { 'ฝากแทค': fiveRows }, mutate);
  nonConsecApp.state.key = KEY;
  let ncCalls = 0;
  nonConsecApp.state.mailFailure = () => {
    ncCalls++;
    return ncCalls === 1 || ncCalls === 3 || ncCalls === 4;
  };
  const ncRes = post(nonConsecApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.deepEqual(ncRes.run, { sent: 2, needsCheck: 3, stopReason: 'needsCheck' }));
  check(() => assert.equal(ncRes.status.lastCampaign.state, 'active'));

  const timeApp = load('google-apps-script-fixed.js', { 'ฝากแทค': fiveRows }, mutate);
  timeApp.state.key = KEY;
  let sentBeforeTimeout = 0;
  timeApp.state.beforeSendEmail = () => {
    sentBeforeTimeout++;
    if (sentBeforeTimeout === 2) timeApp.state.now += 4 * 60 * 1000;
  };
  const timeRes = post(timeApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.deepEqual(timeRes.run, { sent: 2, needsCheck: 0, stopReason: 'time' }));
  check(() => assert.equal(timeApp.state.mail.length, 2));
  check(() => assert.equal(timeRes.status.lastCampaign.state, 'active'));
  check(() => assert.equal(timeRes.status.lastCampaign.remaining, 3));

  // 7. resolve ไม่ส่งเมล, skip ไม่ส่งอีก, retry ส่งหนึ่งครั้งตอน continue และใช้แถวเดิม, แถวที่เป็น sent เปลี่ยนไม่ได้, key หรือ decision ผิดไม่เปลี่ยนข้อมูล และแก้คนสุดท้ายแล้วรอบเป็น done
  const resolveSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['R1', 'res1@example.test', PRODUCTS[0], '2026-11-01'],
      ['R2', 'res2@example.test', PRODUCTS[0], '2026-11-02'],
      ['R3', 'res3@example.test', PRODUCTS[0], '2026-11-03']
    ]
  };
  const resApp = load('google-apps-script-fixed.js', resolveSeed, mutate);
  resApp.state.key = KEY;
  resApp.state.mailFailure = mail => mail.to !== 'res1@example.test';
  const resStart = post(resApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  resApp.state.mailFailure = false;
  check(() => assert.deepEqual(resStart.run, { sent: 1, needsCheck: 2, stopReason: 'needsCheck' }));
  check(() => assert.equal(resApp.state.mail.length, 1));
  const resCid = resStart.status.lastCampaign.id;
  const k1 = expectedRecipientKey('res1@example.test', resCid);
  const k2 = expectedRecipientKey('res2@example.test', resCid);
  const k3 = expectedRecipientKey('res3@example.test', resCid);

  const logSnapshotBeforeInvalid = JSON.stringify(resApp.sheets.get('บันทึกส่งเมล').rows);
  check(() => assert.deepEqual(post(resApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: resCid, recipientKey: k2, decision: 'send' }), { success: false, error: 'INVALID_DECISION' }));
  check(() => assert.deepEqual(post(resApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: resCid, recipientKey: 'r_unknown', decision: 'skip' }), { success: false, error: 'NOT_FOUND' }));
  check(() => assert.deepEqual(post(resApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: resCid, recipientKey: k1, decision: 'skip' }), { success: false, error: 'STATE_CHANGED' }));
  check(() => assert.equal(JSON.stringify(resApp.sheets.get('บันทึกส่งเมล').rows), logSnapshotBeforeInvalid));
  check(() => assert.equal(resApp.state.mail.length, 1));

  const skipR2 = post(resApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: resCid, recipientKey: k2, decision: 'skip' });
  check(() => assert.equal(skipR2.success, true));
  check(() => assert.equal(resApp.state.mail.length, 1));
  check(() => assert.equal(skipR2.status.lastCampaign.skipped, 1));
  check(() => assert.equal(skipR2.status.lastCampaign.needsCheck.length, 1));
  check(() => assert.equal(skipR2.status.lastCampaign.state, 'active'));

  const retryR3 = post(resApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: resCid, recipientKey: k3, decision: 'retry' });
  check(() => assert.equal(retryR3.success, true));
  check(() => assert.equal(resApp.state.mail.length, 1));
  check(() => assert.equal(retryR3.status.lastCampaign.remaining, 1));
  check(() => assert.deepEqual(retryR3.status.lastCampaign.needsCheck, []));
  check(() => assert.equal(retryR3.status.lastCampaign.state, 'active'));

  const logRowsBeforeRetryCont = resApp.sheets.get('บันทึกส่งเมล').rows.length;
  const r3RowIndexBefore = resApp.sheets.get('บันทึกส่งเมล').rows.findIndex(r => r[1] === k3);
  const resCont = post(resApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: resCid });
  check(() => assert.equal(resCont.success, true));
  check(() => assert.deepEqual(resCont.run, { sent: 1, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(resApp.state.mail.length, 2));
  check(() => assert.equal(resApp.state.mail[1].to, 'res3@example.test'));
  check(() => assert.equal(resApp.sheets.get('บันทึกส่งเมล').rows.length, logRowsBeforeRetryCont));
  check(() => assert.equal(resApp.sheets.get('บันทึกส่งเมล').rows[r3RowIndexBefore][2], 'sent'));
  check(() => assert.equal(resCont.status.lastCampaign.state, 'done'));
  check(() => assert.equal(resCont.status.lastCampaign.sent, 2));
  check(() => assert.equal(resCont.status.lastCampaign.skipped, 1));

  const finalResolveApp = load('google-apps-script-fixed.js', {
    'ฝากแทค': [['ชื่อ', 'Email', 'สินค้า', 'วันที่'], ['Only', 'only@example.test', PRODUCTS[0], '2026-11-01']]
  }, mutate);
  finalResolveApp.state.key = KEY;
  finalResolveApp.state.mailFailure = true;
  const frStart = post(finalResolveApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'ทดสอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  finalResolveApp.state.mailFailure = false;
  check(() => assert.deepEqual(frStart.run, { sent: 0, needsCheck: 1, stopReason: 'needsCheck' }));
  check(() => assert.deepEqual(
    post(finalResolveApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: frStart.status.lastCampaign.id }).run,
    { sent: 0, needsCheck: 0, stopReason: 'needsCheck' }
  ));
  check(() => assert.equal(finalResolveApp.state.mail.length, 0));
  const frDone = post(finalResolveApp, {
    action: 'broadcastResolve', adminKey: KEY,
    campaignId: frStart.status.lastCampaign.id,
    recipientKey: frStart.status.lastCampaign.needsCheck[0].key,
    decision: 'skip'
  });
  check(() => assert.equal(frDone.success, true));
  check(() => assert.equal(frDone.status.lastCampaign.state, 'done'));
  check(() => assert.equal(frDone.status.lastCampaign.skipped, 1));
  check(() => assert.equal(frDone.status.lastCampaign.remaining, 0));
  check(() => assert.deepEqual(frDone.status.lastCampaign.needsCheck, []));
  check(() => assert.equal(finalResolveApp.state.mail.length, 0));

  // 8. lease ที่ยังไม่หมดอายุหรืออ่านไม่ได้: start, continue, resolve, close ได้ BUSY ไม่เปลี่ยนข้อมูล status ขึ้น running และ needsCheck เป็น []
  //    หมดอายุแล้วแถว sending ขึ้นให้เช็ก · การจบงานลบเฉพาะ lease ของตัวเองและไม่แตะ property อื่น · ขณะ sendEmail ทำงานต้องไม่มี script lock ค้าง
  const leaseCid = 'c_lease_1';
  const leaseKey = expectedRecipientKey('alice.one@example.test', leaseCid);
  const leaseSeed = {
    'ฝากแทค': [
      ['ชื่อ', 'Email', 'สินค้า', 'วันที่'],
      ['Alice', 'alice.one@example.test', PRODUCTS[0], '2026-11-01'],
      ['Bob', 'bob.two@example.test', PRODUCTS[0], '2026-11-02']
    ],
    'รอบส่งเมล': [
      ['campaignId', 'productName', 'message', 'state', 'createdAt'],
      [leaseCid, PRODUCTS[0], JSON.stringify({ subject: 'S', body: 'B' }), 'active', new Date('2026-11-01T00:00:00.000Z')]
    ],
    'บันทึกส่งเมล': [
      ['campaignId', 'recipientKey', 'state', 'updatedAt'],
      [leaseCid, leaseKey, 'sending', '2026-11-01T00:01:00.000Z']
    ]
  };
  for (const badLease of [
    JSON.stringify({ runId: 'other-run', until: Date.now() + 60000 }),
    'not-valid-json',
    JSON.stringify({ runId: 123, until: 'nope' })
  ]) {
    const busyApp = load('google-apps-script-fixed.js', leaseSeed, mutate);
    busyApp.state.key = KEY;
    busyApp.state.properties.BROADCAST_LEASE = badLease;
    busyApp.state.properties.CANCEL_CONFIRM_URL = 'https://script.google.com/macros/s/test/exec';
    const beforeLog = JSON.stringify(busyApp.sheets.get('บันทึกส่งเมล').rows);
    const beforeCamp = JSON.stringify(busyApp.sheets.get('รอบส่งเมล').rows);

    check(() => assert.deepEqual(post(busyApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[1], emailSubject: 'S', emailBody: 'B', lastCampaignId: '' }), { success: false, error: 'BUSY' }));
    check(() => assert.deepEqual(post(busyApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: leaseCid }), { success: false, error: 'BUSY' }));
    check(() => assert.deepEqual(post(busyApp, { action: 'broadcastResolve', adminKey: KEY, campaignId: leaseCid, recipientKey: leaseKey, decision: 'skip' }), { success: false, error: 'BUSY' }));
    check(() => assert.deepEqual(post(busyApp, { action: 'broadcastClose', adminKey: KEY, campaignId: leaseCid }), { success: false, error: 'BUSY' }));
    const busyStatus = post(busyApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
    check(() => assert.equal(busyStatus.status.running, true));
    check(() => assert.deepEqual(busyStatus.status.lastCampaign.needsCheck, []));
    check(() => assert.equal(busyStatus.status.lastCampaign.createdAt, '2026-11-01T00:00:00.000Z'));
    check(() => assert.equal(JSON.stringify(busyApp.sheets.get('บันทึกส่งเมล').rows), beforeLog));
    check(() => assert.equal(JSON.stringify(busyApp.sheets.get('รอบส่งเมล').rows), beforeCamp));
    check(() => assert.equal(busyApp.state.properties.BROADCAST_LEASE, badLease));
    check(() => assert.equal(busyApp.state.mail.length, 0));
  }

  const expiredLeaseApp = load('google-apps-script-fixed.js', leaseSeed, mutate);
  expiredLeaseApp.state.key = KEY;
  expiredLeaseApp.state.properties.BROADCAST_LEASE = JSON.stringify({ runId: 'stale-run', until: expiredLeaseApp.state.now - 1 });
  const expStatus = post(expiredLeaseApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[0] });
  check(() => assert.equal(expStatus.status.running, false));
  check(() => assert.equal(expStatus.status.lastCampaign.needsCheck.length, 1));
  check(() => assert.equal(expStatus.status.lastCampaign.needsCheck[0].email, 'alice.one@example.test'));
  check(() => assert.equal(expStatus.status.lastCampaign.needsCheck[0].key, leaseKey));

  const ownLeaseApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  ownLeaseApp.state.key = KEY;
  ownLeaseApp.state.properties.CANCEL_CONFIRM_URL = 'https://script.google.com/macros/s/test/exec';
  const ownLeaseRes = post(ownLeaseApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'เปิดรอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.equal(ownLeaseRes.success, true));
  check(() => assert.equal(Object.prototype.hasOwnProperty.call(ownLeaseApp.state.properties, 'BROADCAST_LEASE'), false));
  check(() => assert.equal(ownLeaseApp.state.properties.CANCEL_CONFIRM_URL, 'https://script.google.com/macros/s/test/exec'));
  check(() => assert.deepEqual(ownLeaseApp.state.mailSendLockStates, [false, false]));
  check(() => assert.equal(ownLeaseApp.state.lockDepth, 0));

  const foreignLeaseApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  foreignLeaseApp.state.key = KEY;
  foreignLeaseApp.state.properties.CANCEL_CONFIRM_URL = 'https://script.google.com/macros/s/test/exec';
  const foreignLease = JSON.stringify({ runId: 'foreign-run', until: foreignLeaseApp.state.now + 60000 });
  foreignLeaseApp.state.beforeSendEmail = () => {
    foreignLeaseApp.state.properties.BROADCAST_LEASE = foreignLease;
  };
  const foreignRes = post(foreignLeaseApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'เปิดรอบ', emailBody: 'สวัสดี {name}', lastCampaignId: ''
  });
  check(() => assert.equal(foreignRes.success, true));
  check(() => assert.equal(foreignLeaseApp.state.properties.BROADCAST_LEASE, foreignLease));
  check(() => assert.equal(foreignLeaseApp.state.properties.CANCEL_CONFIRM_URL, 'https://script.google.com/macros/s/test/exec'));

  const lockFailApp = load('google-apps-script-fixed.js', leaseSeed, mutate);
  lockFailApp.state.key = KEY;
  lockFailApp.state.lockTimeout = true;
  check(() => assert.deepEqual(post(lockFailApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[1], emailSubject: 'S', emailBody: 'B', lastCampaignId: '' }), { success: false, error: 'BUSY' }));
  check(() => assert.deepEqual(post(lockFailApp, { action: 'broadcastClose', adminKey: KEY, campaignId: leaseCid }), { success: false, error: 'BUSY' }));

  // 9. แท็บบันทึกไม่มีชื่อหรืออีเมล, API สาธารณะไม่มีข้อมูลจากสองแท็บใหม่, ข้อความว่าง ยาวเกิน หรือยังมี {date} และโควตาไม่เกิน 10 ไม่สร้างรอบ
  const privacyApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  privacyApp.state.key = KEY;
  privacyApp.state.quota = 100;
  let privCount = 0;
  privacyApp.state.mailFailure = () => { privCount++; return privCount === 2; };
  const privRes = post(privacyApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'SECRET_CAMPAIGN_SUBJECT', emailBody: 'SECRET_CAMPAIGN_BODY', lastCampaignId: ''
  });
  privacyApp.state.mailFailure = false;
  const privCid = privRes.status.lastCampaign.id;
  const logText = JSON.stringify(privacyApp.sheets.get('บันทึกส่งเมล').rows);
  check(() => assert.equal(logText.includes('@'), false));
  check(() => assert.equal(logText.includes('Alice'), false));
  check(() => assert.equal(logText.includes('Bob'), false));
  check(() => assert.equal(logText.includes('alice.one'), false));
  check(() => assert.equal(logText.includes('bob.two'), false));
  check(() => assert.equal(privacyApp.sheets.get('บันทึกส่งเมล').rows[1][1], expectedRecipientKey('alice.one@example.test', privCid)));
  check(() => assert.equal(privacyApp.sheets.get('บันทึกส่งเมล').rows[2][1], expectedRecipientKey('bob.two@example.test', privCid)));
  check(() => assert.equal(privacyApp.state.logs.some(line => line.includes('@')), false));

  privacyApp.state.key = 'rotated-' + KEY;
  const rotatedStatus = post(privacyApp, { action: 'broadcastStatus', adminKey: privacyApp.state.key, productName: PRODUCTS[0] });
  check(() => assert.equal(rotatedStatus.status.lastCampaign.sent, 1));
  check(() => assert.equal(rotatedStatus.status.lastCampaign.needsCheck.length, 1));

  for (const publicResp of [
    get(privacyApp, {}),
    get(privacyApp, { action: 'getCounts' }),
    post(privacyApp, { action: 'getCounts' }),
    post(privacyApp, { action: 'lookupByEmail', email: 'alice.one@example.test' }),
    post(privacyApp, { action: 'lookupByName', name: 'Alice' })
  ]) {
    const serialized = JSON.stringify(publicResp);
    check(() => assert.equal(serialized.includes('SECRET_CAMPAIGN'), false));
    check(() => assert.equal(serialized.includes(privCid), false));
    check(() => assert.equal(serialized.includes('รอบส่งเมล'), false));
    check(() => assert.equal(serialized.includes('บันทึกส่งเมล'), false));
    check(() => assert.equal(serialized.includes('r_'), false));
  }

  const invalidCases = [
    { emailSubject: '', emailBody: 'Valid body' },
    { emailSubject: '   ', emailBody: 'Valid body' },
    { emailSubject: 'Line1\nLine2', emailBody: 'Valid body' },
    { emailSubject: 'a'.repeat(251), emailBody: 'Valid body' },
    { emailSubject: 'Valid subject', emailBody: '' },
    { emailSubject: 'Valid subject', emailBody: '   ' },
    { emailSubject: 'Valid subject', emailBody: 'a'.repeat(10001) },
    { emailSubject: 'เปิดรอบ {date}', emailBody: 'Valid body' },
    { emailSubject: 'Valid subject', emailBody: 'เปิดวันที่ {date}' }
  ];
  const validationApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  validationApp.state.key = KEY;
  for (const msg of invalidCases) {
    const res = post(validationApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0], ...msg, lastCampaignId: '' });
    check(() => assert.deepEqual(res, { success: false, error: 'INVALID_MESSAGE' }));
  }
  for (const lowQuota of [10, 0]) {
    validationApp.state.quota = lowQuota;
    const res = post(validationApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0], emailSubject: 'Valid', emailBody: 'Valid', lastCampaignId: '' });
    check(() => assert.deepEqual(res, { success: false, error: 'NO_QUOTA' }));
  }
  const emptyProductApp = load('google-apps-script-fixed.js', {}, mutate);
  emptyProductApp.state.key = KEY;
  check(() => assert.deepEqual(
    post(emptyProductApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0], emailSubject: 'Valid', emailBody: 'Valid', lastCampaignId: '' }),
    { success: false, error: 'NO_RECIPIENTS' }
  ));
  check(() => assert.equal(validationApp.sheets.has('รอบส่งเมล'), false));
  check(() => assert.equal(validationApp.sheets.has('บันทึกส่งเมล'), false));
  check(() => assert.equal(Object.keys(validationApp.state.properties).length, 0));
  check(() => assert.equal(validationApp.state.mail.length, 0));

  // 10. close แล้ว continue ได้ NOT_ACTIVE และเริ่มรอบใหม่ได้เมื่อส่ง id ล่าสุด · รอบของสินค้าหนึ่งไม่กระทบอีกสินค้า
  const multiApp = load('google-apps-script-fixed.js', registrationSeed, mutate);
  multiApp.state.key = KEY;

  multiApp.state.quota = 11;
  const startCotton = post(multiApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'Cotton รอบ 1', emailBody: 'แจ้งเตือน Cotton {name}', lastCampaignId: ''
  });
  check(() => assert.equal(startCotton.success, true));
  check(() => assert.equal(startCotton.status.lastCampaign.state, 'active'));
  const cottonCid1 = startCotton.status.lastCampaign.id;

  multiApp.state.quota = 11;
  const startCookie = post(multiApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[1],
    emailSubject: 'Cookie รอบ 1', emailBody: 'แจ้งเตือน Cookie {name}', lastCampaignId: ''
  });
  check(() => assert.equal(startCookie.success, true));
  check(() => assert.equal(startCookie.status.lastCampaign.state, 'active'));
  const cookieCid1 = startCookie.status.lastCampaign.id;

  const closedCotton = post(multiApp, { action: 'broadcastClose', adminKey: KEY, campaignId: cottonCid1 });
  check(() => assert.equal(closedCotton.success, true));
  check(() => assert.equal(closedCotton.status.lastCampaign.id, cottonCid1));
  check(() => assert.equal(closedCotton.status.lastCampaign.state, 'closed'));
  check(() => assert.equal(closedCotton.status.lastCampaign.remaining, 0));
  check(() => assert.deepEqual(closedCotton.status.lastCampaign.needsCheck, []));

  check(() => assert.deepEqual(post(multiApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: cottonCid1 }), { success: false, error: 'NOT_ACTIVE' }));
  const cookieStillActive = post(multiApp, { action: 'broadcastStatus', adminKey: KEY, productName: PRODUCTS[1] });
  check(() => assert.equal(cookieStillActive.status.lastCampaign.id, cookieCid1));
  check(() => assert.equal(cookieStillActive.status.lastCampaign.state, 'active'));
  check(() => assert.equal(cookieStillActive.status.lastCampaign.remaining, 1));

  check(() => assert.deepEqual(
    post(multiApp, { action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0], emailSubject: 'Cotton รอบ 2', emailBody: 'ใหม่', lastCampaignId: '' }),
    { success: false, error: 'STATE_CHANGED' }
  ));

  multiApp.state.quota = 100;
  const mailBeforeCotton2 = multiApp.state.mail.length;
  const startCotton2 = post(multiApp, {
    action: 'broadcastStart', adminKey: KEY, productName: PRODUCTS[0],
    emailSubject: 'Cotton รอบ 2', emailBody: 'แจ้งเตือนรอบใหม่ {name}', lastCampaignId: cottonCid1
  });
  check(() => assert.equal(startCotton2.success, true));
  check(() => assert.deepEqual(startCotton2.run, { sent: 2, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(startCotton2.status.lastCampaign.state, 'done'));
  check(() => assert.notEqual(startCotton2.status.lastCampaign.id, cottonCid1));
  check(() => assert.deepEqual(multiApp.state.mail.slice(mailBeforeCotton2).map(m => m.to), ['alice.one@example.test', 'bob.two@example.test']));

  const contCookie = post(multiApp, { action: 'broadcastContinue', adminKey: KEY, campaignId: cookieCid1 });
  check(() => assert.equal(contCookie.success, true));
  check(() => assert.deepEqual(contCookie.run, { sent: 1, needsCheck: 0, stopReason: 'complete' }));
  check(() => assert.equal(contCookie.status.lastCampaign.state, 'done'));
  check(() => assert.equal(contCookie.status.lastCampaign.sent, 2));
}

  runBroadcastTests(check, mutate);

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

