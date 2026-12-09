const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { configureStore } = require('@reduxjs/toolkit');

function load(file, imports = {}, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, console, Error, Set, ...globals,
    require: (name) => {
      if (!(name in imports)) return require(name);
      const value = imports[name];
      return value && 'default' in value ? { __esModule: true, ...value } : value;
    },
  });
  return exports;
}

const reviewHelpers = load('src/screens/compliance/complianceReview.ts');
const palette = { blue: '#1A2B6D', blueTint: '#EEF0F8' };
const primitiveComponents = {
  '../../components/AppText': { default: 'AppText' },
  '../../components/Card': { default: 'Card' },
  '../../components/SectionHeader': { default: 'SectionHeader' },
  '../../components/PrimaryButton': { default: 'PrimaryButton' },
  '../../components/FormField': { default: 'FormField' },
  '../../components/icons/Icons': { IconSend: 'IconSend' },
  '../../theme/ThemeProvider': { useTheme: () => ({ palette }) },
  './complianceReview': reviewHelpers,
  'react-native-safe-area-context': {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaView: 'SafeAreaView',
  },
};

// Exercise component event handlers and their hook state without native UI bindings.
function component(file, imports = {}, props = {}) {
  const slots = [];
  let cursor = 0, dirty = false, tree, currentProps = props;
  const effects = [];
  const equal = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (next) => {
        const value = typeof next === 'function' ? next(slots[index]) : next;
        if (!Object.is(value, slots[index])) { slots[index] = value; dirty = true; }
      }];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ??= { current: initial };
    },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!equal(slots[index]?.deps, deps)) effects.push(() => {
        slots[index]?.cleanup?.();
        slots[index] = { deps, cleanup: effect() };
      });
    },
    useMemo(make, deps) {
      const index = cursor++;
      if (!equal(slots[index]?.deps, deps)) slots[index] = { deps, value: make() };
      return slots[index].value;
    },
    useCallback(callback, deps) { return hooks.useMemo(() => callback, deps); },
  };
  const jsx = (type, props) => ({ type, props: props ?? {} });
  const native = {
    View: 'View', Image: 'Image', TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView', TextInput: 'TextInput',
    Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', Modal: 'Modal', Switch: 'Switch',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    Alert: { alert: () => {} },
    Share: { share: async () => ({ action: 'sharedAction' }) },
    Linking: { openSettings: async () => {}, openURL: async () => {} },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
    Dimensions: { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) },
    StyleSheet: {
      create: (styles) => styles,
      flatten: (style) => style,
      compose: (a, b) => [a, b],
      absoluteFill: {},
      absoluteFillObject: {},
      hairlineWidth: 1,
    },
    Platform: { OS: 'android', select: (options) => options.android ?? options.default },
    AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove() {} }) },
    Animated: { Value: class { setValue() {} }, View: 'AnimatedView', timing() {}, sequence() {}, loop: () => ({ start() {}, stop() {} }) },
  };
  const { default: Component } = load(file, {
    ...primitiveComponents, react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    ...imports, 'react-native': { ...native, ...imports['react-native'] },
  }, { requestAnimationFrame: (callback) => { callback(); return 1; }, cancelAnimationFrame() {} });
  const render = (nextProps) => {
    if (nextProps) currentProps = nextProps;
    let rounds = 0;
    do {
      dirty = false; cursor = 0;
      tree = Component(currentProps);
      while (effects.length) effects.shift()();
      assert.ok(++rounds < 30, 'render settles');
    } while (dirty);
    return tree;
  };
  const nodes = () => {
    const result = [];
    const visit = (node) => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (node == null || node === false) return;
      result.push(node);
      if (typeof node === 'object') visit(node.props?.children);
    };
    visit(tree); return result;
  };
  render();
  return { render, nodes, text: () => nodes().filter((node) => typeof node !== 'object').join(' '),
    find: (predicate) => nodes().find((node) => typeof node === 'object' && predicate(node)),
    unmount() { for (const slot of slots) slot?.cleanup?.(); },
  };
}
const settle = async () => { await new Promise((resolve) => setImmediate(resolve)); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const chatComponent = (api, props = { projectId: 7 }) => component('src/screens/compliance/ComplianceChat.tsx', {
  '../../api/endpoints': { complianceApi: { nlpQuery: api } },
  '../../store/kbSlice': { fetchArticles: () => ({ type: 'kb/fetchArticles' }) },
}, props);
const label = (value) => (node) => node.props.accessibilityLabel === value;

test('smaller mobile trial populations keep departures and activity totals valid', () => {
  const { resizePopulation } = load('src/screens/simulation/populationCounts.ts');
  const smaller = resizePopulation('500', '7', { booth: '250', food: '150', stage: '100' }, '500');
  assert.equal(smaller.departing, '7');
  assert.equal(Object.values(smaller.counts).reduce((sum, value) => sum + Number(value), 0), 7);
  assert.equal(smaller.counts.booth, '4');
  assert.equal(resizePopulation('500', '100', { booth: '20' }, '30').departing, '30');
});

test('mobile sharing generates a draft passcode and publishes it only on request', async () => {
  const calls = [];
  const share = component('src/screens/share/ShareProjectScreen.tsx', {
    '@react-navigation/native': { useNavigation: () => ({ navigate() {} }) },
    'react-native-qrcode-svg': { default: 'QRCode' },
    '../../store/hooks': { useAppDispatch: () => () => {}, useAppSelector: select => select({ projects: {
      projects: [{ Proj_ID: 7, Proj_Name: 'Hall' }], currentProject: null,
    } }) },
    '../../store/projectSlice': { fetchProject: id => id },
    '../../api/endpoints': { shareApi: {
      list: async () => [], generatePasscode: async () => ({ passcode: '24681357' }),
      create: async (...args) => { calls.push(args); return { Shrlk_ID: 1, Shrlk_Token: 'tok', share_path: '/r/tok', has_passcode: true }; },
    } },
    '../../api/config': { WEB_BASE: 'https://venflo.example' },
    '../../utils/clipboard': { canCopyText: true, copyText: async () => true },
    '../../utils/datetime': { formatDateTime: () => 'Now' },
    '../../utils/useDateTimePrefs': { useDateTimePrefs: () => ({}) },
    '../../components/ProjectShell': { default: 'ProjectShell' },
    '../../components/Banner': { default: 'Banner' },
    '../../theme/colors': { colors: { blue: '#1A2B6D', text: '#1B1D29' } },
    '../../components/icons/Icons': { IconDownload: 'IconDownload', IconExport: 'IconExport', IconTrash: 'IconTrash' },
    '../../utils/qrExport': { exportQrPng: async () => 'shared' },
  }, { route: { params: { projectId: 7 } } });
  await settle(); share.render();
  const passcodeField = share.find(node => node.props.label?.startsWith('Passcode ('));
  passcodeField.props.onChangeText('ab12cd34');
  share.render();
  assert.equal(share.find(node => node.props.label?.startsWith('Passcode (')).props.value, '1234');
  await share.find(node => node.props.label === 'Generate random passcode').props.onPress();
  share.render();
  assert.equal(share.find(node => node.props.label?.startsWith('Passcode (')).props.value, '24681357');
  assert.equal(calls.length, 0);
  await share.find(node => node.props.label === 'Generate share link').props.onPress();
  share.render();
  assert.equal(calls[0][0], 7);
  assert.equal(calls[0][1], '24681357');
  assert.match(share.text(), /24681357/);
  share.unmount();
});

test('mobile sharing exports the active QR code as a PNG', async () => {
  const exported = [];
  const fakeSvgRef = { toDataURL: (cb) => cb('AQID') };
  const share = component('src/screens/share/ShareProjectScreen.tsx', {
    '@react-navigation/native': { useNavigation: () => ({ navigate() {} }) },
    'react-native-qrcode-svg': { default: 'QRCode' },
    '../../store/hooks': { useAppDispatch: () => () => {}, useAppSelector: select => select({ projects: {
      projects: [{ Proj_ID: 7, Proj_Name: 'Hall' }], currentProject: null,
    } }) },
    '../../store/projectSlice': { fetchProject: id => id },
    '../../api/endpoints': { shareApi: {
      list: async () => [{ Shrlk_ID: 1, Shrlk_Token: 'tok', share_path: '/r/tok', has_passcode: false, Shrlk_CreatedAt: '2026-01-01T00:00:00Z' }],
    } },
    '../../api/config': { WEB_BASE: 'https://venflo.example' },
    '../../utils/clipboard': { canCopyText: true, copyText: async () => true },
    '../../utils/datetime': { formatDateTime: () => 'Now' },
    '../../utils/useDateTimePrefs': { useDateTimePrefs: () => ({}) },
    '../../components/ProjectShell': { default: 'ProjectShell' },
    '../../components/Banner': { default: 'Banner' },
    '../../theme/colors': { colors: { blue: '#1A2B6D', text: '#1B1D29' } },
    '../../components/icons/Icons': { IconDownload: 'IconDownload', IconExport: 'IconExport', IconTrash: 'IconTrash' },
    '../../utils/qrExport': { exportQrPng: async (ref, pid) => { exported.push([ref, pid]); return 'shared'; } },
  }, { route: { params: { projectId: 7 } } });
  await settle(); share.render();
  const qr = share.find(node => node.type === 'QRCode');
  qr.props.getRef(fakeSvgRef);
  await share.find(node => node.props.label === 'Download QR').props.onPress();
  share.render();
  assert.equal(exported.length, 1);
  assert.equal(exported[0][0], fakeSvgRef);
  assert.equal(exported[0][1], 7);
  assert.match(share.find(node => node.type === 'Banner').props.message, /QR code PNG ready to save or share/);
  share.unmount();
});

test('qrExport encodes QR SVG base64 into cached PNG and shares it', async () => {
  const written = [];
  const shared = [];
  class FakeFile {
    constructor(dir, name) {
      this.uri = `${dir}/${name}`;
      this.exists = false;
    }
    create() {}
    delete() {}
    write(bytes) { written.push([this.uri, Array.from(bytes)]); }
  }
  const mod = load('src/utils/qrExport.ts', {
    'expo-file-system': { File: FakeFile, Paths: { cache: 'file:///cache' } },
    'expo-sharing': {
      isAvailableAsync: async () => true,
      shareAsync: async (uri, opts) => { shared.push([uri, opts]); },
    },
  }, { Uint8Array, Promise, atob: (s) => Buffer.from(s, 'base64').toString('binary') });
  const outcome = await mod.exportQrPng({ toDataURL: (cb) => cb('data:image/png;base64,AQID') }, 42);
  assert.equal(outcome, 'shared');
  assert.deepEqual(written, [['file:///cache/venflo-share-layout-qr-42.png', [1, 2, 3]]]);
  assert.equal(shared[0][0], 'file:///cache/venflo-share-layout-qr-42.png');
  assert.equal(shared[0][1].mimeType, 'image/png');
});

test('chat prevents duplicate requests, announces loading, and retries the preserved question once', async () => {
  const first = deferred();
  const calls = [];
  const chat = chatComponent((...args) => { calls.push(args); return calls.length === 1 ? first.promise : Promise.resolve({ response: 'Current critical finding', citations: [], checked_measurements: ['Measured aisle: 0.8 m'] }); });
  chat.find((node) => node.type === 'TextInput').props.onChangeText('Which violations are critical?');
  chat.render();
  const send = chat.find(label('Send question')).props.onPress;
  const pending = send();
  await send();
  chat.render();
  assert.equal(calls.length, 1);
  assert.match(chat.text(), /Checking the layout and rules/);
  assert.ok(chat.find((node) => node.props.accessibilityRole === 'progressbar'));
  first.reject(new Error('Connection lost'));
  await pending;
  chat.render();
  assert.match(chat.text(), /Connection lost/);
  await chat.find(label('Retry your question')).props.onPress();
  chat.render();
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1], 'Which violations are critical?');
  assert.equal(calls[1][2].length, 0);
  assert.equal(chat.nodes().filter((node) => node === 'Which violations are critical?').length, 1);
  assert.match(chat.text(), /Current critical finding/);
  chat.unmount();
});

