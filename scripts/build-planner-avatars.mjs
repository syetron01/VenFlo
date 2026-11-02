// Original VenFlo portraits. Rebuild both bundled catalogs with:
// node scripts/build-planner-avatars.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const portraits = [
  ['director', 'The Director', 'Navy blazer, swept hair', '#DFE8FF', '#BA7855', '#24304B', '#243E78', 'sweep', 'badge'],
  ['coordinator', 'The Coordinator', 'Teal jacket, round glasses', '#D6EFE9', '#E8AC84', '#302B36', '#227D79', 'crop', 'glasses'],
  ['architect', 'The Architect', 'Violet top, geometric bob', '#E9E2FA', '#C88762', '#292539', '#7563A7', 'bob', 'badge'],
  ['host', 'The Host', 'Coral jacket, side fringe', '#FFE4DB', '#F3C09E', '#784835', '#D37460', 'sweep', 'earrings'],
  ['producer', 'The Producer', 'Cobalt top, production headset', '#DCEBFF', '#8C553D', '#23252E', '#3971BD', 'crop', 'headset'],
  ['curator', 'The Curator', 'Rose top, sculpted curls', '#F6DEEA', '#A86748', '#422B35', '#AF5C82', 'curls', 'earrings'],
  ['strategist', 'The Strategist', 'Sage jacket, forest headscarf', '#E2EDDF', '#D89A74', '#2E655C', '#72875E', 'scarf', 'badge'],
  ['navigator', 'The Navigator', 'Sky jacket, bun and glasses', '#DEEFF4', '#714A36', '#272D37', '#54859C', 'bun', 'glasses'],
  ['designer', 'The Designer', 'Amber top, flowing waves', '#FFF0CD', '#E8B08C', '#513A2D', '#B98A36', 'waves', 'earrings'],
  ['organizer', 'The Organizer', 'Mint jacket, close-cut hair', '#D9EFE4', '#9E6345', '#302E32', '#3F8A71', 'crop', 'badge'],
  ['conductor', 'The Conductor', 'Plum jacket, silver hair', '#ECE1F0', '#C48A6D', '#CFD4DF', '#785180', 'sweep', 'glasses'],
  ['visionary', 'The Visionary', 'Sand jacket, studio cap', '#F0E8DC', '#D39B72', '#4A3741', '#A58159', 'cap', 'badge'],
];

