const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: (name) => imports[name] ?? require(name),
  });
  return exports;
}

test('saving preferences preserves the signed-in account', () => {
  const auth = load('src/store/authSlice.ts', {
    '../api/endpoints': { authApi: {} },
    '../api/client': { clearToken() {}, setToken() {} },
    '../config/firebase': { isFirebaseConfigured: false },
  });
  const user = {
    User_ID: 42,
    User_FirstName: 'Alex',
    User_LastName: 'Reyes',
    User_Email: 'alex@example.com',
    User_Preferences: { theme: 'navy', dateFormat: 'Mon D, YYYY' },
  };
  const loggedIn = auth.default(undefined, { type: auth.loginUser.fulfilled.type, payload: user });
  const updated = auth.default(loggedIn, {
    type: auth.updatePreferencesAsync.fulfilled.type,
    payload: { theme: 'teal', dateFormat: 'DD/MM/YYYY' },
  });
  assert.equal(updated.currentUser.User_ID, 42);
  assert.equal(updated.currentUser.User_FirstName, 'Alex');
  assert.equal(updated.currentUser.User_Email, 'alex@example.com');
  assert.equal(updated.currentUser.User_Preferences.theme, 'teal');
  assert.equal(updated.currentUser.User_Preferences.dateFormat, 'DD/MM/YYYY');
});

test('date formatter follows each saved date order', () => {
  const { formatDate } = load('src/utils/datetime.ts');
  const date = '2026-10-27';
  assert.equal(formatDate(date, { dateFormat: 'MM/DD/YYYY' }), '10/27/2026');
  assert.equal(formatDate(date, { dateFormat: 'DD/MM/YYYY' }), '27/10/2026');
  assert.equal(formatDate(date, { dateFormat: 'YYYY-MM-DD' }), '2026-10-27');
});