test('chat discloses only returned sources and measurements and sends follow-up history', async () => {
  const calls = [];
  const chat = chatComponent(async (...args) => { calls.push(args); return { response: 'Review the left exit.',
    citations: [{ title: 'Exit width', section: 'Provided section', value: 0.91, unit: 'm' }], checked_measurements: ['Left exit measured: 0.7 m'] }; });
  chat.find((node) => node.type === 'TextInput').props.onChangeText('What about the left exit?'); chat.render();
  await chat.find(label('Send question')).props.onPress(); chat.render();
  assert.doesNotMatch(chat.text(), /Provided section|Left exit measured/);
  const sources = chat.find(label('Sources / How this was checked'));
  sources.props.onPress(); chat.render();
  assert.match(chat.text(), /Provided section/);
  assert.match(chat.text(), /Left exit measured: 0.7 m/);
  assert.match(chat.text(), /What about the other exit/);
  const followup = chat.find((node) => node.type === 'TouchableOpacity' && node.props.children?.props?.children === 'What about the other exit?');
  await followup.props.onPress(); chat.render();
  assert.equal(calls[1][2].length, 2);
  assert.equal(calls[1][2][0].content, 'What about the left exit?');
  chat.find(label('Dismiss suggestions')).props.onPress(); chat.render();
  assert.equal(chat.find(label('Dismiss suggestions')), undefined);
  chat.unmount();
});

