/** Rebuild the shared overhead catalog: node tools/asset-artwork/build.mjs.
 * Kenney's CC0 OBJ meshes are projected onto X/Z, sorted from low to high Y.
 * Event fixtures are original SVG drawings. No GPU or runtime network needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '../..');
const frame = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 4}" height="${h * 4}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const rect = (x, y, w, h, fill, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="#293442" stroke-width="1.2"/>`;
const line = (x1, y1, x2, y2, color = '#536274') => `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${color}" stroke-width="1.2"/>`;

function overhead(name) {
  const vertices = [], faces = [], materials = {};
  let material;
  for (const row of fs.readFileSync(path.join(dir, 'sources', `${name}.mtl`), 'utf8').split(/\r?\n/)) {
    const [type, ...parts] = row.trim().split(/\s+/);
    if (type === 'newmtl') material = parts[0];
    if (type === 'Kd') materials[material] = '#' + parts.map(v => Math.round(Number(v) * 255).toString(16).padStart(2, '0')).join('');
  }
  for (const row of fs.readFileSync(path.join(dir, 'sources', `${name}.obj`), 'utf8').split(/\r?\n/)) {
    const [type, ...parts] = row.trim().split(/\s+/);
    if (type === 'v') vertices.push(parts.map(Number));
    if (type === 'usemtl') material = parts[0];
    if (type === 'f') faces.push({ material, points: parts.map(v => vertices[Number(v.split('/')[0]) - 1]) });
  }
  const xs = vertices.map(v => v[0]), zs = vertices.map(v => v[2]);
  const minX = Math.min(...xs), minZ = Math.min(...zs);
  const spanX = Math.max(...xs) - minX, spanZ = Math.max(...zs) - minZ;
  const factor = 96 / Math.max(spanX, spanZ);
  const w = spanX * factor + 4, h = spanZ * factor + 4;
  const projected = faces.sort((a, b) => a.points.reduce((s, v) => s + v[1], 0) / a.points.length - b.points.reduce((s, v) => s + v[1], 0) / b.points.length).map(face => {
    const points = face.points.map(v => [(v[0] - minX) * factor + 2, (v[2] - minZ) * factor + 2]);
    const area = points.reduce((s, p, i) => { const next = points[(i + 1) % points.length]; return s + p[0] * next[1] - next[0] * p[1]; }, 0);
    if (Math.abs(area) < 0.02) return '';
    const base = materials[face.material] || '#AE8064';
    const ys = vertices.map(v => v[1]);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const level = face.points.reduce((s, v) => s + v[1], 0) / face.points.length;
    const shade = 0.72 + 0.28 * (level - minY) / Math.max(maxY - minY, 0.001);
    const color = '#' + [1, 3, 5].map(i => Math.round(parseInt(base.slice(i, i + 2), 16) * shade).toString(16).padStart(2, '0')).join('');
    return `<polygon points="${points.map(p => p.map(n => n.toFixed(2)).join(',')).join(' ')}" fill="${color}" stroke="${color}" stroke-width="0.15" stroke-linejoin="round"/>`;
  }).join('');
  let details = '';
  if (name === 'table') {
    details = `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" fill="none" stroke="#826047" stroke-width="1.4" rx="1"/>` +
      `<rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="none" stroke="#F0C8A6" stroke-width="0.8" rx="1"/>`;
  }
  if (name === 'chair') {
    // Delineate the backrest and seat in a material-uniform source mesh.
    details = rect(3, 3, w - 6, h * 0.18, '#BC855E', 3) +
      rect(9, h * 0.26, w - 18, h * 0.62, '#DDA575', 6) +
      `<path d="M13 ${h * 0.8}Q${w / 2} ${h * 0.88} ${w - 13} ${h * 0.8}" fill="none" stroke="#EFC6A1" stroke-width="1.2"/>`;
  }
  if (name === 'loungeSofa') {
    details = rect(3, 3, w - 6, h * 0.2, '#B94747', 3) +
      [0, 1, 2].map(i => rect(8 + i * (w - 16) / 3, h * 0.28, (w - 20) / 3, h * 0.58, '#DB7772', 4)).join('') +
      rect(2, h * 0.2, 5, h * 0.7, '#B94747', 2) + rect(w - 7, h * 0.2, 5, h * 0.7, '#B94747', 2);
  }
  return frame(w, h, projected + details);
}

// Smooth the low-poly round tabletop to the circular catalog footprint.
const roundTable = frame(100, 100, `<circle cx="50" cy="50" r="48" fill="#C7946F" stroke="#826047" stroke-width="1.5"/><circle cx="50" cy="50" r="44" fill="#DFAD84" stroke="#EBC9AA" stroke-width="1"/>`);
const fitArtwork = (svg, w, h) => {
  const [, sw, sh] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  return frame(w, h, `<g transform="scale(${w / Number(sw)} ${h / Number(sh)})">${svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'))}</g>`);
};

const stage = (w, h) => frame(w, h,
  rect(2, 2, w - 4, h - 4, '#637185') + rect(6, 6, w - 12, h - 12, '#8896A8') +
  [1, 2, 3].map(i => line(6, h * i / 4, w - 6, h * i / 4)).join('') +
  `<path d="M6 ${h - 6}H${w - 6}" stroke="#273442" stroke-width="4"/>`);
const booth = frame(100, 100, rect(2, 2, 96, 96, '#E8EDF4') + rect(3, 3, 94, 7, '#4C668C') + rect(3, 10, 7, 87, '#7189A9') + rect(90, 10, 7, 87, '#7189A9') + rect(17, 20, 43, 15, '#C1D0E1') + rect(65, 20, 17, 15, '#9AB2D1') + `<circle cx="72" cy="72" r="12" fill="#BECBDC" stroke="#536274" stroke-width="1.2"/>`);
const desk = frame(200, 60, rect(2, 2, 196, 56, '#AF8064') + rect(6, 6, 188, 48, '#DBB79A') + rect(25, 13, 33, 23, '#56667A') + rect(29, 15, 25, 14, '#C9DBEB') + rect(91, 13, 28, 32, '#F7F3EA') + line(96, 21, 114, 21) + line(96, 27, 110, 27));
const buffet = frame(240, 64, rect(2, 2, 236, 60, '#AA7A5C') + rect(6, 6, 228, 52, '#D8B697') + [18, 71, 124, 177].map(x => rect(x, 15, 44, 34, '#D5DEE5', 5) + rect(x + 5, 20, 34, 24, '#8FA0AE', 4) + line(x + 13, 32, x + 31, 32, '#E9EFF3')).join(''));
const exit = frame(90, 60, rect(1, 1, 88, 58, '#24875B', 3) + `<g fill="#FFFFFF"><rect x="60" y="11" width="20" height="38" rx="1"/><circle cx="40" cy="16" r="5"/><path d="M35 23l10 2 9 10-5 4-9-9-4 10-12 9-4-5 10-9 3-11-8 6-4-5zM8 30l12-9v6h9v6h-9v6z"/></g>`);
const extinguisher = frame(80, 60, rect(1, 1, 78, 58, '#FBEDEA', 6) + rect(28, 16, 24, 37, '#CC4B4B', 8) + rect(33, 9, 16, 8, '#596574', 2) + `<path d="M43 10L57 5M48 13Q65 12 62 39" fill="none" stroke="#354252" stroke-width="4" stroke-linecap="round"/>` + rect(32, 30, 16, 14, '#F8ECE7', 2));
const arrow = frame(120, 40, rect(1, 1, 118, 38, '#396A9D', 3) + `<path d="M16 15H82V7L106 20 82 33V25H16Z" fill="#FFFFFF"/>`);
const catalog = [
  ['round-table', 'Round table', 'Round Table (6-seater)', roundTable, 'Kenney Furniture Kit / tableRound (smoothed silhouette)'],
  ['rectangular-table', 'Rectangular table', 'Rectangular Table (8-seater)', fitArtwork(overhead('table'), 240, 90), 'Kenney Furniture Kit / table'],
  ['folding-chair', 'Chair', 'Folding Chair', overhead('chair'), 'Kenney Furniture Kit / chair'],
  ['lounge-sofa', 'Lounge sofa', 'VIP Lounge Sofa', fitArtwork(overhead('loungeSofa'), 200, 80), 'Kenney Furniture Kit / loungeSofa'],
  ['cocktail-table', 'Cocktail table', 'Cocktail High Table', roundTable, 'Kenney Furniture Kit / tableRound (smoothed silhouette)'],
  ['stage-small', 'Small stage', 'Stage Platform (Small)', stage(120, 90), 'VenFlo original'],
  ['stage-large', 'Large stage', 'Stage Platform (Large)', stage(160, 80), 'VenFlo original'],
  ['exhibition-booth', 'Exhibition booth', 'Exhibition Booth (3x3m)', booth, 'VenFlo original'],
  ['registration-desk', 'Registration desk', 'Registration Desk', desk, 'VenFlo original'],
  ['buffet-station', 'Buffet station', 'Buffet Station', buffet, 'VenFlo original'],
  ['exit-sign', 'Emergency exit sign', 'Emergency Exit Sign', exit, 'VenFlo original'],
  ['extinguisher', 'Fire extinguisher', 'Fire Extinguisher Station', extinguisher, 'VenFlo original'],
  ['direction-sign', 'Directional sign', 'Directional Signage', arrow, 'VenFlo original'],
].map(([key, label, name, svg, source]) => ({ key, label, name, svg, source }));
for (const folder of ['venflo-web/src/data', 'venflo-mobile/src/data']) {
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, folder, 'assetArtwork.json'), JSON.stringify(catalog, null, 2) + '\n');
}
const svgDir = path.join(root, 'venflo-web/public/assets/furniture');
fs.mkdirSync(svgDir, { recursive: true });
for (const item of catalog) fs.writeFileSync(path.join(svgDir, `${item.key}.svg`), item.svg + '\n');
console.log(`Built ${catalog.length} overhead assets for web and mobile.`);
