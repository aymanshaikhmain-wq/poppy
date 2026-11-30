/* Property Searcher — frontend. No build step. */
(() => {
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const C = window.CONFIG || {};
const TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Hotel Apartment', 'Duplex', 'Office', 'Plot / Land', 'Warehouse'];
const PRESETS = [['< 1M', 0, 1e6], ['1–3M', 1e6, 3e6], ['3–7M', 3e6, 7e6], ['7–15M', 7e6, 15e6], ['15M+', 15e6, 0]];
const EXAMPLES = ['2 bed Downtown under 3M', 'Vacant villas Palm Jumeirah', 'Studios under 1M', 'Best price per sq ft in Business Bay', 'Offices', '🔥 distress deals'];
const STOP = new Set('a an the in on at for with and or of to under below over above near me show find any some please bed beds bedroom bedrooms br bhk apartment apartments flat flats villa villas looking want need properties property unit units cheap best'.split(' '));
const PAGE = 24;

const S = { seed: [], user: [], all: [], photoMap: {}, videoMap: {}, folderMap: {}, favs: JSON.parse(localStorage.getItem('ps_favs') || '[]'), shown: PAGE, manage: null, chat: [], editing: null, files: [] };
const blankF = () => ({ q: '', type: '', bmin: null, bmax: null, locs: [], min: 0, max: 0, amin: 0, amax: 0, status: '', lister: '', photos: false, distress: false, sold: false, kw: [], sort: 'rel', relaxed: false });
let F = blankF();

// ---------- format helpers ----------
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const fmtP = (n, rent) => { if (!n) return 'Price on request'; const s = n >= 1e6 ? 'AED ' + (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 2).replace(/\.?0+$/, '') + 'M' : 'AED ' + Math.round(n / 1e3) + 'K'; return s + (rent ? '/yr' : ''); };
const fmtN = (n) => Math.round(n).toLocaleString('en-US');
const psf = (p) => (p.area && p.price && p.listing !== 'Rent' ? p.price / p.area : 0);
const bedsLabel = (b) => (b == null ? '' : b === 0 ? 'Studio' : b + ' BR');
const toast = (msg, ms = 2600) => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $('#toasts').append(t); setTimeout(() => t.remove(), ms); };
const photosOf = (p, w = 700) => (p.user ? (p.photos || []).map((k) => '/api/photo/' + k) : (S.photoMap[p.id] || []).map((id) => (id.startsWith('photos/') ? encodeURI('/' + id) : `/api/img/${id}?w=${w}`)));
const vids = (p) => S.videoMap[p.id] || [];
const hasPhotos = (p) => (p.user ? (p.photos || []).length > 0 : (S.photoMap[p.id] || []).length > 0);
const stClass = (s) => ({ Vacant: 'green', Ready: 'green', Available: 'blue', Rented: 'amber', Booked: 'red', Sold: 'red', 'Handover soon': 'amber' }[s] || 'blue');
const hay = (p) => (p._h ||= [p.name, p.unit, p.location, p.type, p.view, p.lister, p.description, p.amenities, p.handover, p.furnishing, bedsLabel(p.beds), p.beds === 0 ? 'studio' : p.beds + 'br ' + p.beds + ' bed ' + p.beds + 'bhk', p.distress ? 'distress hot deal' : '', p.status].join(' ').toLowerCase());
const api = async (path, opts = {}) => {
  const r = await fetch('/api' + path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d.error || 'Request failed (' + r.status + ')');
  return d;
};

// ---------- load ----------
async function load() {
  $('#grid').innerHTML = '<div class="skel"></div>'.repeat(6);
  const [seed, pm, u, fm, vm] = await Promise.all([
    fetch('properties.json').then((r) => r.json()).catch(() => []),
    fetch('photo-map.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    api('/listings').catch(() => ({ listings: [] })),
    fetch('folder-map.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch('video-map.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  S.seed = seed; S.photoMap = pm; S.user = u.listings || []; S.videoMap = vm; S.folderMap = fm;
  rebuild();
}
function rebuild() {
  S.all = [...S.user, ...S.seed];
  fillOptions(); stats(); render();
}
function fillOptions() {
  const locs = [...new Set(S.all.map((p) => p.location))].sort();
  const cnt = (k, v) => S.all.filter((p) => p[k] === v).length;
  $('#fLoc').innerHTML = '<option value="">All areas</option>' + locs.map((l) => `<option ${F.locs[0] === l ? 'selected' : ''} value="${esc(l)}">${esc(l)} (${cnt('location', l)})</option>`).join('');
  const st = [...new Set(S.all.map((p) => p.status))].sort();
  $('#fStatus').innerHTML = '<option value="">Any</option>' + st.map((s) => `<option ${F.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const li = [...new Set(S.all.map((p) => p.lister))].sort();
  $('#fLister').innerHTML = '<option value="">Everyone</option>' + li.map((l) => `<option ${F.lister === l ? 'selected' : ''} value="${esc(l)}">${esc(l)} (${cnt('lister', l)})</option>`).join('');
  $('#locList').innerHTML = locs.map((l) => `<option value="${esc(l)}">`).join('');
  $('#aType').innerHTML = TYPES.map((t) => `<option>${t}</option>`).join('');
  const used = [...new Set(S.all.map((p) => p.type))];
  $('#fType').innerHTML = TYPES.filter((t) => used.includes(t)).map((t) => `<button type="button" data-t="${t}" class="${F.type === t ? 'on' : ''}">${t}</button>`).join('');
}
function stats() {
  const withP = S.all.filter(hasPhotos).length;
  $('#stats').innerHTML = `<div><b>${S.all.length}</b>listings</div><div><b>${new Set(S.all.map((p) => p.location)).size}</b>areas</div><div><b>${new Set(S.all.map((p) => p.lister)).size}</b>agents</div><div><b>${withP}</b>with photos</div><div><b>${S.all.filter((p) => vids(p).length).length}</b>with video</div>`;
}

// ---------- filtering ----------
function matches(p, ignoreKw) {
  if (!F.sold && p.status === 'Sold' && F.status !== 'Sold') return false;
  if (F.type && p.type !== F.type) return false;
  if (F.bmin != null && (p.beds == null || p.beds < F.bmin)) return false;
  if (F.bmax != null && (p.beds == null || p.beds > F.bmax)) return false;
  if (F.locs.length) { const l = p.location.toLowerCase(); if (!F.locs.some((x) => l.includes(x.toLowerCase()) || x.toLowerCase().includes(l) || hay(p).includes(x.toLowerCase()))) return false; }
  if (F.min && p.price < F.min) return false;
  if (F.max && p.price > F.max) return false;
  if (F.amin && (!p.area || p.area < F.amin)) return false;
  if (F.amax && (!p.area || p.area > F.amax)) return false;
  if (F.status && p.status !== F.status) return false;
  if (F.lister && p.lister !== F.lister) return false;
  if (F.photos && !hasPhotos(p)) return false;
  if (F.distress && !p.distress) return false;
  const h = hay(p);
  const toks = F.q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.every((t) => h.includes(t))) return false;
  if (!ignoreKw && F.kw.length && !F.kw.every((k) => h.includes(k.toLowerCase()))) return false;
  return true;
}
function results() {
  F.relaxed = false;
  let r = S.all.filter((p) => matches(p));
  if (!r.length && F.kw.length) { r = S.all.filter((p) => matches(p, true)); F.relaxed = r.length > 0; }
  const s = F.sort;
  const by = { newest: (a, b) => (b.added || 0) - (a.added || 0), price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price, area_desc: (a, b) => (b.area || 0) - (a.area || 0),
    psf_asc: (a, b) => (psf(a) || 1e9) - (psf(b) || 1e9) };
  if (by[s]) r.sort(by[s]);
  else r.sort((a, b) => (hasPhotos(b) - hasPhotos(a)) || ((b.user ? 1 : 0) - (a.user ? 1 : 0)) || ((b.added || 0) - (a.added || 0)));
  return r;
}

// ---------- render ----------
function render() {
  const r = results();
  const list = r.slice(0, S.shown);
  $('#count').innerHTML = `<b>${r.length}</b> propert${r.length === 1 ? 'y' : 'ies'}`;
  $('#grid').innerHTML = list.length ? list.map(card).join('') : `<div class="empty"><b>No matches yet</b>Try removing a filter, or ask the AI in your own words.<br><br><button class="btn gold" id="clearAll">Clear all filters</button></div>`;
  $('#moreBtn').hidden = r.length <= S.shown;
  $('#moreBtn').textContent = `Show more (${r.length - S.shown} left)`;
  renderActive(); syncFilterUI(); listerHead(r);
  if (F.relaxed) { const b = $('#aiBanner'); b.hidden = false; b.innerHTML = `No exact match for <b>${esc(F.kw.join(', '))}</b> — showing the closest results for your other filters.`; }
}
function card(p, i) {
  const ph = photosOf(p)[0];
  const rent = p.listing === 'Rent';
  const tags = [p.distress ? '<span class="tag gold">🔥 Hot deal</span>' : '', `<span class="tag ${stClass(p.status)}">${esc(p.status)}</span>`, rent ? '<span class="tag blue">For rent</span>' : '', p.user ? '<span class="tag gold">New</span>' : '', vids(p).length ? '<span class="tag blue">🎥 Video</span>' : ''].join('');
  const n = photosOf(p).length;
  const manage = S.manage && p.user && S.manage.name.toLowerCase() === p.lister.toLowerCase() ? `<span><button class="link" data-edit="${p.id}">✎ Edit</button><button class="link" data-del="${p.id}">🗑</button></span>` : '';
  return `<article class="card" data-id="${p.id}" style="animation-delay:${Math.min(i, 12) * 25}ms">
    <div class="ph">
      <div class="fallback"><b>${esc((p.name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase())}</b>${esc(p.type)}</div>
      ${!ph && vids(p).length ? '<div class="fallback" style="position:absolute;inset:0;display:grid;place-items:center;font-size:46px;color:#fff">▶</div>' : ''}
      ${ph ? `<img loading="lazy" src="${esc(ph)}" alt="${esc(p.name)}" onerror="this.remove()">` : ''}
      <div class="tags">${tags}</div>
      <button class="heart ${S.favs.includes(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="Shortlist">${S.favs.includes(p.id) ? '♥' : '♡'}</button>
      ${n > 1 ? `<span class="pc">📷 ${n}</span>` : ''}
    </div>
    <div class="cb">
      <div class="price">${fmtP(p.price, rent)} ${psf(p) ? `<small>· ${fmtN(psf(p))}/sq ft</small>` : ''}</div>
      <h3>${esc(p.name)}${p.unit ? ' · ' + esc(String(p.unit).slice(0, 20)) : ''}</h3>
      <div class="loc">📍 ${esc(p.location)} · ${esc(p.type)}</div>
      <div class="specs">${p.beds != null ? `<span>🛏 <b>${bedsLabel(p.beds)}</b></span>` : ''}${p.area ? `<span>📐 <b>${fmtN(p.area)}</b> sq ft</span>` : ''}${p.parking ? `<span>🚗 <b>${p.parking}</b></span>` : ''}${p.view ? `<span>🌅 ${esc(p.view.slice(0, 26))}</span>` : ''}</div>
      <div class="by"><a href="#lister=${encodeURIComponent(p.lister)}" data-lister="${esc(p.lister)}">👤 ${esc(p.lister)}</a>${manage}</div>
    </div></article>`;
}
function renderActive() {
  const chips = [];
  const add = (label, fn) => chips.push([label, fn]);
  if (F.q) add(`“${F.q}”`, () => (F.q = '', $('#q').value = ''));
  if (F.type) add(F.type, () => (F.type = ''));
  if (F.bmin != null || F.bmax != null) add(F.bmin === F.bmax ? bedsLabel(F.bmin) : `${F.bmin ?? 0}–${F.bmax ?? '∞'} BR`, () => (F.bmin = F.bmax = null));
  F.locs.forEach((l) => add('📍 ' + l, () => (F.locs = F.locs.filter((x) => x !== l))));
  if (F.min || F.max) add(`${F.min ? fmtP(F.min) : 'Any'} – ${F.max ? fmtP(F.max) : 'Any'}`, () => (F.min = F.max = 0));
  if (F.amin || F.amax) add(`${F.amin || 0}–${F.amax || '∞'} sq ft`, () => (F.amin = F.amax = 0));
  if (F.status) add(F.status, () => (F.status = ''));
  if (F.lister) add('👤 ' + F.lister, () => { F.lister = ''; if (location.hash.startsWith('#lister')) history.replaceState(null, '', location.pathname); });
  F.kw.forEach((k) => add('“' + k + '”', () => (F.kw = F.kw.filter((x) => x !== k))));
  if (F.photos) add('With photos', () => (F.photos = false));
  if (F.distress) add('🔥 Hot deals', () => (F.distress = false));
  $('#active').innerHTML = chips.map(([l], i) => `<span>${esc(l)}<button data-rm="${i}" aria-label="Remove">✕</button></span>`).join('');
  $('#active')._fns = chips.map((c) => c[1]);
  const b = $('#fBadge'); b.textContent = chips.length; b.hidden = !chips.length;
}
function syncFilterUI() {
  $$('#fType button').forEach((b) => b.classList.toggle('on', b.dataset.t === F.type));
  $$('#fBeds button').forEach((b) => { const v = b.dataset.v; b.classList.toggle('on', v === '' ? F.bmin == null && F.bmax == null : v === '5' ? F.bmin === 5 && F.bmax == null : F.bmin === +v && F.bmax === +v); });
  $('#fLoc').value = F.locs.length === 1 ? F.locs[0] : '';
  $('#fMin').value = F.min || ''; $('#fMax').value = F.max || ''; $('#fAMin').value = F.amin || ''; $('#fAMax').value = F.amax || '';
  $('#fStatus').value = F.status; $('#fLister').value = F.lister; $('#sort').value = F.sort;
  $('#fPhotos').checked = F.photos; $('#fDistress').checked = F.distress; $('#fSold').checked = F.sold;
}
function listerHead(r) {
  const el = $('#listerHead');
  if (!F.lister) { el.innerHTML = ''; return; }
  const all = S.all.filter((p) => p.lister === F.lister);
  const total = all.reduce((a, p) => a + (p.listing === 'Rent' ? 0 : p.price), 0);
  const unlocked = S.manage && S.manage.name.toLowerCase() === F.lister.toLowerCase();
  el.innerHTML = `<div class="lhead"><div><h2>👤 ${esc(F.lister)}’s inventory</h2></div><p>${all.length} listing${all.length === 1 ? '' : 's'} · total value ${fmtP(total)}</p>
    ${unlocked ? '<span class="tag green">🔓 Manage mode</span>' : '<button class="btn ghost" id="manageBtn">🔒 Manage my listings</button>'}
    <button class="btn gold" id="addMine">＋ Add to this inventory</button></div>`;
}

// ---------- filter UI wiring ----------
function initFilters() {
  $('#fBeds').innerHTML = [['', 'Any'], ['0', 'Studio'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5+']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
  $('#fPresets').innerHTML = PRESETS.map(([l, a, b], i) => `<button type="button" data-i="${i}">${l}</button>`).join('');
  $('#examples').innerHTML = EXAMPLES.map((e) => `<button type="button">${esc(e)}</button>`).join('');
  $('#fType').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; F.type = F.type === b.dataset.t ? '' : b.dataset.t; upd(); };
  $('#fBeds').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset.v; if (v === '') F.bmin = F.bmax = null; else if (v === '5') (F.bmin = 5, F.bmax = null); else F.bmin = F.bmax = +v; upd(); };
  $('#fPresets').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const [, a, z] = PRESETS[+b.dataset.i]; F.min = a; F.max = z; upd(); };
  $('#fLoc').onchange = (e) => { F.locs = e.target.value ? [e.target.value] : []; upd(); };
  [['#fMin', 'min'], ['#fMax', 'max'], ['#fAMin', 'amin'], ['#fAMax', 'amax']].forEach(([s, k]) => ($(s).oninput = debounce((e) => { F[k] = num(e.target.value); upd(true); }, 350)));
  $('#fStatus').onchange = (e) => { F.status = e.target.value; upd(); };
  $('#fLister').onchange = (e) => { F.lister = e.target.value; upd(); };
  $('#sort').onchange = (e) => { F.sort = e.target.value; upd(); };
  $('#fPhotos').onchange = (e) => { F.photos = e.target.checked; upd(); };
  $('#fDistress').onchange = (e) => { F.distress = e.target.checked; upd(); };
  $('#fSold').onchange = (e) => { F.sold = e.target.checked; upd(); };
  $('#resetBtn').onclick = resetAll;
  $('#openFilters').onclick = () => $('#filters').classList.add('open');
  $('#closeFilters').onclick = $('#applyFilters').onclick = () => $('#filters').classList.remove('open');
  $('#active').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; $('#active')._fns[+b.dataset.rm](); upd(); };
  $('#examples').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $('#q').value = b.textContent.replace('🔥 ', ''); aiSearch(); };
  $('#moreBtn').onclick = () => { S.shown += PAGE; render(); };
  $('#grid').onclick = gridClick;
  $('#listerHead').onclick = (e) => { if (e.target.id === 'manageBtn') askManage(F.lister); if (e.target.id === 'addMine') openAdd({ lister: F.lister }); };
  $('#q').oninput = debounce(() => { F.q = $('#q').value.trim(); F.kw = []; $('#aiBanner').hidden = true; S.shown = PAGE; render(); }, 220);
  $('#searchForm').onsubmit = (e) => { e.preventDefault(); aiSearch(); };
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
function upd(keepFocus) { S.shown = PAGE; if (!keepFocus) $('#aiBanner').hidden = true; render(); }
function resetAll() { F = blankF(); $('#q').value = ''; $('#aiBanner').hidden = true; if (location.hash) history.replaceState(null, '', location.pathname); S.shown = PAGE; fillOptions(); render(); }
function gridClick(e) {
  if (e.target.id === 'clearAll') return resetAll();
  const fav = e.target.closest('[data-fav]'); if (fav) { e.stopPropagation(); toggleFav(fav.dataset.fav); return; }
  const lis = e.target.closest('[data-lister]'); if (lis) { e.preventDefault(); e.stopPropagation(); F = blankF(); F.lister = lis.dataset.lister; history.replaceState(null, '', '#lister=' + encodeURIComponent(F.lister)); upd(); scrollTo({ top: $('.layout').offsetTop - 70, behavior: 'smooth' }); return; }
  const ed = e.target.closest('[data-edit]'); if (ed) { e.stopPropagation(); openAdd({ edit: S.all.find((p) => p.id === ed.dataset.edit) }); return; }
  const del = e.target.closest('[data-del]'); if (del) { e.stopPropagation(); delListing(del.dataset.del); return; }
  const c = e.target.closest('.card'); if (c) openDetail(c.dataset.id);
}

// ---------- AI search ----------
function localParse(q) {
  const t = ' ' + q.toLowerCase() + ' ';
  const f = { type: null, locations: [], minBeds: null, maxBeds: null, minPrice: null, maxPrice: null, keywords: [], sort: null, distress: false, status: null };
  let m;
  if (/studio/.test(t)) f.minBeds = f.maxBeds = 0;
  if ((m = t.match(/(\d+)\s*\+\s*(?:br|bed|bhk|bdr)/))) f.minBeds = +m[1];
  else if ((m = t.match(/(\d+)\s*(?:br|bed|bhk|bdr)/))) f.minBeds = f.maxBeds = +m[1];
  const money = (s, u) => { let n = parseFloat(s); u = (u || '').toLowerCase(); return u.startsWith('m') ? n * 1e6 : u === 'k' ? n * 1e3 : n < 1000 ? n * 1e6 : n; };
  if ((m = t.match(/(?:under|below|max|less than|up to|<)\s*([\d.]+)\s*(m|mm|million|k)?/))) f.maxPrice = money(m[1], m[2]);
  if ((m = t.match(/(?:over|above|min|more than|from|>)\s*([\d.]+)\s*(m|mm|million|k)?/))) f.minPrice = money(m[1], m[2]);
  if ((m = t.match(/between\s*([\d.]+)\s*(m|k)?\s*(?:and|to|-)\s*([\d.]+)\s*(m|k)?/))) { f.minPrice = money(m[1], m[2] || m[4]); f.maxPrice = money(m[3], m[4] || m[2]); }
  const tm = [['hotel', 'Hotel Apartment'], ['villa', 'Villa'], ['townhouse', 'Townhouse'], ['penthouse', 'Penthouse'], ['office', 'Office'], ['plot', 'Plot / Land'], ['land', 'Plot / Land'], ['warehouse', 'Warehouse'], ['duplex', 'Duplex'], ['apartment', 'Apartment'], ['flat', 'Apartment']];
  for (const [k, v] of tm) if (t.includes(k)) { f.type = v; break; }
  if (/distress|hot deal|cheap|below market|urgent/.test(t)) f.distress = true;
  if (/price per|psf|per sq/.test(t)) f.sort = 'psf_asc';
  if (/vacant/.test(t)) f.status = 'Vacant'; else if (/ready/.test(t)) f.status = 'Ready'; else if (/rented/.test(t)) f.status = 'Rented';
  const locs = [...new Set(S.all.map((p) => p.location))].sort((a, b) => b.length - a.length);
  let rest = t;
  for (const l of locs) { const k = l.toLowerCase(); if (k.length > 2 && t.includes(k)) { f.locations.push(l); rest = rest.replace(k, ' '); } }
  f.keywords = rest.replace(/[\d.]+\s*(m|mm|million|k)?\b/g, ' ').split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !STOP.has(w) && !['vacant', 'ready', 'rented', 'distress', 'hot', 'deal', 'deals', 'studio', 'villa', 'office', 'penthouse', 'townhouse', 'plot', 'land', 'duplex', 'hotel', 'warehouse', 'price', 'per', 'sq', 'psf', 'urgent', 'below', 'market', 'between'].includes(w));
  f.summary = '';
  return f;
}
function applyFilters(f, q) {
  const keep = { sold: F.sold };
  F = { ...blankF(), ...keep };
  const n = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
  F.type = TYPES.includes(f.type) ? f.type : '';
  F.bmin = n(f.minBeds); F.bmax = n(f.maxBeds);
  const known = [...new Set(S.all.map((p) => p.location))];
  F.locs = (f.locations || []).map((l) => known.find((k) => k.toLowerCase() === String(l).toLowerCase()) || known.find((k) => k.toLowerCase().includes(String(l).toLowerCase())) || String(l)).filter(Boolean);
  F.min = n(f.minPrice) || 0; F.max = n(f.maxPrice) || 0; F.amin = n(f.minArea) || 0; F.amax = n(f.maxArea) || 0;
  F.status = ['Vacant', 'Ready', 'Rented', 'Available'].includes(f.status) ? f.status : '';
  F.distress = !!f.distress;
  F.kw = (f.keywords || []).map(String).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  F.sort = ['price_asc', 'price_desc', 'area_desc', 'psf_asc', 'newest'].includes(f.sort) ? f.sort : 'rel';
  // if the locations didn't actually match any listing, treat them as keywords instead
  if (F.locs.length && !S.all.some((p) => matches(p, true))) { F.kw.push(...F.locs); F.locs = []; }
  S.shown = PAGE;
}
async function aiSearch() {
  const q = $('#q').value.trim();
  if (!q) { resetAll(); return; }
  const words = q.split(/\s+/).length;
  const btn = $('#aiGo'); const b = $('#aiBanner');
  if (words < 2 && !/\d/.test(q)) { F.q = q; F.kw = []; b.hidden = true; render(); return; }
  btn.disabled = true; btn.textContent = '✨ Thinking…';
  b.hidden = false; b.textContent = '✨ Understanding your request…';
  let f, via = 'AI';
  try {
    f = (await api('/ai/search', { method: 'POST', body: JSON.stringify({ query: q, context: { locations: [...new Set(S.all.map((p) => p.location))] } }) })).filters;
  } catch (e) { f = localParse(q); via = 'smart search'; }
  applyFilters(f, q);
  $('#q').value = '';
  render();
  const r = results();
  b.hidden = false;
  b.innerHTML = `✨ <b>${esc(f.summary || q)}</b> — ${r.length} match${r.length === 1 ? '' : 'es'}. <span style="color:var(--mut)">(${via})</span> <button class="link" id="askAbout">Ask AI about these →</button>`;
  $('#askAbout').onclick = () => openChat(q);
  btn.disabled = false; btn.textContent = '✨ AI search';
  if (innerWidth < 960) scrollTo({ top: $('.layout').offsetTop - 70, behavior: 'smooth' });
}

// ---------- shortlist ----------
function toggleFav(id) {
  S.favs = S.favs.includes(id) ? S.favs.filter((x) => x !== id) : [...S.favs, id];
  localStorage.setItem('ps_favs', JSON.stringify(S.favs));
  $('#favCount').textContent = S.favs.length;
  $$(`[data-fav="${id}"]`).forEach((b) => { const on = S.favs.includes(id); b.classList.toggle('on', on); b.textContent = on ? '♥' : '♡'; });
  if (!$('#favOv').hidden) renderFavs();
}
function renderFavs() {
  const ps = S.favs.map((id) => S.all.find((p) => p.id === id)).filter(Boolean);
  $('#favBody').innerHTML = ps.length ? ps.map((p) => `<div class="msg a" style="max-width:100%;display:flex;justify-content:space-between;gap:10px;margin-bottom:8px"><span><b data-open="${p.id}" style="cursor:pointer">${esc(p.name)} ${esc(p.unit || '')}</b><br><small>${esc(p.location)} · ${bedsLabel(p.beds)} · ${fmtP(p.price, p.listing === 'Rent')}</small></span><button class="x" data-unfav="${p.id}">✕</button></div>`).join('') +
    `<div class="actions"><button class="btn ghost" id="favClear">Clear</button><button class="btn gold" id="favShare">Share on WhatsApp</button></div>` : '<div class="empty"><b>Nothing saved yet</b>Tap ♡ on any property to build a shortlist for your client.</div>';
  $('#favBody').onclick = (e) => {
    const o = e.target.closest('[data-open]'); if (o) { closeAll(); openDetail(o.dataset.open); }
    const u = e.target.closest('[data-unfav]'); if (u) toggleFav(u.dataset.unfav);
    if (e.target.id === 'favClear') { S.favs = []; localStorage.setItem('ps_favs', '[]'); $('#favCount').textContent = 0; renderFavs(); render(); }
    if (e.target.id === 'favShare') { const t = 'Shortlist:\n' + ps.map((p, i) => `${i + 1}. ${p.name} ${p.unit || ''} – ${p.location}, ${bedsLabel(p.beds)}, ${p.area ? fmtN(p.area) + ' sq ft, ' : ''}${fmtP(p.price)}\n${location.origin}/#p=${p.id}`).join('\n'); open('https://wa.me/?text=' + encodeURIComponent(t), '_blank'); }
  };
}

// ---------- detail ----------
let gi = 0, gph = [];
function openDetail(id, push = true) {
  const p = S.all.find((x) => x.id === id); if (!p) return;
  gph = photosOf(p, 1400); gi = 0;
  const rent = p.listing === 'Rent';
  const wa = (p.phone ? p.phone.replace(/\D/g, '') : '') || C.whatsapp || '';
  const msg = encodeURIComponent(`Hi, I'm interested in ${p.name} ${p.unit || ''} (${p.location}) – ${fmtP(p.price, rent)} [${p.id}]\n${location.origin}/#p=${p.id}`);
  const pr = p.price * 0.8, r = 0.045 / 12, n = 300, pay = pr * r / (1 - Math.pow(1 + r, -n));
  const sp = (k, v) => (v ? `<div>${k}<b>${v}</b></div>` : '');
  $('#detailBody').innerHTML = `<div class="dg">
    <div class="gal">${!gph.length && vids(p).length ? `<iframe class="vid" src="https://drive.google.com/file/d/${esc(vids(p)[0])}/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>` : gph.length ? `<img class="main" id="gmain" src="${esc(gph[0])}" alt="" onerror="this.style.display='none'">${gph.length > 1 ? '<button class="nav l" data-g="-1">‹</button><button class="nav r" data-g="1">›</button>' : ''}<div class="gstrip">${gph.map((u, i) => `<img src="${esc(u.replace('w=1400', 'w=200'))}" data-gi="${i}" class="${i ? '' : 'on'}" loading="lazy">`).join('')}</div>` : `<div class="ph" style="aspect-ratio:4/3"><div class="fallback"><b>🏙️</b>No photos yet for this unit</div></div>`}</div>
    <div class="dinfo">
      <button class="x dclose" data-close>✕</button>
      <div class="tags" style="position:static"><span class="tag ${stClass(p.status)}">${esc(p.status)}</span>${p.distress ? '<span class="tag gold">🔥 Hot deal</span>' : ''}${rent ? '<span class="tag blue">For rent</span>' : ''}<span class="tag">${esc(p.id)}</span></div>
      <div class="price">${fmtP(p.price, rent)}</div>
      <h2>${esc(p.name)}${p.unit ? ' · ' + esc(p.unit) : ''}</h2>
      <div class="loc">📍 ${esc(p.location)} · ${esc(p.type)}</div>
      <div class="sg">${sp('Bedrooms', bedsLabel(p.beds))}${sp('Size', p.area ? fmtN(p.area) + ' sq ft' : '')}${sp('Price / sq ft', psf(p) ? 'AED ' + fmtN(psf(p)) : '')}${sp('Parking', p.parking)}${sp('View', esc(p.view || ''))}${sp('Handover', esc(p.handover || ''))}${sp('Furnishing', esc(p.furnishing || ''))}${sp('Extras', [p.maid && 'Maid', p.study && 'Study', p.balcony && 'Balcony'].filter(Boolean).join(' · '))}</div>
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}${p.amenities ? `<p class="loc">✔ ${esc(p.amenities)}</p>` : ''}
      ${!rent && p.price ? `<div class="mort">🧮 Est. mortgage: <b>AED ${fmtN(pay)}/mo</b> · 20% down, 4.5%, 25 yrs</div>` : ''}
      <div class="loc">Listed by <a href="#lister=${encodeURIComponent(p.lister)}" data-lister="${esc(p.lister)}">👤 ${esc(p.lister)}</a></div>
      <div class="dact">
        ${wa ? `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${msg}">💬 WhatsApp</a>` : ''}
        ${S.folderMap[p.id] ? '<button class="btn" id="dAll">📁 All photos &amp; videos</button>' : ''}
        ${vids(p).length && gph.length ? '<button class="btn" id="dVid">▶ Watch video</button>' : ''}
        <button class="btn" id="dFav">${S.favs.includes(p.id) ? '♥ Saved' : '♡ Save'}</button>
        <button class="btn" id="dShare">🔗 Share</button>
        <button class="btn" id="dCopy">📋 Copy brief</button>
        <button class="btn" id="dAsk">✨ Ask AI</button>
      </div></div></div>`;
  $('#detail').hidden = false; document.body.style.overflow = 'hidden';
  if (push) history.replaceState(null, '', '#p=' + id);
  const url = location.origin + '/#p=' + id;
  if ($('#dVid')) $('#dVid').onclick = () => { $('.gal').innerHTML = `<iframe class="vid" src="https://drive.google.com/file/d/${vids(p)[0]}/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>`; };
  if ($('#dAll')) $('#dAll').onclick = () => { const g = $('.gal'); g.innerHTML = `<iframe class="vid" style="aspect-ratio:auto;height:520px" src="https://drive.google.com/embeddedfolderview?id=${S.folderMap[id]}#grid"></iframe>`; };
  $('#dFav').onclick = () => { toggleFav(id); $('#dFav').textContent = S.favs.includes(id) ? '♥ Saved' : '♡ Save'; };
  $('#dShare').onclick = async () => { try { if (navigator.share) await navigator.share({ title: p.name, text: `${p.name} – ${fmtP(p.price, rent)}`, url }); else throw 0; } catch { navigator.clipboard?.writeText(url); toast('Link copied 🔗'); } };
  $('#dCopy').onclick = () => { navigator.clipboard?.writeText(`${p.name} ${p.unit || ''}\n${p.location} · ${p.type} · ${bedsLabel(p.beds)}${p.area ? ' · ' + fmtN(p.area) + ' sq ft' : ''}\n${fmtP(p.price, rent)}${psf(p) ? ' (AED ' + fmtN(psf(p)) + '/sq ft)' : ''} · ${p.status}${p.view ? '\nView: ' + p.view : ''}\n${url}`); toast('Brief copied — paste it in WhatsApp 📋'); };
  $('#dAsk').onclick = () => { closeAll(); openChat('Tell me about ' + p.name + ' ' + (p.unit || '') + ' [' + p.id + '] — is it good value?', p); };
  const lis = $('.dinfo [data-lister]'); if (lis) lis.onclick = (e) => { e.preventDefault(); closeAll(); F = blankF(); F.lister = p.lister; history.replaceState(null, '', '#lister=' + encodeURIComponent(p.lister)); upd(); };
}
function gShow(i) { if (!gph.length) return; gi = (i + gph.length) % gph.length; $('#gmain').src = gph[gi]; $('#gmain').style.display = ''; $$('.gstrip img').forEach((im, k) => im.classList.toggle('on', k === gi)); }
$('#detail').addEventListener('click', (e) => {
  if (e.target.id === 'detail') return closeAll();
  const g = e.target.closest('[data-g]'); if (g) return gShow(gi + +g.dataset.g);
  const t = e.target.closest('[data-gi]'); if (t) return gShow(+t.dataset.gi);
  if (e.target.id === 'gmain') { const lb = document.createElement('div'); lb.className = 'lb'; lb.innerHTML = `<img src="${esc(gph[gi])}">`; lb.onclick = () => lb.remove(); document.body.append(lb); }
});
let tx = 0; $('#detail').addEventListener('touchstart', (e) => (tx = e.touches[0].clientX), { passive: true });
$('#detail').addEventListener('touchend', (e) => { const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 50 && e.target.id === 'gmain') gShow(gi + (d < 0 ? 1 : -1)); });

// ---------- overlays ----------
function closeAll() { $$('.overlay').forEach((o) => (o.hidden = true)); $$('.lb').forEach((l) => l.remove()); document.body.style.overflow = ''; if (location.hash.startsWith('#p=') || location.hash === '#fav') history.replaceState(null, '', location.pathname); }
document.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || (e.target.classList?.contains('overlay') && e.target.id !== 'detail')) closeAll(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('#chat').hidden) $('#chat').hidden = true; else closeAll(); }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); }
});

