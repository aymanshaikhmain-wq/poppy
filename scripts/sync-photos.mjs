// Builds public/photo-map.json by matching your Google Drive photo folders to the properties.
// Run on your computer (Node 18+):   GOOGLE_API_KEY=xxxx node scripts/sync-photos.mjs
// Optional: ROOT_FOLDER=<drive folder id>   (default = your "Parth" photo folder)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.ROOT_FOLDER || '1zs5OoDbNoQsB1ChPkWDTZguDgU1HI7ko';
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, '..', 'public');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['the', 'tower', 'villa', 'apartment', 'unit', 'zone', 'floor', 'residence', 'residences'].includes(w));
// property location text  ->  words that may appear in the Drive area-folder name
const ALIAS = { 'dubai silicon oasis': ['dso'], 'jabal ali': ['jabelali', 'jabalali'], 'jabal ali industrial first': ['jabelali', 'jabalali'], 'dubai golf': ['golf'], 'jvc': ['jvc', 'jvt'], 'dubai marina': ['marina'], 'culture village': ['culturevillage', 'aljadaf'] };

export function pickArea(p, areas) {
  const loc = norm(p.location), name = norm(p.name);
  const extra = (ALIAS[p.location.toLowerCase()] || []).map(norm);
  let best = null, bs = 0;
  for (const a of areas) {
    const k = norm(a.name); if (k.length < 3) continue;
    let s = 0;
    if (loc === k) s = 10;
    else if (loc.includes(k) || k.includes(loc)) s = 7;
    else if (extra.some((e) => k.includes(e))) s = 6;
    else if (name.includes(k)) s = 5;
    if (s > bs) { bs = s; best = a; }
  }
  return best;
}
export function pickUnit(p, area) {
  const unit = String(p.unit || '').replace(/[^0-9a-z]/gi, '').toLowerCase();
  const bw = words(p.name);
  let best = null, bs = 0;
  for (const u of area.units) {
    const un = u.name.toLowerCase();
    let s = 0;
    if (unit.length >= 2 && new RegExp('(^|[^0-9a-z])' + unit.replace(/[-]/g, '') + '([^0-9a-z]|$)').test(un.replace(/[-#]/g, ' '))) s += 6;
    else if (unit.length >= 3 && norm(un).includes(unit)) s += 4;
    const ov = bw.filter((w) => un.includes(w)).length;
    s += Math.min(ov, 3);
    if (s > bs) { bs = s; best = u; }
  }
  return bs >= 4 || (bs >= 2 && area.units.length === 1) ? best : null;
}

async function main() {
  const KEY = process.env.GOOGLE_API_KEY;
  if (!KEY) { console.error('Set GOOGLE_API_KEY first. See README step 6.'); process.exit(1); }
  const children = async (id) => {
    let out = [], tok = '';
    do {
      const u = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${id}' in parents and trashed=false`)}&fields=nextPageToken,files(id,name,mimeType)&pageSize=1000&orderBy=name&key=${KEY}${tok ? '&pageToken=' + tok : ''}`;
      const r = await fetch(u); const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || r.statusText);
      out.push(...d.files); tok = d.nextPageToken || '';
    } while (tok);
    return out;
  };
  const isF = (f) => f.mimeType === 'application/vnd.google-apps.folder';
  const isImg = (f) => f.mimeType.startsWith('image/');
  async function imagesDeep(id, depth = 0) { // images in a folder and its sub-folders (floor plans last)
    const kids = await children(id);
    let imgs = kids.filter(isImg).map((f) => f.id);
    if (depth < 3) for (const f of kids.filter(isF)) { if (/video/i.test(f.name)) continue; imgs.push(...(await imagesDeep(f.id, depth + 1))); }
    return imgs;
  }
  console.log('Reading Drive folders…');
  const areas = [];
  for (const a of (await children(ROOT)).filter(isF)) {
    const kids = await children(a.id);
    const area = { name: a.name, id: a.id, loose: kids.filter(isImg).map((f) => f.id), units: [] };
    for (const u of kids.filter(isF)) { if (/video|floor ?plan/i.test(u.name)) continue; area.units.push({ name: u.name, id: u.id, images: await imagesDeep(u.id) }); }
    areas.push(area);
    console.log(`  ${a.name}: ${area.units.length} unit folders, ${area.loose.length} loose photos`);
  }
  const props = JSON.parse(fs.readFileSync(path.join(pub, 'properties.json'), 'utf8'));
  const manualFile = path.join(here, '..', 'manual-photo-map.json');
  const manual = fs.existsSync(manualFile) ? JSON.parse(fs.readFileSync(manualFile, 'utf8')) : {};
  const map = {}, report = [];
  for (const p of props) {
    if (manual[p.id]) { const m = manual[p.id]; map[p.id] = Array.isArray(m) ? m : (await imagesDeep(m)).slice(0, 14); continue; }
    const a = pickArea(p, areas);
    if (!a) { report.push(`NO AREA   ${p.id}  ${p.location} | ${p.name} ${p.unit || ''}`); continue; }
    const u = pickUnit(p, a);
    if (u && u.images.length) map[p.id] = u.images.slice(0, 14);
    else report.push(`NO UNIT   ${p.id}  ${p.location} | ${p.name} ${p.unit || ''}   (area folder: ${a.name})`);
  }
  fs.writeFileSync(path.join(pub, 'photo-map.json'), JSON.stringify(map));
  fs.writeFileSync(path.join(here, '..', 'photo-report.txt'), report.join('\n'));
  console.log(`\nDone: ${Object.keys(map).length} of ${props.length} properties have photos.`);
  console.log('Properties without a match are listed in photo-report.txt — fix any by adding them to manual-photo-map.json  {"P003": "<drive folder id>"}');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
