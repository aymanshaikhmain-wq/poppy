// One Cloudflare Pages Function that serves the whole /api/* backend.
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const now = () => Math.floor(Date.now() / 1000);
const clip = (v, n) => (v == null ? '' : String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n));
const int = (v) => { const n = Math.round(Number(String(v ?? '').replace(/[, ]/g, ''))); return Number.isFinite(n) && n > 0 ? n : null; };
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hashPass(pass, saltHex) {
  const salt = saltHex || hex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 60000 }, key, 256);
  return { hash: hex(bits), salt };
}
async function checkPass(lister, pass, env, adminKey) {
  if (env.ADMIN_KEY && adminKey && adminKey === env.ADMIN_KEY) return true;
  if (!lister || !lister.pass_hash || !pass) return false; // no passcode set => nobody can edit it
  const { hash } = await hashPass(String(pass), lister.pass_salt);
  return hash === lister.pass_hash;
}
const publicListing = (r) => ({
  id: r.id, lister: r.lister_name, phone: r.phone || undefined, location: r.location, type: r.type, name: r.name,
  unit: r.unit || undefined, beds: r.beds, area: r.area || undefined, price: r.price, status: r.status,
  listing: r.listing, view: r.view || undefined, furnishing: r.furnishing || undefined, handover: r.handover || undefined,
  description: r.description || undefined, parking: r.parking || undefined, maid: r.maid ? true : undefined,
  study: r.study ? true : undefined, balcony: r.balcony ? true : undefined,
  photos: JSON.parse(r.photos || '[]'), added: r.created_at, user: true,
});
async function ipHash(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ps:' + ip))).slice(0, 24);
}
function cleanListing(b) {
  const l = {
    location: clip(b.location, 80), type: clip(b.type, 30) || 'Apartment', name: clip(b.name, 120), unit: clip(b.unit, 40),
    beds: b.beds === '' || b.beds == null ? null : Math.max(0, Math.min(20, parseInt(b.beds, 10) || 0)),
    area: int(b.area), price: int(b.price), status: clip(b.status, 20) || 'Available', listing: b.listing === 'Rent' ? 'Rent' : 'Sale',
    view: clip(b.view, 120), furnishing: clip(b.furnishing, 30), handover: clip(b.handover, 40), description: clip(b.description, 1500),
    parking: int(b.parking), maid: b.maid ? 1 : 0, study: b.study ? 1 : 0, balcony: b.balcony ? 1 : 0,
    photos: (Array.isArray(b.photos) ? b.photos : []).filter((k) => /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(k)).slice(0, 10),
  };
  if (!l.name || !l.location || !l.price) return { error: 'Building/project name, location and price are required.' };
  if (l.price < 10000) return { error: 'Price looks too low — enter the full AED amount.' };
  return { l };
}

// ---------- AI helpers ----------
async function ai(env, messages, max = 500, temp = 0.2) {
  if (!env.AI) throw new Error('AI binding missing — see README step "AI".');
  const r = await env.AI.run(MODEL, { messages, max_tokens: max, temperature: temp });
  return (r.response ?? r.result?.response ?? '').toString();
}
function extractJSON(t) {
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, '$1')); } catch { return null; } }
}