test('a chat citation opens the provision it names', async () => {  const opened = [];
  const chat = chatComponent(async () => ({ response: 'Review the left exit.',
    citations: [{ title: 'Exit width', section: 'RA 9514 § 10.4.1', article_id: 41, rule_id: 3, value: 0.91, unit: 'm' }] }), {
    projectId: 7, onOpenCitation: (citation) => opened.push(citation),
  });
  chat.find((node) => node.type === 'TextInput').props.onChangeText('What about the left exit?'); chat.render();
  await chat.find(label('Send question')).props.onPress(); chat.render();
  chat.find(label('Sources / How this was checked')).props.onPress(); chat.render();
  const link = chat.find(label('Open Exit width · RA 9514 § 10.4.1 in Fire Code References'));
  assert.ok(link, 'citation renders as a link');
  assert.equal(link.props.accessibilityRole, 'link');
  link.props.onPress();
  assert.deepEqual(opened, [{ title: 'Exit width', section: 'RA 9514 § 10.4.1', article_id: 41, rule_id: 3, value: 0.91, unit: 'm' }]);
  chat.unmount();
});

test('without a handler a citation stays plain text', async () => {
  const chat = chatComponent(async () => ({ response: 'Aisle answer.',
    citations: [{ title: 'Minimum Aisle Width', section: 'RIRR 2019 Rule 10' }] }));
  chat.find((node) => node.type === 'TextInput').props.onChangeText('aisle?'); chat.render();
  await chat.find(label('Send question')).props.onPress(); chat.render();
  chat.find(label('Sources / How this was checked')).props.onPress(); chat.render();
  assert.match(chat.text(), /Minimum Aisle Width · RIRR 2019 Rule 10/);
  assert.equal(chat.find((node) => node.props.accessibilityRole === 'link'), undefined);
  chat.unmount();
});

test('switching projects discards an outstanding chat reply and its history', async () => {
  const result = deferred();
  const chat = chatComponent(() => result.promise);
  chat.find((node) => node.type === 'TextInput').props.onChangeText('Hello'); chat.render();
  const pending = chat.find(label('Send question')).props.onPress();
  chat.render({ projectId: 9 });
  result.resolve({ response: 'Old project measurements' }); await pending; chat.render();
  assert.doesNotMatch(chat.text(), /Old project measurements|Hello/);
  assert.equal(chat.find(label('Send question')).props.disabled, true);
  chat.unmount();
});

