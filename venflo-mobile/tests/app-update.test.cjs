const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the controller with native update responses; no device is needed.
function controller(nativeOverrides = {}) {
  const cells = [];
  let cursor = 0;
  const native = { isStartupProcedureRunning: false, isChecking: false,
    isDownloading: false, isUpdatePending: false, ...nativeOverrides };
  const sdk = {
    isEnabled: true,
    useUpdates: () => native,
    UpdateCheckResultNotAvailableReason: {
      NO_UPDATE_AVAILABLE_ON_SERVER: 'none',
      UPDATE_PREVIOUSLY_FAILED: 'failed',
      UPDATE_REJECTED_BY_SELECTION_POLICY: 'rejected',
    },
    checkForUpdateAsync: async () => ({ isAvailable: true }),
    fetchUpdateAsync: async () => ({ isNew: true }),
    reloadAsync: async () => {},
  };
  const react = {
    createContext: (value) => ({ value }),
    useContext: (context) => context.value,
    useCallback: (fn) => fn,
    useEffect: () => {},
    useState: (initial) => {
      const index = cursor++;
      if (!(index in cells)) cells[index] = initial;
      return [cells[index], (value) => { cells[index] = value; }];
    },
    useRef: (initial) => {
      const index = cursor++;
      if (!(index in cells)) cells[index] = { current: initial };
      return cells[index];
    },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/utils/useAppUpdate.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Error, require: (id) => {
    if (id === 'react') return react;
    if (id === 'expo-updates') return sdk;
    if (id === 'react-native') return { AppState: {} };
    throw new Error(`Unexpected import: ${id}`);
  } });
  return { sdk, native, render: () => { cursor = 0; return exports.useAppUpdateController(); } };
}

test('overlapping checks share a lock through check and download', async () => {
  const app = controller();
  let finishDownload;
  let checks = 0;
  app.sdk.checkForUpdateAsync = async () => { checks++; return { isAvailable: true }; };
  app.sdk.fetchUpdateAsync = () => new Promise((resolve) => { finishDownload = resolve; });
  const first = app.render().checkNow();
  await Promise.resolve();
  await app.render().checkNow();
  assert.equal(checks, 1);
  assert.equal(app.render().isChecking, true);
  finishDownload({ isNew: true });
  await first;
  assert.equal(app.render().isChecking, false);
});

test('startup, native downloads and pending updates block redundant checks', async () => {
  for (const flag of ['isStartupProcedureRunning', 'isChecking', 'isDownloading', 'isUpdatePending']) {
    const app = controller({ [flag]: true });
    let checks = 0;
    app.sdk.checkForUpdateAsync = async () => { checks++; };
    await app.render().checkNow();
    assert.equal(checks, 0, flag);
  }
});

test('failed and rejected updates are never labelled up to date', async () => {
  for (const reason of ['failed', 'rejected']) {
    const app = controller();
    app.sdk.checkForUpdateAsync = async () => ({ isAvailable: false, reason });
    await app.render().checkNow();
    assert.equal(app.render().isUpToDate, false);
    assert.ok(reason === 'failed' ? app.render().error : app.render().checkReason);
  }
});

test('download errors are visible and the next attempt can succeed', async () => {
  const app = controller();
  app.sdk.fetchUpdateAsync = async () => { throw new Error('Asset download failed'); };
  await app.render().checkNow();
  assert.equal(app.render().error, 'Asset download failed');
  app.sdk.fetchUpdateAsync = async () => ({ isNew: true });
  await app.render().checkNow();
  assert.equal(app.render().error, null);
});

test('a rollback directive is fetched instead of marked up to date', async () => {
  const app = controller();
  let fetched = false;
  app.sdk.checkForUpdateAsync = async () => ({ isAvailable: false, isRollBackToEmbedded: true });
  app.sdk.fetchUpdateAsync = async () => { fetched = true; return { isRollBackToEmbedded: true }; };
  await app.render().checkNow();
  assert.equal(fetched, true);
  assert.equal(app.render().isUpToDate, false);
});

test('reload requires a pending update and exposes reload failures', async () => {
  const app = controller();
  assert.equal(await app.render().restart(), false);
  app.native.isUpdatePending = true;
  app.sdk.reloadAsync = async () => { throw new Error('Reload failed'); };
  assert.equal(await app.render().restart(), false);
  assert.equal(app.render().error, 'Reload failed');
});

test('a successful check with no server update is marked up to date', async () => {
  const app = controller();
  app.sdk.checkForUpdateAsync = async () => ({ isAvailable: false, reason: 'none' });
  await app.render().checkNow();
  assert.equal(app.render().isUpToDate, true);
});

test('clipboard imports safely on an APK without ExpoClipboard', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/utils/clipboard.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: (id) => {
    assert.equal(id, 'expo-modules-core');
    return { requireOptionalNativeModule: () => null };
  } });
  assert.equal(exports.canCopyText, false);
  assert.equal(await exports.copyText('https://venflo-web.vercel.app'), false);
});

test('clipboard still copies when the native module exists', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/utils/clipboard.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  let copied;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => ({ requireOptionalNativeModule: () => ({
    setStringAsync: async (text) => { copied = text; return true; },
  }) }) });
  assert.equal(exports.canCopyText, true);
  assert.equal(await exports.copyText('example passcode'), true);
  assert.equal(copied, 'example passcode');
});
