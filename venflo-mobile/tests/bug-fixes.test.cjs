const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadTs(relPath) {
  const source = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, { exports: mod.exports, module: mod, require, console, Intl, Array, Object, Number, String, Date, Math });
  return mod.exports;
}

test('datetime helpers never throw RangeError on invalid timezone strings', () => {
  const { formatDate, formatDateLong, formatTime, formatDateTime } = loadTs('src/utils/datetime.ts');
  const badPrefs = { timezone: 'GMT+8', dateFormat: 'Mon D, YYYY' };
  const iso = '2026-11-24T04:00:00Z';

  assert.doesNotThrow(() => formatDate(iso, badPrefs));
  assert.doesNotThrow(() => formatDateLong(iso, badPrefs));
  assert.doesNotThrow(() => formatTime(iso, badPrefs));
  assert.doesNotThrow(() => formatDateTime(iso, badPrefs));
  assert.match(formatDate(iso, badPrefs), /2026/);
});

test('sortProjects orders accurately across all 5 sort modes', () => {
  const { sortProjects } = loadTs('src/screens/dashboard/projectSort.ts');
  const sample = [
    { Proj_ID: 1, Proj_Name: 'Beta Expo', Proj_EventDate: '2026-12-10', Proj_UpdatedAt: '2026-11-01T10:00:00Z', Proj_SafetyScore: 95 },
    { Proj_ID: 2, Proj_Name: 'Alpha Summit', Proj_EventDate: '2026-11-28', Proj_UpdatedAt: '2026-11-20T10:00:00Z', Proj_SafetyScore: 55 },
    { Proj_ID: 3, Proj_Name: 'Gamma Gala', Proj_EventDate: null, Proj_UpdatedAt: '2026-11-15T10:00:00Z', Proj_SafetyScore: null },
  ];

  assert.deepEqual(Array.from(sortProjects(sample, 'recent'), (p) => p.Proj_ID), [2, 3, 1]);
  assert.deepEqual(Array.from(sortProjects(sample, 'event_soon'), (p) => p.Proj_ID), [2, 1, 3]);
  assert.deepEqual(Array.from(sortProjects(sample, 'event_latest'), (p) => p.Proj_ID), [1, 2, 3]);
  assert.deepEqual(Array.from(sortProjects(sample, 'attention'), (p) => p.Proj_ID), [2, 3, 1]);
  assert.deepEqual(Array.from(sortProjects(sample, 'name'), (p) => p.Proj_ID), [2, 1, 3]);
});

test('extractZoneSeries and legacyZoneShareRows build timelines from per_minute zone samples', () => {
  const { extractZoneSeries, legacyZoneShareRows } = loadTs('src/components/zoneSeries.ts');
  const perMinute = [
    { t: 0, active: 20, seated: 0, zones: { comfort: 2, exit: 10, food: 0 } },
    { t: 5, active: 15, seated: 5, zones: { comfort: 6, exit: 8, food: 0 } },
    { t: 10, active: 5, seated: 15, zones: { comfort: 1, exit: 14, food: 0 } },
  ];

  const series = extractZoneSeries(perMinute, 'comfort');
  assert.ok(series);
  assert.equal(series.max, 6);
  assert.equal(series.peak.value, 6);
  assert.equal(series.peak.t, 5);
  assert.equal(series.occupiedShare, 100);

  const { rows } = legacyZoneShareRows(perMinute, null, null);
  assert.deepEqual(rows.map((r) => r.zone), ['exit', 'comfort']);
  assert.equal(rows[0].peak, 14);
  assert.equal(rows[1].peak, 6);
});