test('chat stops its pending animation when reduced motion is enabled', async () => {
  let motionChanged, starts = 0, stops = 0;
  const reply = deferred();
  const chat = component('src/screens/compliance/ComplianceChat.tsx', {
    '../../api/endpoints': { complianceApi: { nlpQuery: () => reply.promise } },
    'react-native': {
      AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: (_event, callback) => { motionChanged = callback; return { remove() {} }; } },
      Animated: { Value: class { setValue() {} }, View: 'AnimatedView', timing() {}, sequence() {}, loop: () => ({ start() { starts += 1; }, stop() { stops += 1; } }) },
    },
  }, { projectId: 7 });
  await settle(); chat.render();
  chat.find((node) => node.type === 'TextInput').props.onChangeText('Hello'); chat.render();
  const pending = chat.find(label('Send question')).props.onPress(); chat.render();
  assert.equal(starts, 1);
  motionChanged(true); chat.render(); assert.equal(stops, 1); assert.equal(starts, 1);
  reply.resolve({ response: 'Hello. What would you like to check?' }); await pending; chat.render();
  assert.doesNotMatch(chat.text(), /Checking the layout and rules/);
  chat.unmount();
});

const rules = ['Exit_Width_Min', 'Aisle_Width_Min', 'Exit_Clearance_Min'].map((metric, i) => ({ Frcode_ID: i + 1, Frcode_Metric: metric }));
const summary = (checks) => ({ checks, occupancy_class: 'A-1', score: 80 });
test('clearance counts distinguish critical violations, warnings and unevaluated checks', () => {
  const result = reviewHelpers.summarizeClearances([
    { Vltn_ID: 1, Frcode_ID: 1, Vltn_Severity: 'critical', Vltn_ResolvedFlag: false },
    { Vltn_ID: 2, Frcode_ID: 2, Vltn_Severity: 'warning', Vltn_ResolvedFlag: false },
    { Vltn_ID: 3, Frcode_ID: 1, Vltn_Severity: 'critical', Vltn_ResolvedFlag: true },
  ], summary(rules.map((rule, i) => ({ metric: rule.Frcode_Metric, status: ['fail', 'warn', 'not_evaluated'][i] }))), rules);
  assert.equal(result.critical, 1); assert.equal(result.warnings, 1); assert.equal(result.needsVerification, 1); assert.equal(result.clear, false);
  assert.equal(reviewHelpers.summarizeClearances([], summary([]), rules).needsVerification, 3);
  assert.equal(reviewHelpers.summarizeClearances([], summary(rules.map((rule) => ({ metric: rule.Frcode_Metric, status: 'pass' }))), rules).clear, true);
});

test('egress preserves missing-data reasons, unreachable floor and actual trace measurements', () => {
  const missing = reviewHelpers.describeEgress(summary([{ metric: 'Travel_Dist_Max', status: 'warn', detail: 'No designated entrance or exit door placed' }]));
  assert.match(missing.reason, /No designated entrance or exit/);
  assert.equal(missing.trace, null);
  const unreachable = reviewHelpers.describeEgress({ ...summary([]), travel_unreachable_area_sqm: 7.5, travel_unreachable_at: [2, 3] });
  assert.equal(unreachable.unreachableArea, 7.5); assert.match(unreachable.reason, /blocked floor/);
  const route = { distance: 24.7, max_allowed: 46, design_benchmark: 30 };
  assert.equal(reviewHelpers.describeEgress({ ...summary([]), travel_trace: route }).trace, route);
  assert.equal(reviewHelpers.CHECK_LABELS.not_evaluated, 'Not assessed');
});

function simulationStore(api, globals = {}) {
  const module = load('src/store/simulationSlice.ts', { '../api/endpoints': { simulationApi: api } }, globals);
  return { ...module, store: configureStore({ reducer: { simulation: module.default } }) };
}

test('Heat Map caches empty and populated runs per project and allows an explicit refresh', async () => {
  const calls = [];
  const data = simulationStore({ list: async (id) => { calls.push(id); return id === 1 ? [] : [{ Sim_ID: 20 }]; } });
  await data.store.dispatch(data.fetchRuns(1));
  await data.store.dispatch(data.fetchRuns(1));
  await data.store.dispatch(data.fetchRuns(2));
  await data.store.dispatch(data.fetchRuns(2));
  assert.deepEqual(calls, [1, 2]);
  await data.store.dispatch(data.fetchRuns({ projId: 1, force: true }));
  assert.deepEqual(calls, [1, 2, 1]);
});

test('overlapping Heat Map lookups share a request and failures can recover', async () => {
  const first = deferred(); let calls = 0;
  const data = simulationStore({ list: () => { calls += 1; return calls === 1 ? first.promise : Promise.resolve([]); } });
  const pending = data.store.dispatch(data.fetchRuns(1));
  await data.store.dispatch(data.fetchRuns(1));
  assert.equal(calls, 1);
  first.reject(new Error('Offline')); await pending;
  assert.equal(data.store.getState().simulation.runStatusByProject[1], 'failed');
  await data.store.dispatch(data.fetchRuns({ projId: 1, force: true }));
  assert.equal(calls, 2);
  assert.equal(data.store.getState().simulation.runStatusByProject[1], 'succeeded');
});

test('analytics cache preserves playback when a lighter lookup finishes later', async () => {
  const light = deferred(); let calls = 0;
  const data = simulationStore({ getAnalytics: (_id, timesteps) => { calls += 1; return timesteps ? Promise.resolve({ timesteps: { frames: [[1]] } }) : light.promise; } });
  const pending = data.store.dispatch(data.fetchAnalytics(20));
  await data.store.dispatch(data.fetchAnalytics({ runId: 20, includeTimesteps: true }));
  light.resolve({ heatmap: { grid: [1] } }); await pending;
  await data.store.dispatch(data.fetchAnalytics(20));
  await data.store.dispatch(data.fetchAnalytics({ runId: 20, includeTimesteps: true }));
  assert.equal(calls, 2);
  assert.equal(data.store.getState().simulation.analyticsByRun[20].timesteps.frames.length, 1);
});

