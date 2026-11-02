const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadTs(file, imports = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, console, require: (name) => {
    if (name in imports) return imports[name];
    return require(name);
  } });
  return exports;
}

// Use the installed SVG library's actual XML parser. Only native component
// imports are replaced with tag names, allowing the render tree to run in Node.
const { parse } = loadTs(path.join(__dirname, '../node_modules/react-native-svg/src/xml.tsx'), {
  './xmlTags': { tags: new Proxy({}, { get: (_, tag) => tag }) },
  './utils/fetchData': {},
});
const { stripSvgFilters } = loadTs(path.join(__dirname, '../src/utils/stripSvgFilters.ts'));

test('all planner portraits render with the native SVG parser and match the web catalog', () => {
  const avatars = require('../src/data/plannerAvatars.json');
  const web = JSON.parse(fs.readFileSync(path.join(__dirname, '../../venflo-web/src/data/plannerAvatars.json'), 'utf8'));
  assert.deepEqual(avatars, web);
  assert.equal(avatars.length, 12);
  for (const avatar of avatars) {
    const ast = parse(avatar.svg);
    assert.equal(ast.props.viewBox, '0 0 100 100');
    assert.ok(ast.children.length > 0, avatar.name);
    assert.doesNotMatch(avatar.svg, /<filter|<script|<image|https?:\/\/(?!www.w3.org)/);
  }
});

function elements(ast) {
  const nodes = [];
  function visit(element) {
    if (!element || typeof element !== 'object') return;
    nodes.push(element);
    const children = element.props?.children;
    for (const child of Array.isArray(children) ? children : [children]) visit(child);
  }
  for (const child of ast.children) visit(child);
  return nodes;
}

const uploadedArtwork = `<svg viewBox="0 0 80 40" filter="url(#shadow)">
  <defs>
    <filter id="shadow"><feGaussianBlur stdDeviation="2"/></filter>
    <linearGradient id="paint"><stop offset="0" stop-color="#abcdef"/></linearGradient>
    <clipPath id="clip"><rect width="80" height="40"/></clipPath>
  </defs>
  <g filter="url(#shadow)" transform="translate(2 3)" style="filter:url(#shadow);opacity:0.8">
    <path id="shape" d="M0 0H80V40H0Z" fill="url(#paint)" clip-path="url(#clip)" stroke="#123456"/>
  </g>
</svg>`;

test('uploaded filters cannot create native Filter views or references on Android', () => {
  assert.ok(elements(parse(uploadedArtwork)).some((element) => element.type === 'filter'));
  const safe = parse(uploadedArtwork, stripSvgFilters);
  assert.equal(safe.props.filter, undefined);
  for (const element of elements(safe)) {
    assert.notEqual(element.type, 'filter');
    assert.equal(element.props.filter, undefined);
    assert.equal(element.props.style?.filter, undefined);
  }
});

test('workaround preserves artwork geometry, colors, transforms, gradients and clipping', () => {
  const safe = parse(uploadedArtwork, stripSvgFilters);
  const nodes = elements(safe);
  const shape = nodes.find((element) => element.props.id === 'shape');
  assert.equal(safe.props.viewBox, '0 0 80 40');
  assert.equal(shape.props.d, 'M0 0H80V40H0Z');
  assert.equal(shape.props.fill, 'url(#paint)');
  assert.equal(shape.props.clipPath, 'url(#clip)');
  assert.equal(shape.props.stroke, '#123456');
  assert.ok(nodes.some((element) => element.type === 'linearGradient'));
  assert.ok(nodes.some((element) => element.type === 'clipPath'));
  const group = nodes.find((element) => element.type === 'g');
  assert.equal(group.props.transform, 'translate(2 3)');
  assert.equal(group.props.style.opacity, '0.8');
});

test('all built-in artwork continues to parse with the Android workaround', () => {
  const catalog = require('../src/data/assetArtwork.json');
  for (const item of catalog) assert.ok(parse(item.svg, stripSvgFilters), item.key);
});
