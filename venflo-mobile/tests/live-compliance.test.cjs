const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function harness() {
  const slots = [], effects = [], timers = new Map(), requests = [];
  let cursor = 0, dirty, result, focused = true, currentId = 7, appListener, timerId = 0;
  const state = { projects: { projects: [{ Proj_ID: 7, Proj_Occupancy: 500 }, { Proj_ID: 8, Proj_Occupancy: 100 }], placements: { 7: [], 8: [] } } };
  const equal = (a, b) => a && b && a.length === b.length && a.every((item, index) => Object.is(item, b[index]));
  const react = {
    useRef(initial) { return slots[cursor++] ??= { current: initial }; },
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => {
        const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; }
      }];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!equal(slots[index]?.deps, deps)) effects.push(() => {
        slots[index]?.cleanup?.();
        slots[index] = { deps, cleanup: effect() };
      });
    },
  };
  const dispatch = id => ({ unwrap: () => new Promise((resolve, reject) => requests.push({ id, resolve, reject })) });
  const imports = {
    react, '@react-navigation/native': { useIsFocused: () => focused },
    'react-native': { AppState: { addEventListener: (_, callback) => { appListener = callback; return { remove() {} }; } } },
    '../../store/hooks': { useAppDispatch: () => dispatch, useAppSelector: select => select(state) },
    '../../store/complianceSlice': { runCheck: id => id },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/screens/regulations/useLiveCompliance.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Promise, JSON, require: name => imports[name],
    setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
  });
  function render(id = currentId) {
    currentId = id;
    let rounds = 0;
    do {
      dirty = false; cursor = 0;
      result = exports.useLiveCompliance(id);
      while (effects.length) effects.shift()();
      assert.ok(++rounds < 20);
    } while (dirty);
    return result;
  }
  return { state, requests, render, foreground: () => appListener('active'),
    focus: value => { focused = value; },
    flush: () => { for (const [id, callback] of [...timers]) { timers.delete(id); callback(); } },
    unmount: () => slots.forEach(slot => slot?.cleanup?.()),
  };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('references recheck changed placements and refresh after returning to the app', async () => {
  const h = harness();
  assert.equal(h.render().checking, true);
  h.flush(); await settle();
  assert.equal(h.requests[0].id, 7);
  h.requests[0].resolve({ summary: { score: 100, checks: [] } }); await settle();
  assert.equal(h.render().summary.score, 100);
  h.state.projects.placements[7] = [{ AsstP_ID: 1, AsstP_X: 3 }];
  assert.equal(h.render().summary, null);
  h.flush(); await settle();
  h.requests[1].resolve({ summary: { score: 80, checks: [] } }); await settle();
  assert.equal(h.render().summary.score, 80);
  h.foreground(); h.render(); h.flush(); await settle();
  assert.equal(h.requests.length, 3);
  h.unmount();
});

test('switching projects cannot display an outstanding check for the previous project', async () => {
  const h = harness();
  h.render(7); h.flush(); await settle();
  h.render(8); h.flush(); await settle();
  assert.equal(h.requests.length, 1, 'checks are serialized');
  h.requests[0].resolve({ summary: { score: 42, checks: [] } }); await settle();
  assert.equal(h.render().summary, null);
  assert.equal(h.requests[1].id, 8);
  h.requests[1].resolve({ summary: { score: 100, checks: [] } }); await settle();
  assert.equal(h.render().summary.score, 100);
  h.unmount();
});

test('failed checks explain the error and can be retried without leaving references', async () => {
  const h = harness();
  h.render(); h.flush(); await settle();
  h.requests[0].reject('Connection lost'); await settle();
  const failed = h.render();
  assert.equal(failed.error, 'Connection lost');
  assert.equal(failed.checking, false);
  failed.refresh(); h.render(); h.flush(); await settle();
  assert.equal(h.requests.length, 2);
  h.requests[1].resolve({ summary: { score: 90, checks: [] } }); await settle();
  assert.equal(h.render().error, '');
  h.unmount();
});