test('a newly created simulation is immediately available to the cached Heat Map', async () => {
  let lookups = 0;
  const data = simulationStore({ list: async () => { lookups += 1; return []; } });
  await data.store.dispatch(data.fetchRuns(7));
  data.store.dispatch({ type: data.createRun.fulfilled.type, payload: { projId: 7, result: {
    run: { Sim_ID: 30 }, analytics: {}, layout: { geometry: {} }, metrics: {}, heatmap: { grid: [2] },
  } } });
  await data.store.dispatch(data.fetchRuns(7));
  assert.equal(lookups, 1);
  assert.equal(data.store.getState().simulation.runsByProject[7][0].Sim_ID, 30);
  assert.equal(data.store.getState().simulation.analyticsByRun[30].heatmap.grid[0], 2);
});

test('mobile simulation follows a background job through completion', async () => {
  const calls = [];
  const job = { id: 'run-1', status: 'running', stage: 'simulating', progress: { simulated_seconds: 5, horizon_seconds: 30 } };
  const result = { run: { Sim_ID: 31 }, analytics: {}, metrics: {}, timesteps: { frames: [[1, 1]] },
    reproducibility: { config: { arrival_window_s: 300 } } };
  const data = simulationStore({
    create: async () => job,
    job: async () => { calls.push('poll'); return { ...job, status: 'completed' }; },
    jobResult: async () => { calls.push('result'); return result; },
  }, { setTimeout: (callback) => setImmediate(callback), clearTimeout: clearImmediate });
  await data.store.dispatch(data.createRun({ projId: 7, config: {} }));
  assert.deepEqual(calls, ['poll', 'result']);
  assert.equal(data.store.getState().simulation.createStatusByProject[7], 'succeeded');
  assert.equal(data.store.getState().simulation.runsByProject[7][0].Sim_ID, 31);
  assert.equal(data.store.getState().simulation.analyticsByRun[31].reproducibility.config.arrival_window_s, 300);
});

test('mobile simulation releases loading when the worker fails', async () => {
  const job = { id: 'run-2', status: 'running', stage: 'simulating' };
  const data = simulationStore({
    create: async () => job,
    job: async () => ({ ...job, status: 'timed_out', error: 'Calculation exceeded the time limit.' }),
  }, { setTimeout: (callback) => setImmediate(callback), clearTimeout: clearImmediate });
  await data.store.dispatch(data.createRun({ projId: 8, config: {} }));
  const state = data.store.getState().simulation;
  assert.equal(state.createStatusByProject[8], 'failed');
  assert.match(state.createErrorsByProject[8], /time limit/);
});

test('mobile simulation can cancel a running background job', async () => {
  const job = { id: 'run-3', status: 'running', stage: 'simulating' };
  let polls = 0;
  const pollGate = deferred();
  const data = simulationStore({
    create: async () => job,
    job: async () => {
      polls += 1;
      if (polls === 1) await pollGate.promise;
      return { ...job, status: 'cancelled' };
    },
    cancelJob: async () => ({ ...job, status: 'cancelling' }),
  }, { setTimeout: (callback) => setImmediate(callback), clearTimeout: clearImmediate });
  const running = data.store.dispatch(data.createRun({ projId: 9, config: {} }));
  await new Promise((resolve) => setImmediate(resolve));
  await data.store.dispatch(data.cancelRun({ projId: 9, jobId: 'run-3' }));
  assert.equal(data.store.getState().simulation.jobsByProject[9].status, 'cancelling');
  pollGate.resolve();
  await running;
  const state = data.store.getState().simulation;
  assert.equal(state.createStatusByProject[9], 'failed');
  assert.equal(state.createErrorsByProject[9], 'Simulation cancelled.');
  assert.equal(state.jobsByProject[9], null);
});

test('mobile playback uses recorded times and stops after the last visible movement', () => {
  const playback = load('src/screens/simulation/playbackTimeline.ts');
  const timesteps = { frames: [[1, 1], [2, 2], [2, 2], [2, 2]], frame_times: [0.1, 1.7, 5.2, 8.9], dt: 0.1, stride: 5 };
  const count = playback.playbackFrameCount(timesteps.frames);
  assert.equal(count, 2);
  assert.deepEqual(Array.from(playback.playbackFrameTimes(timesteps, count)), [0.1, 1.7]);
  assert.equal(playback.playbackFrameCount([[1, 1], [], []]), 2);
  assert.equal(playback.playbackFrameCount([[0, 0], [1, 1], [1.01, 0.99], [1, 1.01]]), 2);
  assert.equal(playback.playbackStepAtTime([0.1, 1.7], 0), 0);
  assert.equal(playback.playbackStepAtTime([0.1, 1.7], 1), 1);
  assert.equal(playback.playbackStepAtTime([0.1, 1.7], 1.7), 2);
});

test('mobile live previews update immediately and saved snapshots restore authoritative coordinates', () => {
  const reducer = load('src/store/projectSlice.ts', { '../api/endpoints': { canvasApi: {}, projectApi: {} } }).default;
  let state = reducer(undefined, { type: 'init' });
  const snapshot = { project: { Proj_ID: 14, Owner_ID: 7 }, placements: [{ AsstP_ID: 21, AsstP_X: 1, AsstP_Y: 1 }] };
  state = reducer(state, { type: 'projects/liveSnapshot', payload: snapshot });
  state = reducer(state, { type: 'projects/livePreview', payload: { project_id: 14, placements: [{ AsstP_ID: 21, AsstP_X: 4.5 }] } });
  assert.equal(state.placements[14][0].AsstP_X, 4.5);
  state = reducer(state, { type: 'projects/liveSnapshot', payload: snapshot });
  assert.equal(state.placements[14][0].AsstP_X, 1);
});

