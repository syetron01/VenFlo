const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function webBase(configuredUrl) {
  const source = fs.readFileSync(path.join(__dirname, '../src/api/config.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    process: { env: { EXPO_PUBLIC_WEB_URL: configuredUrl } },
  });
  return exports.WEB_BASE;
}

test('mobile QR links use the deployed public web origin', () => {
  assert.equal(`${webBase(undefined)}/r/example-token`, 'https://venflo.vercel.app/r/example-token');
  assert.equal(`${webBase('https://venflo.vercel.app/')}/r/example-token`, 'https://venflo.vercel.app/r/example-token');
});