function portrait([key, name, description, bg, skin, hair, coat, style, accessory]) {
  const back = ['bob', 'waves', 'scarf'].includes(style)
    ? `<path d="M27 58V42C27 12 73 12 73 42V65L64 76H36Z" fill="${hair}"/>` : '';
  const styles = {
    sweep: 'M29 43V34C29 15 65 13 72 32L73 44L64 38L61 29C53 38 41 39 34 36L34 44Z',
    crop: 'M29 42V34C30 16 69 16 71 34V43L65 39V32C56 35 43 35 35 32V40Z',
    bob: 'M28 51V34C29 12 72 12 73 35V57L65 62V37L57 28L51 36H35V62L28 58Z',
    curls: 'M29 45C17 39 22 24 31 24C29 13 44 11 49 18C57 6 71 16 69 25C82 26 80 44 70 46L64 36C58 37 54 31 52 28C46 36 39 38 34 35L34 44Z',
    scarf: 'M26 56V39C26 12 75 12 75 40L78 75L65 81L53 68L64 56V35C51 37 42 32 37 28L34 43V55L45 68L37 80L23 74Z',
    bun: 'M29 42V34C29 17 72 16 72 35V44L64 38V32C55 37 43 37 35 32V40Z',
    waves: 'M27 52V34C30 10 71 14 74 36L72 68L65 69L65 36C55 38 47 32 44 29C44 40 35 45 34 48V69L26 65Z',
    cap: 'M28 36C28 12 70 12 72 36L80 40H28Z',
  };
  const extra = accessory === 'glasses'
    ? '<g fill="none" stroke="#29354C" stroke-width="2"><rect x="35" y="43" width="12" height="9" rx="4"/><rect x="53" y="43" width="12" height="9" rx="4"/><path d="M47 46H53M31 45H35M65 45H69"/></g>'
    : accessory === 'headset'
      ? '<g fill="none" stroke="#24304B" stroke-width="3"><path d="M25 45V37C25 9 75 9 75 37V46M75 48V56L62 59"/><rect x="23" y="40" width="7" height="14" rx="3" fill="#24304B"/><rect x="70" y="40" width="7" height="14" rx="3" fill="#24304B"/></g>'
      : accessory === 'earrings' ? '<g fill="#E8BA5C"><circle cx="30" cy="54" r="3"/><circle cx="70" cy="54" r="3"/></g>' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs><clipPath id="portrait"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#portrait)"><path fill="${bg}" d="M0 0H100V100H0Z"/><circle cx="79" cy="22" r="15" fill="#FFFFFF" opacity=".35"/>${style === 'bun' ? `<circle cx="52" cy="17" r="12" fill="${hair}"/>` : ''}${back}<path d="M12 102V91C14 75 32 70 50 70S86 75 88 91V102Z" fill="${coat}"/><path d="M41 64H59V77L50 86L41 77Z" fill="${skin}"/><path d="M38 73L50 86L62 73L65 100H35Z" fill="#F7F8FC"/><path d="M40 72L34 74L28 87L38 86L35 100H45L47 85ZM60 72L66 74L72 87L62 86L65 100H55L53 85Z" fill="${coat}"/><circle cx="31" cy="47" r="5" fill="${skin}"/><circle cx="69" cy="47" r="5" fill="${skin}"/><rect x="32" y="25" width="36" height="44" rx="18" fill="${skin}"/><path d="${styles[style]}" fill="${hair}"/><g fill="#293044"><circle cx="41" cy="47" r="1.6"/><circle cx="59" cy="47" r="1.6"/></g><path d="M46 58Q50 61 54 58" fill="none" stroke="#6D3C35" stroke-width="1.8" stroke-linecap="round"/>${extra}${accessory === 'badge' ? '<path d="M42 78L49 92L57 78" fill="none" stroke="#E0AF50" stroke-width="2"/><rect x="44" y="89" width="12" height="9" rx="2" fill="#F6E7BF"/><path d="M47 93H53" stroke="#A7813A" stroke-width="1.5"/>' : ''}</g></svg>`;
  return { id: `planner-${key}`, name, description, svg: svg.replaceAll('portrait', `portrait-${key}`) };
}

const catalog = portraits.map(portrait);
for (const app of ['venflo-web', 'venflo-mobile']) {
  const directory = path.join(root, app, 'src/data');
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'plannerAvatars.json'), JSON.stringify(catalog, null, 2) + '\n');
}
console.log(`Built ${catalog.length} original planner avatars for web and mobile.`);

const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480" viewBox="0 0 960 480"><rect width="960" height="480" fill="#F7F9FD"/><text x="32" y="43" font-family="sans-serif" font-size="23" font-weight="bold" fill="#243E78">Your VenFlo planner crew</text><text x="32" y="69" font-family="sans-serif" font-size="13" fill="#667085">12 original avatars. Pick the one that feels like you.</text>${catalog.map((avatar, i) => {
  const x = 30 + i % 6 * 155, y = 100 + Math.floor(i / 6) * 180;
  return `<g transform="translate(${x} ${y})">${avatar.svg.replace('<svg ', '<svg x="15" y="0" ')}<text x="65" y="126" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="bold" fill="#29354C">${avatar.name}</text></g>`;
}).join('')}</svg>`;
mkdirSync(path.join(root, 'docs'), { recursive: true });
writeFileSync(path.join(root, 'docs/planner-avatars.svg'), preview + '\n');