test('changing occupancy invalidates the previous check for only that project', () => {
  const reducer = load('src/store/complianceSlice.ts', {
    '../api/endpoints': { complianceApi: {} },
    './projectSlice': { updateProject: { fulfilled: 'projects/updateProject/fulfilled' } },
  }).default;
  const before = { ...reducer(undefined, { type: 'init' }), lastCheckByProject: { 7: summary([]), 9: summary([]) } };
  const after = reducer(before, { type: 'projects/updateProject/fulfilled', payload: { Proj_ID: 7 } });
  assert.equal(after.lastCheckByProject[7], undefined);
  assert.ok(after.lastCheckByProject[9]);
});

test('occupancy confirmation updates the selected project and rechecks it', async () => {
  const calls = []; let checks = 0;
  const project = { Proj_ID: 7, Proj_Status: 'draft', Proj_Occupancy: 200, Proj_OccupancyClass: 'A-1', Proj_OccupancyClassConfirmed: false };
  const screen = component('src/screens/compliance/OccupancyReview.tsx', {
    '../../api/endpoints': { complianceApi: { listOccupancyClasses: async () => [{ code: 'A-1', label: 'Actual assembly classification', load_factor: 0.65, unit: 'm²/person' }] } },
    '../../store/hooks': { useAppDispatch: () => (action) => { calls.push(action); return { unwrap: async () => ({ ...project, ...action.updates }) }; } },
    '../../store/projectSlice': { updateProject: (action) => action },
  }, { project, onUpdated: async () => { checks += 1; } });
  await settle(); screen.render();
  await screen.find((node) => node.props.label === 'Confirm classification').props.onPress(); screen.render();
  assert.equal(calls[0].projectId, 7); assert.equal(calls[0].updates.Proj_OccupancyClassConfirmed, true);
  assert.equal(calls[0].updates.Proj_Status, 'active'); assert.equal(checks, 1);
  screen.find((node) => node.type === 'FormField').props.onChangeText('2.5'); screen.render();
  screen.find((node) => node.props.label === 'Save occupancy').props.onPress(); screen.render();
  assert.match(screen.text(), /whole number/); assert.equal(calls.length, 1);
  screen.unmount();
});

test('Heat Map gate freezes and blurs the venue and distinguishes lookup, failure, and no run', () => {
  let simulation = 0, retries = 0;
  const props = { blueprint: { width: 20, height: 15, doors: [], windows: [], boundary: null }, placements: [], width: 500,
    onLayout() {}, loading: true, onRetry() { retries += 1; }, onSimulation() { simulation += 1; } };
  const screen = component('src/screens/simulation/SimulationGatePreview.tsx', {
    'react-native-svg': { default: 'Svg' },
    '../floorplan/FloorPlanCanvas': { default: 'FloorPlanCanvas' },
  }, props);
  assert.match(screen.text(), /Checking simulation runs/);
  assert.equal(screen.find((node) => node.type === 'PrimaryButton'), undefined);
  const svg = screen.find((node) => node.type === 'Svg');
  svg.props.ref.current = { toDataURL: (callback) => callback('venue-bitmap') };
  svg.props.onLayout(); screen.render();
  assert.ok(screen.find((node) => node.props.blurRadius === 4));
  screen.render({ ...props, loading: false, error: 'Offline' });
  assert.match(screen.text(), /Could not load simulation runs/);
  screen.find((node) => node.props.label === 'Retry').props.onPress(); assert.equal(retries, 1);
  screen.render({ ...props, loading: false });
  assert.match(screen.text(), /Run a simulation to see the Heat Map/);
  screen.find((node) => node.props.label === 'Go to Simulation').props.onPress(); assert.equal(simulation, 1);
  screen.unmount();
});

