/**
 * Resort Expense Tracker: Apps Script backend (step 1)
 *
 * Paste this file into the Apps Script editor that is attached to your Google Sheet
 * (Extensions > Apps Script). It:
 *   - verifies the Google sign-in token sent by the web app,
 *   - checks the person's email against the allowlist in the Config tab,
 *   - returns the category list.
 *
 * Secrets (GOOGLE_CLIENT_ID now, GEMINI_API_KEY and GROQ_API_KEY later) live in
 * Project Settings > Script Properties. Never put them in this file.
 */

var SHEET_EXPENSES = 'Expenses';
var SHEET_CONFIG = 'Config';

var EXPENSE_HEADERS = [
  'id', 'date', 'amount', 'merchant', 'category', 'payment_mode', 'paid_to',
  'paid_by', 'source', 'notes', 'confidence', 'status', 'hash', 'created_at'
];

var DEFAULT_CATEGORIES = [
  'Groceries & Kitchen',
  'Housekeeping & Guest Supplies',
  'Utilities',
  'Maintenance & Repairs',
  'Staff & Labour',
  'Miscellaneous & Contingency'
];

// Config tab layout: column A = categories, column C = allowed emails (row 1 is the header).
var CONFIG_CATEGORY_COL = 1;
var CONFIG_EMAIL_COL = 3;

/* ------------------------------------------------------------------ */
/* One-time setup: run this once from the editor (select "setup", Run) */
/* ------------------------------------------------------------------ */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var expenses = ss.getSheetByName(SHEET_EXPENSES) || ss.insertSheet(SHEET_EXPENSES);
  if (expenses.getLastRow() === 0) {
    expenses.getRange(1, 1, 1, EXPENSE_HEADERS.length).setValues([EXPENSE_HEADERS]).setFontWeight('bold');
    expenses.setFrozenRows(1);
  }

  var config = ss.getSheetByName(SHEET_CONFIG) || ss.insertSheet(SHEET_CONFIG);
  if (config.getLastRow() === 0) {
    config.getRange(1, CONFIG_CATEGORY_COL).setValue('Categories').setFontWeight('bold');
    config.getRange(1, CONFIG_EMAIL_COL).setValue('Allowed emails').setFontWeight('bold');
    config.getRange(2, CONFIG_CATEGORY_COL, DEFAULT_CATEGORIES.length, 1)
      .setValues(DEFAULT_CATEGORIES.map(function (c) { return [c]; }));
    // The person who runs setup becomes the first allowed user.
    var owner = Session.getEffectiveUser().getEmail();
    if (owner) config.getRange(2, CONFIG_EMAIL_COL).setValue(owner);
    config.setColumnWidth(CONFIG_CATEGORY_COL, 260);
    config.setColumnWidth(CONFIG_EMAIL_COL, 280);
  }

  // Remove the empty default sheet if it is still there.
  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  Logger.log('Setup complete. Allowed email: ' + Session.getEffectiveUser().getEmail());
}

/* ------------------------------ Web app ----------------------------- */

function doGet() {
  return json_({ ok: true, service: 'resort-expense-tracker' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var user = authenticate_(body.token);

    switch (body.action) {
      case 'whoami':
        return json_({
          ok: true,
          email: user.email,
          name: user.name || user.email,
          categories: getCategories_()
        });
      default:
        throw fail_('unknown_action', 'Unknown action.');
    }
  } catch (err) {
    if (err && err.appCode) {
      return json_({ ok: false, error: err.appCode, message: err.message });
    }
    console.error(err);
    return json_({ ok: false, error: 'server_error', message: 'Something went wrong on the server.' });
  }
}

/* ------------------------------ Helpers ----------------------------- */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, message) {
  var err = new Error(message);
  err.appCode = code;
  return err;
}

/**
 * Verifies a Google ID token and checks the email against the Config tab.
 * Returns { email, name }. Throws a coded error otherwise.
 */
function authenticate_(idToken) {
  if (!idToken) throw fail_('invalid_token', 'Please sign in.');

  var clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
  if (!clientId) throw fail_('server_error', 'GOOGLE_CLIENT_ID is not set in Script Properties.');

  var info = verifyIdToken_(idToken, clientId);
  var email = String(info.email || '').toLowerCase();

  if (!isAllowed_(email)) {
    throw fail_('not_allowed', email + ' is not on the allowed list.');
  }
  return { email: email, name: info.name || '' };
}

function verifyIdToken_(idToken, clientId) {
  // Short cache so repeated calls within a few minutes skip the network round trip.
  var cache = CacheService.getScriptCache();
  var digest = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)
  );
  var cacheKey = 'tok_' + digest;
  var cached = cache.get(cacheKey);
  var info = cached ? JSON.parse(cached) : null;

  if (!info) {
    var res = UrlFetchApp.fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
      { muteHttpExceptions: true }
    );
    if (res.getResponseCode() !== 200) throw fail_('invalid_token', 'Sign-in could not be verified.');
    info = JSON.parse(res.getContentText());
    cache.put(cacheKey, JSON.stringify(info), 300);
  }

  var issuerOk = info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
  if (info.aud !== clientId || !issuerOk) throw fail_('invalid_token', 'Sign-in was issued for a different app.');
  if (String(info.email_verified) !== 'true') throw fail_('invalid_token', 'Google email is not verified.');
  if (Number(info.exp) * 1000 < Date.now()) throw fail_('token_expired', 'Your session expired.');
  return info;
}

function isAllowed_(email) {
  if (!email) return false;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CONFIG);
  if (!sheet || sheet.getLastRow() < 2) return false;
  var values = sheet.getRange(2, CONFIG_EMAIL_COL, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim().toLowerCase() === email) return true;
  }
  return false;
}

function getCategories_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CONFIG);
  if (!sheet || sheet.getLastRow() < 2) return DEFAULT_CATEGORIES;
  var values = sheet.getRange(2, CONFIG_CATEGORY_COL, sheet.getLastRow() - 1, 1).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var v = String(values[i][0]).trim();
    if (v) out.push(v);
  }
  return out.length ? out : DEFAULT_CATEGORIES;
}