// ---------- add / edit inventory ----------
function openAdd(opts = {}) {
  const f = $('#addForm'); f.reset(); S.files = []; S.editing = opts.edit ? { id: opts.edit.id } : null;
  $('#addErr').hidden = true; $('#thumbs').innerHTML = '';
  const saved = JSON.parse(localStorage.getItem('ps_lister') || '{}');
  $('#fLisName').value = opts.lister || saved.name || ''; $('#fLisPhone').value = saved.phone || '';
  setListing('Sale');
  const edit = !!opts.edit;
  $('#addTitle').textContent = edit ? 'Edit listing' : 'Add inventory';
  $('#submitAdd').textContent = edit ? 'Save changes' : 'Publish listing';
  $$('.ai-fill, #addForm fieldset:first-of-type').forEach((el) => (el.hidden = edit));
  if (edit) {
    const p = opts.edit;
    for (const k of ['type', 'location', 'name', 'unit', 'beds', 'area', 'price', 'status', 'view', 'furnishing', 'handover', 'parking', 'description']) if (f.elements[k] && p[k] != null) f.elements[k].value = p[k];
    ['maid', 'study', 'balcony'].forEach((k) => (f.elements[k].checked = !!p[k]));
    setListing(p.listing || 'Sale');
    (p.photos || []).forEach((k) => addThumb({ key: k, url: '/api/photo/' + k, done: true }));
  }
  $('#addOv').hidden = false; document.body.style.overflow = 'hidden';
  $('#addOv').scrollTop = 0;
}
function setListing(v) { $$('#aListing button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); $('#addForm').dataset.listing = v; }
$('#aListing').onclick = (e) => { const b = e.target.closest('button'); if (b) setListing(b.dataset.v); };
$('#addBtn').onclick = () => openAdd();

function addThumb(t) {
  S.files.push(t);
  const el = document.createElement('div'); el.className = 'th' + (t.done ? '' : ' up');
  el.innerHTML = `<img src="${t.url}"><button type="button" aria-label="Remove">✕</button><div class="bar2"></div>`;
  el.querySelector('button').onclick = () => { S.files = S.files.filter((x) => x !== t); el.remove(); };
  t.el = el; $('#thumbs').append(el); return t;
}
async function compress(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Could not read ' + file.name);
  const max = 1600, sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.82));
}
async function handleFiles(files) {
  for (const file of [...files]) {
    if (S.files.length >= 10) { toast('Max 10 photos'); break; }
    if (!file.type.startsWith('image/')) continue;
    try {
      const blob = await compress(file);
      const t = addThumb({ url: URL.createObjectURL(blob), blob, done: false });
      t.el.querySelector('.bar2').style.width = '30%';
    } catch (e) { toast(e.message); }
  }
}
async function uploadAll() {
  for (const t of S.files) {
    if (t.done) continue;
    t.el.querySelector('.bar2').style.width = '70%';
    const r = await fetch('/api/upload', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: t.blob });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Photo upload failed');
    t.key = d.key; t.done = true; t.el.classList.remove('up'); t.el.querySelector('.bar2').style.width = '100%';
  }
}
$('#fileIn').onchange = (e) => { handleFiles(e.target.files); e.target.value = ''; };
const drop = $('#drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));
drop.onclick = () => $('#fileIn').click();

$('#extractBtn').onclick = async () => {
  const b = $('#extractBtn'); b.disabled = true; b.textContent = '✨ Reading…';
  try {
    const { fields: x } = await api('/ai/extract', { method: 'POST', body: JSON.stringify({ text: $('#pasteText').value }) });
    const f = $('#addForm').elements;
    for (const k of ['location', 'name', 'unit', 'view', 'handover', 'description']) if (x[k]) f[k].value = x[k];
    for (const k of ['beds', 'area', 'price', 'parking']) if (x[k] != null && x[k] !== '') f[k].value = x[k];
    if (TYPES.includes(x.type)) f.type.value = x.type;
    if (['Available', 'Vacant', 'Ready', 'Rented'].includes(x.status)) f.status.value = x.status;
    if (['Furnished', 'Unfurnished'].includes(x.furnishing)) f.furnishing.value = x.furnishing;
    ['maid', 'study', 'balcony'].forEach((k) => (f[k].checked = !!x[k]));
    setListing(x.listing === 'Rent' ? 'Rent' : 'Sale');
    toast('✨ Form filled — check and publish');
  } catch (e) { toast(e.message); }
  b.disabled = false; b.textContent = 'Fill form with AI';
};
$('#descBtn').onclick = async () => {
  const f = $('#addForm').elements; const b = $('#descBtn'); b.textContent = '✨ writing…';
  try {
    const listing = { type: f.type.value, location: f.location.value, building: f.name.value, bedrooms: f.beds.value, size_sqft: f.area.value, price_aed: f.price.value, view: f.view.value, furnishing: f.furnishing.value, status: f.status.value, maid: f.maid.checked, study: f.study.checked, balcony: f.balcony.checked };
    f.description.value = (await api('/ai/describe', { method: 'POST', body: JSON.stringify({ listing }) })).description;
  } catch (e) { toast(e.message); }
  b.textContent = '✨ write with AI';
};
$('#addForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target.elements, err = $('#addErr'), btn = $('#submitAdd');
  err.hidden = true; btn.disabled = true; btn.textContent = 'Uploading photos…';
  try {
    await uploadAll();
    btn.textContent = 'Publishing…';
    const listing = { type: f.type.value, location: f.location.value, name: f.name.value, unit: f.unit.value, beds: f.beds.value, area: num(f.area.value), price: num(f.price.value), status: f.status.value, listing: e.target.dataset.listing, view: f.view.value, furnishing: f.furnishing.value, handover: f.handover.value, description: f.description.value, parking: num(f.parking.value), maid: f.maid.checked, study: f.study.checked, balcony: f.balcony.checked, photos: S.files.map((t) => t.key) };
    if (S.editing) {
      const d = await api('/listings/' + S.editing.id, { method: 'PUT', body: JSON.stringify({ passcode: S.manage.pass, listing }) });
      S.user = S.user.map((p) => (p.id === d.listing.id ? d.listing : p)); rebuild(); closeAll(); toast('Saved ✅'); return;
    }
    const lister = { name: f.lister.value, phone: f.phone.value, passcode: f.passcode.value };
    const d = await api('/listings', { method: 'POST', body: JSON.stringify({ lister, listing, website: f.website.value }) });
    localStorage.setItem('ps_lister', JSON.stringify({ name: lister.name, phone: lister.phone }));
    if (lister.passcode) S.manage = { name: d.listing.lister, pass: lister.passcode };
    S.user.unshift(d.listing);
    F = blankF(); F.lister = d.listing.lister; history.replaceState(null, '', '#lister=' + encodeURIComponent(F.lister));
    rebuild(); closeAll(); toast('🎉 Published — everyone can see it now', 4000);
    scrollTo({ top: $('.layout').offsetTop - 70, behavior: 'smooth' });
  } catch (x) { err.textContent = x.message; err.hidden = false; err.scrollIntoView({ block: 'center' }); }
  btn.disabled = false; btn.textContent = S.editing ? 'Save changes' : 'Publish listing';
};

// manage (passcode)
function askManage(name) {
  api('/lister/check', { method: 'POST', body: JSON.stringify({ name }) }).then((d) => {
    if (!d.exists) return toast('These listings come from the master sheet and are managed by the admin.', 4000);
    if (!d.protected) return toast('This inventory was added without a passcode, so it can’t be edited.', 4500);
    $('#passTitle').textContent = 'Unlock ' + name; $('#passMsg').textContent = 'Enter the passcode you set when you added your listings.';
    $('#passIn').value = ''; $('#passErr').hidden = true; $('#passOv').hidden = false; $('#passIn').focus();
    $('#passForm').onsubmit = async (e) => {
      e.preventDefault();
      const r = await api('/lister/check', { method: 'POST', body: JSON.stringify({ name, passcode: $('#passIn').value }) }).catch(() => ({}));
      if (r.ok) { S.manage = { name, pass: $('#passIn').value }; closeAll(); render(); toast('🔓 Unlocked — edit or delete your cards'); }
      else { $('#passErr').textContent = 'Wrong passcode'; $('#passErr').hidden = false; }
    };
  }).catch((e) => toast(e.message));
}
async function delListing(id) {
  if (!confirm('Delete this listing for everyone? This cannot be undone.')) return;
  try { await api('/listings/' + id, { method: 'DELETE', body: JSON.stringify({ passcode: S.manage.pass }) }); S.user = S.user.filter((p) => p.id !== id); rebuild(); toast('Deleted'); } catch (e) { toast(e.message); }
}

// ---------- AI chat ----------
function compact(p) { return `[${p.id}] ${bedsLabel(p.beds) || ''} ${p.type}, ${p.name}${p.unit ? ' #' + p.unit : ''}, ${p.location}, ${p.area ? fmtN(p.area) + ' sqft' : 'size n/a'}, ${fmtP(p.price, p.listing === 'Rent')}${psf(p) ? ', ' + fmtN(psf(p)) + ' AED/sqft' : ''}, ${p.status}${p.view ? ', view ' + p.view : ''}${p.handover ? ', handover ' + p.handover : ''}${p.distress ? ', DISTRESS' : ''}, by ${p.lister}`; }
function retrieve(msg, focus) {
  const lp = localParse(msg), save = F;
  F = blankF();
  F.type = lp.type || ''; F.bmin = lp.minBeds; F.bmax = lp.maxBeds; F.locs = lp.locations; F.max = lp.maxPrice || 0; F.min = lp.minPrice || 0; F.distress = lp.distress; F.sold = false;
  let r = S.all.filter((p) => matches(p, true));
  const kws = lp.keywords;
  r = r.map((p) => ({ p, s: kws.reduce((a, k) => a + (hay(p).includes(k) ? 1 : 0), 0) + (hasPhotos(p) ? 0.1 : 0) })).sort((a, b) => b.s - a.s).map((x) => x.p);
  if (lp.sort === 'psf_asc') r.sort((a, b) => (psf(a) || 1e9) - (psf(b) || 1e9));
  F = save;
  const out = r.slice(0, 18);
  if (focus && !out.includes(focus)) out.unshift(focus);
  return out;
}
function openChat(prefill, focus) {
  $('#chat').hidden = false; $('#chatFab').hidden = true;
  if (!S.chat.length) addMsg('a', 'Hi! I know every property in this inventory. Ask me things like “best value 2-bed under 3M”, “compare Burj Royale and 29 Boulevard”, or “which villas are vacant?”.');
  $('#csug').innerHTML = ['Best price per sq ft?', 'Vacant villas', 'Cheapest 1 bed in Downtown', 'Hot deals'].map((s) => `<button type="button">${s}</button>`).join('');
  if (prefill) sendChat(prefill, focus); else $('#cin').focus();
}
function addMsg(role, text) {
  S.chat.push({ role: role === 'a' ? 'assistant' : 'user', content: text });
  const d = document.createElement('div'); d.className = 'msg ' + role;
  d.innerHTML = esc(text).replace(/\[([PU][A-Z0-9]+)\]/g, (m, id) => (S.all.find((p) => p.id === id) ? `<a data-open="${id}">[${id}]</a>` : m)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  $('#cbody').append(d); $('#cbody').scrollTop = 1e9; return d;
}
async function sendChat(text, focus) {
  addMsg('u', text);
  const t = document.createElement('div'); t.className = 'msg a typing'; t.innerHTML = '<span></span><span></span><span></span>'; $('#cbody').append(t); $('#cbody').scrollTop = 1e9;
  try {
    const d = await api('/ai/chat', { method: 'POST', body: JSON.stringify({ message: text, history: S.chat.slice(-8, -1), candidates: retrieve(text, focus).map(compact) }) });
    t.remove(); addMsg('a', d.reply || 'Sorry, I had no answer for that.');
  } catch (e) { t.remove(); addMsg('a', '⚠️ ' + e.message); }
}
$('#cform').onsubmit = (e) => { e.preventDefault(); const v = $('#cin').value.trim(); if (v) { $('#cin').value = ''; sendChat(v); } };
$('#csug').onclick = (e) => { const b = e.target.closest('button'); if (b) sendChat(b.textContent); };
$('#cbody').onclick = (e) => { const a = e.target.closest('[data-open]'); if (a) { $('#chat').hidden = true; $('#chatFab').hidden = false; openDetail(a.dataset.open); } };
$('#chatFab').onclick = () => openChat(); $('#askBtnTop').onclick = () => openChat();
$('#chatClose').onclick = () => { $('#chat').hidden = true; $('#chatFab').hidden = false; };

// ---------- misc wiring ----------
const LIBSHOW = (id) => { $('#libFrame').src = 'https://drive.google.com/embeddedfolderview?id=' + id + '#grid'; $('#libOpen').href = 'https://drive.google.com/drive/folders/' + id; $$('#libChips button').forEach((b) => b.classList.toggle('on', b.dataset.id === id)); };
$('#libBtn').onclick = async () => {
  const lib = await fetch('library.json').then((r) => r.json()).catch(() => []);
  $('#libChips').innerHTML = lib.map(([n, id]) => `<button type="button" data-id="${esc(id)}">${esc(n)}</button>`).join('');
  $('#libChips').onclick = (e) => { const b = e.target.closest('button'); if (b) LIBSHOW(b.dataset.id); };
  $('#libOv').hidden = false; document.body.style.overflow = 'hidden'; LIBSHOW(lib[lib.length - 1][1]);
};
$('#favBtn').onclick = () => { renderFavs(); $('#favOv').hidden = false; document.body.style.overflow = 'hidden'; };
$('#brand').onclick = (e) => { e.preventDefault(); resetAll(); scrollTo({ top: 0, behavior: 'smooth' }); };
function route() {
  const h = decodeURIComponent(location.hash || '');
  if (h.startsWith('#p=')) openDetail(h.slice(3), false);
  else if (h.startsWith('#lister=')) { F = blankF(); F.lister = h.slice(8); upd(); }
  else if (h === '#fav') $('#favBtn').click();
}
addEventListener('hashchange', route);
initFilters();
$('#favCount').textContent = S.favs.length;
load().then(route);
})();