test('layout changes remove a displayed egress trace and mark the review stale', async () => {
  const currentSummary = { ...summary([{ metric: 'Travel_Dist_Max', status: 'pass', detail: 'Measured route' }]),
    travel_trace: { path: [[0, 0], [2, 2]], from: [0, 0], to: [2, 2], distance: 2.8, max_allowed: 46 } };
  const state = {
    projects: { projects: [{ Proj_ID: 7, Proj_CustomDimensions: { width: 20, height: 15 } }], placements: { 7: [] }, assets: [], venueTypes: [] },
    compliance: { violationsByProject: { 7: [] }, lastCheckByProject: { 7: currentSummary }, rules: [] },
    auth: { currentUser: { User_Tier: 'premium' } },
    kb: { articles: [], articlesStatus: 'idle' },
  };
  const thunk = (type) => (arg) => ({ type, arg });
  const stubs = Object.fromEntries(['ScoreBadge', 'EmptyState', 'ProjectShell', 'Banner', 'ProgressBar'].map((name) => [`../../components/${name}`, { default: name }]));
  const screen = component('src/screens/compliance/ComplianceReportScreen.tsx', {
    ...stubs,
    '../../components/SegmentedControl': { default: 'SegmentedControl' },
    '@react-navigation/native': { useIsFocused: () => false },
    'react-native-svg': { default: 'Svg' },
    '../../store/hooks': { useAppSelector: (selector) => selector(state), useAppDispatch: () => (action) => ({ unwrap: async () => ({ summary: currentSummary, violations: [] }) }) },
    '../../store/projectSlice': Object.fromEntries(['fetchProject', 'fetchPlacements', 'fetchAssets', 'fetchVenueTypes'].map((name) => [name, thunk(name)])),
    '../../store/complianceSlice': Object.fromEntries(['fetchRules', 'fetchViolations', 'resolveViolationAsync', 'runCheck', 'setCheckSummary'].map((name) => [name, thunk(name)])),
    '../../store/kbSlice': { fetchArticles: thunk('fetchArticles') },
    '../../store/authSlice': { updatePreferencesAsync: thunk('preferences') },
    '../../api/endpoints': { complianceApi: {} },
    '../floorplan/FloorPlanCanvas': { default: 'FloorPlanCanvas' },
    '../floorplan/useBlueprint': { useBlueprint: () => ({ width: 20, height: 15, doors: [], windows: [], boundary: null }) },
    '../floorplan/blueprint': { fitPlanScale: () => ({ scale: 16, pad: 42 }) },
    './ComplianceChat': { default: 'ComplianceChat' }, './AutoResolveSheet': { default: 'AutoResolveSheet' },
    './OccupancyReview': { default: 'OccupancyReview' }, './ComplianceReviews': { default: 'ComplianceReviews' },
    './FloatingFireCodeBot': { default: 'FloatingFireCodeBot' },
    './ReferenceOverlayModal': { default: 'ReferenceOverlayModal' },
    '../../utils/datetime': { formatDateTime: () => 'today' },
    '../../utils/useDateTimePrefs': { useDateTimePrefs: () => ({}) },
    '../../utils/reportExport': {},
  }, { route: { params: { projectId: 7 } }, navigation: {} });
  await screen.find((node) => node.props.label === 'Egress').props.onPress();
  await settle(); screen.render();
  assert.ok(screen.find((node) => node.type === 'ComplianceReviews'));
  state.projects.placements[7] = [{ AsstP_ID: 10, AsstP_X: 1, AsstP_Y: 2 }];
  screen.render();
  assert.equal(screen.find((node) => node.type === 'ComplianceReviews'), undefined);
  assert.match(screen.text(), /layout or check inputs changed/);
  currentSummary.assessment_complete = false; screen.render();
  assert.match(screen.text(), /Assessment incomplete/);
  assert.match(screen.text(), /Safety Compliance Score/);
  assert.match(screen.text(), /Run check/);
  assert.doesNotMatch(screen.text(), /Compliance summary/);
  screen.unmount();
});

test('a report chat citation opens its article, or the rule behind it', async () => {
  const state = {
    projects: { projects: [{ Proj_ID: 7, Proj_CustomDimensions: { width: 20, height: 15 } }], placements: { 7: [] }, assets: [], venueTypes: [] },
    compliance: { violationsByProject: { 7: [] }, lastCheckByProject: {}, rules: [{ Frcode_ID: 5, Frcode_Metric: 'Travel_Dist_Max' }] },
    auth: { currentUser: { User_Tier: 'premium' } },
    kb: { articles: [{ FrcA_ID: 41, FrcA_Title: 'Exit width' }], articlesStatus: 'succeeded' },
  };
  const thunk = (type) => (arg) => ({ type, arg });
  const stubs = Object.fromEntries(['ScoreBadge', 'EmptyState', 'ProjectShell', 'Banner', 'ProgressBar'].map((name) => [`../../components/${name}`, { default: name }]));
  const screen = component('src/screens/compliance/ComplianceReportScreen.tsx', {
    ...stubs,
    '../../components/SegmentedControl': { default: 'SegmentedControl' },
    '@react-navigation/native': { useIsFocused: () => false },
    'react-native-svg': { default: 'Svg' },
    '../../store/hooks': { useAppSelector: (selector) => selector(state), useAppDispatch: () => (action) => ({ unwrap: async () => ({ summary: {}, violations: [] }) }) },
    '../../store/projectSlice': Object.fromEntries(['fetchProject', 'fetchPlacements', 'fetchAssets', 'fetchVenueTypes'].map((name) => [name, thunk(name)])),
    '../../store/complianceSlice': Object.fromEntries(['fetchRules', 'fetchViolations', 'resolveViolationAsync', 'runCheck', 'setCheckSummary'].map((name) => [name, thunk(name)])),
    '../../store/kbSlice': { fetchArticles: thunk('fetchArticles') },
    '../../store/authSlice': { updatePreferencesAsync: thunk('preferences') },
    '../../api/endpoints': { complianceApi: {} },
    '../floorplan/FloorPlanCanvas': { default: 'FloorPlanCanvas' },
    '../floorplan/useBlueprint': { useBlueprint: () => ({ width: 20, height: 15, doors: [], windows: [], boundary: null }) },
    '../floorplan/blueprint': { fitPlanScale: () => ({ scale: 16, pad: 42 }) },
    './ComplianceChat': { default: 'ComplianceChat' }, './AutoResolveSheet': { default: 'AutoResolveSheet' },
    './OccupancyReview': { default: 'OccupancyReview' }, './ComplianceReviews': { default: 'ComplianceReviews' },
    './FloatingFireCodeBot': { default: 'FloatingFireCodeBot' },
    './ReferenceOverlayModal': { default: 'ReferenceOverlayModal' },
    '../../utils/datetime': { formatDateTime: () => 'today' },
    '../../utils/useDateTimePrefs': { useDateTimePrefs: () => ({}) },
    '../../utils/reportExport': {},
  }, { route: { params: { projectId: 7 } }, navigation: {} });
  const open = screen.find((node) => node.type === 'FloatingFireCodeBot').props.onOpenCitation;
  assert.equal(typeof open, 'function');

  open({ title: 'Exit width', article_id: 41, rule_id: 3 });
  screen.render();
  let modal = screen.find((node) => node.type === 'ReferenceOverlayModal');
  assert.equal(modal.props.visible, true);
  assert.equal(modal.props.article?.FrcA_ID, 41);

  open({ title: 'Travel distance', metric: 'Travel_Dist_Max' });
  screen.render();
  modal = screen.find((node) => node.type === 'ReferenceOverlayModal');
  assert.equal(modal.props.visible, true);
  assert.equal(modal.props.rule?.Frcode_ID, 5);

  modal.props.onClose();
  screen.render();
  open({ title: 'Unknown' });
  screen.render();
  modal = screen.find((node) => node.type === 'ReferenceOverlayModal');
  assert.equal(modal.props.visible, false);
  screen.unmount();
});