export async function onRequest({ request, env, params, waitUntil }) {
  const url = new URL(request.url);
  const path = '/' + [].concat(params.path || []).join('/');
  const method = request.method;
  try {
    // ----- listings -----
    if (path === '/listings' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM listings WHERE deleted=0 ORDER BY created_at DESC LIMIT 2000').all();
      return json({ listings: results.map(publicListing) });
    }
    if (path === '/listings' && method === 'POST') {
      const b = await request.json();
      if (b.website) return json({ ok: true }); // honeypot for bots
      const name = clip(b.lister?.name, 60);
      if (name.length < 2) return bad('Please enter your name (lister).');
      const { l, error } = cleanListing(b.listing || {});
      if (error) return bad(error);
      const ih = await ipHash(request);
      const recent = await env.DB.prepare('SELECT COUNT(*) c FROM listings WHERE ip_hash=? AND created_at>?').bind(ih, now() - 3600).first();
      if (recent.c >= 25) return bad('Too many listings from this connection. Try again later.', 429);
      const key = name.toLowerCase().replace(/\s+/g, ' ');
      const pass = clip(b.lister?.passcode, 60);
      const phone = clip(b.lister?.phone, 25).replace(/[^\d+]/g, '');
      let lister = await env.DB.prepare('SELECT * FROM listers WHERE name_key=?').bind(key).first();
      if (lister) {
        if (lister.pass_hash && !(await checkPass(lister, pass, env))) return bad(`"${lister.name}" is protected by a passcode. Enter it, or use a different name.`, 403);
        if (phone && !lister.phone) await env.DB.prepare('UPDATE listers SET phone=? WHERE id=?').bind(phone, lister.id).run();
        if (pass && !lister.pass_hash) {
          const h = await hashPass(pass);
          await env.DB.prepare('UPDATE listers SET pass_hash=?, pass_salt=? WHERE id=?').bind(h.hash, h.salt, lister.id).run();
          lister.pass_hash = h.hash;
        }
      } else {
        const h = pass ? await hashPass(pass) : { hash: null, salt: null };
        const r = await env.DB.prepare('INSERT INTO listers(name,name_key,phone,pass_hash,pass_salt,created_at) VALUES(?,?,?,?,?,?)').bind(name, key, phone, h.hash, h.salt, now()).run();
        lister = { id: r.meta.last_row_id, name, phone, pass_hash: h.hash };
      }
      const id = 'U' + crypto.randomUUID().slice(0, 8).toUpperCase().replace(/-/g, '');
      await env.DB.prepare(`INSERT INTO listings(id,lister_id,lister_name,phone,location,type,name,unit,beds,area,price,status,listing,view,furnishing,handover,description,parking,maid,study,balcony,photos,ip_hash,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(id, lister.id, lister.name, phone || lister.phone || '', l.location, l.type, l.name, l.unit, l.beds, l.area, l.price, l.status, l.listing, l.view, l.furnishing, l.handover, l.description, l.parking, l.maid, l.study, l.balcony, JSON.stringify(l.photos), ih, now(), now()).run();
      const row = await env.DB.prepare('SELECT * FROM listings WHERE id=?').bind(id).first();
      return json({ ok: true, listing: publicListing(row), protected: !!lister.pass_hash });
    }
    let m;
    if ((m = path.match(/^\/listings\/(U[A-Z0-9]+)$/)) && (method === 'PUT' || method === 'DELETE')) {
      const b = await request.json().catch(() => ({}));
      const row = await env.DB.prepare('SELECT * FROM listings WHERE id=? AND deleted=0').bind(m[1]).first();
      if (!row) return bad('Listing not found.', 404);
      const lister = await env.DB.prepare('SELECT * FROM listers WHERE id=?').bind(row.lister_id).first();
      if (!(await checkPass(lister, clip(b.passcode, 60), env, request.headers.get('x-admin-key')))) return bad('Wrong passcode — or this inventory was added without a passcode, so it can’t be edited.', 403);
      if (method === 'DELETE') { await env.DB.prepare('UPDATE listings SET deleted=1, updated_at=? WHERE id=?').bind(now(), row.id).run(); return json({ ok: true }); }
      const { l, error } = cleanListing({ ...row, photos: JSON.parse(row.photos), ...(b.listing || {}) });
      if (error) return bad(error);
      await env.DB.prepare(`UPDATE listings SET location=?,type=?,name=?,unit=?,beds=?,area=?,price=?,status=?,listing=?,view=?,furnishing=?,handover=?,description=?,parking=?,maid=?,study=?,balcony=?,photos=?,updated_at=? WHERE id=?`)
        .bind(l.location, l.type, l.name, l.unit, l.beds, l.area, l.price, l.status, l.listing, l.view, l.furnishing, l.handover, l.description, l.parking, l.maid, l.study, l.balcony, JSON.stringify(l.photos), now(), row.id).run();
      const fresh = await env.DB.prepare('SELECT * FROM listings WHERE id=?').bind(row.id).first();
      return json({ ok: true, listing: publicListing(fresh) });
    }
    if (path === '/lister/check' && method === 'POST') {
      const b = await request.json();
      const key = clip(b.name, 60).toLowerCase().replace(/\s+/g, ' ');
      const lister = await env.DB.prepare('SELECT * FROM listers WHERE name_key=?').bind(key).first();
      if (!lister) return json({ exists: false, protected: false, ok: false });
      const ok = b.passcode ? await checkPass(lister, clip(b.passcode, 60), env) : false;
      return json({ exists: true, protected: !!lister.pass_hash, ok });
    }

    // ----- photos -----
    if (path === '/upload' && method === 'POST') {
      const type = (request.headers.get('content-type') || '').split(';')[0];
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
      if (!ext) return bad('Only JPG, PNG or WebP images.');
      const buf = await request.arrayBuffer();
      if (buf.byteLength > 4 * 1024 * 1024) return bad('Image too large (max 4 MB).');
      if (buf.byteLength < 500) return bad('Empty image.');
      const key = crypto.randomUUID() + '.' + ext;
      await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
      return json({ key });
    }
    if ((m = path.match(/^\/photo\/([a-f0-9-]{36}\.(?:jpg|png|webp))$/)) && method === 'GET') {
      const obj = await env.PHOTOS.get(m[1]);
      if (!obj) return new Response('Not found', { status: 404 });
      return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
    }
    // Google Drive photo proxy, cached at Cloudflare's edge
    if ((m = path.match(/^\/img\/([\w-]{10,60})$/)) && method === 'GET') {
      const w = Math.min(2000, parseInt(url.searchParams.get('w') || '800', 10) || 800);
      const cache = caches.default;
      const ck = new Request(url.origin + '/api/img/' + m[1] + '?w=' + w);
      let res = await cache.match(ck);
      if (res) return res;
      let up = await fetch(`https://drive.google.com/thumbnail?id=${m[1]}&sz=w${w}`, { redirect: 'follow' });
      if (!up.ok || !(up.headers.get('content-type') || '').startsWith('image')) {
        if (!env.GOOGLE_API_KEY) return new Response('Photo unavailable', { status: 404 });
        up = await fetch(`https://www.googleapis.com/drive/v3/files/${m[1]}?alt=media&key=${env.GOOGLE_API_KEY}`);
        if (!up.ok) return new Response('Photo unavailable', { status: 404 });
      }
      res = new Response(up.body, { headers: { 'content-type': up.headers.get('content-type') || 'image/jpeg', 'cache-control': 'public, max-age=2592000' } });
      waitUntil(cache.put(ck, res.clone()));
      return res;
    }

    // ----- AI -----
    if (path === '/ai/search' && method === 'POST') {
      const b = await request.json();
      const q = clip(b.query, 300);
      if (!q) return bad('Empty query');
      const ctx = b.context || {};
      const sys = `You convert a property search request (Dubai real estate) into JSON filters. Output ONLY JSON, no prose.
Schema: {"type":null|"Apartment"|"Villa"|"Townhouse"|"Penthouse"|"Hotel Apartment"|"Office"|"Plot / Land"|"Duplex"|"Warehouse","locations":[string],"minBeds":number|null,"maxBeds":number|null,"minPrice":number|null,"maxPrice":number|null,"minArea":number|null,"maxArea":number|null,"status":null|"Vacant"|"Ready"|"Rented"|"Available","keywords":[string],"sort":null|"price_asc"|"price_desc"|"area_desc"|"psf_asc"|"newest","distress":boolean,"summary":string}
Rules: prices are AED numbers (2.5M = 2500000, 900k = 900000). "studio" = beds 0. "2BR"/"2 bed" = minBeds 2 and maxBeds 2. "3+ bed" = minBeds 3. Area in sq ft (1 sqm = 10.76 sqft). Choose locations ONLY from this known list when possible: ${(ctx.locations || []).slice(0, 90).join(', ')}. Put building/project names and other words (view, pool, sea, high floor) into keywords. "cheap/below market/distress" => distress true. "summary" is a short friendly sentence (max 18 words) describing what you searched.`;
      const out = await ai(env, [{ role: 'system', content: sys }, { role: 'user', content: q }], 350, 0.1);
      const f = extractJSON(out);
      if (!f) return bad('AI could not understand that. Try rephrasing.', 502);
      return json({ filters: f });
    }
    if (path === '/ai/chat' && method === 'POST') {
      const b = await request.json();
      const msg = clip(b.message, 600);
      if (!msg) return bad('Empty message');
      const cands = (b.candidates || []).slice(0, 25).map((c) => clip(c, 260)).join('\n');
      const hist = (b.history || []).slice(-6).map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: clip(h.content, 800) }));
      const sys = `You are the friendly AI property advisor inside a Dubai real-estate inventory app used by agents and buyers. Answer ONLY using the LISTINGS below (the best matches the app found for this question). Reference properties by ID in square brackets like [P012] so the app can link them. Be concise (max ~120 words), warm and practical: compare options, mention price per sq ft when useful, flag trade-offs. Never invent properties, prices or facts. If nothing fits, say so and suggest how to loosen the search. Prices are in AED.\n\nLISTINGS:\n${cands || '(none matched)'}`;
      const out = await ai(env, [{ role: 'system', content: sys }, ...hist, { role: 'user', content: msg }], 450, 0.4);
      return json({ reply: out.trim() });
    }
    if (path === '/ai/extract' && method === 'POST') {
      const b = await request.json();
      const t = clip(b.text, 3000);
      if (t.length < 8) return bad('Paste a listing message first.');
      const sys = `Extract ONE property listing from messy text (WhatsApp/broker message) into JSON. Output ONLY JSON.
Schema: {"location":string,"type":"Apartment"|"Villa"|"Townhouse"|"Penthouse"|"Hotel Apartment"|"Office"|"Plot / Land"|"Duplex"|"Warehouse","name":string (building/project),"unit":string,"beds":number|null (studio=0),"area":number|null (sq ft; convert sqm*10.76),"price":number|null (AED full number),"status":"Available"|"Vacant"|"Ready"|"Rented","listing":"Sale"|"Rent","view":string,"furnishing":"Furnished"|"Unfurnished"|"","handover":string,"parking":number|null,"maid":boolean,"study":boolean,"balcony":boolean,"description":string (1-2 clean sentences)}
Use "" or null when unknown. Do not invent anything.`;
      const out = await ai(env, [{ role: 'system', content: sys }, { role: 'user', content: t }], 500, 0.1);
      const f = extractJSON(out);
      if (!f) return bad('Could not read that message.', 502);
      return json({ fields: f });
    }
    if (path === '/ai/describe' && method === 'POST') {
      const b = await request.json();
      const l = b.listing || {};
      const facts = Object.entries(l).filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => `${k}: ${v}`).join('; ').slice(0, 800);
      const out = await ai(env, [{ role: 'system', content: 'Write a polished, honest 2–3 sentence property listing description for Dubai real estate from the facts. No emojis, no hype words like "stunning", do not invent features. Output only the description.' }, { role: 'user', content: facts }], 200, 0.5);
      return json({ description: out.trim() });
    }
    return bad('Not found', 404);
  } catch (e) {
    return json({ error: 'Server error: ' + (e.message || e) }, 500);
  }
}
