// No API key needed. 1) In Google Drive: right-click the photo folder > Download (it gives a .zip).
// 2) Unzip it into  public/photos/   (so you have public/photos/Dubai Marina/..., etc.)
// 3) Run:  node scripts/local-photos.mjs      4) Deploy.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { pickArea, pickUnit } from './sync-photos.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)); const pub = path.join(here, '..', 'public');
let root = path.join(pub, 'photos');
if (!fs.existsSync(root)) { console.error('Put the unzipped Drive folder in public/photos first.'); process.exit(1); }
const dirs = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const IMG = /\.(jpe?g|png|webp)$/i;
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const imgs = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => { const f = path.join(d, e.name); return e.isDirectory() ? (/video/i.test(e.name) ? [] : imgs(f)) : IMG.test(e.name) ? [rel(f)] : []; });
while (dirs(root).length === 1 && !imgs(root).length && !dirs(path.join(root, dirs(root)[0])).every((n) => /^\d+$/.test(n))) { if (!dirs(path.join(root, dirs(root)[0])).length) break; const only = dirs(root)[0]; if (dirs(path.join(root, only)).length < 3) break; root = path.join(root, only); }
const base = rel(root) ? rel(root) + '/' : '';
const areas = dirs(root).map((a) => { const ad = path.join(root, a); return { name: a, loose: fs.readdirSync(ad).filter((f) => IMG.test(f)).map((f) => rel(path.join(ad, f))), units: dirs(ad).filter((u) => !/video|floor ?plan/i.test(u)).map((u) => ({ name: u, images: imgs(path.join(ad, u)) })) }; });
const props = JSON.parse(fs.readFileSync(path.join(pub, 'properties.json'), 'utf8'));
const map = {}, report = [];
for (const p of props) {
  const a = pickArea(p, areas); if (!a) { report.push(`NO AREA  ${p.id} ${p.location} | ${p.name} ${p.unit || ''}`); continue; }
  const u = pickUnit(p, a);
  if (u && u.images.length) map[p.id] = u.images.slice(0, 12).map((x) => 'photos/' + x); else report.push(`NO UNIT  ${p.id} ${p.location} | ${p.name} ${p.unit || ''} (area ${a.name})`);
}
fs.writeFileSync(path.join(pub, 'photo-map.json'), JSON.stringify(map));
fs.writeFileSync(path.join(here, '..', 'photo-report.txt'), report.join('\n'));
console.log(`Done: ${Object.keys(map).length} of ${props.length} properties have photos. Unmatched: photo-report.txt`);