test('egress review displays actual measurements and only an applicable supplied rule citation', () => {
  const screen = component('src/screens/compliance/ComplianceReviews.tsx', {
    '../../utils/datetime': { formatDateTime: () => 'today' },
    '../../utils/useDateTimePrefs': { useDateTimePrefs: () => ({}) },
  }, { review: { kind: 'egress', checkedAt: '2026-10-31', violations: [], summary: {
    ...summary([{ metric: 'Travel_Dist_Max', status: 'pass', detail: 'Actual route check' }]),
    travel_trace: { distance: 24.7, max_allowed: 46, design_benchmark: 30, destination_exit: { id: 'exit-2', wall: 'bottom', type: 'exit' },
      route_width: { min_width_m: 1.05, required_width_m: 1.12, width_status: 'review' } },
  } }, rules: [
    { Frcode_Metric: 'Travel_Dist_Max', Frcode_OccupancyClass: 'A-2', Frcode_Section: 'Wrong occupancy citation' },
    { Frcode_Metric: 'Travel_Dist_Max', Frcode_Section: 'Applicable supplied citation' },
  ], onClose() {} });
  assert.match(screen.text(), /24.7/); assert.match(screen.text(), /1.05/); assert.match(screen.text(), /1.12/);
  assert.match(screen.text(), /Applicable supplied citation/); assert.doesNotMatch(screen.text(), /Wrong occupancy citation/);
  assert.match(screen.text(), /VenFlo design benchmark/); assert.match(screen.text(), /Requires verification/);
  screen.unmount();
});

test('mobile billing overview displays Free Tier pricing, active project count, and plan entitlements', async () => {
  let focused = false;
  const screen = component('src/screens/settings/BillingOverviewScreen.tsx', {
    '@react-navigation/native': {
      useFocusEffect: (cb) => { if (!focused) { focused = true; cb(); } },
      useNavigation: () => ({ navigate() {} }),
    },
    '../../api/endpoints': { billingApi: {
      getStatus: async () => ({ tier: 'free', sandbox: true, subscription: null, transactions: [] }),
    } },
    '../../store/hooks': {
      useAppDispatch: () => () => {},
      useAppSelector: (select) => select({
        auth: { currentUser: { User_Tier: 'free', User_FirstName: 'Juan', User_LastName: 'Cruz', User_Email: 'free@venflo.com' } },
        projects: { projects: [
          { Proj_ID: 1, Proj_Status: 'active' },
          { Proj_ID: 2, Proj_Status: 'archived' },
        ] },
      }),
    },
    '../../store/authSlice': { setUserTier: (tier) => ({ type: 'auth/setUserTier', payload: tier }) },
  });
  await settle();
  screen.render();
  const txt = screen.text();
  assert.match(txt, /Free Tier/);
  assert.match(txt, /₱0 \/ forever/);
  assert.match(txt, /Using 1 of 2 active project slots/);
  assert.match(txt, /Plan Entitlements & Gateway/);
  assert.match(txt, /1 \/ 2 max/);
  assert.match(txt, /Floor Plan Viewer & RA 9514 Checks/);
  screen.unmount();
});

test('mobile billing checkout displays Free Tier baseline plan alongside Premium options', async () => {
  const screen = component('src/screens/settings/BillingCheckoutScreen.tsx', {
    '@react-navigation/native': { useNavigation: () => ({ navigate() {} }) },
    '../../api/endpoints': { billingApi: {
      getPlans: async () => ({ plans: [], payment_methods: [] }),
    } },
    '../../components/PaymentStatusCard': { default: 'PaymentStatusCard' },
    '../../store/hooks': {
      useAppDispatch: () => () => {},
      useAppSelector: (select) => select({
        auth: { currentUser: { User_Tier: 'free', User_FirstName: 'Juan', User_LastName: 'Cruz', User_Email: 'free@venflo.com' } },
      }),
    },
    '../../store/authSlice': { setUserTier: (tier) => ({ type: 'auth/setUserTier', payload: tier }) },
  });
  await settle();
  screen.render();
  const txt = screen.text();
  assert.match(txt, /Free Tier/);
  assert.match(txt, /Current Plan/);
  assert.match(txt, /₱0/);
  assert.match(txt, /Up to 2 active projects/);
  assert.match(txt, /Premium Monthly/);
  assert.match(txt, /Premium Annual/);
  screen.unmount();
});
