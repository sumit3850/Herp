/* HerpWatch field app — herping sessions, observations, GPS tracks, photos, checklists.
 * Offline-first: everything is written to the device first (durable storage) and synced with
 * client-generated ids, so a record is never duplicated and keeps its original timestamp. */
'use strict';
const { api, IUCN, VENOM, SURVEY_TYPES, STATUSES, EVIDENCE, LIFE_STAGES, SEXES, HABITATS, MICROHABITATS, BEHAVIOURS, GROUPS, util: U } = HW;
const $ = (id) => document.getElementById(id);
const esc = U.esc;
const I = (n, c = '') => (window.HWI ? HWI(n, c) : '');

// ───────────────────────── state ─────────────────────────
const S = {
  me: null, packs: [], regions: [], prices: [], index: [], unlocked: {}, ents: [], settings: {},
  region: U.lsGet('hw_region', HW.C.DEFAULT_REGION || 'IN'), checklist: [], clStatus: {},
  myObs: [], mySessions: [], view: 'home',
  guide: { pack: 'all', filters: new Set(), q: '', family: '', genus: '', order: '' },
};
const byId = (id) => S.index.find((s) => s.id === id);
const packOf = (id) => S.packs.find((p) => p.id === id) || { name: id || 'Other', emoji: '', color: '#2b5d8c' };
const regionOf = (c) => S.regions.find((r) => r.code === c);
const regionName = (c) => regionOf(c)?.name || c || '';
const isUnlocked = (id) => !!S.unlocked[id];
const packsRequired = () => S.settings.require_packs !== false && S.settings.require_packs !== 'false';
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const fmtDate = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const fmtDT = (t) => `${fmtDate(t)}, ${fmtTime(t)}`;
const mmss = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
const hms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const nameMode = () => U.lsGet('hw_names', 'common');          // common | sci | both
const nm = (s) => (!s ? '' : nameMode() === 'sci' ? s.sci : nameMode() === 'both' ? `${s.common} (${s.sci})` : s.common);
const nmHtml = (s) => (nameMode() === 'sci' ? `<i>${esc(s.sci)}</i>` : nameMode() === 'both' ? `${esc(s.common)} <i class="muted">(${esc(s.sci)})</i>` : esc(s.common));
const miles = () => U.lsGet('hw_units', 'km') === 'mi';
const dist = (km) => (miles() ? `${(km * 0.621371).toFixed(2)} mi` : `${(+km).toFixed(2)} km`);
const spName = (o) => (o.species_id && byId(o.species_id) ? nm(byId(o.species_id)) : o.species_text || 'Unidentified');
const spSci = (o) => (o.species_id && byId(o.species_id) ? byId(o.species_id).sci : '');

function toast(msg, ms = 2800) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
let sheetClose = null;
function openSheet(html, onClose) { $('sheetbody').innerHTML = html; $('sheet').classList.add('on'); $('scrim').classList.add('on'); $('sheet').scrollTop = 0; sheetClose = onClose || null; }
function closeSheet() { $('sheet').classList.remove('on'); $('scrim').classList.remove('on'); const f = sheetClose; sheetClose = null; f?.(); }
$('scrim').onclick = closeSheet; $('sheetx').onclick = closeSheet;

const dot = (p) => `<span class="gdot" style="--pc:${packOf(p).color}"></span>`;
const VICON = { venomous: 'triangle-alert', mild: 'info', non: 'circle-check' };
function mono(s, hero) {
  const [g = '', sp = ''] = (s.sci || '').split(' ');
  return `<div class="mono-thumb${hero ? ' mono-hero' : ''}" style="--pc:${packOf(s.pack).color}"><b>${esc(g[0] || '')}${esc(sp[0] || '')}</b><small>${esc(hero ? s.family + ' · ' + packOf(s.pack).name : s.family)}</small></div>`;
}
function pills(s) {
  const iu = IUCN[s.iucn] || IUCN.NE;
  let h = `<span class="pill iucn" style="background:${iu.color}" title="${esc(iu.name)}">IUCN ${esc(s.iucn)}</span>`;
  if (s.pack === 'snakes' || s.venom !== 'non') h += `<span class="pill ${s.venom === 'venomous' ? 'venom' : s.venom === 'mild' ? 'mild' : 'safe'}">${I(VICON[s.venom])} ${VENOM[s.venom]?.short || ''}</span>`;
  if (s.toxic === 'poisonous') h += `<span class="pill poison">${I('skull')} Poisonous</span>`;
  const cst = S.clStatus?.[s.id];
  if (s.endemic || cst === 'endemic') h += `<span class="pill end">Endemic</span>`;
  if (cst && !['native', 'endemic'].includes(cst)) h += `<span class="pill lock">${esc(cap(cst))}</span>`;
  if (!isUnlocked(s.id)) h += `<span class="pill lock">${I('lock')} ${esc(packOf(s.pack).name)}</span>`;
  return h;
}
function thumb(s) {
  const img = S.unlocked[s.id]?.images?.[0], url = typeof img === 'string' ? img : img?.url;
  return url ? `<img src="${esc(url)}" alt="" loading="lazy">` : mono(s);
}
const statusBadge = (st) => `<span class="badge ${STATUSES[st]?.tone || ''}">${esc(STATUSES[st]?.label || st)}</span>`;

// ───────────────────────── region helpers ─────────────────────────
function regionOptions(value, { blank = '', kinds = null } = {}) {
  const kids = (code) => S.regions.filter((r) => r.parent === code).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
  const out = blank ? [`<option value="">${esc(blank)}</option>`] : [];
  const walk = (r, depth) => {
    if (!kinds || kinds.includes(r.kind)) out.push(`<option value="${esc(r.code)}" ${r.code === value ? 'selected' : ''}>${'  '.repeat(depth)}${esc(r.name)}${r.kind === 'country' ? ' (whole country)' : ''}</option>`);
    kids(r.code).forEach((k) => walk(k, depth + 1));
  };
  S.regions.filter((r) => !r.parent).forEach((r) => walk(r, 0));
  return out.join('');
}
const descendants = (code) => { const out = new Set([code]); let grew = true; while (grew) { grew = false; for (const r of S.regions) if (r.parent && out.has(r.parent) && !out.has(r.code)) { out.add(r.code); grew = true; } } return out; };
const obsInRegion = (o, code) => { const d = descendants(code); return [o.region_code, o.state_code, o.district_code, o.island_code].some((c) => c && d.has(c)); };

// ───────────────────────── catalogue (cached for offline) ─────────────────────────
async function loadCatalog() {
  const cache = U.lsGet('hw_cat', null);
  if (cache) Object.assign(S, { packs: cache.packs, regions: cache.regions, prices: cache.prices, index: cache.index, settings: cache.settings || {} });
  // each part loads on its own, so one missing table (older database) doesn't blank the whole app
  const [packs, regions, prices, index, settings] = await Promise.all([
    api.packs().catch(() => null), api.regions().catch(() => null), api.prices().catch(() => null), api.speciesIndex().catch(() => null), api.settings().catch(() => null)]);
  if (packs?.length) S.packs = packs; else if (!S.packs?.length) S.packs = HW.SEED.PACKS || [];
  if (regions?.length) S.regions = regions; else if (!S.regions?.length) S.regions = HW.SEED.REGIONS || [];
  if (prices) S.prices = prices;
  if (index?.length) S.index = index; else if (!S.index?.length) S.index = (HW.SEED.SPECIES || []).map((x) => ({ ...x }));
  if (settings) S.settings = settings;
  mergeBundledSpecies();
  // repair a cached region list from an older version (no type / centre)
  S.regions = S.regions.map((r) => ({ ...r, kind: r.kind || (HW.SEED.REGIONS || []).find((x) => x.code === r.code)?.kind || (!r.parent ? 'country' : r.code.split('-').length === 2 ? 'state' : 'district'),
    lat: r.lat ?? (HW.SEED.REGIONS || []).find((x) => x.code === r.code)?.lat ?? null, lng: r.lng ?? (HW.SEED.REGIONS || []).find((x) => x.code === r.code)?.lng ?? null }));
  if (packs || regions || index) { U.lsSet('hw_cat', { packs: S.packs, regions: S.regions, prices: S.prices, index: S.index, settings: S.settings }); U.lsSet('hw_cat_at', new Date().toISOString()); }
  if (isOnline() && S.me && !S.me.guest && S.dbv == null) api.dbVersion().then((v) => { S.dbv = v; if (v < 5 && S.view === 'me') renderMe(); }).catch(() => {});
}
/** the packs ship inside the app (data/packs.js): species the server doesn't know yet still get a page */
function mergeBundledSpecies() {
  const have = new Set(S.index.map((s) => s.id));
  for (const P of Object.values(window.HW_PACKDATA || {})) for (const s of P.species) {
    if (have.has(s.id)) continue; have.add(s.id);
    S.index.push({ id: s.id, pack: s.pack, common: s.common, sci: s.sci, family: s.family, genus: s.sci.split(' ')[0], order: s.order, group: s.group, authority: s.authority || '',
      refs: s.source || '', venom: s.venom || 'non', toxic: s.toxic || 'non', iucn: s.iucn || 'NE', endemic: isEnd(s.tag), sensitive: false, size: '', habitat: '',
      distribution: [s.range, s.notes].filter(Boolean).join('. '), id_notes: '', behaviour: '', similar: '', images: [], traits: {}, regions: [P.code], bundled: true });
  }
}
const bundledEntries = (code) => (window.HW_PACKDATA?.[code]?.species || []).map((s, i) => ({ n: i + 1, id: s.id, common: s.common, sci: s.sci, family: s.family, order: s.order, group: s.group, tag: s.tag || '' }));
async function loadUser() {
  const k = S.me?.id || '';
  S.unlocked = U.lsGet('hw_unlocked_' + k, {});
  S.ents = U.lsGet('hw_ents_' + k, []);
  if (!S.me || S.me.guest) return;
  try {
    const [ents, full] = await Promise.all([api.myEntitlements(), api.unlockedSpecies()]);
    const keepPreview = Object.fromEntries(Object.entries(S.unlocked).filter(([, v]) => v._preview));
    S.ents = ents; S.unlocked = { ...keepPreview, ...Object.fromEntries(full.map((s) => [s.id, s])) };
    U.lsSet('hw_unlocked_' + k, S.unlocked); U.lsSet('hw_ents_' + k, S.ents);
  } catch (e) { console.warn(e); }
}
async function loadChecklist(region = S.region) {
  const key = 'hw_cl_' + region, skey = 'hw_cls_' + region;
  if (region === S.region) { S.checklist = U.lsGet(key, null) || []; S.clStatus = U.lsGet(skey, {}); }
  try {
    const rows = await api.checklistEntries(region);
    const ids = rows.map((r) => r.species_id), st = Object.fromEntries(rows.map((r) => [r.species_id, r.status]));
    U.lsSet(key, ids); U.lsSet(skey, st);
    if (region === S.region) { S.checklist = ids; S.clStatus = st; }
  } catch {}
  loadPreview(region);   // not awaited: the checklist must not wait for preview pages
}
/** free preview pages (first 3 of each group in this region) are kept with the unlocked pages, so they work offline too */
async function loadPreview(region) {
  if (!S.me || S.me.guest || !isOnline()) return;
  try {
    const rows = await api.speciesPreview(region);
    S.preview = { ...(S.preview || {}), [region]: rows.map((r) => r.id) };
    for (const r of rows) if (!S.unlocked[r.id]) S.unlocked[r.id] = { ...r, _preview: true };
    U.lsSet('hw_unlocked_' + S.me.id, S.unlocked); U.lsSet('hw_preview', S.preview);
  } catch {}
}
/** my observations + sessions from the server, cached; local unsynced items are merged in on display */
async function loadMine() {
  if (!S.me || S.me.guest) { S.myObs = []; S.mySessions = []; return; }
  const k = S.me.id;
  S.myObs = U.lsGet('hw_myobs_' + k, []); S.mySessions = U.lsGet('hw_myses_' + k, []);
  try {
    const [obs, ses] = await Promise.all([api.myObservations(), api.mySessions()]);
    S.myObs = obs; S.mySessions = ses;
    try { U.lsSet('hw_myobs_' + k, obs.slice(0, 3000)); U.lsSet('hw_myses_' + k, ses.map(({ track, ...x }) => x)); } catch {}
  } catch (e) { if (!HW.isNetError(e)) console.warn(e); }
}

// ── live updates: Admin/Reviewer edits reach the app without a reload ──
let liveTimer = null, liveOff = null;
async function refreshLive() {
  if (!S.me || S.me.guest || !isOnline()) return;
  const before = JSON.stringify([S.checklist, S.clStatus, S.index.length]);
  await loadCatalog(); await loadChecklist(); await loadUser();
  if (JSON.stringify([S.checklist, S.clStatus, S.index.length]) !== before && ['explore', 'checklist'].includes(S.view)) { rerender(); toast(`Checklist for ${regionName(S.region)} updated`); }
}
const scheduleLive = () => { clearTimeout(liveTimer); liveTimer = setTimeout(refreshLive, 800); };
function startLive() { liveOff?.(); liveOff = api.onCatalogChange?.(() => scheduleLive()); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { scheduleLive(); loadMine().then(() => ['home', 'life'].includes(S.view) && rerender()); } });
setInterval(() => { if (document.visibilityState === 'visible') refreshLive(); }, 3 * 60 * 1000);

// ───────────────────────── GPS ─────────────────────────
const fixOf = (p) => ({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude, spd: p.coords.speed, t: p.timestamp });
const Geo = {
  wid: null, last: null, subs: new Set(), lock: null, err: '', hist: [],
  start(fn) {
    if (fn) this.subs.add(fn);
    if (this.wid != null || !navigator.geolocation) return;
    this.wid = navigator.geolocation.watchPosition((p) => { this.err = ''; this.last = fixOf(p); this.keep(this.last); this.subs.forEach((f) => f(this.last)); },
      (e) => { this.err = e.message; this.subs.forEach((f) => f(null)); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    this.wake();
  },
  stop(fn) {
    if (fn) this.subs.delete(fn);
    if (this.subs.size || this.wid == null) return;
    navigator.geolocation.clearWatch(this.wid); this.wid = null; this.lock?.release?.(); this.lock = null;
  },
  /** the most accurate fix we can get: resolves as soon as one is within `want` metres, else the best one seen before `ms` */
  best(want = 15, ms = 8000) {
    return new Promise((res) => {
      if (!navigator.geolocation) return res(null);
      let best = this.last && Date.now() - this.last.t < 10000 ? this.last : null;
      if (best && best.acc <= want) return res(best);
      const fn = (f) => { if (!f) return; if (!best || f.acc < best.acc) best = f; if (f.acc <= want) done(); };
      const done = () => { clearTimeout(t); this.stop(fn); res(best || (this.last && Date.now() - this.last.t < 30000 ? this.last : null)); };   // a fix that arrived just before we subscribed still counts
      const t = setTimeout(done, ms);
      this.start(fn);
    });
  },
  keep(f) { const now = f.t; this.hist = [...this.hist.filter((x) => now - x.t < 30000), f].slice(-40); },
  /** the most accurate recent fix for "here": the best of the last 20 s when standing still, the newest when moving (a vehicle) */
  here(maxAge = 60000) {
    const now = Date.now(), last = this.last;
    if (!last || now - last.t > maxAge) return null;
    const moving = (last.spd ?? 0) > 1.5;
    const pool = this.hist.filter((x) => now - x.t < (moving ? 4000 : 20000) && U.haversineKm([x.lat, x.lng], [last.lat, last.lng]) * 1000 <= Math.max(25, last.acc));
    return pool.reduce((b, x) => (x.acc < b.acc ? x : b), last);
  },
  async wake() { try { this.lock = await navigator.wakeLock?.request('screen'); } catch {} },
  once(maxAge = 20000) {
    return new Promise((res) => {
      if (this.last && Date.now() - this.last.t < maxAge) return res(this.last);
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition((p) => { this.last = fixOf(p); res(this.last); }, () => res(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
    });
  },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Geo.wid != null) Geo.wake(); });
/** where am I: state/district/island from the region list (offline) + place name (online, best effort) */
async function placeOf(f) {
  if (!f) return {};
  const r = U.locateRegions(S.regions, f.lat, f.lng);
  return { state_code: r.state, district_code: r.district, island_code: r.island, region_code: r.state || r.country || null };
}
const elev = (f) => (f?.alt == null ? null : Math.round(f.alt));

// ───────────────────────── local stores ─────────────────────────
// Everything saved on the phone is tagged with the account that made it, so records can never upload
// under someone else's account if the phone is shared. Records made while signed out (owner null)
// go to the account that signs in next.
const ownerId = () => (S.me && !S.me.guest ? S.me.id : null);
const isMine = (x) => !x.owner || x.owner === ownerId();
const rawSES = () => U.durPeek('hw_session', null);
const SES = () => { const x = rawSES(); return x && isMine(x) ? x : null; };           // the session being recorded
const saveSES = (s, durable = true) => { if (s && s.owner === undefined) s.owner = ownerId(); return durable ? U.durSet('hw_session', s) : U.memSet('hw_session', s); };
const rawOutbox = () => U.durPeek('hw_outbox', []);
const outbox = () => rawOutbox().filter(isMine);
const saveOutbox = (mine) => U.durSet('hw_outbox', [...rawOutbox().filter((x) => !isMine(x)), ...mine.map((x) => ({ ...x, owner: x.owner ?? ownerId() }))]);
function queue(item) {
  const o = outbox().filter((x) => !(x.kind === item.kind && x.id === item.id));
  // a delete cancels a pending upload of the same record
  const out = item.kind === 'del_obs' ? o.filter((x) => !(x.kind === 'obs' && x.id === item.id)) : item.kind === 'del_session' ? o.filter((x) => !(x.kind === 'session' && x.id === item.id)) : o;
  out.push({ ...item, owner: ownerId(), queued_at: new Date().toISOString() });
  saveOutbox(out); paintSync();
  return syncNow();
}
const pendingObs = () => outbox().flatMap((x) => (x.kind === 'obs' ? [x.observation] : x.kind === 'session' ? x.observations : []));

// ───────────────────────── sync ─────────────────────────
let syncing = false;
async function uploadPhotosOf(obs) {
  for (const p of obs._photos || []) {
    if (p.url) continue;
    const blob = await U.photoStore.get(p.id);
    if (!blob) { p.lost = true; continue; }
    const audio = (p.mime || blob.type || '').startsWith('audio/');
    p.storage_path = `${S.me.id}/${obs.id}/${p.id}.${audio ? ((p.mime || blob.type).includes('mp4') ? 'm4a' : 'webm') : 'jpg'}`;
    p.url = await api.uploadPhoto(blob, p.storage_path, audio ? (p.mime || blob.type) : 'image/jpeg');
  }
  const fresh = (obs._photos || []).filter((p) => p.url);
  obs.photos = [...new Set([...(obs.photos || []), ...fresh.filter((p) => p.feature !== 'call').map((p) => p.url)])];
  return fresh.filter((p) => !p.saved).map((p) => ({ id: p.id, sighting_id: obs.id, url: p.url, storage_path: p.storage_path || '', feature: p.feature || '', taken_at: p.taken_at || null,
    width: p.width || null, height: p.height || null, size_bytes: p.size_bytes || null, lat: p.lat ?? null, lng: p.lng ?? null }));
}
async function syncNow() {
  if (syncing || !S.me || S.me.guest) return paintSync();
  syncing = true; paintSync();
  let changed = false;
  // re-read the outbox around every step: records queued or edited while an upload runs must never be overwritten
  for (const snap of outbox()) {
    const same = (x) => x.kind === snap.kind && x.id === snap.id;
    const item = outbox().find(same); if (!item) continue;
    const mineNow = (x) => same(x) && x.queued_at === item.queued_at;
    const persist = () => saveOutbox(outbox().map((x) => (mineNow(x) ? item : x)));
    try {
      if (item.kind === 'session') {
        const photos = [];
        for (const ob of item.observations) photos.push(...(await uploadPhotosOf(ob)));
        persist();    // keep uploaded photo URLs if the next step fails
        await api.saveSession({ session: item.session, observations: item.observations, removed: item.removed || [], points: item.points || [], photos });
        if (item.share_with?.length) { try { const res = await api.shareChecklist(item.id, item.share_with); const miss = res.filter((x) => x.result === 'not_found').map((x) => '@' + x.username); if (miss.length) toast(`No HerpWatch user ${miss.join(', ')}: not shared with them`, 6000); } catch {} }
      } else if (item.kind === 'obs') {
        const photos = await uploadPhotosOf(item.observation);
        persist();
        await api.saveObservation({ observation: item.observation, photos });
      } else if (item.kind === 'rescue') await api.saveRescue(item.rescue);
      else if (item.kind === 'del_rescue') await api.deleteRescue(item.id);
      else if (item.kind === 'del_obs') await api.deleteObservation(item.id);
      else if (item.kind === 'del_session') await api.deleteSession(item.id);
      saveOutbox(outbox().filter((x) => !mineNow(x))); changed = true;
      const still = new Set(outbox().flatMap((x) => (x.kind === 'obs' ? [x.observation] : x.kind === 'session' ? x.observations : [])).flatMap((ob) => (ob._photos || []).map((p) => p.id)));
      const done = item.kind === 'session' ? item.observations : item.kind === 'obs' ? [item.observation] : [];
      for (const ob of done) for (const p of ob._photos || []) if (!still.has(p.id)) U.photoStore.del(p.id);
      const lost = done.flatMap((ob) => (ob._photos || []).filter((p) => p.lost));
      if (lost.length) toast(`${lost.length} photo${lost.length > 1 ? 's were' : ' was'} missing on this phone and could not be uploaded`, 6000);
    } catch (e) {
      console.warn('sync failed', e);
      if (HW.isNetError(e)) break;                                   // offline: retried automatically
      item.error = e.message; persist();
      toast('Could not upload a record: ' + e.message, 6000);
      if (e.code === 'db_update_needed') break;
    }
  }
  syncing = false; paintSync();
  if (changed) { await loadMine(); if (['checklists', 'me', 'explore'].includes(S.view)) rerender(); }
  if (changed && outbox().some((x) => !x.error)) setTimeout(syncNow, 800);   // queued while this run was busy
}
const isOnline = () => HW.net.ok && navigator.onLine !== false;
function paintSync() {
  const n = outbox().length, on = isOnline();
  $('syncdot').className = 'dot ' + (!on ? 'off' : n ? 'pending' : '');
  $('synctxt').textContent = S.me?.guest ? `${n} saved · sign in to upload` : syncing ? 'syncing…' : !on ? `offline${n ? ' · ' + n + ' saved' : ''}` : n ? `${n} to sync` : 'synced';
}
addEventListener('online', syncNow); addEventListener('offline', paintSync);
addEventListener('hw-net', (e) => { paintSync(); if (e.detail) syncNow(); });
setInterval(() => { if (outbox().length && document.visibilityState === 'visible') syncNow(); }, 45 * 1000);



// ═════════════════════════ navigation ═════════════════════════
// Home · Explore · + (record) · Life List · Trips; Me opens from the avatar, Top 100 from Home and Me
const VIEWS = { home: renderHome, explore: renderExplore, submit: renderSubmit, life: renderLife, checklists: renderChecklists, top: renderTopPage, about: renderAbout, me: renderMe, species: () => renderSpeciesPage() };
const TITLES = { home: 'Home', submit: 'Record', checklists: 'Trips', explore: 'Explore', life: 'Life List', top: 'Top 100', about: 'About', me: 'Me', species: 'Species' };
const TAB_OF = { species: 'explore', top: 'home', about: 'home', submit: 'plus' };
function show(v) {
  if (v !== 'auth' && !VIEWS[v]) v = 'home';
  if (S.view === 'submit' && v !== 'submit') recLeave();
  if (S.view === 'species' && v !== 'species' && spPage.map) { try { spPage.map.m.remove(); } catch {} spPage.map = null; }
  S.view = v;
  document.querySelectorAll('.view').forEach((x) => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', (b.dataset.v || b.dataset.act) === (TAB_OF[v] || v)));
  document.body.classList.toggle('authing', v === 'auth');
  document.body.classList.toggle('homeview', v === 'home');
  document.body.classList.toggle('sppage', v === 'species');
  paintChrome(v);
  VIEWS[v]?.();
  if (v !== 'auth') history.replaceState(null, '', '#' + v);
  const y0 = v === spPage.back && spPage.y ? spPage.y : 0; if (y0) spPage.y = 0;
  scrollTo(0, y0);
}
const rerender = () => VIEWS[S.view]?.();
$('tabs').onclick = (e) => { const b = e.target.closest('button[data-v],button[data-act]'); if (!b) return; if (b.dataset.act === 'plus') openPlus(); else show(b.dataset.v); };
function paintChrome(v) {
  $('ptitle').textContent = TITLES[v] || '';
  const n = outbox().length; $('nb-pend').textContent = n || '';
}

// ═════════════════════════ packs ═════════════════════════
// A pack is a region's checklist published from the dashboard (country, state, district, island, any area).
// Downloaded packs live on the phone, so checklists work with no signal.
const PACK = () => U.lsGet('hw_pack', HW.C.DEFAULT_REGION || 'IN-AN');
const packList = () => U.lsGet('hw_packs', []);
const packEntries = (code = PACK()) => {
  const e = U.lsGet('hw_pack_' + code, null), b = bundledEntries(code);
  return b.length && (e?.length || 0) < b.length * 0.8 ? b : e;   // older database: still the short starter list
};
const packName = (code = PACK()) => packList().find((p) => p.code === code)?.name || regionName(code) || code;
const downloadedPacks = () => DLS();
async function refreshPackList() {
  if (!isOnline() || !S.me || S.me.guest) return packList();
  try { const l = await api.listPacks(); U.lsSet('hw_packs', l); setTimeout(() => prefetchPacks(l), 1500); return l; } catch { return packList(); }
}
/** make sure the pack's checklist is on the phone (fast); full download (pages, photos) is optional */
async function loadPackEntries(code = PACK()) {
  if (isOnline() && S.me && !S.me.guest) {
    try { const e = await api.packEntries(code); if (e?.length) U.lsSet('hw_pack_' + code, e); } catch {}
  }
  let e = packEntries(code);
  if (!e?.length) {   // fall back to the catalogue + cached checklist
    const ids = new Set(U.lsGet('hw_cl_' + code, []) || []);
    e = S.index.filter((s) => ids.has(s.id)).sort((a, b) => (a.order || '').localeCompare(b.order || '') || (a.family || '').localeCompare(b.family || '') || a.sci.localeCompare(b.sci))
      .map((s, i) => ({ n: i + 1, id: s.id, common: s.common, sci: s.sci, family: s.family, order: s.order, group: s.group, tag: s.endemic ? 'E' : '' }));
  }
  return e || [];
}
/** switch pack: instant from the phone when we have it, otherwise both lists load at the same time; the rest refreshes in the background */
async function usePack(code, exploreOnly) {
  if (!exploreOnly) U.lsSet('hw_pack', code);
  S.region = code; U.lsSet('hw_region', code);
  S.checklist = U.lsGet('hw_cl_' + code, null) || []; S.clStatus = U.lsGet('hw_cls_' + code, {});
  const have = (packEntries(code)?.length || 0) > 0;
  const fresh = Promise.all([loadChecklist(code), loadPackEntries(code)]);
  if (have) { const before = JSON.stringify(packEntries(code)); fresh.then(() => { if (S.region === code && JSON.stringify(packEntries(code)) !== before) rerender(); }); return; }
  await Promise.race([fresh, new Promise((ok) => setTimeout(ok, 8000))]);
}
/** fetch the lists of packs not yet on the phone, quietly, one by one, so choosing one later is instant */
let prefetching = false;
async function prefetchPacks(list) {
  if (prefetching || !isOnline() || !S.me || S.me.guest) return; prefetching = true;
  try {
    for (const p of (list || []).slice(0, 40)) {
      if (!isOnline()) break;
      if (U.lsGet('hw_pack_' + p.code, null)?.length) continue;
      try { const e = await api.packEntries(p.code); if (e?.length) U.lsSet('hw_pack_' + p.code, e); } catch {}
      try { const rows = await api.checklistEntries(p.code); U.lsSet('hw_cl_' + p.code, rows.map((r) => r.species_id)); U.lsSet('hw_cls_' + p.code, Object.fromEntries(rows.map((r) => [r.species_id, r.status]))); } catch {}
    }
  } finally { prefetching = false; }
}
const TAGS = { E: 'Endemic to the Andaman & Nicobar Islands', A: 'Endemic to the Andaman Islands', N: 'Endemic to the Nicobar Islands', I: 'Introduced', M: 'Marine', '?': 'Doubtful record' };
const isEnd = (t) => t === 'E' || t === 'A' || t === 'N';

// ═════════════════════════ SUBMIT (start a checklist) ═════════════════════════
let recTick = null, recMap = null, startOffset = 0;
const TYPE_ICON = { day: 'sun', night: 'moon', road: 'car', transect: 'ruler', habitat: 'trees', opportunistic: 'binoculars', creek_mangrove: 'waves', stream_wetland: 'droplets' };
const WEATHER = ['Clear', 'Partly cloudy', 'Overcast', 'Drizzle', 'Light rain', 'Heavy rain', 'After rain', 'Fog / mist', 'Windy', 'Hot & dry'];
function recLeave() { clearInterval(recTick); if (recMap) { try { recMap.m.remove(); } catch {} recMap = null; } document.body.classList.remove('recording'); }
function renderSubmit() {
  recLeave();
  const s = SES();
  if (s?.stopped) return renderReview();
  if (s) return renderChecklist();
  startPanel($('sub'), false);
}
/** start a checklist (one tap), or log a single observation / a rescue; used on the Record page and in the + sheet */
function startPanel(el, inSheet) {
  startOffset = 0;
  const q = (id) => el.querySelector('#' + id);
  const paint = () => { if (!q('s-time')) return; const t = new Date(Date.now() + startOffset * 60000); q('s-date').textContent = t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); q('s-time').textContent = t.toTimeString().slice(0, 5); };
  el.innerHTML = `
    ${inSheet ? '<h2 style="margin-top:0">Record</h2>' : ''}
    <div class="submit">
      <button class="packchip" id="s-pack">${I('layers')}<span class="grow"><small>Pack</small><b>${esc(packName())}</b></span>${I('chevron-right')}</button>
      <div class="sblock"><span class="lab">Date</span><b class="big" id="s-date"></b></div>
      <div class="sblock"><span class="lab">Start time</span><b class="big" id="s-time"></b>
        <div class="pm"><button class="round" id="s-minus" aria-label="5 minutes earlier">−</button><button class="round plain" id="s-plus" aria-label="5 minutes later">+</button></div></div>
      <button class="btn primary bigstart" id="s-go">Start checklist</button>
      <label class="trackopt"><span class="grow"><b>Record my route</b><br><span class="small muted">Gives the distance walked or driven (kills per km). Turn off if you'd rather not share your path.</span></span><input type="checkbox" id="s-track" class="switch" ${trackDefault() ? 'checked' : ''}></label>
    </div>
    <div class="setlist scroll" style="margin-top:12px">
      <button class="setrow" id="s-road"><span class="rowic rk">${I('car')}</span><span class="grow"><b>Start a road survey</b><br><span class="small muted">Count live and road-killed animals along a road; the route gives kills per km</span></span>${I('chevron-right')}</button>
      <button class="setrow" id="s-rk"><span class="rowic rk">${I('car')}</span><span class="grow"><b>Log a road-kill</b><br><span class="small muted">One dead animal on a road, with its own GPS point</span></span>${I('chevron-right')}</button>
      <button class="setrow" id="s-single"><span class="rowic">${I('camera')}</span><span class="grow"><b>Log a single observation</b><br><span class="small muted">Today, or something you saw before, even with a rough date</span></span>${I('chevron-right')}</button>
      <button class="setrow" id="s-rescue"><span class="rowic">${I('route')}</span><span class="grow"><b>Log a snake rescue</b><br><span class="small muted">For rescuers: where it was found and released</span></span>${I('chevron-right')}</button>
    </div>`;
  paint(); clearInterval(recTick); recTick = setInterval(paint, 15000);
  q('s-minus').onclick = () => { startOffset -= 5; paint(); };
  q('s-plus').onclick = () => { if (startOffset < 0) startOffset += 5; paint(); };
  q('s-pack').onclick = () => openPackPicker(() => (inSheet ? openPlus() : renderSubmit()));
  q('s-track').onchange = (e) => U.lsSet('hw_track_' + ownerId(), e.target.checked);
  q('s-go').onclick = () => { if (inSheet) closeSheet(); U.lsGet('hw_ethics_ok', false) ? startSession() : ethicsNote(startSession); };
  q('s-rescue').onclick = () => openRescue();
  q('s-single').onclick = () => openObservation({ standalone: true });
  q('s-rk').onclick = () => openObservation({ standalone: true, roadkill: true });
  q('s-road').onclick = () => { U.lsSet('hw_last_type', 'road'); if (!q('s-track').checked) { q('s-track').checked = true; } if (inSheet) closeSheet(); const go = () => { startSession(true); }; U.lsGet('hw_ethics_ok', false) ? go() : ethicsNote(go); };
  Geo.start();   // warm up GPS so the first entries have a good fix
}
async function startSession(road = false) {
  if (SES()) return renderSubmit();
  const other = rawSES();
  if (other && !isMine(other)) {   // a different account's checklist on this phone: keep it for them
    other.stopped = true; other.ended_at = other.ended_at || new Date().toISOString();
    U.durSet('hw_outbox', [...rawOutbox(), { kind: 'session', id: other.id, owner: other.owner, queued_at: new Date().toISOString(), ...sessionPayload(other, 'completed') }]);
    U.durSet('hw_session', null);
  }
  const f0 = Geo.last && Date.now() - Geo.last.t < 30000 ? Geo.last : null;
  const s = {
    id: U.uid(), owner: ownerId(), pack: PACK(), survey_type: U.lsGet('hw_last_type', 'opportunistic'), title: '', observers: 1, weather: '',
    status: 'active', started_at: new Date(Date.now() + startOffset * 60000).toISOString(), paused_ms: 0, paused_at: null, track_on: road || trackDefault(),
    lat: f0 ? +f0.lat.toFixed(6) : null, lng: f0 ? +f0.lng.toFixed(6) : null, start_accuracy_m: f0 ? Math.round(f0.acc) : null, start_elevation_m: elev(f0), location_name: '', ...(await placeOf(f0)),
    track: [], points: [], observations: [], removed: [],
  };
  saveSES(s);
  if (road) { REC.mode = 'live'; setTimeout(() => toast('Road survey: tap the number for live animals; switch to Road-killed at the top for dead ones', 6000), 300); }
  S.view === 'submit' ? renderSubmit() : show('submit');
  if (isOnline() && S.me && !S.me.guest) api.markTripActive(sessionPayload(s, 'active').session).catch(() => {});   // friends who follow each other see "on a trip"
  loadPackEntries(s.pack).then(() => { if (S.view === 'submit' && SES()?.id === s.id) paintRows(); });
  const f = await Geo.best(15, 10000);
  const x = SES(); if (!f || !x || x.id !== s.id) return;
  if (x.start_accuracy_m == null || f.acc < x.start_accuracy_m) { Object.assign(x, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), start_accuracy_m: Math.round(f.acc), start_elevation_m: elev(f) }, await placeOf(f)); saveSES(x); }
  if (isOnline() && S.me && !S.me.guest && !SES()?.stopped) api.markTripActive(sessionPayload(SES(), 'active').session).catch(() => {});   // now with the island / district
  U.placeName(f.lat, f.lng).then((n) => { const y = SES(); if (n && y && y.id === s.id && !y.location_name) { y.location_name = n; saveSES(y); if ($('r-locname')) $('r-locname').textContent = n; } });
}

// ═════════════════════════ the checklist (recording) ═════════════════════════
// One entry per species, like a printed checklist: − count + · X (present, not counted) · H (heard) · ✎ details
const REC = { q: '', flt: 'all', cat: '', mode: 'live' };   // mode: live animals or the road-killed section
function elapsed(s) {
  const end = s.status === 'paused' ? new Date(s.paused_at) : new Date();
  return end - new Date(s.started_at) - (s.paused_ms || 0);
}
function onSessionFix(f) {
  const s = SES(); if (!s) return;
  // records keep improving their point for 20 s after the tap, while you stand there
  if (f && (f.spd ?? 0) <= 1.5) {
    let better = false;
    for (const o of s.observations) {
      if (!(o._ref > f.t) || o.accuracy_m == null || f.acc >= o.accuracy_m) continue;
      if (o.lat != null && U.haversineKm([o.lat, o.lng], [f.lat, f.lng]) * 1000 > Math.max(40, o.accuracy_m)) continue;
      Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) ?? o.elevation_m }); better = true;
    }
    if (better) saveSES(s, false);
  }
  if (f && s.track_on !== false && s.status === 'active' && !s.stopped && f.acc <= 60) {
    const p = [+f.lat.toFixed(6), +f.lng.toFixed(6)], prev = s.track[s.track.length - 1];
    const d = prev ? U.haversineKm(prev, p) * 1000 : 1e9;
    const lastT = s.points.length ? new Date(s.points[s.points.length - 1].t).getTime() : 0;
    const kmh = prev ? (d / 1000) / Math.max(1 / 3600, (f.t - lastT) / 3600000) : 0;
    // a step must beat the fix's own error (no distance from GPS jitter while standing still);
    // a long gap (screen off, a drive) is accepted when the speed is plausible, or after 3 consistent fixes
    const far = prev && d > 3000;
    if (far) s._far = kmh <= 130 ? 3 : (s._far || 0) + 1;
    if (!prev || (d >= Math.max(8, f.acc * 0.75) && (!far || s._far >= 3))) {
      s._far = 0;
      s.track.push(p);
      s.points.push({ t: new Date(f.t).toISOString(), lat: p[0], lng: p[1], accuracy_m: Math.round(f.acc), elevation_m: elev(f) });
      saveSES(s, s.points.length % 10 === 0);
    }
  }
  paintLive(s, f);
}
const trackDefault = () => U.lsGet('hw_track_' + ownerId(), true) !== false;   // record the route by default; each person can turn it off
const keyOf = (o) => o.species_id || 'x:' + o.species_text;
const entryOf = (s, key) => s.observations.find((o) => keyOf(o) === key && o.mortality !== 'roadkill');
const rkOf = (s, key) => s.observations.filter((o) => keyOf(o) === key && o.mortality === 'roadkill');
function renderChecklist() {
  const s = SES(); if (!s) return renderSubmit();
  Geo.start(onSessionFix);
  document.body.classList.add('recording');
  const el = $('sub');
  const rkN = s.observations.filter((o) => o.mortality === 'roadkill').length;
  el.innerHTML = `
    <div class="rectop">
      <div class="rt1">
        <b class="mono" id="r-timer">${mmss(elapsed(s))}</b><b class="mono" id="r-km">${s.track_on === false ? 'Route off' : dist(U.trackKm(s.track))}</b><button class="acc" id="r-gps" aria-label="GPS accuracy">GPS…</button>
        <button class="ses-loc" id="r-loc">${I('map-pin')}<span id="r-locname">${esc(s.location_name || regionName(s.island_code || s.district_code || s.state_code) || 'Locating…')}</span></button>
        <button class="btn primary rt-stop" id="r-stop">Stop</button>
      </div>
      <div class="rt2">
        <div class="seg2" id="r-mode" role="tablist"><button data-m="live" class="${REC.mode === 'live' ? 'on' : ''}">Seen <span id="r-sum">0</span></button><button data-m="rk" class="${REC.mode === 'rk' ? 'on rk' : ''}">${I('car')} Road-killed <span id="r-rksum">${rkN}</span></button></div>
        <span class="grow"></span>
        <button class="ses-ic ${s.track_on === false ? 'off' : 'on'}" id="r-track" aria-label="Record my route" aria-pressed="${s.track_on !== false}" title="Record my route">${I('route')}</button>
        <button class="ses-ic" id="r-mapbtn" aria-label="Map">${I('map')}</button>
        <button class="ses-ic" id="r-notes" aria-label="Checklist comments">${I('message-square')}${s.notes ? '<i class="dotmark"></i>' : ''}</button>
        <button class="ses-ic" id="r-pause" aria-label="${s.status === 'active' ? 'Pause' : 'Resume'}">${I(s.status === 'active' ? 'pause' : 'play')}</button>
        <button class="ses-ic ${document.documentElement.classList.contains('nightred') ? 'on' : ''}" id="r-night" aria-label="Red night mode" title="Red night mode: keeps your night vision">${I('moon')}</button>
      </div>
      <div class="cats mini" id="r-cats"></div>
      <div class="row2"><input type="search" id="r-q" placeholder="Find a species" aria-label="Find a species" value="${esc(REC.q)}" autocomplete="off">
        <button class="chip" id="r-mine" aria-pressed="${REC.flt === 'on'}">Only mine</button></div>
      <button class="addq hidden" id="r-addq"></button>
      <p class="rk-note ${REC.mode === 'rk' ? '' : 'hidden'}" id="r-rknote">Tap the number once for each dead animal. Each gets its own GPS point.</p>
    </div>
    <div id="recmap" class="hidden"></div>
    <div id="rows" class="${REC.mode === 'rk' ? 'rkmode' : ''}"><div class="empty">Loading the checklist…</div></div>
    <p class="tiny muted rechint">Tap the number to add one. Tap a name to change the count, mark it heard, add photos or remove it.</p>`;
  $('r-mode').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b || b.dataset.m === REC.mode) return; REC.mode = b.dataset.m; renderChecklist(); };
  $('r-q').oninput = (e) => { REC.q = e.target.value; applyFilter(); };
  $('r-mine').onclick = () => { REC.flt = REC.flt === 'on' ? 'all' : 'on'; $('r-mine').setAttribute('aria-pressed', REC.flt === 'on'); applyFilter(); };
  $('r-addq').onclick = () => {   // a name that is not on the pack: add it as typed (a reviewer can identify it later)
    const nm = REC.q.trim(); if (!nm) return;
    const hit = S.index.find((x) => x.sci.toLowerCase() === nm.toLowerCase() || x.common.toLowerCase() === nm.toLowerCase());
    if (hit) setCount(hit.id, 1); else { const x = SES(); x.observations.push(newEntry(x, { species_text: nm, count: 1 })); saveSES(x); }
    REC.q = ''; $('r-q').value = ''; paintRows(); toast(`${hit ? hit.common : nm} added`);
  };
  $('r-mapbtn').onclick = () => {
    const m = $('recmap'); m.classList.toggle('hidden');
    if (!m.classList.contains('hidden') && !recMap) { const x = SES(); recMap = drawMap('recmap', x.track, x.observations.filter((o) => o.lat != null).map((o) => ({ lat: o.lat, lng: o.lng, label: spName(o) })), { me: Geo.last }); }
  };
  $('r-loc').onclick = chooseLocation;
  $('r-notes').onclick = () => {
    openSheet(`<h3>Checklist comments</h3><textarea id="rn-t" rows="5" style="margin-top:10px" placeholder="Weather, route, habitat, people…">${esc(SES().notes || '')}</textarea><button class="btn primary btn-block" id="rn-s" style="margin-top:10px">Save</button>`);
    $('rn-s').onclick = () => { const x = SES(); x.notes = $('rn-t').value.trim(); saveSES(x); closeSheet(); renderChecklist(); };
  };
  $('r-pause').onclick = () => {
    const x = SES();
    if (x.status === 'active') { x.status = 'paused'; x.paused_at = new Date().toISOString(); toast('Paused: time and track stop until you resume'); }
    else { x.paused_ms = (x.paused_ms || 0) + (Date.now() - new Date(x.paused_at)); x.status = 'active'; x.paused_at = null; }
    saveSES(x); renderChecklist();
  };
  $('r-stop').onclick = askStop;
  $('r-gps').onclick = () => openSheet(`<h3>GPS accuracy</h3>
    <p style="margin:8px 0">The number is how far off your phone thinks it could be. HerpWatch always asks for the most precise position, keeps the best reading of the last 20 seconds, and each record keeps improving its point for 20 seconds after you tap.</p>
    <p class="lab2">What to expect from a phone</p><ul class="small" style="margin:4px 0 10px;padding-left:18px"><li>Open sky: about ±3–5 m</li><li>Forest, valleys, near buildings: ±10–30 m</li><li>±1–2 m needs a survey-grade (RTK) receiver; phones can't do that alone</li></ul>
    <p class="lab2">For the best fix</p><ul class="small" style="margin:4px 0 0;padding-left:18px"><li>Allow <b>precise</b> location for this app (Android: Location › Google Location Accuracy on; iPhone: Precise Location on)</li><li>Stand still in the open for 10–20 seconds before tapping</li><li>Keep the screen on during a checklist; turn off battery saver</li></ul>`);
  $('r-track').onclick = () => {
    const x = SES(); x.track_on = x.track_on === false; saveSES(x);
    $('r-track').className = 'ses-ic ' + (x.track_on ? 'on' : 'off'); $('r-track').setAttribute('aria-pressed', x.track_on); paintLive(x, Geo.last);
    toast(x.track_on ? 'Recording your route again' : 'Route recording off. Only the checklist location is kept; you can type the distance at the end.', 4500);
  };
  $('r-night').onclick = () => { const on = !document.documentElement.classList.contains('nightred'); document.documentElement.classList.toggle('nightred', on); U.lsSet('hw_night', on); $('r-night').classList.toggle('on', on); toast(on ? 'Red night mode on' : 'Red night mode off'); };
  paintRows();
  paintLive(s, Geo.last);
  recTick = setInterval(() => { const x = SES(); if (x && $('r-timer')) $('r-timer').textContent = mmss(elapsed(x)); }, 1000);
}
/** the rows: the pack's checklist grouped by family, then extra species added on this checklist */
function paintRows() {
  const s = SES(), box = $('rows'); if (!s || !box) return;
  const entries = packEntries(s.pack) || [];
  let h = '', fam = null;
  for (const e of entries) {
    if (e.family !== fam) { fam = e.family; h += `<div class="fam" data-fam="1"><span>${esc(e.family || 'Other')}</span><small>${esc(e.order || '')}</small></div>`; }
    h += rowHtml(e.id, e.n, e.common, e.sci, e.tag);
  }
  const extra = s.observations.filter((o) => !o.species_id || !entries.some((e) => e.id === o.species_id));
  if (extra.length) {
    h += `<div class="fam" data-fam="1"><span>Additional species</span><small>added on this checklist</small></div>`;
    for (const o of extra) { const sp = o.species_id && byId(o.species_id); h += rowHtml(o.species_id || 'x:' + o.species_text, '', sp ? sp.common : o.species_text, sp ? sp.sci : '', ''); }
  }
  paintRecCats(entries);
  box.innerHTML = h || `<div class="empty">This pack has no species yet. Open <b>Me → Packs</b> to download one, or add species below.</div>`;
  for (const r of box.querySelectorAll('.sr')) paintRow(r);
  applyFilter(); paintSum();
  box.onclick = onRowClick;
}
function rowHtml(key, n, common, sci, tag) {
  const sp = byId(key);
  return `<div class="sr ${isEnd(tag) ? 'end' : ''}" data-key="${esc(key)}" data-cat="${sp ? catOf(sp) : ''}" data-end="${isEnd(tag) ? 1 : 0}" data-text="${esc(`${common} ${sci} ${sp?.family || ''}`.toLowerCase())}">
    <button class="sr-tap" aria-label="${esc(common)}: details and count"><b>${esc(common)}</b>${tag ? `<span class="tag" title="${esc(TAGS[tag] || '')}">${esc(tag)}</span>` : ''}${sp?.venom === 'venomous' ? `<span class="vtag" title="Venomous: do not handle">${I('triangle-alert')}</span>` : ''}<i>${esc(sci)}</i></button>
    <button class="sr-cnt" aria-label="Add one">+</button></div>`;
}
/** category filter above the checklist (only the categories this pack has) */
function paintRecCats(entries) {
  const box = $('r-cats'); if (!box) return;
  const n = {}; for (const e of entries) { const c = catOf(e); n[c] = (n[c] || 0) + 1; }
  if (REC.cat && !n[REC.cat]) REC.cat = '';
  box.innerHTML = [['', 'All', entries.length], ...Object.entries(CATS).filter(([k]) => n[k]).map(([k, l]) => [k, l, n[k]])]
    .map(([k, l, c]) => `<button class="cat ${REC.cat === k ? 'on' : ''}" data-cat="${k}" aria-pressed="${REC.cat === k}"><span class="ci">${k ? catIcon(k) : `<b class="allnum">${c}</b>`}</span><span class="cl">${l}</span></button>`).join('');
  box.onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; REC.cat = b.dataset.cat; box.querySelectorAll('.cat').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); applyFilter(); };
}
function paintRow(r) {
  const s = SES(); if (!s) return;
  const c = r.querySelector('.sr-cnt');
  if (REC.mode === 'rk') {
    const n = rkOf(s, r.dataset.key).length;
    r.classList.toggle('on', n > 0); r.classList.remove('heard');
    c.textContent = n ? String(n) : '+'; c.classList.toggle('has', n > 0);
    return;
  }
  const o = entryOf(s, r.dataset.key);
  r.classList.toggle('on', !!o); r.classList.toggle('heard', !!o && o.evidence === 'call');
  c.textContent = !o ? '+' : o._x ? 'X' : String(o.count);
  c.classList.toggle('has', !!o);
}
function paintSum() {
  const s = SES(); if (!s || !$('r-sum')) return;
  $('r-sum').textContent = new Set(s.observations.filter((o) => o.mortality !== 'roadkill').map(keyOf)).size;
  $('r-rksum').textContent = s.observations.filter((o) => o.mortality === 'roadkill').length;
}
function applyFilter() {
  const box = $('rows'); if (!box) return;
  const s = SES(), q = REC.q.trim().toLowerCase();
  const mine = (key) => (REC.mode === 'rk' ? rkOf(s, key).length > 0 : !!entryOf(s, key));
  let last = null, any = false;
  for (const r of box.children) {
    if (r.dataset.fam) { if (last) last.hidden = !any; last = r; any = false; continue; }
    if (!r.classList.contains('sr')) continue;
    const ok = (!q || r.dataset.text.includes(q)) && (!REC.cat || r.dataset.cat === REC.cat || (!r.dataset.cat && !!q)) && (REC.flt === 'all' || (REC.flt === 'on' && mine(r.dataset.key)) || (REC.flt === 'end' && r.dataset.end === '1'));
    r.hidden = !ok; if (ok) any = true;
  }
  if (last) last.hidden = !any;
  const shown = [...box.children].some((r) => r.classList.contains('sr') && !r.hidden);
  const qa = $('r-addq'); if (qa) { qa.classList.toggle('hidden', !q || (shown && q.length < 3)); qa.innerHTML = `${I('plus')} Add “${esc(REC.q.trim())}”${shown ? '' : ' (not on this pack)'}`; }
}
function newEntry(x, patch) {
  const f = Geo.here();
  const o = { id: U.uid(), _ref: Date.now() + 20000, trip_id: x.id, species_id: null, species_text: '', count: 1, observed_at: new Date().toISOString(),
    lat: f ? +f.lat.toFixed(6) : x.lat, lng: f ? +f.lng.toFixed(6) : x.lng, accuracy_m: f ? Math.round(f.acc) : x.start_accuracy_m, elevation_m: f ? elev(f) : x.start_elevation_m,
    location_name: x.location_name || '', state_code: x.state_code, district_code: x.district_code, island_code: x.island_code, region_code: x.region_code || x.state_code || null,
    id_confidence: 'certain', evidence: 'direct', mortality: '', origin: 'wild', sex: '', life_stage: '', habitat: '', microhabitat: '', behaviour: '', activity: '', weather: x.weather || '',
    temperature_c: null, notes: '', privacy: U.lsGet('hw_privacy', 'public'), photos: [], _photos: [], ...patch };
  if (o.species_id && byId(o.species_id)?.sensitive && o.privacy === 'public') o.privacy = 'restricted';
  return o;
}
/** set a species' count on the checklist ('X' = present, not counted; 0 = remove) */
function setCount(key, v) {
  const x = SES(); if (!x) return;
  let o = entryOf(x, key);
  if (v === 0) { if (o) x.observations = x.observations.filter((y) => y !== o); }
  else if (!o) { o = newEntry(x, key.startsWith('x:') ? { species_text: key.slice(2) } : { species_id: key }); x.observations.push(o); }
  if (o && v !== 0) { if (v === 'X') { o._x = true; o.count = 0; } else { o._x = false; o.count = v; } }
  saveSES(x, false); clearTimeout(setCount._t); setCount._t = setTimeout(() => { const y = SES(); if (y) saveSES(y); }, 1200);
  if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
}
/** one road-killed animal = one record with its own GPS point (for kills-per-km reports and hotspots) */
function addCarcass(key) {
  const x = SES(); if (!x) return;
  const o = newEntry(x, key.startsWith('x:') ? { species_text: key.slice(2) } : { species_id: key });
  Object.assign(o, { mortality: 'roadkill', behaviour: 'dead', microhabitat: 'road', count: 1 });
  x.observations.push(o); saveSES(x);
  if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
  return o;
}
function onRowClick(e) {
  const r = e.target.closest('.sr'); if (!r) return;
  const key = r.dataset.key;
  if (REC.mode === 'rk') { if (e.target.closest('.sr-cnt')) { addCarcass(key); bump(r); } else editRoadkill(key, r); return; }
  const o = entryOf(SES(), key);
  if (e.target.closest('.sr-cnt')) { setCount(key, o ? (o._x ? 1 : +o.count + 1) : 1); bump(r); return; }   // the number: +1
  editCount(key, r);                                                                                        // the name: the dialog
}
/** the road-killed animals of one species on this checklist */
function editRoadkill(key, r) {
  const sp = byId(key.startsWith('x:') ? null : key), name = sp ? sp.common : key.slice(2);
  const draw = () => {
    const list = rkOf(SES(), key);
    $('rk-list').innerHTML = list.length ? list.map((o, i) => `<div class="rkrow"><span class="grow"><b>${i + 1}.</b> ${new Date(o.observed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}<span class="tiny muted">${o.lat != null ? ` · ${(+o.lat).toFixed(5)}, ${(+o.lng).toFixed(5)}${o.accuracy_m != null ? ` ±${o.accuracy_m} m` : ''}` : ' · no GPS'}</span></span>
        <button class="ses-ic" data-ed="${esc(o.id)}" aria-label="Photos and notes">${I('camera')}</button><button class="ses-ic" data-rm="${esc(o.id)}" aria-label="Remove">${I('trash-2')}</button></div>`).join('')
      : '<p class="small muted">None recorded yet.</p>';
  };
  openSheet(`<h3>${esc(name)}</h3>${sp ? `<p class="small muted"><i>${esc(sp.sci)}</i></p>` : ''}
    <p class="lab2">Road-killed on this checklist</p><div id="rk-list"></div>
    <button class="btn btn-block" id="rk-add" style="margin-top:12px">${I('plus')} Add one here</button>
    <button class="btn primary btn-block" id="rk-ok" style="margin-top:8px">Done</button>`, () => { paintRow(r); paintSum(); });
  draw();
  $('rk-add').onclick = () => { addCarcass(key); draw(); };
  $('rk-ok').onclick = closeSheet;
  $('rk-list').onclick = (e) => {
    const rm = e.target.closest('[data-rm]'), ed = e.target.closest('[data-ed]'), x = SES();
    if (rm) { x.observations = x.observations.filter((o) => o.id !== rm.dataset.rm); saveSES(x); draw(); }
    if (ed) { const y = x.observations.find((o) => o.id === ed.dataset.ed); closeSheet(); if (y) openObservation({ session: true, edit: y }); }
  };
}
const QUICK_MH = ['Leaf litter', 'Tree trunk', 'Under rock', 'Under log', 'Stream', 'Building', 'Road'];
/** record a frog call (up to 30 s) with the phone's microphone and attach it to the entry */
async function recordCall(key) {
  const msg = $('ne-recmsg'), btn = $('ne-rec');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('This phone cannot record audio here');
  if (recordCall.rec) { recordCall.rec.stop(); return; }
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast('Allow the microphone to record calls'); }
  const chunks = [], rec = new MediaRecorder(stream); recordCall.rec = rec;
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop()); recordCall.rec = null; clearTimeout(recordCall.t);
    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), id = U.uid();
    await U.photoStore.put(id, blob);
    const x = SES(), y = entryOf(x, key);
    if (y) { y._photos = [...(y._photos || []).filter((p) => p.feature !== 'call'), { id, feature: 'call', mime: blob.type, taken_at: new Date().toISOString(), size_bytes: blob.size, lat: y.lat, lng: y.lng }]; saveSES(x); }
    if (btn) btn.innerHTML = `${I('play')} Record again`; if (msg) msg.textContent = `Call attached (${Math.round(blob.size / 1024)} KB). It uploads with the checklist.`;
  };
  rec.start(); if (btn) btn.innerHTML = `${I('square')} Stop recording`; if (msg) msg.textContent = 'Recording… (up to 30 seconds)';
  recordCall.t = setTimeout(() => rec.state === 'recording' && rec.stop(), 30000);
}
function bump(r) { paintRow(r); paintSum(); r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); if (REC.flt === 'on') applyFilter(); }
/** change the number of one species: − / + / type it, present-not-counted, heard only, photos & notes, remove */
function editCount(key, r) {
  const s = SES(), cur0 = entryOf(s, key), isNew = !cur0;
  const o = cur0 || { count: 1, _x: false, evidence: 'direct', microhabitat: '', _photos: [], species_id: key.startsWith('x:') ? null : key, species_text: key.startsWith('x:') ? key.slice(2) : '' };
  const sp = byId(o.species_id);
  openSheet(`<h3>${esc(sp ? sp.common : o.species_text)}</h3>${sp ? `<p class="small muted"><i>${esc(sp.sci)}</i></p>` : ''}
    <div class="numedit"><button id="ne-m" aria-label="One less">−</button><input id="ne-v" inputmode="numeric" value="${o._x ? '' : o.count}" placeholder="X" aria-label="Number"><button id="ne-p" aria-label="One more">+</button></div>
    <div class="chips" style="justify-content:center;margin-top:12px"><button class="chip" id="ne-x" aria-pressed="${!!o._x}">Present, not counted</button><button class="chip" id="ne-h" aria-pressed="${o.evidence === 'call'}">Heard only</button></div>
    <p class="lab2">Where was it?</p>
    <div class="chips" id="ne-mh">${QUICK_MH.map((m) => `<button class="chip small" data-mh="${esc(m.toLowerCase())}" aria-pressed="${(o.microhabitat || '') === m.toLowerCase()}">${esc(m)}</button>`).join('')}</div>
    ${['frog', 'toad'].includes(sp?.group) ? `<button class="btn btn-block" id="ne-rec" style="margin-top:12px">${I('play')} Record its call</button><p class="tiny muted" id="ne-recmsg">${(o._photos || []).some((p) => p.feature === 'call') ? 'A call is attached.' : ''}</p>` : ''}
    <div class="row2" style="margin-top:16px"><button class="btn grow" id="ne-d">${I('camera')} Photos & notes</button>${isNew ? '' : `<button class="btn danger" id="ne-rm">${I('trash-2')} Remove</button>`}</div>
    <button class="btn primary btn-block" id="ne-ok" style="margin-top:12px">${isNew ? 'Add to checklist' : 'Done'}</button>`, () => { paintRow(r); paintSum(); });
  const v = $('ne-v');
  const set = (n) => { v.value = n; o._x = false; $('ne-x').setAttribute('aria-pressed', false); };
  $('ne-m').onclick = () => set(Math.max(1, (parseInt(v.value, 10) || 1) - 1));
  $('ne-p').onclick = () => set((parseInt(v.value, 10) || 0) + 1);
  $('ne-x').onclick = () => { const on = $('ne-x').getAttribute('aria-pressed') !== 'true'; $('ne-x').setAttribute('aria-pressed', on); if (on) v.value = ''; };
  $('ne-h').onclick = () => { const on = $('ne-h').getAttribute('aria-pressed') !== 'true'; $('ne-h').setAttribute('aria-pressed', on); };
  $('ne-mh').onclick = (e) => { const b = e.target.closest('[data-mh]'); if (!b) return; const on = b.getAttribute('aria-pressed') !== 'true'; $('ne-mh').querySelectorAll('[data-mh]').forEach((c) => c.setAttribute('aria-pressed', c === b && on)); };
  $('ne-rec') && ($('ne-rec').onclick = () => recordCall(key));
  const save = () => {
    const x = $('ne-x').getAttribute('aria-pressed') === 'true' || v.value.trim().toUpperCase() === 'X';
    const n = parseInt(v.value, 10);
    setCount(key, x ? 'X' : n > 0 ? n : 0);
    const cur = SES(), y = entryOf(cur, key);
    if (y) {
      y.evidence = $('ne-h').getAttribute('aria-pressed') === 'true' ? 'call' : y.evidence === 'call' ? 'direct' : y.evidence;
      const mh = $('ne-mh').querySelector('[aria-pressed=true]'); y.microhabitat = mh ? mh.dataset.mh : (QUICK_MH.map((m) => m.toLowerCase()).includes(y.microhabitat) ? '' : y.microhabitat);
      saveSES(cur);
    }
  };
  $('ne-ok').onclick = () => { save(); closeSheet(); };
  $('ne-rm') && ($('ne-rm').onclick = () => { setCount(key, 0); closeSheet(); });
  $('ne-d').onclick = () => { save(); closeSheet(); const y = entryOf(SES(), key); if (y) openObservation({ session: true, edit: y }); };
  if (!isNew) { v.focus(); v.select(); }
}
function paintLive(s, f) {
  if (S.view !== 'submit' || !$('r-km')) return;
  $('r-km').textContent = s.track_on === false ? 'Route off' : dist(U.trackKm(s.track));
  const h = f ? Geo.here() || f : null, a = h ? Math.round(h.acc) : null;
  $('r-gps').className = 'acc ' + (a == null ? 'poor' : a <= 10 ? 'good' : a <= 30 ? 'ok' : 'poor');
  $('r-gps').textContent = a == null ? (Geo.err ? 'No GPS' : 'GPS…') : `±${a} m`;
  if (recMap?.m && f) { recMap.line.setLatLngs(s.track); recMap.me ? recMap.me.setLatLng([f.lat, f.lng]) : (recMap.me = L.circleMarker([f.lat, f.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#0b77d4', fillOpacity: 1 }).addTo(recMap.m)); }
  if (f && s.lat == null) { const x = SES(); if (x && x.lat == null) { Object.assign(x, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), start_accuracy_m: Math.round(f.acc), start_elevation_m: elev(f) }); placeOf(f).then((r) => { Object.assign(x, r); saveSES(x); if (isOnline() && S.me && !S.me.guest && !x.stopped) api.markTripActive(sessionPayload(x, 'active').session).catch(() => {}); }); } }   // friends see the island
}

// ── Stop → are you done? → submission page → Submit ──
function askStop() {
  openSheet(`<h2 style="font-size:22px">Are you done herping?</h2>
    <p class="muted" style="margin:8px 0 18px">If you finish now, HerpWatch stops recording your track. Everything else stays editable before you submit.</p>
    <div class="grid2"><button class="btn big" id="st-keep">Keep herping</button><button class="btn primary big" id="st-stop">Stop track</button></div>`);
  $('st-keep').onclick = closeSheet;
  $('st-stop').onclick = () => {
    const x = SES();
    if (x.status === 'paused') { x.paused_ms = (x.paused_ms || 0) + (Date.now() - new Date(x.paused_at)); x.paused_at = null; }
    x.status = 'active'; x.ended_at = new Date().toISOString(); x.stopped = true;
    x.manual_min = Math.round(elapsed({ ...x, status: 'paused', paused_at: x.ended_at }) / 60000); x.manual_km = x.track_on === false ? null : +U.trackKm(x.track).toFixed(2);
    saveSES(x); Geo.stop(onSessionFix); closeSheet(); renderSubmit();
  };
}
function renderReview() {
  const s = SES(), el = $('sub');
  document.body.classList.add('recording');
  const entries = packEntries(s.pack) || [], num = Object.fromEntries(entries.map((e) => [e.id, e]));
  const list = s.observations.slice().sort((a, b) => (num[a.species_id]?.n ?? 1e6) - (num[b.species_id]?.n ?? 1e6));
  const where = s.location_name || [regionName(s.island_code), regionName(s.district_code), regionName(s.state_code)].filter(Boolean).join(', ');
  const st = new Date(s.started_at);
  el.innerHTML = `<div class="rv">
    <div class="row" style="justify-content:space-between"><button class="ses-ic" id="rv-x" aria-label="Delete checklist">${I('x')}</button><button class="ses-ic" id="rv-title" aria-label="Name">${I('pencil')}</button></div>
    <h1 class="rv-date">${st.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} <span>${fmtTime(st)}</span></h1>
    ${s.title ? `<p class="muted">${esc(s.title)}</p>` : ''}
    <button class="rv-loc ${s.lat == null ? 'warn' : ''}" id="rv-loc">${s.lat == null ? `<span class="grow">Choose location</span>${I('triangle-alert')}` : `${I('map-pin')}<span class="grow">${esc(where || `${(+s.lat).toFixed(4)}, ${(+s.lng).toFixed(4)}`)}</span>${I('chevron-right')}`}</button>
    <div class="rv-card">
      <label class="rv-lab">Protocol</label>
      <div class="typechips" id="rv-type">${Object.entries(SURVEY_TYPES).map(([k, l]) => `<button type="button" data-t="${k}" class="${k === s.survey_type ? 'on' : ''}">${I(TYPE_ICON[k])}${esc(l.replace(' observation', '').replace(' survey', ''))}</button>`).join('')}</div>
      <div class="rv-eff">
        <div><label>Observers</label><div class="rv-box"><b id="rv-obs">${s.observers || 1}</b><button id="rv-obsp" aria-label="More observers">${I('plus')}</button></div></div>
        <div><label for="rv-min">Minutes</label><div class="rv-box"><input id="rv-min" type="number" min="0" inputmode="numeric" value="${s.manual_min ?? ''}">${I('timer')}</div></div>
        <div><label for="rv-km">${miles() ? 'Miles' : 'Km'}</label><div class="rv-box"><input id="rv-km" type="number" min="0" step="0.01" inputmode="decimal" ${s.track_on === false ? 'placeholder="Route off: type it"' : ''} value="${s.manual_km == null ? '' : miles() ? (s.manual_km * 0.621371).toFixed(2) : s.manual_km}">${I('route')}</div></div>
      </div>
    </div>
    <div class="fld" style="margin-top:14px"><label for="rv-wx">Weather</label><select id="rv-wx"><option value="">—</option>${WEATHER.map((w) => `<option ${w === s.weather ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
    <button class="rv-comment" id="rv-cm">${I('message-square')} ${s.notes ? esc(s.notes.slice(0, 80)) + (s.notes.length > 80 ? '…' : '') : 'Add comments'}</button>
    <button class="rv-comment rv-share" id="rv-sh">${I('user-plus')} ${(s.share_with || []).length ? `Shared with ${(s.share_with || []).map((u) => '@' + esc(u)).join(', ')}` : 'Share with the people who were there'}</button>
    <div class="row" style="justify-content:space-between;margin-top:18px"><h2 style="margin:0">${list.length} species</h2><button class="btn" id="rv-edit">Edit</button></div>
    <div class="scroll" style="margin-top:8px">${list.map((o) => { const e = num[o.species_id]; const sp = byId(o.species_id); return `<div class="sp rvsp ${isEnd(e?.tag) ? 'end' : ''}" data-i="${s.observations.indexOf(o)}"><span class="nm"><b>${esc(sp ? sp.common : o.species_text)}</b>${e?.tag ? `<span class="tag">${e.tag}</span>` : ''}<i>${esc(sp?.sci || '')}</i></span>${o.mortality === 'roadkill' ? `<span class="rvpm"><span class="rkdead">Road-killed</span><b class="cntv">1</b></span>` : `<span class="rvpm"><button class="rvm" aria-label="One less">${I('minus')}</button><b class="cntv">${o._x ? 'X' : o.count}${o.evidence === 'call' ? ' <span class="hd">H</span>' : ''}</b><button class="rvp" aria-label="One more">${I('plus')}</button></span>`}</div>`; }).join('') || '<div class="empty">No species. You can still submit it: a survey that found nothing is useful data.</div>'}</div>
    <div class="ses-bar"><button class="ses-ic" id="rv-back" aria-label="Back to the checklist">${I('chevron-right', 'rot-left')}</button><span class="grow"></span><button class="btn primary ses-stop" id="rv-go">Submit</button></div>
  </div>`;
  const upd = (fn) => { const x = SES(); fn(x); saveSES(x); };
  $('rv-type').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; upd((x) => (x.survey_type = b.dataset.t)); U.lsSet('hw_last_type', b.dataset.t); $('rv-type').querySelectorAll('[data-t]').forEach((c) => c.classList.toggle('on', c === b)); };
  $('rv-obsp').onclick = () => upd((x) => { x.observers = (x.observers || 1) + 1; $('rv-obs').textContent = x.observers; });
  $('rv-obs').onclick = () => upd((x) => { x.observers = Math.max(1, (x.observers || 1) - 1); $('rv-obs').textContent = x.observers; });
  $('rv-min').onchange = (e) => upd((x) => (x.manual_min = e.target.value === '' ? null : Math.max(0, +e.target.value)));
  $('rv-km').onchange = (e) => upd((x) => (x.manual_km = e.target.value === '' ? null : Math.max(0, miles() ? +e.target.value / 0.621371 : +e.target.value)));
  $('rv-wx').onchange = (e) => upd((x) => (x.weather = e.target.value));
  $('rv-sh').onclick = () => pickSharers(SES().share_with || [], (list) => { upd((x) => { x.share_with = list; x.observers = Math.max(x.observers || 1, 1 + list.length); }); renderReview(); });
  $('rv-cm').onclick = () => {
    openSheet(`<h3>Comments</h3><textarea id="rn-t" rows="5" style="margin-top:10px">${esc(SES().notes || '')}</textarea><button class="btn primary btn-block" id="rn-s" style="margin-top:10px">Save</button>`);
    $('rn-s').onclick = () => { upd((x) => (x.notes = $('rn-t').value.trim())); closeSheet(); renderReview(); };
  };
  $('rv-title').onclick = () => {
    openSheet(`<h3>Checklist name</h3><input id="rt-t" style="margin-top:10px" maxlength="120" value="${esc(SES().title || '')}" placeholder="e.g. Chidiyatapu night walk"><button class="btn primary btn-block" id="rt-s" style="margin-top:10px">Save</button>`);
    $('rt-s').onclick = () => { upd((x) => (x.title = $('rt-t').value.trim())); closeSheet(); renderReview(); };
  };
  $('rv-loc').onclick = chooseLocation;
  const back = () => { upd((x) => { x.paused_ms = (x.paused_ms || 0) + (Date.now() - new Date(x.ended_at)); x.ended_at = null; x.stopped = false; x.manual_min = null; x.manual_km = null; }); renderSubmit(); };
  $('rv-edit').onclick = back; $('rv-back').onclick = back;
  // − / + on each species right here, without going back to the checklist
  el.querySelector('.scroll').onclick = (e) => {
    const btn = e.target.closest('.rvm, .rvp'); if (!btn) return;
    const row = btn.closest('[data-i]'), x = SES(), o = x.observations[+row.dataset.i]; if (!o) return;
    const cur = o._x ? 0 : +o.count || 0;
    if (btn.classList.contains('rvm') && cur <= 1) {
      if (!confirm(`Remove ${byId(o.species_id)?.common || o.species_text || 'this species'} from the checklist?`)) return;
      for (const p of o._photos || []) U.photoStore.del(p.id);
      x.observations = x.observations.filter((y) => y !== o); if (o.id) (x.removed ||= []).push(o.id);
      saveSES(x); return renderReview();
    }
    o._x = false; o.count = Math.max(1, cur + (btn.classList.contains('rvp') ? 1 : -1));
    saveSES(x); row.querySelector('.cntv').firstChild.textContent = o.count;
  };
  $('rv-x').onclick = () => {
    if (!confirm(`Delete this checklist and its ${s.observations.length} species? This cannot be undone.`)) return;
    for (const o of s.observations) for (const p of o._photos || []) U.photoStore.del(p.id);
    U.durSet('hw_session', null); Geo.stop(onSessionFix); toast('Checklist deleted'); renderSubmit();
    if (S.me && !S.me.guest) queue({ kind: 'del_session', id: s.id });   // queued, so it also goes when offline (friends may have seen it as an active trip)
  };
  $('rv-go').onclick = async () => {
    const x = SES();
    if (x.lat == null && !confirm('This checklist has no location. Submit anyway?')) return;
    const p = sessionPayload(x, 'completed');
    U.durSet('hw_session', null); REC.q = ''; REC.flt = 'all';
    await queue({ kind: 'session', id: x.id, ...p });
    toast(S.me?.guest ? 'Saved on this phone. Sign in to submit.' : isOnline() ? 'Checklist submitted' : 'Saved. It is submitted when you are back online.', 4000);
    CK.tab = isOnline() && !S.me?.guest ? 'up' : 'phone'; show('checklists');
  };
}

/** shown once, before the first checklist */
function ethicsNote(then) {
  openSheet(`<h2>Watch, don’t disturb</h2>
    <ul class="ethics"><li>Never catch or handle animals for a photo or a count. A photo from a distance is enough.</li>
    <li>Leave logs, rocks and leaf litter as you found them.</li><li>Don’t share exact places of rare or traded species. HerpWatch blurs them on public maps.</li>
    <li>Watch your step and your torch on night walks: many herps are on the ground.</li></ul>
    <button class="btn primary btn-block" id="eth-ok" style="margin-top:14px;min-height:50px">I agree, start</button>`);
  $('eth-ok').onclick = () => { U.lsSet('hw_ethics_ok', true); closeSheet(); then(); };
}

// ═════════════════════════ SNAKE RESCUE LOG ═════════════════════════
const RESCUE_SITUATION = ['Inside a house', 'Garden / yard', 'Road', 'Well / drain', 'Shop / office', 'Vehicle', 'Farm', 'Other'];
const RESCUE_OUTCOME = { released: 'Released in the wild', relocated: 'Relocated nearby', handed_over: 'Handed to Forest Dept.', kept_for_care: 'Kept for care', died: 'Died', escaped: 'Escaped' };
async function openRescue(edit) {
  const f = Geo.last && Date.now() - Geo.last.t < 60000 ? Geo.last : null;
  const r = edit ? { ...edit } : { id: U.uid(), species_id: null, species_text: '', count: 1, rescued_at: new Date().toISOString(), lat: f ? +f.lat.toFixed(6) : null, lng: f ? +f.lng.toFixed(6) : null,
    accuracy_m: f ? Math.round(f.acc) : null, location_name: '', situation: '', outcome: 'released', release_lat: null, release_lng: null, release_place: '', released_at: null, notes: '', ...(await placeOf(f)) };
  const snakes = S.index.filter((x) => x.group === 'snake' || x.pack === 'snakes').sort((a, b) => a.common.localeCompare(b.common));
  openSheet(`<h2>${edit ? 'Edit rescue' : 'Snake rescue'}</h2>
    <div class="fld"><label for="rs-q">Species</label><input type="hidden" id="rs-sp" value="${esc(r.species_id || '')}">
      <div class="typeahead"><input id="rs-q" placeholder="Type a name, or leave blank if not sure" autocomplete="off" value="${esc(r.species_id ? byId(r.species_id)?.common || '' : '')}"><div class="ta-list compact hidden" id="rs-ta"></div></div>
      <input id="rs-txt" style="margin-top:6px" class="${r.species_id ? 'hidden' : ''}" placeholder="Not in the list? Describe it" value="${esc(r.species_text)}"></div>
    <div class="grid2"><div class="fld"><label for="rs-n">How many</label><input id="rs-n" type="number" min="1" value="${r.count}"></div><div class="fld"><label for="rs-t">When</label><input id="rs-t" type="datetime-local" value="${toLocalInput(r.rescued_at)}"></div></div>
    <div class="fld"><label>Where was it found?</label><div class="chips" id="rs-sit">${RESCUE_SITUATION.map((x) => `<button class="chip small" data-v="${esc(x)}" aria-pressed="${r.situation === x}">${esc(x)}</button>`).join('')}</div></div>
    <div class="loc" id="rs-loc">${I('map-pin')}<span>${r.lat != null ? esc([r.location_name, regionName(r.island_code || r.district_code || r.state_code)].filter(Boolean).join(', ') || `${r.lat}, ${r.lng}`) : 'Getting GPS…'}</span></div>
    <div class="fld"><label>What happened?</label><div class="chips" id="rs-out">${Object.entries(RESCUE_OUTCOME).map(([k, v]) => `<button class="chip small" data-v="${k}" aria-pressed="${r.outcome === k}">${esc(v)}</button>`).join('')}</div></div>
    <div class="fld"><label for="rs-rel">Release place</label><input id="rs-rel" placeholder="e.g. forest edge, 2 km from the house" value="${esc(r.release_place)}"><button class="btn btn-sm" id="rs-relgps" style="margin-top:6px">${I('crosshair')} I am at the release place now</button><span class="tiny muted" id="rs-relmsg">${r.release_lat != null ? ' Release position saved.' : ''}</span></div>
    <div class="fld"><label for="rs-notes">Notes</label><textarea id="rs-notes" rows="2" placeholder="Size, condition, who called…">${esc(r.notes)}</textarea></div>
    <button class="btn primary btn-block" id="rs-save" style="margin-top:14px;min-height:50px">Save rescue</button>
    ${edit ? `<button class="btn danger btn-block" id="rs-del" style="margin-top:8px">${I('trash-2')} Delete</button>` : ''}`);
  const q = $('rs-q'), ta = $('rs-ta');
  const showTa = () => {
    const t = q.value.trim().toLowerCase();
    const hits = snakes.filter((x) => !t || x.common.toLowerCase().includes(t) || x.sci.toLowerCase().includes(t)).slice(0, 40);
    ta.innerHTML = hits.map((x) => `<button type="button" data-sid="${esc(x.id)}"><b>${esc(x.common)}</b> <i>${esc(x.sci)}</i></button>`).join('') + `<button type="button" data-sid=""><b>Not sure / other</b></button>`;
    ta.classList.remove('hidden');
  };
  q.onblur = () => setTimeout(() => ta.classList.add('hidden'), 250);
  q.onfocus = showTa; q.oninput = () => { $('rs-sp').value = ''; $('rs-txt').classList.remove('hidden'); showTa(); };
  ta.onclick = (e) => { const b = e.target.closest('[data-sid]'); if (!b) return; $('rs-sp').value = b.dataset.sid; q.value = b.dataset.sid ? byId(b.dataset.sid)?.common || '' : ''; $('rs-txt').classList.toggle('hidden', !!b.dataset.sid); ta.classList.add('hidden'); };
  const pick = (id, k) => ($(id).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; r[k] = b.dataset.v; $(id).querySelectorAll('[data-v]').forEach((c) => c.setAttribute('aria-pressed', c === b)); });
  pick('rs-sit', 'situation'); pick('rs-out', 'outcome');
  if (r.lat == null) Geo.best(20, 8000).then(async (g) => { if (!g || !$('rs-loc')) return; Object.assign(r, { lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), accuracy_m: Math.round(g.acc) }, await placeOf(g)); $('rs-loc').innerHTML = `${I('map-pin')}<span>${esc(regionName(r.island_code || r.district_code || r.state_code) || `${r.lat}, ${r.lng}`)} <span class="acc good">±${r.accuracy_m} m</span></span>`; });
  else if (!r.location_name) U.placeName(r.lat, r.lng).then((n) => { if (n) r.location_name = n; });
  $('rs-relgps').onclick = async () => { const g = await Geo.once(0); if (!g) return toast('No GPS fix'); r.release_lat = +g.lat.toFixed(6); r.release_lng = +g.lng.toFixed(6); r.released_at = new Date().toISOString(); $('rs-relmsg').textContent = ' Release position saved.'; };
  $('rs-save').onclick = async () => {
    r.species_id = $('rs-sp').value || null; r.species_text = $('rs-txt').value.trim();
    if (!r.species_id && !r.species_text) { toast('Choose the species or type what it was'); return; }
    r.count = Math.max(1, parseInt($('rs-n').value, 10) || 1); r.rescued_at = new Date($('rs-t').value || Date.now()).toISOString();
    r.release_place = $('rs-rel').value.trim(); r.notes = $('rs-notes').value.trim();
    const rows = U.lsGet('hw_rescues_' + (ownerId() || 'guest'), []).filter((x) => x.id !== r.id); rows.unshift(r); U.lsSet('hw_rescues_' + (ownerId() || 'guest'), rows);
    closeSheet(); await queue({ kind: 'rescue', id: r.id, rescue: r }); toast('Rescue saved'); if (S.view === 'checklists') renderChecklists();
  };
  $('rs-del') && ($('rs-del').onclick = async () => {
    if (!confirm('Delete this rescue?')) return;
    U.lsSet('hw_rescues_' + (ownerId() || 'guest'), U.lsGet('hw_rescues_' + (ownerId() || 'guest'), []).filter((x) => x.id !== r.id));
    closeSheet(); await queue({ kind: 'del_rescue', id: r.id }); renderChecklists();
  });
}
async function loadRescues() {
  if (!S.me || S.me.guest || !isOnline()) return;
  try { const rows = await api.myRescues(); const pending = outbox().filter((x) => x.kind === 'rescue').map((x) => x.rescue); U.lsSet('hw_rescues_' + ownerId(), [...pending, ...rows.filter((r) => !pending.some((p) => p.id === r.id))]); } catch {}
}

// ═════════════════════════ CHECKLISTS (not submitted / submitted) ═════════════════════════
const CK = { tab: 'up' };
/** choose co-observers by username (friends you follow are suggested) */
function pickSharers(initial, done) {
  let list = [...initial];
  let friends = (U.lsGet('hw_following_' + (ownerId() || ''), []) || []).map((f) => f.username || f).filter(Boolean);
  if (isOnline() && S.me && !S.me.guest) api.following().then((l) => { U.lsSet('hw_following_' + ownerId(), l); friends = l.map((f) => f.username).filter(Boolean); if ($('shr-sug')) draw(); }).catch(() => {});
  const draw = () => {
    $('shr-chips').innerHTML = list.map((u) => `<span class="uchip">@${esc(u)}<button data-rm="${esc(u)}" aria-label="Remove ${esc(u)}">${I('x')}</button></span>`).join('') || '<span class="small muted">Nobody yet</span>';
    const sug = friends.filter((u) => !list.includes(u));
    $('shr-sug').innerHTML = sug.length ? `<p class="lab2" style="margin-top:12px">People you follow</p>${sug.slice(0, 20).map((u) => `<button class="chip" data-add="${esc(u)}">@${esc(u)}</button>`).join(' ')}` : '';
  };
  openSheet(`<h3>Share with the people who were there</h3>
    <p class="small muted" style="margin:4px 0 10px">Type their HerpWatch username. Each gets an invitation; when they accept, the checklist is added to their own lists and profile. Photos and your route are not shared.</p>
    <div class="row" style="gap:8px"><input id="shr-in" class="grow" placeholder="username" autocomplete="off" autocapitalize="none" spellcheck="false"><button class="btn" id="shr-add">${I('plus')} Add</button></div>
    <div id="shr-chips" class="uchips"></div><div id="shr-sug"></div>
    <button class="btn primary btn-block" id="shr-ok" style="margin-top:14px">Done</button>`);
  const add = (u) => { u = (u || '').trim().replace(/^@/, ''); if (!u) return; if (u === S.me?.username) return toast('That is you'); if (!list.includes(u)) list.push(u); $('shr-in').value = ''; draw(); };
  $('shr-add').onclick = () => add($('shr-in').value);
  $('shr-in').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ',' || e.key === ' ') { e.preventDefault(); add($('shr-in').value); } };
  $('sheetbody').onclick = (e) => { const rm = e.target.closest('[data-rm]'), ad = e.target.closest('[data-add]'); if (rm) { list = list.filter((u) => u !== rm.dataset.rm); draw(); } if (ad) add(ad.dataset.add); };
  $('shr-ok').onclick = () => { add($('shr-in').value); closeSheet(); done(list); };
  draw(); setTimeout(() => $('shr-in')?.focus(), 50);
}
let SHARED_IN = null;
async function loadSharedIn() {
  if (!S.me || S.me.guest || !isOnline()) return;
  try { const l = await api.sharedWithMe('pending'); const changed = JSON.stringify(l) !== JSON.stringify(SHARED_IN); SHARED_IN = l; if (changed && ['checklists', 'home'].includes(S.view)) rerender(); } catch {}
}
function sharedInHtml() {
  if (!SHARED_IN?.length) return '';
  return `<h2 style="margin-top:4px">Shared with you</h2><div class="card">${SHARED_IN.map((x) => {
    const sp = (x.species || []).filter((o) => o.mortality !== 'roadkill'), n = new Set(sp.map((o) => o.species_id || o.species_text)).size;
    const where = [regionName(x.island_code), regionName(x.district_code)].filter(Boolean).join(', ');
    const names = sp.slice(0, 4).map((o) => esc(byId(o.species_id)?.common || o.species_text || '')).join(', ') + (sp.length > 4 ? '…' : '');
    return `<div class="shin"><div class="grow"><b>@${esc(x.owner)}</b> added you to a checklist<br><span class="small muted">${fmtDate(x.started_at)}${where ? ' · ' + esc(where) : ''} · ${n} species${names ? ': ' + names : ''}</span></div>
      <div class="row" style="gap:6px;flex:none"><button class="btn" data-dec="${esc(x.trip_id)}">Decline</button><button class="btn primary" data-acc="${esc(x.trip_id)}">Add to my lists</button></div></div>`;
  }).join('')}</div>`;
}
function wireSharedIn(el) {
  el.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { await api.acceptShared(b.dataset.acc); toast('Added to your checklists and life list'); SHARED_IN = SHARED_IN.filter((x) => x.trip_id !== b.dataset.acc); await loadMine(); rerender(); } catch (e) { b.disabled = false; toast(HW.isNetError(e) ? 'No connection. Try again online.' : e.message, 5000); } }));
  el.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = async () => { try { await api.declineShared(b.dataset.dec); SHARED_IN = SHARED_IN.filter((x) => x.trip_id !== b.dataset.dec); rerender(); } catch (e) { toast(e.message, 5000); } }));
}
function renderChecklists() {
  const el = $('cks'), all = allMyObs(), ses = allMySessions(), live = SES();
  const local = ses.filter((s) => s._pending), up = ses.filter((s) => !s._pending);
  const nSp = (id) => new Set(all.filter((o) => o.trip_id === id).map((o) => o.species_id || o.species_text)).size;
  const single = all.filter((o) => !o.trip_id);
  const rows = CK.tab === 'phone' ? local : up;
  const rescues = U.lsGet('hw_rescues_' + (ownerId() || 'guest'), []);
  const nT = ses.length + (live ? 1 : 0);
  el.innerHTML = `<h1 class="page">${nT} ${nT === 1 ? 'trip' : 'trips'}</h1><p class="small muted" style="margin:2px 2px 0">Your checklists, single observations and rescues</p>
    ${sharedInHtml()}
    <div class="pillseg" style="margin:12px 0"><button data-t="phone" class="${CK.tab === 'phone' ? 'on' : ''}">Not submitted${local.length + (live ? 1 : 0) ? ` (${local.length + (live ? 1 : 0)})` : ''}</button><button data-t="up" class="${CK.tab === 'up' ? 'on' : ''}">Submitted</button></div>
    ${CK.tab === 'phone' && live ? `<button class="ckrow" id="ck-live"><span class="sptile live"><b>${live.observations.length}</b><small>species</small></span><span class="grow"><span class="t">${fmtDate(live.started_at)} <span class="muted">${fmtTime(live.started_at)}</span></span><br><span class="s warn">${live.stopped ? 'Ready to submit' : 'In progress'}</span></span>${I('chevron-right')}</button>` : ''}
    ${rows.map((s) => `<button class="ckrow" data-ses="${esc(s.id)}"><span class="sptile ${s._pending ? 'local' : ''}"><b>${s._n ?? nSp(s.id)}</b><small>species</small></span>
      <span class="grow"><span class="t">${fmtDate(s.started_at)} <span class="muted">${fmtTime(s.started_at)}</span></span><br>
      <span class="s">${esc(s.location_name || [regionName(s.island_code || s.district_code), regionName(s.state_code)].filter(Boolean).join(', ') || (s._pending ? 'Waiting to upload' : 'No location'))}</span></span></button>`).join('')}
    ${!rows.length && !(CK.tab === 'phone' && live) ? `<div class="empty">${CK.tab === 'phone' ? 'Everything has been submitted.' : 'No submitted checklists yet. Tap <b>Record</b> to start one.'}</div>` : ''}
    ${single.length ? `<h2>Single observations</h2><div class="scroll">${single.slice(0, 50).map(obsRow).join('')}</div>` : ''}
    ${rescues.length ? `<h2>Snake rescues</h2><div class="scroll">${rescues.slice(0, 100).map((r) => `<button class="sp" data-rescue="${esc(r.id)}"><span class="nm"><b>${esc(r.species_id ? byId(r.species_id)?.common || r.species_id : r.species_text)}${r.count > 1 ? ' ×' + r.count : ''}</b><i>${fmtDate(r.rescued_at)} · ${esc(r.situation || '')}${r.situation ? ' · ' : ''}${esc(RESCUE_OUTCOME[r.outcome] || '')}</i></span>${outbox().some((x) => x.id === r.id) ? '<span class="badge">Not uploaded</span>' : ''}</button>`).join('')}</div>` : ''}
    <div class="row2" style="margin-top:16px"><button class="btn" data-x="csv">${I('file-down')} CSV</button><button class="btn" data-x="xlsx">${I('file-spreadsheet')} Excel</button><button class="btn" data-x="pdf">${I('printer')} PDF</button><button class="btn" data-x="inat">${I('camera')} iNaturalist CSV</button></div>`;
  el.querySelectorAll('.pillseg [data-t]').forEach((b) => (b.onclick = () => { CK.tab = b.dataset.t; renderChecklists(); }));
  $('ck-live') && ($('ck-live').onclick = () => show('submit'));
  el.querySelectorAll('[data-ses]').forEach((b) => (b.onclick = () => openSessionDetail(b.dataset.ses)));
  wireSharedIn(el); if (!renderChecklists._t || Date.now() - renderChecklists._t > 60000) { renderChecklists._t = Date.now(); loadSharedIn(); }
  el.querySelectorAll('[data-obs]').forEach((b) => (b.onclick = () => openObsDetail(b.dataset.obs)));
  el.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => (b.dataset.x === 'inat' ? exportInat(all) : exportMine(b.dataset.x, all))));
  el.querySelectorAll('[data-rescue]').forEach((b) => (b.onclick = () => openRescue(rescues.find((r) => r.id === b.dataset.rescue))));
  if (!renderChecklists._loaded) { renderChecklists._loaded = true; loadRescues().then(() => S.view === 'checklists' && renderChecklists()); }
}
/** CSV in iNaturalist's import format (taxon name, date, place, coordinates, accuracy, notes) */
function exportInat(list) {
  const rows = list.filter((o) => o.lat != null && (o.species_id || o.species_text)).map((o) => ({
    taxon_name: byId(o.species_id)?.sci || o.species_text, observed_on: o.observed_at.replace('T', ' ').slice(0, 16),
    description: [o.notes, o._x ? 'present (not counted)' : `count ${o.count}`, o.evidence === 'call' ? 'heard' : '', o.mortality === 'roadkill' ? 'road-killed' : ''].filter(Boolean).join('; '),
    place_guess: o.location_name || regionName(o.island_code || o.district_code || o.state_code), latitude: o.lat, longitude: o.lng, positional_accuracy: o.accuracy_m ?? '', tag_list: 'HerpWatch' }));
  if (!rows.length) return toast('No observations with a position to export');
  U.download(`herpwatch-inaturalist-${new Date().toISOString().slice(0, 10)}.csv`, U.toCSV(rows));
}
function obsRow(o) {
  const sp = byId(o.species_id);
  const sci = nameMode() === 'sci';
  const title = sp ? (sci ? sp.sci : sp.common) : o.species_text || 'Unidentified';
  return `<button class="sp obsrow" data-obs="${esc(o.id)}"><span class="nm"><b>${esc(title)}</b><i>${sp && !sci ? `${esc(sp.sci)} · ` : ''}${fmtObsDate(o)}</i></span>
    ${o._pending ? `<span class="badge pend">${I(o._live ? 'list-checks' : 'cloud-upload')}${o._live ? 'On checklist' : 'Not uploaded'}</span>` : statusBadge(o.review_status)}</button>`;
}

// ═════════════════════════ EXPLORE: the pack checklist · map · nearby ═════════════════════════
let exTab = 'list', exMap = null;

/** choose a pack (downloaded first, then the ones on the server) */
async function openPackPicker(after, forExplore) {
  const draw = (list) => {
    const dl = downloadedPacks();
    const cur = forExplore ? S.region : PACK();
    openSheet(`<h3>Choose a pack</h3><p class="small muted" style="margin:4px 0 10px">A pack is the checklist of a country, state, district, island or area, published by the HerpWatch team.</p>
      <div class="scroll">${list.map((p) => `<button class="packrow ${p.code === cur ? 'on' : ''}" data-p="${esc(p.code)}"><span class="grow"><b>${esc(p.name)}</b><br><span class="small muted">${p.species} species${dl[p.code] ? ' · downloaded' : ''}</span></span>${p.code === cur ? I('check') : ''}</button>`).join('') || '<div class="empty">Connect to the internet to see the packs.</div>'}</div>`);
    $('sheetbody').querySelectorAll('[data-p]').forEach((b) => (b.onclick = async () => {
      closeSheet();
      await usePack(b.dataset.p, forExplore);
      after?.();
    }));
  };
  draw(packList());
  const fresh = await refreshPackList();
  if ($('sheet').classList.contains('on') && $('sheetbody').querySelector('.packrow, .empty')) draw(fresh);
}

// ═════════════════════════ TOP 100 ═════════════════════════
function renderAbout() {
  const role = S.me?.role === 'admin' ? 'the Admin' : S.me?.role === 'reviewer' ? 'a reviewer' : S.me && !S.me.guest ? 'an observer' : '';
  const li = (ic, t, d) => `<li>${I(ic)}<div><b>${t}</b><span class="muted">${d}</span></div></li>`;
  $('about').innerHTML = `<div class="about">
    <div class="ab-head"><img src="assets/icon.svg?v=3" alt="" width="56" height="56"><div><h1>HerpWatch</h1><p class="muted">Reptiles and amphibians, recorded and checked by experts</p></div></div>
    <p class="lead">Anyone can record. Every identification is confirmed by the <b>expert reviewers of that pack</b>, not by public votes.${role ? ` You are ${role}.` : ''}</p>

    <h2>Why HerpWatch</h2>
    <ul class="ab-list">
      ${li('shield-check', 'Expert-confirmed', 'Named reviewers check each record; threatened species need two.')}
      ${li('layers', 'Regional packs', 'You record against a checklist kept by the experts of that region.')}
      ${li('car', 'Live and road-killed', 'Road surveys count live and dead animals per km of road.')}
      ${li('cloud-upload', 'Works offline', 'Record with no signal; it uploads later.')}
    </ul>

    <h2>Roles</h2>
    <ul class="ab-list">
      ${li('user', 'Observer', 'Records, photos, Life List, exports. Public profile shows the username only.')}
      ${li('badge-check', 'Reviewer', 'Also confirms identifications, uploads reference photos and writes species notes. Apply from Me › Become a reviewer.')}
      ${li('settings', 'Admin', 'Publishes packs, approves reviewers and species notes.')}
    </ul>

    <h2>How the data is used</h2>
    <ul class="ab-list">
      ${li('map-pin', 'Road-kill hotspots', 'Kills per 100 km show the road stretches that need crossings, signs or speed limits.')}
      ${li('map', 'Distribution', 'Verified records map where species live and when they are active.')}
      ${li('share', 'Shared responsibly', 'With researchers and the Forest Department under your chosen licence. Sensitive locations are always hidden.')}
    </ul>

    <p class="small muted" style="margin-top:18px">Your records belong to you. Friends see only the island or district, never your exact point.</p>
    <div class="ab-credit"><b>Developed by B. Sumit Kumar Rao</b><span class="muted small">Maps © OpenStreetMap contributors (ODbL) and Natural Earth · photos credited to their authors</span></div>
  </div>`;
}
function renderTopPage() { $('top').innerHTML = '<div id="ex-top"></div>'; renderTop(); }

// ═════════════════════════ ME (stats, life list, packs, settings) ═════════════════════════
// ── escape hatch: unsent records (with their photos) to a file, and back ──
const blobToDataURL = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(b); });
async function exportUnsent() {
  const items = outbox(), ses = SES();
  const obsOf = (x) => (x.kind === 'obs' ? [x.observation] : x.kind === 'session' ? x.observations : []);
  const ids = [...new Set([...items.flatMap(obsOf), ...(ses?.observations || [])].flatMap((o) => (o._photos || []).filter((p) => !p.url).map((p) => p.id)))];
  const photos = {};
  for (const id of ids) { const b = await U.photoStore.get(id); if (b) photos[id] = await blobToDataURL(b); }
  const data = { app: 'HerpWatch', kind: 'unsent-backup', version: 1, saved_at: new Date().toISOString(), user: S.me?.username || '', outbox: items, session: ses, photos };
  U.download(`herpwatch-unsent-${ymd(new Date())}.json`, JSON.stringify(data), 'application/json');
  toast(`Saved ${items.length} unsent item${items.length === 1 ? '' : 's'}${ses ? ' and the open checklist' : ''}${ids.length ? ` with ${Object.keys(photos).length} photos` : ''}`, 5000);
}
function importUnsent() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text());
      if (d.kind !== 'unsent-backup' || !Array.isArray(d.outbox)) throw new Error('This is not a HerpWatch backup file');
      if (d.user && S.me?.username && d.user !== S.me.username && !confirm(`This file belongs to ${d.user}. Its records will be uploaded under your account (${S.me.username}). Continue?`)) return;
      for (const [id, url] of Object.entries(d.photos || {})) { const b = await (await fetch(url)).blob(); await U.photoStore.put(id, b); }
      const have = new Set(outbox().map((x) => x.kind + ':' + x.id));
      const add = d.outbox.filter((x) => !have.has(x.kind + ':' + x.id)).map((x) => ({ ...x, owner: ownerId(), error: undefined }));
      saveOutbox([...outbox(), ...add]);
      if (d.session && !SES()) saveSES({ ...d.session, owner: ownerId() });
      toast(`Restored ${add.length} item${add.length === 1 ? '' : 's'}${d.session && !SES() ? ' and an open checklist' : ''}`, 5000);
      paintSync(); syncNow(); renderMe();
    } catch (e) { toast(e.message, 6000); }
  };
  inp.click();
}
addEventListener('hw-storage-full', () => toast('This phone’s browser storage is nearly full. Your records are still saved, but upload them soon, or use Me → Save unsent data to a file.', 9000));
async function renderMe() {
  const el = $('me'), m = S.me || {};
  const all = allMyObs().filter((o) => o.species_id && o.review_status !== 'rejected');
  const region = PACK(), inPack = all.filter((o) => obsInRegion(o, region));
  const nSp = new Set(inPack.map((o) => o.species_id)).size, nCk = allMySessions().filter((s) => obsInRegion(s, region) || !s.state_code).length;
  const md = ymd(new Date()).slice(5, 10), mon = md.slice(0, 2), years = {};
  for (const o of inPack) { if (precOf(o) === 'none') continue; const L = ymd(o.observed_at), rough = precOf(o) !== 'day'; const y = L.slice(0, 4), Y = (years[y] ||= { ytd: new Set(), all: new Set(), mon: new Set(), monAll: new Set() }); Y.all.add(o.species_id); if (rough) continue; if (L.slice(5, 10) <= md) Y.ytd.add(o.species_id); if (L.slice(5, 7) === mon) { Y.monAll.add(o.species_id); if (L.slice(8, 10) <= md.slice(3)) Y.mon.add(o.species_id); } }
  const ys = Object.keys(years).sort().reverse(), cur = String(new Date().getFullYear());
  if (!years[cur]) ys.unshift(cur);
  const bars = (key, keyAll) => { const mx = Math.max(1, ...ys.map((y) => years[y]?.[keyAll].size || 0)); return ys.slice(0, 6).map((y) => { const a = years[y]?.[key].size || 0, b = years[y]?.[keyAll].size || 0; return `<div class="yb ${y === cur ? 'cur' : ''}"><b>${y}</b><span class="n">${a}</span><span class="track"><i class="full" style="width:${(b / mx) * 100}%"></i><i style="width:${(a / mx) * 100}%"></i></span><span class="t">${y === cur ? '' : b}</span></div>`; }).join(''); };
  const monthName = new Date().toLocaleString('en', { month: 'long' });
  const dl = downloadedPacks(), theme = U.lsGet('hw_theme', '');
  el.innerHTML = `
    <div class="mehead"><h1 class="page">${esc(packName(region))}</h1><button class="ses-ic" id="me-pack" aria-label="Change pack">${I('map-pin')}</button></div>
    <div class="statcard"><span class="ic">${I('binoculars')}</span><b>${nSp} species</b><span class="sep"></span><span class="muted">${nCk} checklists</span></div>
    <h2>Your species by year</h2><div class="scroll pad yearbars">${bars('ytd', 'all')}</div>
    <h2>Your species for ${monthName}</h2><div class="scroll pad yearbars">${bars('mon', 'monAll')}</div>
    <div class="setlist scroll" style="margin-top:16px">
      <button class="setrow" id="me-life"><span class="rowic">${I('list-checks')}</span><b class="grow">Life list</b>${I('chevron-right')}</button>
      <button class="setrow" id="me-friends"><span class="rowic">${I('user-plus')}</span><b class="grow">Friends</b>${I('chevron-right')}</button>
      <button class="setrow" id="me-top"><span class="rowic">${I('trophy')}</span><b class="grow">Top 100</b>${I('chevron-right')}</button>
    </div>
    <h2>Settings</h2>
    <div class="scroll setlist">
      <div class="setrow"><span class="av">${esc((m.full_name || m.username || '?').trim()[0]?.toUpperCase() || '?')}</span><span class="grow"><b>${esc(m.username || 'Offline recorder')}</b><br><span class="small muted">${m.guest ? 'Not signed in' : esc(m.email || '')} · ${esc({ user: 'Observer', reviewer: 'Reviewer', admin: 'Admin' }[m.role] || '')}</span></span></div>
      <button class="setrow" id="me-packs"><span class="grow"><b>Packs</b><br><span class="small muted">${esc(Object.keys(dl).map((c) => packName(c)).join(', ') || 'None downloaded yet')}</span></span>${I('chevron-right')}</button>
      <div class="setrow col"><b>Species name display</b><div class="seg" id="me-names">${[['common', 'Common name'], ['sci', 'Scientific name'], ['both', 'Both']].map(([k, l]) => `<button data-k="${k}" class="${nameMode() === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="setrow col"><b>Show distance in</b><div class="seg" id="me-units"><button data-k="km" class="${miles() ? '' : 'on'}">Kilometers</button><button data-k="mi" class="${miles() ? 'on' : ''}">Miles</button></div></div>
      <div class="setrow col"><b>Default privacy</b><div class="seg" id="me-priv">${Object.entries(PRIVACY).map(([k, l]) => `<button data-k="${k}" class="${U.lsGet('hw_privacy', 'public') === k ? 'on' : ''}">${esc(l.split(' (')[0])}</button>`).join('')}</div></div>
      ${m.guest ? '' : `<div class="setrow col"><b>Data licence</b><span class="small muted">How your public records may be reused when they are shared with GBIF</span><div class="seg" id="me-lic">${['CC0', 'CC-BY', 'CC-BY-NC'].map((k) => `<button data-k="${k}" class="${U.lsGet('hw_lic_' + m.id, 'CC-BY') === k ? 'on' : ''}">${k.replace('CC-', 'CC ')}</button>`).join('')}</div></div>`}
      <div class="setrow col"><b>Record my route on checklists</b><span class="small muted">You can also change it on the Start screen or during a checklist</span><div class="seg" id="me-track"><button data-k="1" class="${trackDefault() ? 'on' : ''}">On</button><button data-k="0" class="${trackDefault() ? '' : 'on'}">Off</button></div></div>
      <div class="setrow col"><b>Appearance</b><div class="seg" id="me-theme"><button data-k="" class="${!theme ? 'on' : ''}">System</button><button data-k="light" class="${theme === 'light' ? 'on' : ''}">Light</button><button data-k="dark" class="${theme === 'dark' ? 'on' : ''}">Dark</button></div></div>
      ${m.role === 'reviewer' || m.role === 'admin' ? `<a class="setrow" href="dashboard/"><span class="grow"><b>Dashboard</b><br><span class="small muted">Review records, packs and checklists</span></span>${I('chevron-right')}</a>` : !m.guest ? `<button class="setrow" id="me-rev"><span class="grow"><b>Become a reviewer</b></span>${I('chevron-right')}</button>` : ''}
      <a class="setrow" href="feedback.html"><b class="grow">Send us feedback</b>${I('chevron-right')}</a>
      <button class="setrow" id="me-share"><b class="grow">Tell a friend</b>${I('chevron-right')}</button>
      <button class="setrow" id="me-about"><span class="grow"><b>About HerpWatch</b><br><span class="small muted">What observers and reviewers can do, and how the data helps conservation</span></span>${I('chevron-right')}</button>
      <button class="setrow" data-install><b class="grow">Install the app</b>${I('chevron-right')}</button>
    </div>
    <p class="small muted" style="margin:14px 2px">Sync: ${outbox().length ? `${outbox().length} waiting to upload` : 'everything uploaded'} · Pack updated ${dl[region] ? fmtDate(dl[region].at) : 'not downloaded'}</p>
    <div class="row2" style="margin-bottom:8px"><button class="btn" id="me-bk">${I('download')} ${outbox().length || SES() ? `Save unsent data to a file (${outbox().length + (SES() ? 1 : 0)})` : 'Back up this phone’s data'}</button><button class="btn" id="me-bkin">${I('upload')} Restore from a file</button></div>
    <div class="row2"><button class="btn" id="me-sync">${I('refresh-cw')} Check for updates</button>${m.guest ? `<button class="btn primary" id="me-signin">Sign in</button>` : `<button class="btn" id="me-pw">Update password</button><button class="btn danger" id="me-out">Sign out</button>`}</div>`;
  $('me-pack').onclick = () => openPackPicker(() => renderMe());
  $('me-packs').onclick = openPacksManager;
  $('me-life').onclick = () => show('life');
  $('me-friends').onclick = openFriends;
  $('me-top').onclick = () => show('top');
  $('me-about').onclick = () => show('about');
  const seg = (id, fn) => ($(id).onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { fn(b.dataset.k); renderMe(); } });
  seg('me-names', (k) => U.lsSet('hw_names', k)); seg('me-units', (k) => U.lsSet('hw_units', k)); seg('me-priv', (k) => U.lsSet('hw_privacy', k));
  seg('me-track', (k) => U.lsSet('hw_track_' + ownerId(), k === '1'));
  seg('me-theme', (k) => { k ? U.lsSet('hw_theme', k) : localStorage.removeItem('hw_theme'); applyTheme(); });
  $('me-share').onclick = async () => { const url = location.href.split('#')[0]; try { if (navigator.share) await navigator.share({ title: HW.C.APP_NAME, text: 'Record reptiles and amphibians with ' + HW.C.APP_NAME, url }); else { await navigator.clipboard.writeText(url); toast('Link copied'); } } catch {} };
  if ($('me-lic')) {
    if (!U.lsGet('hw_lic_ok_' + m.id) && isOnline()) api.dataLicense().then((k) => { if (k !== U.lsGet('hw_lic_' + m.id, 'CC-BY')) { U.lsSet('hw_lic_' + m.id, k); U.lsSet('hw_lic_ok_' + m.id, 1); if (S.view === 'me') renderMe(); } else U.lsSet('hw_lic_ok_' + m.id, 1); }).catch(() => {});
    $('me-lic').onclick = async (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const old = U.lsGet('hw_lic_' + m.id, 'CC-BY'); U.lsSet('hw_lic_' + m.id, b.dataset.k); renderMe();
      try { await api.setDataLicense(b.dataset.k); toast('Licence saved'); } catch { U.lsSet('hw_lic_' + m.id, old); renderMe(); toast('Could not save the licence. Try again online.'); } };
  }
  $('me-bk').onclick = exportUnsent;
  $('me-bkin').onclick = importUnsent;
  $('me-sync').onclick = async () => { toast('Checking…'); await syncNow(); await loadCatalog(); await refreshPackList(); await loadPackEntries(PACK()); await loadMine(); toast(isOnline() ? 'Up to date' : 'Offline: try again with signal'); renderMe(); };
  $('me-signin') && ($('me-signin').onclick = () => show('auth'));
  $('me-pw') && ($('me-pw').onclick = askNewPassword);
  $('me-out') && ($('me-out').onclick = async () => {
    if ((outbox().length || SES()) && !confirm('Some checklists are not uploaded yet. They stay on this phone and upload after you sign in again. Sign out?')) return;
    await api.signOut(); S.me = null; Object.assign(HOME, { friends: null, trips: [] }); liveOff?.(); show('auth'); paintAuthHints();
  });
  $('me-rev') && ($('me-rev').onclick = () => {
    openSheet(`<h2>Apply to be a reviewer</h2><p class="small muted" style="margin:4px 0 10px">Reviewers verify records and help keep the packs accurate. The Admin decides.</p>
      <textarea id="rv-note" rows="4" maxlength="1000" placeholder="Groups and islands you know well, publications, field years…"></textarea><button class="btn primary btn-block" id="rv-send" style="margin-top:12px">Send application</button>`);
    $('rv-send').onclick = async () => { try { await api.requestAccess($('rv-note').value.trim()); closeSheet(); toast('Application sent'); } catch (e) { toast(e.message, 6000); } };
  });
}
/** Packs (like eBird): see what is on the server, download for offline use, update, remove */
async function openPacksManager() {
  const draw = (list) => {
    const dl = downloadedPacks();
    openSheet(`<h2>Packs</h2><p class="small muted" style="margin:4px 0 10px">Download a pack to record and browse its checklist with no signal. New packs added from the HerpWatch dashboard appear here.</p>
      <div class="scroll">${list.map((p) => `<div class="packrow"><span class="grow"><b>${esc(p.name)}</b><br><span class="small muted">${p.species} species${dl[p.code] ? ` · downloaded ${fmtDate(dl[p.code].at)}` : ''}${p.note ? ' · ' + esc(p.note) : ''}</span></span>
        <button class="btn ${dl[p.code] ? '' : 'primary'}" data-dl="${esc(p.code)}">${dl[p.code] ? 'Update' : 'Download'}</button>${dl[p.code] ? `<button class="btn danger" data-rm="${esc(p.code)}" aria-label="Remove">${I('trash-2')}</button>` : ''}</div>`).join('') || '<div class="empty">Connect to the internet to see the packs.</div>'}</div>
      <p class="tiny muted" id="pk-msg" style="margin-top:8px"></p>`);
    $('sheetbody').querySelectorAll('[data-dl]').forEach((b) => (b.onclick = async () => {
      if (!isOnline()) return toast('Connect to the internet to download');
      b.disabled = true; const code = b.dataset.dl;
      try {
        await downloadState(code, (msg) => { if ($('pk-msg')) $('pk-msg').textContent = `${packName(code)}: ${msg}…`; });
        await loadPackEntries(code);
        toast(`${packName(code)} is ready offline`);
      } catch (e) { toast(e.message); }
      draw(packList());
    }));
    $('sheetbody').querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const all = DLS(); delete all[b.dataset.rm]; U.lsSet('hw_dl', all); draw(packList()); }));
  };
  draw(packList());
  draw(await refreshPackList());
}

function allMyObs() {
  const server = new Map(S.myObs.map((o) => [o.id, o]));
  for (const p of pendingObs()) server.set(p.id, { ...server.get(p.id), ...p, _pending: true, review_status: server.get(p.id)?.review_status || 'pending' });
  const del = new Set(outbox().filter((x) => x.kind === 'del_obs').map((x) => x.id));
  const ses = SES();
  for (const p of ses?.observations || []) server.set(p.id, { ...p, _pending: true, _live: true, review_status: 'pending' });
  return [...server.values()].filter((o) => !del.has(o.id)).sort((a, b) => String(b.observed_at).localeCompare(String(a.observed_at)));
}
function allMySessions() {
  const m = new Map(S.mySessions.map((s) => [s.id, s]));
  for (const x of outbox()) if (x.kind === 'session') m.set(x.id, { ...m.get(x.id), ...x.session, _pending: true, _n: x.observations.length });
  const del = new Set(outbox().filter((x) => x.kind === 'del_session').map((x) => x.id));
  return [...m.values()].filter((s) => !del.has(s.id)).sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
}
function myStats() {
  const obs = allMyObs().filter((o) => o.review_status !== 'rejected');
  const ses = allMySessions();
  const species = new Set(obs.map((o) => o.species_id).filter(Boolean));
  const mins = ses.reduce((s, x) => s + (+x.duration_min || 0), 0);
  const km = ses.reduce((s, x) => s + (+x.distance_km || 0), 0);
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ key: ymd(d).slice(0, 7), label: d.toLocaleString('en', { month: 'narrow' }), n: 0 }); }
  for (const o of obs) { if (['year', 'none'].includes(precOf(o))) continue; const m = months.find((x) => x.key === ymd(o.observed_at).slice(0, 7)); if (m) m.n += +o.count || 1; }
  const byGroup = {};
  for (const o of obs) { const g = byId(o.species_id)?.group || 'other'; byGroup[g] = (byGroup[g] || 0) + 1; }
  const md = ymd(new Date()).slice(5, 10), years = {};
  for (const o of obs) {
    if (!o.species_id || precOf(o) === 'none') continue;
    const L = ymd(o.observed_at), y = L.slice(0, 4), d = precOf(o) === 'day' ? L.slice(5, 10) : '99';
    const Y = (years[y] ||= { ytd: new Set(), all: new Set() });
    Y.all.add(o.species_id); if (d <= md) Y.ytd.add(o.species_id);
  }
  const byYear = Object.entries(years).map(([y, v]) => ({ y, ytd: v.ytd.size, all: v.all.size })).sort((a, b) => b.y.localeCompare(a.y));
  return { byYear, obs: obs.length, individuals: obs.reduce((s, o) => s + (+o.count || 0), 0), species: species.size, sessions: ses.length, hours: mins / 60, km,
    verified: obs.filter((o) => o.review_status === 'verified').length, months, byGroup, roadkill: obs.filter((o) => o.mortality === 'roadkill').length };
}

// ── offline field guide: download a whole state (checklists incl. districts/islands, species pages, photos, calls) ──
const DLS = () => U.lsGet('hw_dl', {});
const homeState = () => { const c = (U.lsGet('hw_dl_pick', null) || S.me?.home_region || S.region || 'IN-AN'); return c.split('-').slice(0, 2).join('-'); };
async function downloadState(code, onStep = () => {}) {
  const kids = [...descendants(code)];
  onStep('Checklists'); for (const c of kids) await loadChecklist(c);
  onStep('Species pages'); await loadUser(); await loadPreview(code);
  const ids = U.lsGet('hw_cl_' + code, []) || [];
  const urls = new Set(); let media = 0;
  onStep('Photos and calls');
  for (const id of ids) {
    const sp = S.unlocked[id]; if (!sp) continue;
    for (const im of sp.images || []) urls.add(typeof im === 'string' ? im : im.url);
    try { const m = await api.speciesMedia(id); MEDIA_CACHE[id] = m; U.lsSet('hw_media_' + id, m); for (const x of m) if (x.kind === 'image' || x.kind === 'audio') urls.add(x.url); } catch {}
  }
  try { const cv = await api.packPhotos(code); U.lsSet('hw_covers_' + code, cv); if (COVERS.code === code) COVERS.map = cv; for (const k in cv) if (cv[k].url) urls.add(cv[k].url); } catch {}
  try {
    const c = await caches.open('hw-media');
    let k = 0;
    for (const u of urls) { if (!u) continue; k++; onStep(`Photos and calls ${k}/${urls.size}`); try { if (!(await c.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) { await c.put(u, r); media++; } } else media++; } catch {} }
  } catch {}
  const all = DLS(); all[code] = { at: new Date().toISOString(), species: ids.length, open: ids.filter((id) => S.unlocked[id]).length, media, lists: kids.filter((c) => (U.lsGet('hw_cl_' + c, []) || []).length).length };
  U.lsSet('hw_dl', all);
  return all[code];
}

function sessionPayload(s, status) {
  const end = s.ended_at || new Date().toISOString();
  const last = s.track[s.track.length - 1];
  const mins = s.manual_min != null ? +s.manual_min : Math.round(elapsed({ ...s, status: 'paused', paused_at: end }) / 60000);
  const km = s.manual_km != null ? +s.manual_km : +U.trackKm(s.track).toFixed(2);
  return {
    session: {
      id: s.id, survey_type: s.survey_type, title: s.title, status, started_at: s.started_at, ended_at: status === 'completed' ? end : null,
      duration_min: Math.max(0, Math.round(mins)), paused_min: Math.round((s.paused_ms || 0) / 60000),
      distance_km: s.track_on === false && s.manual_km == null ? null : Math.max(0, +km || 0), observers: s.observers, complete: !!s.complete, track: s.track, lat: s.lat, lng: s.lng,
      start_accuracy_m: s.start_accuracy_m, start_elevation_m: s.start_elevation_m, end_lat: last?.[0] ?? null, end_lng: last?.[1] ?? null,
      location_name: s.location_name || '', region_code: s.region_code || s.state_code || null, state_code: s.state_code, district_code: s.district_code, island_code: s.island_code,
      weather: s.weather || '', notes: s.notes || '',
    },
    observations: s.observations.map(({ _quick, _ref, ...o }) => o), removed: s.removed || [], points: s.points, share_with: s.share_with || [],
  };
}

/** pick the session location: current GPS, or tap on the map */
function chooseLocation() {
  const s = SES();
  openSheet(`<h3>Session location</h3><p class="small muted" style="margin:4px 0 8px">Tap the map where you were, or use your current GPS position.</p>
    <div id="locmap" style="height:300px;border-radius:12px"></div>
    <input id="lc-name" style="margin-top:8px" placeholder="Place name" value="${esc(s.location_name || '')}">
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn btn-ghost grow" id="lc-gps">${I('crosshair')} Use GPS</button><button class="btn btn-primary grow" id="lc-ok">Save</button></div>`);
  let pick = s.lat != null ? [s.lat, s.lng] : null;
  const mm = drawMap('locmap', [], pick ? [{ lat: pick[0], lng: pick[1], label: 'Session' }] : [], { minKm: 30, label: 'Tap to choose the location' });
  if (mm.m) { if (pick) { mm.layer.clearLayers(); mm.m.setMarker(pick[0], pick[1]); } mm.m.pick((la, ln) => { pick = [la, ln]; }); }
  $('lc-gps').onclick = async () => { const f = await Geo.once(0); if (!f) return toast('No GPS fix'); pick = [+f.lat.toFixed(6), +f.lng.toFixed(6)]; if (mm.m) { mm.m.setMarker(pick[0], pick[1]); mm.m.setMe(f.lat, f.lng, f.acc); mm.m.setView(pick[0], pick[1], 4); } };
  $('lc-ok').onclick = async () => {
    const x = SES();
    if (pick) { Object.assign(x, { lat: pick[0], lng: pick[1] }, await placeOf({ lat: pick[0], lng: pick[1] })); }
    x.location_name = $('lc-name').value.trim() || x.location_name;
    if (pick && !x.location_name) x.location_name = await U.placeName(pick[0], pick[1]);
    for (const o of x.observations) if (o.lat == null && pick) Object.assign(o, { lat: pick[0], lng: pick[1], state_code: x.state_code, district_code: x.district_code, island_code: x.island_code, region_code: x.region_code, location_name: o.location_name || x.location_name });
    saveSES(x); closeSheet(); renderSubmit();
  };
}


// ═════════════════════════ OBSERVATION FORM ═════════════════════════
const ACTIVITY = ['Active', 'Inactive', 'Sheltering', 'Unknown'];
const MORTALITY = { '': 'Alive', roadkill: 'Road-kill', predation: 'Killed by predator', other: 'Dead (other cause)' };
const ORIGIN = { wild: 'Wild', captive: 'Captive', released: 'Released / rescued', unknown: 'Not sure' };
const CONF = { certain: 'Certain', probable: 'Probable', possible: 'Possible' };
const PRIVACY = { public: 'Public', restricted: 'Restricted (exact place hidden)', private: 'Private (only me & reviewers)' };
const FEATURES = { '': 'Photo', dorsal: 'Dorsal', ventral: 'Ventral', head: 'Head', lateral: 'Side', habitat: 'Habitat', other: 'Other' };
const blobUrls = new Map();
async function photoSrc(p) {
  if (p.url) return p.url;
  if (blobUrls.has(p.id)) return blobUrls.get(p.id);
  const b = await U.photoStore.get(p.id); if (!b) return '';
  const u = URL.createObjectURL(b); blobUrls.set(p.id, u); return u;
}
/** opts: { session: true } adds to the running session; { standalone: true }; { edit: obs } edits */
async function openObservation(opts = {}) {
  const ses = opts.session ? SES() : null;
  const base = opts.edit ? JSON.parse(JSON.stringify(opts.edit)) : null;
  const defPrivacy = (typeof S.settings.default_privacy === 'string' ? S.settings.default_privacy : '') || 'public';
  const o = base || {
    id: U.uid(), trip_id: ses?.id || null, species_id: opts.species || null, species_text: opts.text || '', count: 1, observed_at: new Date().toISOString(),
    lat: null, lng: null, accuracy_m: null, elevation_m: null, location_name: '', id_confidence: 'certain', evidence: 'direct', mortality: '', origin: 'wild',
    sex: '', life_stage: '', habitat: '', microhabitat: '', behaviour: '', activity: '', weather: ses?.weather || '', temperature_c: null, notes: '',
    privacy: U.lsGet('hw_privacy', defPrivacy), photos: [], _photos: [], date_precision: 'day',
  };
  if (!base && opts.roadkill) Object.assign(o, { mortality: 'roadkill', behaviour: 'dead', microhabitat: 'road' });
  o._photos = o._photos || [];
  const existingPhotos = (base?.photo_rows || []).map((p) => ({ ...p, saved: true }));
  const isNew = !base;
  const locked = base && base.review_status === 'verified';
  // position: taken at the moment the form opens (each observation keeps its own time + GPS)
  if (isNew) {
    const f = Geo.last && Date.now() - Geo.last.t < 20000 ? Geo.last : null;   // open instantly; the position keeps improving below
    if (f) Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }, await placeOf(f));
    else if (ses) Object.assign(o, { state_code: ses.state_code, district_code: ses.district_code, island_code: ses.island_code, region_code: ses.region_code, location_name: ses.location_name });
    if (ses?.location_name && !o.location_name) o.location_name = ses.location_name;
  }
  const sp = () => (o.species_id ? byId(o.species_id) : null);
  const seg = (name, map, val) => `<div class="seg" data-seg="${name}">${Object.entries(map).map(([k, l]) => `<button type="button" data-k="${esc(k)}" class="${k === (val ?? '') ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
  const sel = (id, list, val, blank = '—') => `<select id="${id}"><option value="">${blank}</option>${list.map((x) => `<option value="${esc(x.toLowerCase())}" ${String(val).toLowerCase() === x.toLowerCase() ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  const speciesBlock = () => {
    const s = sp();
    return s ? `<div class="chosen"><span class="grow"><b>${esc(s.common)}</b> <i class="muted">(${esc(s.sci)})</i><br><span class="tiny muted">${esc([GROUPS[s.group], s.order, s.family, s.genus].filter(Boolean).join(' · '))}</span>
        ${s.venom === 'venomous' ? `<br><span class="pill venom" style="margin-top:4px">${I('triangle-alert')} Venomous: do not handle</span>` : ''}</span><button type="button" class="btn btn-ghost btn-sm" id="o-chg">Change</button></div>`
      : `<div class="typeahead"><input id="o-sp" placeholder="Type a common or scientific name…" autocomplete="off" value="${esc(o.species_text || '')}"><div class="ta-list hidden" id="o-ta"></div></div>
         <p class="tiny muted" style="margin-top:4px">Not sure? Type what you think it is and add a photo; a reviewer can help.</p>`;
  };
  openSheet(`<h2 id="o-title">${isNew ? (o.mortality === 'roadkill' ? 'New road-kill' : 'New observation') : 'Edit observation'}</h2>
    ${locked ? `<div class="note">${I('badge-check')}<span>Verified record: changing species, count, place or time sends it back for review.</span></div>` : ''}
    <div class="fld"><label>What did you see?</label><div id="o-spbox">${speciesBlock()}</div></div>
    <div class="fld"><div class="seg2 rkseg" data-seg="mortality"><button type="button" data-k="" class="${o.mortality !== 'roadkill' ? 'on' : ''}">Alive</button><button type="button" data-k="roadkill" class="${o.mortality === 'roadkill' ? 'on' : ''}">${I('car')} Road-killed</button></div></div>
    <div class="obs-row2">
      <div class="fld"><label for="o-count">How many?</label><div class="cnt big"><button type="button" id="o-minus" aria-label="One less">−</button><input id="o-count" type="number" min="0" inputmode="numeric" value="${+o.count || 1}"><button type="button" class="plus" id="o-plus" aria-label="One more">+</button></div></div>
      <div class="fld"><label>Photos</label><div class="photos" id="o-photos"></div></div>
    </div>
    ${ses ? '<div class="loc" id="o-loc"></div>' : `
    <div class="obsline"><span class="ol-k">${I('calendar')}When</span><span class="ol-v" id="o-whensum"></span><button type="button" class="linkbtn" data-open="o-whenbox">Change</button></div>
    <div class="obsbox hidden" id="o-whenbox">
      <div class="chips scrollx"><button type="button" class="chip small" id="o-today">Today</button><button type="button" class="chip small" id="o-dunno">Don’t remember</button></div>
      <div class="when3" style="margin-top:8px"><input id="o-d" type="number" inputmode="numeric" min="1" max="31" placeholder="Day" aria-label="Day"><select id="o-mo" aria-label="Month"><option value="">Month</option>${MONTHS_LONG.map((m, i) => `<option value="${i}">${m}</option>`).join('')}</select><input id="o-y" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="Year" aria-label="Year"></div>
      <p class="tiny muted" id="o-saveas" style="margin-top:6px"></p></div>
    <div class="obsline"><span class="ol-k">${I('map-pin')}Where</span><span class="ol-v"><span class="loc" id="o-loc"></span></span><button type="button" class="linkbtn" data-open="o-wherebox">Change</button></div>
    <div class="obsbox hidden" id="o-wherebox">
      <button type="button" class="btn btn-block" id="o-here">${I('locate-fixed')} Use current location</button>
      <select id="o-reg" style="margin-top:8px" aria-label="Island, district or state">${regionOptions(o.island_code || o.district_code || o.state_code || '', { blank: 'Island, district or state' })}</select>
      <input id="o-place" style="margin-top:8px" placeholder="Place name (optional)" value="${esc(o.location_name || '')}"></div>`}
    <div class="fld" style="margin-top:14px"><label for="o-notes">Notes</label><textarea id="o-notes" rows="2" maxlength="4000" placeholder="Optional">${esc(o.notes || '')}</textarea></div>
    <details class="more obs-more"><summary>More details <span class="muted">(optional)</span></summary>
      <div class="fld"><label>How sure are you?</label>${seg('id_confidence', CONF, o.id_confidence)}</div>
      <div class="fld"><label>What did you find?</label>${seg('evidence', EVIDENCE, o.evidence)}</div>
      <div class="grid2"><div class="fld"><label for="o-stage">Life stage</label>${sel('o-stage', ['Egg', 'Hatchling', 'Tadpole', 'Juvenile', 'Subadult', 'Adult', 'Unknown'], o.life_stage)}</div>
        <div class="fld"><label for="o-sex">Sex</label>${sel('o-sex', SEXES, o.sex)}</div></div>
      <div class="fld"><label>Condition</label>${seg('mortality', MORTALITY, o.mortality)}</div>
      <div class="fld"><label>Wild or captive?</label>${seg('origin', ORIGIN, o.origin)}</div>
      <div class="grid2"><div class="fld"><label for="o-hab">Habitat</label>${sel('o-hab', HABITATS, o.habitat)}</div><div class="fld"><label for="o-micro">Microhabitat</label>${sel('o-micro', MICROHABITATS, o.microhabitat)}</div></div>
      <div class="grid2"><div class="fld"><label for="o-beh">Behaviour</label>${sel('o-beh', BEHAVIOURS, o.behaviour)}</div><div class="fld"><label for="o-act">Activity</label>${sel('o-act', ACTIVITY, o.activity)}</div></div>
      <div class="grid2"><div class="fld"><label for="o-wx">Weather</label>${sel('o-wx', WEATHER, o.weather)}</div><div class="fld"><label for="o-temp">Temperature °C</label><input id="o-temp" type="number" step="0.1" min="-20" max="60" value="${o.temperature_c ?? ''}"></div></div>
      ${ses ? `<div class="fld"><label for="o-time">Date & time</label><input id="o-time" type="datetime-local" value="${toLocalInput(o.observed_at)}"></div>`
        : `<div class="fld"><label for="o-clock">Time <span class="muted">(if you know it)</span></label><input id="o-clock" type="time" value="${!isNew && precOf(o) === 'day' ? toLocalInput(o.observed_at).slice(11, 16) : ''}"></div>`}
      <div class="fld"><label>Position</label><div class="grid2"><input id="o-lat" inputmode="decimal" placeholder="Latitude" value="${o.lat ?? ''}"><input id="o-lng" inputmode="decimal" placeholder="Longitude" value="${o.lng ?? ''}"></div>
        ${ses ? `<input id="o-place" style="margin-top:6px" placeholder="Place name" value="${esc(o.location_name || '')}"><button type="button" class="btn btn-ghost btn-sm" id="o-regps" style="margin-top:6px">${I('crosshair')} Use current GPS</button>` : ''}</div>
      <div class="fld"><label>Who can see the exact location?</label>${seg('privacy', PRIVACY, o.privacy)}<p class="tiny muted" style="margin-top:4px" id="o-privnote"></p></div>
    </details>
    <button class="btn btn-primary btn-block" id="o-save" style="margin-top:16px;min-height:54px;font-size:16px">${I('check')} ${isNew ? 'Save' : 'Save changes'}</button>
    ${!isNew && !locked ? `<button class="btn btn-ghost btn-block" id="o-del" style="margin-top:8px;color:var(--red)">${I('trash-2')} Delete</button>` : ''}
    <p class="tiny muted" style="text-align:center;margin-top:10px">Never handle an animal to record it. A photo from a safe distance is enough.</p>`,
  () => { for (const u of blobUrls.values()) URL.revokeObjectURL(u); blobUrls.clear(); });

  const body = $('sheetbody');
  body.querySelectorAll('[data-seg]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    o[g.dataset.seg] = b.dataset.k; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    if (g.dataset.seg === 'mortality') {   // the Alive / Road-killed switch and Condition under More details stay in step
      body.querySelectorAll('[data-seg="mortality"]').forEach((m) => m.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.k === b.dataset.k)));
      if (b.dataset.k === 'roadkill') { if (!o.microhabitat) { o.microhabitat = 'road'; if ($('o-micro')) $('o-micro').value = 'road'; } }
      else if (!b.dataset.k && o.behaviour === 'dead') { o.behaviour = ''; if ($('o-beh')) $('o-beh').value = ''; }
      if (isNew && $('o-title')) $('o-title').textContent = b.dataset.k === 'roadkill' ? 'New road-kill' : 'New observation';
    }
    if (g.dataset.seg === 'privacy') U.lsSet('hw_privacy', b.dataset.k);
    if (g.dataset.seg === 'mortality' && b.dataset.k && !o.behaviour) { o.behaviour = 'dead'; $('o-beh').value = 'dead'; }
    privNote();
  }));
  const privNote = () => { const s = sp(); $('o-privnote').textContent = s?.sensitive ? 'This species is sensitive: its public location is always blurred, whatever you choose.' : o.privacy === 'public' ? 'Shown on the public map once it is not rejected.' : o.privacy === 'restricted' ? 'Counts in public statistics; only reviewers see the exact point.' : 'Only you and reviewers see it.'; };
  privNote();
  const bindSpecies = () => {
    $('o-chg') && ($('o-chg').onclick = () => { o.species_id = null; $('o-spbox').innerHTML = speciesBlock(); bindSpecies(); $('o-sp').focus(); });
    const inp = $('o-sp'); if (!inp) return;
    const ta = $('o-ta'), here = new Set(S.checklist);
    inp.oninput = () => {
      o.species_text = inp.value.trim();
      const q = inp.value.trim().toLowerCase();
      if (q.length < 2) { ta.classList.add('hidden'); return; }
      const hits = S.index.filter((s) => s.common.toLowerCase().includes(q) || s.sci.toLowerCase().includes(q) || (s.family || '').toLowerCase().includes(q) || (s.genus || '').toLowerCase().startsWith(q))
        .sort((a, b) => (here.has(b.id) - here.has(a.id)) || a.common.localeCompare(b.common)).slice(0, 12);
      ta.innerHTML = hits.map((s) => `<button type="button" data-sid="${esc(s.id)}"><b>${esc(s.common)}</b> <i class="muted">${esc(s.sci)}</i><br><span class="tiny muted">${esc(s.family)}${here.has(s.id) ? ' · on this region’s checklist' : ''}</span></button>`).join('')
        + `<button type="button" data-sid=""><b>Keep “${esc(inp.value.trim())}”</b><br><span class="tiny muted">Unidentified / not in the list. A reviewer can identify it.</span></button>`;
      ta.classList.remove('hidden');
    };
    ta.onclick = (e) => {
      const b = e.target.closest('[data-sid]'); if (!b) return;
      if (b.dataset.sid) { o.species_id = b.dataset.sid; o.species_text = ''; if (byId(o.species_id)?.sensitive && o.privacy === 'public') { o.privacy = 'restricted'; body.querySelector('[data-seg=privacy]').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.k === 'restricted')); } }
      else { o.id_confidence = o.id_confidence === 'certain' ? 'possible' : o.id_confidence; body.querySelector('[data-seg=id_confidence]').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.k === o.id_confidence)); }
      $('o-spbox').innerHTML = speciesBlock(); bindSpecies(); privNote();
    };
  };
  bindSpecies();
  $('o-minus').onclick = () => { $('o-count').value = Math.max(0, (+$('o-count').value || 0) - 1); };
  $('o-plus').onclick = () => { $('o-count').value = (+$('o-count').value || 0) + 1; };
  const paintLoc = () => {
    const rn = regionName(o.island_code || o.district_code || o.state_code);
    if (!ses) {   // one compact line; the details sit behind "Change"
      $('o-loc').innerHTML = o.lat != null ? `${esc(o.location_name || rn || 'Current location')}${o.accuracy_m != null ? ` <span class="tiny muted">±${o.accuracy_m} m</span>` : ''}`
        : o._nogps ? (rn ? esc(o.location_name || rn) : '<span class="muted">Not set</span>') : '<span class="muted">Getting position…</span>';
      if ($('o-reg') && !o._regManual) $('o-reg').value = o.island_code || o.district_code || o.state_code || '';
      return;
    }
    $('o-loc').innerHTML = o.lat != null
      ? `${I('map-pin')}<span class="grow"><b>${esc(o.location_name || regionName(o.island_code || o.district_code || o.state_code) || 'Location saved')}</b><br><span class="tiny muted">${(+o.lat).toFixed(5)}, ${(+o.lng).toFixed(5)}${o.elevation_m != null ? ` · ${o.elevation_m} m` : ''}</span></span>${o.accuracy_m != null ? `<span class="acc ${o.accuracy_m <= 10 ? 'good' : o.accuracy_m <= 30 ? 'ok' : 'poor'}">±${o.accuracy_m} m</span>` : ''}`
      : `${I('locate-fixed')}<span>${!ses && o._nogps ? 'No position saved for a past date. Choose the island or district, or tap Use current location if you are still there.' : 'Getting GPS position…'}</span>`;
    if ($('o-reg') && !o._regManual) $('o-reg').value = o.island_code || o.district_code || o.state_code || '';
  };
  paintLoc();
  // keep improving the position for the first minute while the form is open (unless edited by hand)
  if (isNew) {
    const opened = Date.now();
    const better = (f) => {
      if (!f || o._manual || Date.now() - opened > 60000 || !$('o-loc')) return Geo.stop(better);
      if (o._nogps) { o._gps = { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }; return; }
      if (o.accuracy_m == null || f.acc < o.accuracy_m - 1) {
        const first = o.lat == null;
        Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }); $('o-lat').value = o.lat; $('o-lng').value = o.lng; paintLoc();
        if (first || !o.state_code) placeOf(f).then((r) => { Object.assign(o, r); paintLoc(); if (!o.location_name) U.placeName(f.lat, f.lng).then((n) => { if (n && !o.location_name && $('o-loc')) { o.location_name = n; $('o-place').value = n; paintLoc(); } }); });
      }
    };
    Geo.start(better);
  }
  if (isNew && o.lat != null && !o.location_name) U.placeName(o.lat, o.lng).then((n) => { if (n && !o.location_name && !o._nogps && $('o-loc')) { o.location_name = n; $('o-place').value = n; paintLoc(); } });
  // single observation: region, current location and a date that can be rough (year / month / day / not known)
  let dunno = false;
  const pad0 = (d) => { $('o-y').value = d.getFullYear(); $('o-mo').value = d.getMonth(); $('o-d').value = d.getDate(); };
  const whenOf = () => {
    if (dunno) return { t: new Date(), p: 'none' };
    const y = parseInt($('o-y').value, 10), mo = $('o-mo').value, d = parseInt($('o-d').value, 10), now = new Date();
    if (!y || y < 1900 || y > now.getFullYear()) return { err: 'Add the year, or tap Don’t remember' };
    if (mo === '') return { t: new Date(y, 0, 1, 12), p: 'year' };
    if (!d) return { t: new Date(y, +mo, 1, 12), p: 'month' };
    if (d < 1 || d > new Date(y, +mo + 1, 0).getDate()) return { err: 'That day is not in that month' };
    const clock = $('o-clock')?.value, isToday = y === now.getFullYear() && +mo === now.getMonth() && d === now.getDate();
    if (clock) { const [hh, mm] = clock.split(':').map(Number); return { t: new Date(y, +mo, d, hh, mm), p: 'day', today: isToday }; }
    const orig = new Date(o.observed_at);
    if (!isNew && orig.getFullYear() === y && orig.getMonth() === +mo && orig.getDate() === d) return { t: orig, p: 'day', today: isToday };
    return { t: isToday ? now : new Date(y, +mo, d, 12), p: 'day', today: isToday };
  };
  const paintWhen = () => {
    if (!$('o-saveas')) return;
    const w = whenOf();
    ['o-y', 'o-mo', 'o-d'].forEach((k) => ($(k).disabled = dunno));
    $('o-dunno').setAttribute('aria-pressed', dunno); $('o-today').setAttribute('aria-pressed', !dunno && w.today === true && !$('o-clock')?.value);
    const lbl = w.err ? '' : w.p === 'none' ? 'Date not known' : (w.p === 'day' && w.today ? 'Today, ' : '') + fmtObsDate({ observed_at: w.t.toISOString(), date_precision: w.p });
    $('o-saveas').innerHTML = w.err ? esc(w.err) : 'Fill in only what you remember.';
    $('o-whensum').innerHTML = w.err ? `<span style="color:var(--red)">${esc(w.err)}</span>` : esc(lbl);
    const keep = isNew && !o._explicit && !o._manual && w.p === 'day' && w.today;
    if (isNew && !ses && !keep && !o._explicit && !o._manual) { o._nogps = true; if (o.lat != null) { o._gps = { lat: o.lat, lng: o.lng, accuracy_m: o.accuracy_m, elevation_m: o.elevation_m }; Object.assign(o, { lat: null, lng: null, accuracy_m: null, elevation_m: null }); $('o-lat').value = $('o-lng').value = ''; paintLoc(); }
      if (!o._placeTyped && $('o-place').value) { o._autoPlace = $('o-place').value; $('o-place').value = ''; o.location_name = ''; } }
    else if (isNew && !ses && keep && o._nogps) { o._nogps = false; if (o._gps) { Object.assign(o, o._gps); $('o-lat').value = o.lat ?? ''; $('o-lng').value = o.lng ?? ''; } if (o._autoPlace && !o._placeTyped) { $('o-place').value = o.location_name = o._autoPlace; } paintLoc(); }
  };
  if (!ses) {
    body.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { const x = $(b.dataset.open); x.classList.toggle('hidden'); b.textContent = x.classList.contains('hidden') ? 'Change' : 'Done'; }));
    if (isNew) pad0(new Date());
    else if (precOf(o) === 'none') dunno = true;
    else { const d = new Date(o.observed_at); $('o-y').value = d.getFullYear(); if (precOf(o) !== 'year') $('o-mo').value = d.getMonth(); if (precOf(o) === 'day') $('o-d').value = d.getDate(); }
    ['o-y', 'o-mo', 'o-d', 'o-clock'].forEach((k) => $(k) && ($(k).oninput = $(k).onchange = paintWhen));
    $('o-today').onclick = () => { dunno = false; pad0(new Date()); if ($('o-clock')) $('o-clock').value = ''; paintWhen(); };
    $('o-dunno').onclick = () => { dunno = !dunno; paintWhen(); };
    $('o-reg').onchange = (e) => { o._regManual = true; setRegionCodes(o, e.target.value); paintLoc(); };
    $('o-here').onclick = async () => {
      o._explicit = true; o._nogps = false; paintLoc();
      const f = await Geo.once(0); if (!f) return toast('No GPS fix. Check that location is allowed.');
      o._regManual = false;
      Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }, await placeOf(f));
      $('o-lat').value = o.lat; $('o-lng').value = o.lng; paintLoc();
    };
    paintWhen();
  }
  $('o-regps') && ($('o-regps').onclick = async () => {
    const f = await Geo.once(0); if (!f) return toast('No GPS fix');
    Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }, await placeOf(f));
    $('o-lat').value = o.lat; $('o-lng').value = o.lng; paintLoc();
  });
  const manualPos = () => {
    const la = parseFloat($('o-lat').value), ln = parseFloat($('o-lng').value);
    if (Number.isFinite(la) && Number.isFinite(ln) && (la !== o.lat || ln !== o.lng)) { o._manual = true; Object.assign(o, { lat: la, lng: ln, accuracy_m: null, elevation_m: null }); placeOf({ lat: la, lng: ln }).then((r) => { Object.assign(o, r); paintLoc(); }); }
  };
  $('o-lat').onchange = manualPos; $('o-lng').onchange = manualPos;
  $('o-place').oninput = () => { o._placeTyped = true; o.location_name = $('o-place').value.trim(); };
  // photos
  const paintPhotos = async () => {
    const all = [...existingPhotos, ...o._photos.filter((p) => !existingPhotos.some((e) => e.id === p.id))];
    const parts = await Promise.all(all.map(async (p) => `<div class="ph"><img src="${esc(await photoSrc(p))}" alt="">${p.saved ? '' : `<button type="button" class="rm" data-rm="${p.id}" aria-label="Remove photo">×</button>`}
      <select data-feat="${p.id}" ${p.saved ? 'disabled' : ''}>${Object.entries(FEATURES).map(([k, l]) => `<option value="${k}" ${k === (p.feature || '') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`));
    $('o-photos').innerHTML = parts.join('') + `<label class="add" for="photo-in" title="Add photos">${I('camera')}</label>`;
  };
  paintPhotos();
  const rmBlobs = [];   // deleted from the phone only when the change is saved
  $('o-photos').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { o._photos = o._photos.filter((p) => p.id !== b.dataset.rm); rmBlobs.push(b.dataset.rm); paintPhotos(); } };
  $('o-photos').onchange = (e) => { const s = e.target.closest('[data-feat]'); if (s) { const p = o._photos.find((x) => x.id === s.dataset.feat); if (p) p.feature = s.value; } };
  $('photo-in').value = '';
  $('photo-in').onchange = async (e) => {
    for (const file of [...e.target.files].slice(0, 10)) {
      try {
        const r = await U.processPhoto(file), id = U.uid();
        await U.photoStore.put(id, r.blob);
        o._photos.push({ id, feature: '', taken_at: r.taken_at, width: r.width, height: r.height, size_bytes: r.size_bytes, lat: r.exif_lat ?? o.lat, lng: r.exif_lng ?? o.lng });
        if (!ses && isNew && !o._exifUsed && (r.exif_date || r.exif_lat != null)) await useExif(r);
      } catch (er) { toast('Photo: ' + er.message); }
    }
    e.target.value = ''; paintPhotos();
  };
  /** a photo taken earlier: fill When (and Where, if the camera saved GPS) from it, unless the user already set them */
  async function useExif(r) {
    const w = whenOf(), msgs = [];
    if (r.exif_date && !w.err && w.today && !(new Date(r.taken_at).toDateString() === new Date().toDateString())) {
      const d = new Date(r.taken_at); dunno = false; pad0(d); if ($('o-clock')) $('o-clock').value = d.toTimeString().slice(0, 5); paintWhen(); msgs.push('date');
    }
    if (r.exif_lat != null && !o._regManual && !o._placeTyped) {
      o._explicit = true; o._manual = true; o._nogps = false;   // stop the live GPS from replacing the photo's position
      Object.assign(o, { lat: r.exif_lat, lng: r.exif_lng, accuracy_m: null, elevation_m: null }, await placeOf({ lat: r.exif_lat, lng: r.exif_lng, acc: 50 }));
      if ($('o-lat')) { $('o-lat').value = o.lat; $('o-lng').value = o.lng; } paintLoc(); msgs.push('place');
    }
    if (msgs.length) { o._exifUsed = true; toast(`${msgs.join(' and ').replace(/^./, (c) => c.toUpperCase())} taken from the photo. Tap Change to correct.`, 5000); }
  }
  // save
  $('o-save').onclick = async () => {
    manualPos();
    const typed = $('o-sp')?.value.trim() || '';
    if (!o.species_id) o.species_text = typed;
    if (!o.species_id && !o.species_text) { toast('Choose a species, or type what you think it is'); return $('o-sp')?.focus(); }
    let t, prec = 'day';
    if (ses) t = $('o-time').value ? new Date($('o-time').value) : new Date(o.observed_at);
    else { const w = whenOf(); if (w.err) return toast(w.err); t = w.t; prec = w.p; }
    if (prec !== 'none' && t > new Date(Date.now() + 5 * 60000)) return toast('The date is in the future');
    o.date_precision = prec;
    Object.assign(o, {
      count: Math.max(0, parseInt($('o-count').value, 10) || 0), observed_at: t.toISOString(), life_stage: $('o-stage').value, sex: $('o-sex').value,
      habitat: $('o-hab').value, microhabitat: $('o-micro').value, behaviour: $('o-beh').value, activity: $('o-act').value, weather: $('o-wx').value,
      temperature_c: $('o-temp').value === '' ? null : +$('o-temp').value, notes: $('o-notes').value.trim(), location_name: $('o-place').value.trim() || (ses ? o.location_name : ''),
    });
    if (!ses && $('o-reg').value && o._regManual) setRegionCodes(o, $('o-reg').value);
    if (o.lat == null && (ses || !o._nogps)) {   // GPS hadn't answered yet: use the last fix, else the session start
      const g = Geo.last && Date.now() - Geo.last.t < 120000 ? Geo.last : null;
      if (g) Object.assign(o, { lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), accuracy_m: Math.round(g.acc), elevation_m: elev(g) }, await placeOf(g));
      else if (ses && ses.lat != null) Object.assign(o, { lat: ses.lat, lng: ses.lng, accuracy_m: ses.start_accuracy_m, state_code: ses.state_code, district_code: ses.district_code, island_code: ses.island_code });
    }
    if (!o.region_code) o.region_code = o.state_code || null;
    const clean = cleanObs(o);
    rmBlobs.forEach((id) => U.photoStore.del(id));
    if (ses) {
      const x = SES(); if (!x) { closeSheet(); return toast('The session has ended'); }
      const i = x.observations.findIndex((y) => y.id === clean.id);
      i >= 0 ? (x.observations[i] = clean) : x.observations.push(clean);
      saveSES(x); closeSheet(); if (S.view === 'submit') { if (x.stopped) renderSubmit(); else paintRows(); }
    } else {
      closeSheet();
      await queue({ kind: 'obs', id: clean.id, observation: clean });
      toast(isNew ? 'Observation saved' : 'Changes saved'); rerender();
    }
  };
  $('o-del') && ($('o-del').onclick = async () => {
    if (!confirm('Delete this observation?')) return;
    for (const p of o._photos) U.photoStore.del(p.id);
    if (ses) { const x = SES(); x.observations = x.observations.filter((y) => y.id !== o.id); saveSES(x); closeSheet(); renderSubmit(); return; }
    closeSheet();
    const pendingOnly = outbox().some((x) => x.kind === 'obs' && x.id === o.id) && !S.myObs.some((y) => y.id === o.id);
    if (pendingOnly) { saveOutbox(outbox().filter((x) => !(x.kind === 'obs' && x.id === o.id))); paintSync(); }
    else await queue({ kind: 'del_obs', id: o.id });
    toast('Observation deleted'); rerender();
  });
}
const OBS_KEYS = ['id', 'trip_id', 'species_id', 'species_text', 'count', 'lat', 'lng', 'accuracy_m', 'elevation_m', 'observed_at', 'region_code', 'state_code', 'district_code', 'island_code',
  'location_name', 'life_stage', 'sex', 'notes', 'photos', 'id_confidence', 'evidence', 'mortality', 'origin', 'habitat', 'microhabitat', 'behaviour', 'activity', 'weather', 'temperature_c', 'privacy', 'date_precision', '_photos'];
const cleanObs = (o) => Object.fromEntries(OBS_KEYS.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
function toLocalInput(iso) { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }


function openObsDetail(id) {
  const o = allMyObs().find((x) => x.id === id); if (!o) return;
  const s = byId(o.species_id), orig = o.original_species_id || o.original_species_text;
  const changed = !o._pending && orig && (o.original_species_id !== o.species_id || (o.original_species_text || '') !== (o.species_text || ''));
  const origName = o.original_species_id ? (byId(o.original_species_id)?.common || o.original_species_id) : o.original_species_text;
  const reviews = (o.reviews || []).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const ACT = { verify: 'Verified', reject: 'Rejected', needs_id: 'Marked “needs identification”', more_info: 'Asked for more information', suggest_id: 'Suggested an identification', reidentify: 'Changed the identification', duplicate: 'Marked as duplicate', comment: 'Comment', reopen: 'Re-opened for review' };
  const photos = [...new Set([...(o.photo_rows || []).map((p) => p.url), ...(o.photos || [])])];
  const dl = (k, v) => (v || v === 0 ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '');
  openSheet(`<div class="row" style="justify-content:space-between">${o._pending ? `<span class="badge">${I('cloud-upload')} Not uploaded yet</span>` : statusBadge(o.review_status)}<span class="tiny muted">${esc(PRIVACY[o.privacy]?.split(' (')[0] || '')}</span></div>
    <h2 style="margin-top:8px">${esc(spName(o))}${o.count > 1 ? ` ×${o.count}` : ''}</h2>${s ? `<div class="sci"><i>${esc(s.sci)}</i> · ${esc(s.family)}</div>` : ''}
    ${o.review_note ? `<div class="note">${I('message-square')}<span><b>Reviewer:</b> ${esc(o.review_note)}</span></div>` : ''}
    ${changed ? `<div class="note" style="background:var(--blue-soft)">${I('history')}<span>You recorded <b>${esc(origName)}</b>. A reviewer changed the identification; your original is kept.</span></div>` : ''}
    ${photos.length ? `<div class="gallery">${photos.map((u) => `<img src="${esc(u)}" alt="">`).join('')}</div>` : ''}
    <dl class="kvgrid">${dl('When', precOf(o) === 'day' ? fmtDT(o.observed_at) : fmtObsDate(o))}${dl('Where', [o.location_name, regionName(o.island_code), regionName(o.district_code), regionName(o.state_code)].filter(Boolean).join(' · '))}
      ${o.lat != null ? `<dt>GPS</dt><dd>${(+o.lat).toFixed(5)}, ${(+o.lng).toFixed(5)}${o.accuracy_m != null ? ` ±${Math.round(o.accuracy_m)} m` : ''}${o.elevation_m != null ? ` · ${Math.round(o.elevation_m)} m` : ''}</dd>` : ''}
      ${dl('Evidence', EVIDENCE[o.evidence])}${dl('Confidence', CONF[o.id_confidence])}${dl('Life stage', cap(o.life_stage))}${dl('Sex', cap(o.sex))}${dl('Condition', o.mortality ? MORTALITY[o.mortality] : '')}
      ${dl('Origin', o.origin && o.origin !== 'wild' ? ORIGIN[o.origin] : '')}${dl('Habitat', cap(o.habitat))}${dl('Microhabitat', cap(o.microhabitat))}${dl('Behaviour', cap(o.behaviour))}${dl('Activity', cap(o.activity))}
      ${dl('Weather', cap(o.weather))}${o.temperature_c != null ? dl('Temperature', o.temperature_c + ' °C') : ''}${dl('Notes', o.notes)}${o.trip_id ? `<dt>Session</dt><dd><button class="linkbtn" id="d-ses">Open session</button></dd>` : ''}</dl>
    ${reviews.length ? `<h4 style="margin-top:14px">Review history</h4><div class="hist">${reviews.map((r) => `<div><b>${esc(ACT[r.action] || r.action)}</b>${r.to_species_id ? ` → ${esc(byId(r.to_species_id)?.common || r.to_species_id)}` : ''}<br><span class="tiny muted">${fmtDT(r.created_at)}${r.reviewer_name ? ' · ' + esc(r.reviewer_name) : ''}</span>${r.comment ? `<br>${esc(r.comment)}` : ''}</div>`).join('')}</div>` : ''}
    ${!o._pending && ['more_info', 'needs_id'].includes(o.review_status) ? `<div class="fld"><label for="d-reply">Reply to the reviewer</label><textarea id="d-reply" rows="2" placeholder="Extra details, where the photos were taken, what you saw…"></textarea><button class="btn btn-ghost btn-sm" id="d-send" style="margin-top:6px">${I('message-square')} Send reply</button></div>` : ''}
    <div class="row" style="gap:8px;margin-top:16px">${o._live ? `<button class="btn btn-primary grow" id="d-rec">Open session</button>` : `<button class="btn btn-primary grow" id="d-edit">${I('pencil')} Edit</button>`}
      ${o.review_status !== 'verified' && !o._live ? `<button class="btn btn-ghost" id="d-del" style="color:var(--red)">${I('trash-2')}</button>` : ''}</div>
    ${o.review_status === 'verified' ? '<p class="tiny muted" style="margin-top:6px">Verified records can’t be deleted. Ask a reviewer if something is wrong.</p>' : ''}`);
  $('d-ses') && ($('d-ses').onclick = () => { closeSheet(); if (o._live) show('submit'); else openSessionDetail(o.trip_id); });
  $('d-rec') && ($('d-rec').onclick = () => { closeSheet(); show('submit'); });
  $('d-edit') && ($('d-edit').onclick = () => { closeSheet(); openObservation({ edit: o }); });
  $('d-del') && ($('d-del').onclick = async () => {
    if (!confirm('Delete this observation?')) return;
    closeSheet();
    const pendingOnly = !S.myObs.some((y) => y.id === o.id);
    if (pendingOnly) { saveOutbox(outbox().filter((x) => !(x.kind === 'obs' && x.id === o.id))); for (const p of o._photos || []) U.photoStore.del(p.id); paintSync(); }
    else await queue({ kind: 'del_obs', id: o.id });
    toast('Observation deleted'); rerender();
  });
  $('d-send') && ($('d-send').onclick = async () => {
    const t = $('d-reply').value.trim(); if (!t) return;
    try { await api.commentOnObservation(o.id, t); toast('Reply sent to the reviewers'); closeSheet(); await loadMine(); rerender(); } catch (e) { toast(HW.isNetError(e) ? 'No connection. Try again when online.' : e.message, 5000); }
  });
}
// ── share a checklist as an image (Instagram / Facebook / WhatsApp) ──
const SHARE_FORMATS = { post: { w: 1080, h: 1350, label: 'Post 4:5' }, story: { w: 1080, h: 1920, label: 'Story 9:16' }, square: { w: 1080, h: 1080, label: 'Square' } };
function shareChecklistImage(s, obs) {
  let fmt = U.lsGet('hw_share_fmt', 'post'); if (!SHARE_FORMATS[fmt]) fmt = 'post';
  openSheet(`<h3>Share as an image</h3><p class="small muted" style="margin:4px 0 10px">Sized for Instagram, Facebook and WhatsApp. It shows the island or district, never your exact point.</p>
    <div class="seg" id="sh-fmt">${Object.entries(SHARE_FORMATS).map(([k, f]) => `<button data-k="${k}" class="${k === fmt ? 'on' : ''}">${f.label}</button>`).join('')}</div>
    <div class="shprev"><img id="sh-img" alt="Preview of the image"></div>
    <button class="btn primary btn-block" id="sh-go" style="margin-top:10px">${I('upload')} Share</button>
    <button class="btn btn-block" id="sh-dl" style="margin-top:8px">${I('download')} Save the image</button>`);
  let blob = null;
  const paint = async () => { blob = await checklistCard(s, obs, SHARE_FORMATS[fmt]); const u = URL.createObjectURL(blob); const im = $('sh-img'); if (im) { if (im.src) URL.revokeObjectURL(im.src); im.src = u; } };
  $('sh-fmt').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; fmt = b.dataset.k; U.lsSet('hw_share_fmt', fmt); $('sh-fmt').querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x === b)); paint(); };
  const name = () => `herpwatch-${(s.started_at || '').slice(0, 10)}-${fmt}.png`;
  $('sh-dl').onclick = () => blob && U.download(name(), blob, 'image/png');
  $('sh-go').onclick = async () => {
    if (!blob) return;
    const file = new File([blob], name(), { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'My HerpWatch checklist' }); else { U.download(name(), blob, 'image/png'); toast('Image saved. Post it from your gallery.'); } } catch {}
  };
  paint();
}
/** draws the card on a canvas; the type gets smaller (down to ~15 px) and splits into columns so every species fits */
async function checklistCard(s, obs, { w, h }) {
  try { await Promise.all([document.fonts.load('600 30px Inter'), document.fonts.load('italic 400 24px Inter'), document.fonts.load('700 60px Inter')]); } catch {}
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const INK = '#1b2430', MUTED = '#5f6b78', BLUE = '#2b5d8c', RUF = '#a24b1f', LINE = '#e3e8ee', BG = '#f6f7f9';
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const P = 64;
  // what was found: live animals per species, road-kills counted apart; grouped Snakes first, then lizards … frogs, toads
  const live = obs.filter((o) => o.mortality !== 'roadkill'), rk = obs.filter((o) => o.mortality === 'roadkill');
  const ents = packEntries(s.pack || PACK()) || [], entOf = Object.fromEntries(ents.map((e) => [e.id, e]));
  const seen = new Map();
  for (const o of obs) {
    const k = o.species_id || 'x:' + o.species_text, cur = seen.get(k) || { o, n: 0, d: 0, x: false };
    if (o.mortality === 'roadkill') cur.d += +o.count || 1; else { cur.n += o._x ? 0 : +o.count || 0; cur.x = cur.x || !!o._x || !cur.n; }
    seen.set(k, cur);
  }
  const CORD = Object.keys(CATS);
  const rows0 = [...seen.values()].map(({ o, n, d, x }) => {
    const e = entOf[o.species_id], sp = byId(o.species_id);
    return { cat: catOf(e || { id: o.species_id, group: sp?.group }), ord: e?.n ?? 1e6, common: sp?.common || o.species_text || 'Unidentified', sci: sp?.sci || '', end: isEnd(e?.tag), n: d && !n && !x ? '' : x && !n ? 'X' : String(n || 1), d };
  }).sort((p, q) => CORD.indexOf(p.cat) - CORD.indexOf(q.cat) || p.ord - q.ord);
  const groups = CORD.map((k) => [k, rows0.filter((r) => r.cat === k)]).filter(([, l]) => l.length);
  const rows = groups.flatMap(([k, l]) => [{ head: `${CATS[k]} · ${l.length}` }, ...l]);
  const spp = new Set(live.map((o) => o.species_id || o.species_text)).size;
  const BAND = P + (groups.length ? 420 : 300);
  g.fillStyle = INK; g.fillRect(0, 0, w, BAND);
  g.fillStyle = BLUE; g.fillRect(0, BAND - 8, w, 8);
  // header: the Scale logo on its slate tile, the name, date and place
  g.save(); g.translate(P, P); g.fillStyle = '#2a3646'; g.beginPath(); g.roundRect(0, 0, 92, 92, 22); g.fill();
  g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.translate(10, 10); g.scale(3, 3); g.lineWidth = 1.7;
  g.stroke(new Path2D('M12 3l7.5 4.3v9.4L12 21l-7.5-4.3V7.3z')); g.stroke(new Path2D('M12 7.5v9')); g.stroke(new Path2D('M8.6 9.5 12 7.5l3.4 2')); g.restore();
  const date = new Date(s.started_at), X0 = P + 120;
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#8fb3d6'; g.font = '700 22px Inter, sans-serif'; g.fillText('HERPWATCH  ·  ' + (s.survey_type && SURVEY_TYPES[s.survey_type] ? SURVEY_TYPES[s.survey_type].toUpperCase() : 'CHECKLIST'), X0, P + 22);
  g.fillStyle = '#fff'; g.font = '700 46px Inter, sans-serif'; g.fillText(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), X0, P + 66);
  const place = [regionName(s.island_code), regionName(s.district_code), regionName(s.state_code)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2).join(', ') || packName();
  g.fillStyle = '#b9c4d0'; g.font = '500 26px Inter, sans-serif'; g.fillText(fitText(g, place, w - X0 - P), X0, P + 100);
  // stats row
  const stats = [[spp, 'species'], [live.reduce((a, o) => a + (o._x ? 0 : +o.count || 0), 0), 'animals'], [`${Math.round(s.duration_min || 0)}`, 'minutes']];
  if (s.distance_km != null && +s.distance_km > 0) stats.push([(+s.distance_km).toFixed(1), 'km']);
  if (rk.length) stats.push([rk.reduce((a, o) => a + (+o.count || 1), 0), 'road-killed']);
  let y = P + 150; const sw = (w - P * 2) / stats.length;
  stats.forEach(([n, l], i) => { const x = P + i * sw; g.fillStyle = l === 'road-killed' ? '#ff9a8c' : '#fff'; g.font = '700 54px Inter, sans-serif'; g.fillText(String(n), x, y + 50); g.fillStyle = '#b9c4d0'; g.font = '500 22px Inter, sans-serif'; g.fillText(l, x, y + 80); });
  // groups row: silhouette, species count and name for each group found (Snakes first)
  if (groups.length) {
    const gy = P + 268, gh = 96, gw = (w - P * 2) / Math.min(groups.length, 5), two = groups.length > 5;
    groups.forEach(([k, l], i) => {
      const col = i % (two ? Math.ceil(groups.length / 2) : 5), row = two ? Math.floor(i / Math.ceil(groups.length / 2)) : 0;
      const cw = two ? (w - P * 2) / Math.ceil(groups.length / 2) : gw, x = P + col * cw, yy = gy + row * (gh / (two ? 1.9 : 1));
      const sc = two ? 0.62 : 0.85;
      g.save(); g.translate(x, yy); g.scale(sc, sc); g.fillStyle = '#8fb3d6';
      for (const m of (CAT_ICON[k] || '').matchAll(/<path d="([^"]+)"([^>]*)\/>/g)) { if (/fill="none"/.test(m[2])) { g.strokeStyle = '#8fb3d6'; g.lineWidth = 2.4; g.stroke(new Path2D(m[1])); } else g.fill(new Path2D(m[1])); }
      g.restore();
      const tx = x + 64 * sc + 10;
      g.fillStyle = '#fff'; g.font = `700 ${two ? 32 : 38}px Inter, sans-serif`; g.fillText(String(l.length), tx, yy + (two ? 30 : 32));
      if (two) { const nw = g.measureText(String(l.length)).width; g.fillStyle = '#b9c4d0'; g.font = '500 20px Inter, sans-serif'; g.fillText(fitText(g, CATS[k].toLowerCase(), cw - (tx - x) - nw - 18), tx + nw + 8, yy + 30); }
      else { g.fillStyle = '#b9c4d0'; g.font = '500 20px Inter, sans-serif'; g.fillText(fitText(g, CATS[k].toLowerCase(), cw - (tx - x) - 8), tx, yy + 60); }
    });
  }
  y = BAND + 40;
  const foot = 110, avail = h - y - foot - P / 3;
  let fit = null;
  for (let size = 40; size >= 11 && !fit; size -= 1) for (const two of [true, false]) {
    if (fit || (two && size < 16)) continue;
    for (const cols of [1, 2, 3, 4]) {
      if ((cols > 1 && size > 26) || (cols > 2 && size > 22) || (cols > 3 && size > 16)) break;
      const lh = two ? size * 2.2 : size * 1.42, per = Math.floor(avail / lh);
      if (per * cols >= rows.length + cols) { fit = { size, cols, two, lh, per: Math.ceil(rows.length / cols) }; break; }
    }
  }
  if (!fit) fit = { size: 11, cols: 4, two: false, lh: 15.6, per: Math.floor(avail / 15.6) };
  // a group heading never sits alone at the bottom of a column
  const placed = []; { let col = 0, row = 0; for (let i = 0; i < rows.length; i++) { if (row >= fit.per || (rows[i].head && row === fit.per - 1)) { col++; row = 0; } placed.push({ r: rows[i], col, row }); row++; } }
  const gap = fit.cols > 2 ? 26 : 36, colW = (w - P * 2 - (fit.cols - 1) * gap) / fit.cols;
  const shown = placed.filter((q) => q.col < fit.cols);
  shown.forEach(({ r, col, row }) => {
    const x = P + col * (colW + gap), yy = y + row * fit.lh + fit.size;
    if (r.head) { g.fillStyle = BLUE; g.font = `700 ${Math.max(11, Math.round(fit.size * 0.78))}px Inter, sans-serif`; g.fillText(r.head.toUpperCase(), x, yy - (fit.two ? -fit.size * 0.5 : 0)); g.fillStyle = LINE; g.fillRect(x, yy + (fit.two ? fit.size * 0.8 : fit.size * 0.3), colW, 2); return; }
    g.font = `600 ${fit.size}px Inter, sans-serif`;
    let nx = x + colW; g.textAlign = 'right';
    if (r.d) { g.fillStyle = '#c2352b'; const t = '†' + r.d; g.fillText(t, nx, yy); nx -= g.measureText(t).width + (r.n ? fit.size * 0.5 : 0); }
    if (r.n) { g.fillStyle = BLUE; g.fillText(r.n, nx, yy); nx -= g.measureText(r.n).width; }
    g.textAlign = 'left';
    g.fillStyle = r.end ? RUF : INK; g.fillText(fitText(g, r.common, nx - x - 14), x, yy);
    if (fit.two && r.sci) { g.fillStyle = MUTED; g.font = `italic 400 ${Math.round(fit.size * 0.8)}px Inter, sans-serif`; g.fillText(fitText(g, r.sci, colW - 10), x, yy + fit.size * 1.05); }
  });
  const left = placed.length - shown.length;
  if (left > 0) { g.fillStyle = MUTED; g.font = '500 22px Inter, sans-serif'; g.fillText(`+ ${placed.slice(shown.length).filter((q) => !q.r.head).length} more`, P, h - foot - 10); }
  if (!rows.length) { g.fillStyle = MUTED; g.font = '500 30px Inter, sans-serif'; g.fillText('No species found: a survey that found nothing is useful data too.', P, y + 40); }
  // footer: where it was recorded, the legend, and who made the app
  g.fillStyle = LINE; g.fillRect(P, h - foot, w - P * 2, 2);
  g.fillStyle = MUTED; g.font = '500 22px Inter, sans-serif'; g.fillText(fitText(g, `Recorded with HerpWatch · ${packName(s.pack)} pack${S.me?.username ? ' · @' + S.me.username : ''}`, w - P * 2 - 300), P, h - foot + 44);
  g.fillStyle = '#8a95a1'; g.font = '500 19px Inter, sans-serif'; g.fillText('HerpWatch app developed by B. Sumit Kumar Rao', P, h - foot + 76);
  g.textAlign = 'right'; g.font = '600 20px Inter, sans-serif';
  const leg = [rows.some((r) => r.end) && [RUF, '● endemic'], rows.some((r) => r.d) && ['#c2352b', '† road-killed']].filter(Boolean);
  let lx = w - P; for (const [col, t] of leg.reverse()) { g.fillStyle = col; g.fillText(t, lx, h - foot + 44); lx -= g.measureText(t).width + 22; }
  g.textAlign = 'left';
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
function fitText(g, t, max) { if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }
/** a road transect at a glance: live and road-killed animals per species (only when something was road-killed) */
function liveDeadTable(obs, s) {
  if (!obs.some((o) => o.mortality === 'roadkill')) return '';
  const m = new Map();
  for (const o of obs) { const k = o.species_id || 'x:' + o.species_text, r = m.get(k) || { o, live: 0, dead: 0 }; if (o.mortality === 'roadkill') r.dead += +o.count || 1; else r.live += +o.count || 0; m.set(k, r); }
  const rows = [...m.values()].sort((a, b) => b.dead - a.dead || b.live - a.live);
  const L = rows.reduce((a, r) => a + r.live, 0), D = rows.reduce((a, r) => a + r.dead, 0), km = +s.distance_km || 0;
  return `<h4 style="margin-top:14px">Live and road-killed</h4><div class="card ldt"><table><thead><tr><th>Species</th><th>Live</th><th>Road-killed</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(spName(r.o))}</td><td>${r.live || '–'}</td><td class="d">${r.dead || '–'}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td>${L}</td><td class="d">${D}</td></tr></tfoot></table>
    ${km > 0 ? `<p class="small muted" style="margin:8px 12px 10px">${(D / km * 100).toFixed(1)} road-kills per 100 km over ${dist(km)}</p>` : ''}</div>`;
}
async function openSessionDetail(id) {
  const s = allMySessions().find((x) => x.id === id); if (!s) return;
  const obs = allMyObs().filter((o) => o.trip_id === id);
  openSheet(`<h2>${esc(s.title || SURVEY_TYPES[s.survey_type] || 'Session')}</h2><p class="small muted">${esc(SURVEY_TYPES[s.survey_type] || '')} · ${fmtDT(s.started_at)}${s.ended_at ? ' – ' + fmtTime(s.ended_at) : ''}</p>
    <div id="sesmap"></div>
    <dl class="kvgrid"><dt>Duration</dt><dd>${Math.round(s.duration_min || 0)} min${s.paused_min ? ` (+${s.paused_min} min paused)` : ''}</dd><dt>Distance</dt><dd>${s.distance_km == null ? 'Not recorded' : dist(+s.distance_km)}</dd>
      <dt>Place</dt><dd>${esc([s.location_name, regionName(s.island_code), regionName(s.district_code), regionName(s.state_code)].filter(Boolean).join(' · ') || '—')}</dd>
      ${s.lat != null ? `<dt>Start</dt><dd>${(+s.lat).toFixed(5)}, ${(+s.lng).toFixed(5)}${s.start_accuracy_m != null ? ` ±${s.start_accuracy_m} m` : ''}${s.start_elevation_m != null ? ` · ${s.start_elevation_m} m` : ''}</dd>` : ''}
      <dt>Observers</dt><dd>${s.observers || 1}</dd>${s.weather ? `<dt>Weather</dt><dd>${esc(s.weather)}</dd>` : ''}${s.notes ? `<dt>Notes</dt><dd>${esc(s.notes)}</dd>` : ''}</dl>
    ${liveDeadTable(obs, s)}
    <h4 style="margin-top:14px">${obs.length} observation${obs.length === 1 ? '' : 's'}</h4><div class="card" style="margin-top:6px">${obs.map(obsRow).join('') || '<div class="empty small">None</div>'}</div>
    <button class="btn primary btn-block" id="sd-share" style="margin-top:14px">${I('image')} Share as an image</button>
    ${s._pending || s.shared_from ? '' : `<button class="btn btn-block" id="sd-co" style="margin-top:8px">${I('user-plus')} Share with co-observers</button><p class="small muted" id="sd-colist" style="margin:6px 2px 0"></p>`}
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn btn-ghost grow" id="sd-gpx">${I('download')} GPX track</button>${obs.every((o) => o.review_status !== 'verified') ? `<button class="btn btn-ghost" id="sd-del" style="color:var(--red)">${I('trash-2')} Delete</button>` : ''}</div>`);
  let track = s.track || [];
  const pending = outbox().find((x) => x.kind === 'session' && x.id === id);
  if (pending) track = pending.session.track;
  else if (!track.length) { try { track = (await api.sessionTrack(id)).map((p) => [p.lat, p.lng]); } catch {} }
  if ($('sesmap')) drawMap('sesmap', track, obs.filter((o) => o.lat != null).map((o) => ({ lat: o.lat, lng: o.lng, label: spName(o) })));
  $('sheetbody').querySelectorAll('[data-obs]').forEach((b) => (b.onclick = () => openObsDetail(b.dataset.obs)));
  $('sd-share').onclick = () => shareChecklistImage(s, obs);
  if ($('sd-co')) {
    const paintCo = (l) => { if ($('sd-colist')) $('sd-colist').textContent = l.length ? 'Shared with ' + l.map((x) => `@${x.username} (${x.status === 'accepted' ? 'added' : x.status === 'declined' ? 'declined' : 'invited'})`).join(', ') : ''; };
    if (isOnline()) api.checklistShares(id).then(paintCo).catch(() => {});
    $('sd-co').onclick = () => pickSharers([], async (list) => {
      if (!list.length) return;
      try { const res = await api.shareChecklist(id, list); const miss = res.filter((x) => x.result === 'not_found').map((x) => '@' + x.username);
        toast(miss.length ? `Shared. No HerpWatch user ${miss.join(', ')}.` : 'Shared: they will see it in their Trips', 5000); paintCo(await api.checklistShares(id)); }
      catch (e) { toast(HW.isNetError(e) ? 'No connection. Try again online.' : e.message, 5000); }
    });
  }
  $('sd-gpx').onclick = () => {
    const pts = pending?.points?.length ? pending.points : track.map(([lat, lng]) => ({ lat, lng }));
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="HerpWatch" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(s.title || SURVEY_TYPES[s.survey_type])}</name><trkseg>${pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}">${p.elevation_m != null ? `<ele>${p.elevation_m}</ele>` : ''}${p.t ? `<time>${p.t}</time>` : ''}</trkpt>`).join('')}</trkseg></trk>${obs.filter((o) => o.lat != null).map((o) => `<wpt lat="${o.lat}" lon="${o.lng}"><time>${o.observed_at}</time><name>${esc(spName(o))}</name></wpt>`).join('')}</gpx>`;
    U.download(`herpwatch-session-${s.started_at.slice(0, 10)}.gpx`, gpx, 'application/gpx+xml');
  };
  $('sd-del') && ($('sd-del').onclick = async () => {
    if (!confirm(`Delete this session and its ${obs.length} observation(s)?`)) return;
    closeSheet();
    if (pending && !S.mySessions.some((x) => x.id === id)) { saveOutbox(outbox().filter((x) => x !== pending && x.id !== id)); paintSync(); }
    else await queue({ kind: 'del_session', id });
    toast('Session deleted'); rerender();
  });
}
const EXPORT_COLS = [
  ['observation_id', 'Observation ID'], ['date', 'Date'], ['time', 'Time'], ['common_name', 'Common name'], ['scientific_name', 'Scientific name'], ['family', 'Family'], ['order', 'Order'],
  ['species_text', 'Recorded as (unlisted)'], ['original_identification', 'Original identification'], ['count', 'Count'], ['sex', 'Sex'], ['life_stage', 'Life stage'], ['evidence', 'Evidence'],
  ['condition', 'Condition'], ['origin', 'Wild/captive'], ['id_confidence', 'ID confidence'], ['latitude', 'Latitude'], ['longitude', 'Longitude'], ['accuracy_m', 'GPS accuracy (m)'],
  ['elevation_m', 'Elevation (m)'], ['location', 'Location'], ['state', 'State/UT'], ['district', 'District'], ['island', 'Island'], ['habitat', 'Habitat'], ['microhabitat', 'Microhabitat'],
  ['behaviour', 'Behaviour'], ['activity', 'Activity'], ['weather', 'Weather'], ['temperature_c', 'Temperature (°C)'], ['survey_type', 'Survey type'], ['session_id', 'Session ID'],
  ['verification_status', 'Verification status'], ['reviewer_note', 'Reviewer note'], ['privacy', 'Privacy'], ['notes', 'Notes'], ['photos', 'Photo URLs'], ['observer', 'Observer']];
function exportRows(list) {
  const sesById = Object.fromEntries(allMySessions().map((s) => [s.id, s]));
  return list.map((o) => {
    const s = byId(o.species_id), d = new Date(o.observed_at);
    const orig = o.original_species_id ? (byId(o.original_species_id)?.sci || o.original_species_id) : o.original_species_text || '';
    return {
      observation_id: o.id, date: { none: '', year: ymd(d).slice(0, 4), month: ymd(d).slice(0, 7) }[precOf(o)] ?? ymd(d), date_precision: precOf(o), time: precOf(o) === 'day' ? d.toTimeString().slice(0, 5) : '', common_name: s?.common || '', scientific_name: s?.sci || '', family: s?.family || '', order: s?.order || '',
      species_text: o.species_text || '', original_identification: orig && orig !== (s?.sci || o.species_text) ? orig : '', count: o.count, sex: o.sex || '', life_stage: o.life_stage || '',
      evidence: EVIDENCE[o.evidence] || '', condition: MORTALITY[o.mortality || ''], origin: ORIGIN[o.origin] || '', id_confidence: o.id_confidence || '', latitude: o.lat ?? '', longitude: o.lng ?? '',
      accuracy_m: o.accuracy_m ?? '', elevation_m: o.elevation_m ?? '', location: o.location_name || '', state: regionName(o.state_code), district: regionName(o.district_code), island: regionName(o.island_code),
      habitat: o.habitat || '', microhabitat: o.microhabitat || '', behaviour: o.behaviour || '', activity: o.activity || '', weather: o.weather || '', temperature_c: o.temperature_c ?? '',
      survey_type: o.trip_id ? SURVEY_TYPES[sesById[o.trip_id]?.survey_type] || '' : 'No session', session_id: o.trip_id || '',
      verification_status: o._pending ? 'Not uploaded' : STATUSES[o.review_status]?.label || o.review_status, reviewer_note: o.review_note || '', privacy: o.privacy || '', notes: o.notes || '',
      photos: [...new Set([...(o.photo_rows || []).map((p) => p.url), ...(o.photos || [])])].join(' '), observer: S.me?.username || '',
    };
  });
}
async function exportMine(kind, list) {
  if (!list.length) return toast('Nothing to export');
  const rows = exportRows(list), name = `herpwatch-observations-${new Date().toISOString().slice(0, 10)}`;
  const labelled = rows.map((r) => Object.fromEntries(EXPORT_COLS.map(([k, l]) => [l, r[k]])));
  try {
    if (kind === 'csv') U.download(name + '.csv', '﻿' + U.toCSV(labelled));
    else if (kind === 'xlsx') {
      const ses = allMySessions().map((s) => ({ 'Session ID': s.id, 'Survey type': SURVEY_TYPES[s.survey_type] || '', Title: s.title || '', Start: s.started_at, End: s.ended_at || '', 'Duration (min)': s.duration_min || 0,
        'Distance (km)': s.distance_km == null ? '' : +s.distance_km, Observers: s.observers || 1, Location: s.location_name || '', 'State/UT': regionName(s.state_code), District: regionName(s.district_code), Island: regionName(s.island_code), Weather: s.weather || '', Notes: s.notes || '' }));
      await U.downloadXlsx(name + '.xlsx', { Observations: labelled, Sessions: ses });
    } else {
      const cols = [['date', 'Date'], ['time', 'Time'], ['common_name', 'Species'], ['scientific_name', 'Scientific name'], ['count', 'No.'], ['life_stage', 'Stage'], ['evidence', 'Evidence'],
        ['location', 'Location'], ['latitude', 'Lat'], ['longitude', 'Lng'], ['habitat', 'Habitat'], ['verification_status', 'Status']].map(([key, label]) => ({ key, label }));
      U.printReport(`${HW.C.APP_NAME}: observations of ${S.me?.full_name || S.me?.username || ''}`, `${rows.length} observations · exported ${fmtDT(new Date())}`, cols, rows.map((r) => ({ ...r, common_name: r.common_name || r.species_text })));
    }
  } catch (e) { toast(e.message, 5000); }
}


function seenMaps() {
  const here = {}, any = {};
  for (const o of allMyObs()) {
    if (!o.species_id || o.review_status === 'rejected') continue;
    const a = (any[o.species_id] ||= { first: o.observed_at, last: o.observed_at });
    if (o.observed_at < a.first) a.first = o.observed_at; if (o.observed_at > a.last) a.last = o.observed_at;
    if (obsInRegion(o, S.region)) { const h = (here[o.species_id] ||= { first: o.observed_at, last: o.observed_at }); if (o.observed_at < h.first) h.first = o.observed_at; if (o.observed_at > h.last) h.last = o.observed_at; }
  }
  return { here, any };
}

const TOP = { period: 'all', group: '' };
async function renderTop() {
  const el = $('ex-top'), reg = regionOf(S.region);
  const from = TOP.period === 'year' ? `${new Date().getFullYear()}-01-01` : TOP.period === 'month' ? ymd(new Date()).slice(0, 7) + '-01' : null;
  el.innerHTML = `<h2>Top herpers</h2><p class="small muted">Ranked by distinct species recorded; number of records breaks ties. Private and rejected records don’t count.</p>
    <div class="pillseg" style="margin-top:10px">${[['all', 'All time'], ['year', 'This year'], ['month', 'This month']].map(([k, l]) => `<button data-p="${k}" class="${TOP.period === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="filters" style="grid-template-columns:1fr;margin-top:8px"><select id="tp-grp"><option value="">All herps</option>${Object.entries(GROUPS).map(([k, l]) => `<option value="${k}" ${TOP.group === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div id="tp-body"><div class="empty small">Loading…</div></div>`;
  el.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { TOP.period = b.dataset.p; renderTop(); }));
  $('tp-grp').onchange = (e) => { TOP.group = e.target.value; renderTop(); };
  let rows = [];
  try { rows = await api.leaderboard({ region: S.region, from, group: TOP.group, limit: 100 }); }
  catch (e) { if ($('tp-body')) $('tp-body').innerHTML = `<div class="empty small">${esc(HW.isNetError(e) ? 'Connect to the internet to see the leaderboard.' : e.message)}</div>`; return; }
  if (!$('tp-body')) return;
  const ini = (r) => esc((r.full_name || r.username || '?').trim()[0].toUpperCase());
  const who = (r) => esc(r.full_name || r.username);
  const podium = [rows[1], rows[0], rows[2]].map((r, i) => (r ? `<div class="pod p${[2, 1, 3][i]}"><div class="pn">${who(r)}<br><b>${r.species} sp</b></div><div class="pa">${ini(r)}<span>${r.rank}</span></div><div class="pb"></div></div>` : '<div class="pod"></div>')).join('');
  $('tp-body').innerHTML = rows.length ? `<div class="card pad" style="margin-top:10px"><b>${esc(TOP.group ? GROUPS[TOP.group] : 'All herps')}</b><div class="tiny muted">${esc(reg?.name || S.region)}</div><div class="podium">${podium}</div></div>
    <div class="card" style="margin-top:10px">${rows.slice(3).map((r) => `<div class="cl-row ${r.username === S.me?.username ? 'me' : ''}"><span class="rk">${r.rank}</span><span class="grow"><b>${who(r)}</b> <span class="tiny muted">@${esc(r.username)}</span></span><b class="mono" style="color:var(--forest-2)">${r.species} sp</b><span class="tiny muted" style="width:56px;text-align:right">${r.records} rec</span></div>`).join('') || '<div class="empty small">Only the podium so far.</div>'}</div>
    ${S.me && !S.me.guest && !rows.some((r) => r.username === S.me.username) ? '<p class="tiny muted" style="margin-top:8px">You are not on this board yet. Public or restricted observations count.</p>' : ''}`
    : '<div class="empty small">No records for this period yet.</div>';
}
const EX = { species: '', family: '', from: '', to: '', status: '', mine: true, routes: true };
const GROUP_COLOR = { snake: '#c53030', lizard: '#c98a16', gecko: '#b7791f', skink: '#9c6b1f', agama: '#dd6b20', monitor: '#7b5b2a', chameleon: '#5a8f3c', turtle: '#2b6cb0', tortoise: '#4a6fa5', crocodilian: '#2c5282', frog: '#2f855a', toad: '#38a169', caecilian: '#805ad5' };
function renderExMap() {
  const el = $('ex-map');
  const fams = [...new Set(S.index.map((s) => s.family).filter(Boolean))].sort();
  el.innerHTML = `<div class="filters" style="grid-template-columns:1fr 1fr">
      <select id="ex-sp"><option value="">All species</option>${S.index.slice().sort((a, b) => a.common.localeCompare(b.common)).map((s) => `<option value="${esc(s.id)}" ${EX.species === s.id ? 'selected' : ''}>${esc(s.common)}</option>`).join('')}</select>
      <select id="ex-fam"><option value="">All families</option>${fams.map((f) => `<option ${EX.family === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>
</div>
    <details class="more" ${EX.status || EX.from || EX.to ? 'open' : ''} style="margin:-2px 0 8px"><summary>Date and status</summary><div class="filters" style="margin-top:6px">
      <select id="ex-st"><option value="">Any status</option>${Object.entries(STATUSES).filter(([k]) => k !== 'rejected').map(([k, v]) => `<option value="${k}" ${EX.status === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
      <input type="date" id="ex-from" value="${EX.from}" aria-label="From date"><input type="date" id="ex-to" value="${EX.to}" aria-label="To date"></div></details>
    <div class="row" style="gap:14px;margin-bottom:6px"><label class="row small" style="gap:6px"><input type="checkbox" id="ex-mine" style="width:18px;min-height:18px" ${EX.mine ? 'checked' : ''}> My observations</label>
      <label class="row small" style="gap:6px"><input type="checkbox" id="ex-routes" style="width:18px;min-height:18px" ${EX.routes ? 'checked' : ''}> My routes</label><span class="grow"></span><span class="small muted" id="ex-n"></span></div>
    <div id="exmap" style="height:58vh;min-height:320px"></div>
    <div class="legend" id="ex-leg"></div>
    <p class="tiny muted" style="margin-top:6px">Public records only. Sensitive species are shown at reduced precision.</p>`;
  const bind = (id, k, ev = 'onchange', val = (e) => e.target.value) => ($(id)[ev] = (e) => { EX[k] = val(e); paintExMap(); });
  bind('ex-sp', 'species'); bind('ex-fam', 'family'); bind('ex-st', 'status'); bind('ex-from', 'from'); bind('ex-to', 'to');
  bind('ex-mine', 'mine', 'onchange', (e) => e.target.checked); bind('ex-routes', 'routes', 'onchange', (e) => e.target.checked);
  if (exMap) { try { exMap.m.remove(); } catch {} }
  exMap = drawMap('exmap', [], [], { region: mapPack(), label: 'Records on the map' });
  paintExMap();
}
let exReq = 0;
async function paintExMap() {
  if (!exMap?.m) return;
  const my = ++exReq;
  let pub = [];
  try { pub = await api.publicObservations({ species: EX.species, family: EX.family, from: EX.from, to: EX.to, region: S.region, status: EX.status, limit: 3000 }); }
  catch (e) { if (!HW.isNetError(e)) toast(e.message); }
  if (my !== exReq || !exMap?.m) return;
  exMap.m.clear();
  const pts = [], groups = new Set(), dots = [];
  const add = (lat, lng, color, html) => { pts.push([lat, lng]); dots.push({ lat, lng, color, html }); };
  const pubIds = new Set();
  for (const p of pub) {
    pubIds.add(p.id); groups.add(p.taxon_group);
    add(p.lat, p.lng, GROUP_COLOR[p.taxon_group] || '#555', `<b>${esc(p.common_name || 'Unidentified')}</b><br><i>${esc(p.scientific_name || '')}</i><br>${fmtDate(p.observed_at)} · ${esc(p.observer || '')}<br>${esc(STATUSES[p.review_status]?.label || '')}${p.precise ? '' : '<br><small>Location blurred (sensitive species)</small>'}${p.photo ? `<br><img src="${esc(p.photo)}" style="width:160px;border-radius:6px;margin-top:4px">` : ''}`);
  }
  if (EX.mine) {
    for (const o of allMyObs()) {
      if (o.lat == null || pubIds.has(o.id) || !obsInRegion(o, S.region) && S.region !== 'IN') continue;
      const s = byId(o.species_id);
      if ((EX.species && o.species_id !== EX.species) || (EX.family && s?.family !== EX.family) || (EX.status && o.review_status !== EX.status) || (EX.from && ymd(o.observed_at) < EX.from) || (EX.to && ymd(o.observed_at) > EX.to)) continue;
      groups.add(s?.group);
      add(o.lat, o.lng, GROUP_COLOR[s?.group] || '#555', `<b>${esc(spName(o))}</b> (yours)<br>${fmtDT(o.observed_at)}<br>${o._pending ? 'Not uploaded' : esc(STATUSES[o.review_status]?.label || '')}`);
    }
  }
  if (EX.routes) {
    for (const s of allMySessions()) {
      const pend = outbox().find((x) => x.kind === 'session' && x.id === s.id);
      const tr = pend?.session.track || s.track || [];
      if (tr.length > 1) exMap.m.line('route-' + s.id, tr, { color: '#2b5d8c', width: 3, opacity: 0.8, label: `${esc(s.title || SURVEY_TYPES[s.survey_type])}<br>${fmtDT(s.started_at)} · ${(+s.distance_km || 0).toFixed(2)} km` });
    }
    const live = SES(); if (live?.track.length > 1) exMap.m.line('live', live.track, { color: '#c53030', width: 3, dash: '6 6', label: 'Session in progress' });
  }
  exMap.m.points('obs', dots, { r: 6 });
  $('ex-n').textContent = `${pts.length} records`;
  $('ex-leg').innerHTML = [...groups].filter(Boolean).map((g) => `<span><i style="background:${GROUP_COLOR[g] || '#555'}"></i>${esc(GROUPS[g] || g)}</span>`).join('') + (EX.routes ? '<span><i style="background:#2b5d8c;border-radius:2px;height:4px"></i>Route</span>' : '');
  if (pts.length) exMap.m.fit(pts, { pad: 24, minKm: 8 });
  else exMap.m.fit('region');
}

/** vector map (assets/hwmap.js): the outline of the area, a track and points. Returns { m, line, layer, me, panned };
 *  line.setLatLngs / layer.clearLayers / me.setLatLng keep the older call sites (recording screen) working. */
/** the pack the maps show: the one chosen in Explore (S.region), else the recording pack */
const mapPack = () => (S.region && (S.region !== 'IN' || packList().some((p) => p.code === 'IN')) ? S.region : PACK());
/** what the map needs to know about a pack with no outline of its own: name, kind and centre (circle fallback) */
const mapInfo = (code) => { const r = regionOf(code), p = packList().find((x) => x.code === code); return { name: packName(code), kind: r?.kind || p?.kind || '', lat: r?.lat ?? p?.lat ?? null, lng: r?.lng ?? p?.lng ?? null }; };
function drawMap(elId, track, pts, opts = {}) {
  const el = $(elId);
  if (!el) return {};
  if (!window.HWMap) { el.innerHTML = '<div class="empty small">Map unavailable. GPS is still recorded.</div>'; return {}; }
  const m = HWMap.create(el, { label: opts.label || 'Map' });
  const all = [...(track || []), ...(pts || []).map((p) => [p.lat, p.lng])];
  if (opts.me) all.push([opts.me.lat, opts.me.lng]);
  const first = all.find((q) => q[0] != null);
  const code = opts.region || mapPack();
  // the current pack's outline; a trip recorded somewhere else (another pack's area) gets the outline of where it is
  m.setRegion(code, mapInfo(code)).then((r) => {
    if (!r || !first || opts.region || HWMap.geo.regionTest(r, +first[0], +first[1], 30).inside) return;
    let loc = null; try { loc = U.locateRegions(S.regions, +first[0], +first[1]); } catch {}
    const alt = loc && ((loc.country === 'IN' && loc.state) || loc.country);
    if (alt && alt !== code) m.setRegion(alt, mapInfo(alt));
  });
  const out = { m, panned: false };
  out.line = { setLatLngs: (t) => m.line('track', t || [], { width: 4 }) };
  out.line.setLatLngs(track);
  m.points('pts', (pts || []).map((p) => ({ lat: p.lat, lng: p.lng, color: p.color || '#c53030', label: p.label || '' })), { r: 6 });
  out.layer = { clearLayers: () => m.points('pts', []) };
  out.me = { setLatLng: (ll) => m.setMe(Array.isArray(ll) ? ll[0] : ll.lat, Array.isArray(ll) ? ll[1] : ll.lng) };
  if (opts.me) m.setMe(opts.me.lat, opts.me.lng, opts.me.acc);
  if (all.length) m.fit(all, { pad: 24, minKm: opts.minKm || 0.6 });
  m.on('pan', () => (out.panned = true));
  return out;
}

function unlockOffer(pack) {
  const isState = S.region.includes('-'), country = S.region.split('-')[0], state = S.region.split('-').slice(0, 2).join('-');
  const opts = [];
  try { if (isState) opts.push({ region: state, ...U.quoteFrom(S.prices, [{ pack, region: state }]) }); } catch {}
  try { opts.push({ region: country, ...U.quoteFrom(S.prices, [{ pack, region: country }]) }); } catch {}
  return `<div class="locked"><b class="row" style="gap:8px">${I('lock')} Unlock the ${esc(packOf(pack).name)} pack</b>
    <p class="small muted" style="margin:4px 0 10px">The team’s identification notes, habitat, calls and field notes. Photos, maps and recording are always free.</p>
    <div class="row wrap">${opts.map((o) => `<button class="btn btn-primary btn-sm" data-buy="${pack}|${o.region}">${esc(regionName(o.region))} · ${U.rupees(o.total)}/yr</button>`).join('') || '<span class="small muted">No price set for this region yet.</span>'}</div></div>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-buy]'); if (!b) return; const [pack, region] = b.dataset.buy.split('|'); openStore(region, [pack]); });

/** full-screen species page (under Explore): gallery, description, calls, videos, distribution map, research papers */
let spPage = { id: null, back: 'explore', map: null };
/** approved species notes as one short account: description, how to identify, similar species, habitat (where to look), distribution in the pack */
const NOTE_ORDER = ['description', 'identification', 'similar', 'habitat', 'distribution', 'behaviour', 'notes'];
function notesHtml(notes) {
  if (!notes?.length) return '';
  const head = { description: '', identification: 'How to identify', similar: 'Similar species', habitat: 'Habitat · where to look', distribution: 'Distribution in ' + (mapPack() === 'IN-AN' ? 'the Andaman & Nicobar Islands' : packName(mapPack())), behaviour: 'Behaviour', notes: 'Notes' };
  const bullets = (t, vs) => `<ul class="spacc-ul">${t.split(/\n+/).map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean).map((x) => {
    const m = vs && x.match(/^vs\.?\s+([^:]+):\s*(.*)$/i);
    return `<li>${m ? `<b>${esc(m[1])}</b>: ${esc(m[2])}` : esc(x)}</li>`; }).join('')}</ul>`;
  const list = [...notes].sort((p, q) => NOTE_ORDER.indexOf(p.section) - NOTE_ORDER.indexOf(q.section));
  const authors = [...new Set(list.map((n) => n.author_name).filter(Boolean))];
  const sources = [...new Set(list.map((n) => n.sources).filter(Boolean))];
  return `<div class="spacc">${list.map((n) => {
    const h = head[n.section] ?? '', lines = /\n/.test(n.body) || ['identification', 'similar'].includes(n.section);
    return `<section class="spacc-s">${h ? `<h4>${esc(h)}</h4>` : ''}${lines ? bullets(n.body, n.section === 'similar') : `<p>${esc(n.body)}</p>`}</section>`;
  }).join('')}
    <p class="tiny muted spacc-cr">Written by ${authors.map((a) => (/\s/.test(a) ? esc(a) : '@' + esc(a))).join(', ') || 'HerpWatch reviewers'} · approved by the HerpWatch Admin${sources.length ? `<br>Sources: ${esc(sources.join('; '))}` : ''}</p></div>`;
}
function openSpecies(id) {
  if (!byId(id)) return;
  closeSheet();
  spPage = { id, back: S.view === 'species' ? spPage.back : S.view, map: null, y: scrollY };
  show('species');
}
// ── public reference data for species pages: photos (iNaturalist) and world range (GBIF); descriptions are written by reviewers ──
// Everything is credited on the page and cached on the phone, so a species opened once works offline.
const EXT = { mem: {}, inflight: {} };
const extKey = (sci) => 'hw_ext_' + sci.toLowerCase().replace(/[^a-z]+/g, '_');
const getJSON = async (url, ms = 8000) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); return r.ok ? r.json() : null; } catch { return null; } finally { clearTimeout(t); } };
/** quick info: one photo + iNaturalist id (used for list thumbnails) */
async function extBasic(sci) {
  if (!sci) return null;
  const k = extKey(sci);
  if (EXT.mem[k]) return EXT.mem[k];
  const cached = U.lsGet(k, null); if (cached) return (EXT.mem[k] = cached);
  if (!navigator.onLine) return null;
  if (EXT.inflight[k]) return EXT.inflight[k];
  return (EXT.inflight[k] = (async () => {
    const j = await getJSON(`https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(sci)}&rank=species,subspecies&per_page=3`);
    const t = (j?.results || []).find((x) => x.name?.toLowerCase() === sci.toLowerCase()) || null;
    const info = { at: Date.now(), inat: t?.id || null, photo: t?.default_photo ? { url: t.default_photo.medium_url, sq: t.default_photo.square_url, att: t.default_photo.attribution || '' } : null };
    try { U.lsSet(k, info); } catch {}
    delete EXT.inflight[k];
    return (EXT.mem[k] = info);
  })());
}
/** full info for the species page: gallery, description, GBIF key */
async function extFull(sci) {
  const base = (await extBasic(sci)) || {};
  if (base.full) return base;
  if (!navigator.onLine) return base;
  const [taxon, gbif] = await Promise.all([
    base.inat ? getJSON(`https://api.inaturalist.org/v1/taxa/${base.inat}`) : null,
    getJSON(`https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sci)}&strict=true`),
  ]);
  const tp = taxon?.results?.[0]?.taxon_photos || [];
  const full = { ...base, full: true,
    photos: tp.slice(0, 8).map((x) => ({ url: (x.photo.medium_url || x.photo.url || '').replace('/square.', '/medium.'), att: x.photo.attribution || '' })).filter((p) => p.url),
    gbif: gbif?.usageKey && !['NONE', 'HIGHERRANK'].includes(gbif.matchType) ? gbif.speciesKey || (gbif.status === 'SYNONYM' ? gbif.acceptedUsageKey : gbif.usageKey) : null,
    inatObs: taxon?.results?.[0]?.observations_count || null };
  try { U.lsSet(extKey(sci), full); } catch {}
  EXT.mem[extKey(sci)] = full;
  return full;
}
/** fill list thumbnails lazily as rows scroll into view */
const thumbObserver = 'IntersectionObserver' in window ? new IntersectionObserver((items) => {
  for (const it of items) {
    if (!it.isIntersecting) continue;
    const el = it.target; thumbObserver.unobserve(el);
    Promise.resolve(packCovers() && COVERS.p).then(() => {
      const cv = coverOf(el.dataset.id);
      if (cv) { el.innerHTML = `<img src="${esc(cv.url)}" alt="" loading="lazy">`; return; }
      extBasic(el.dataset.sci).then((x) => { if (x?.photo?.sq || x?.photo?.url) el.innerHTML = `<img src="${esc(x.photo.url || x.photo.sq)}" alt="" loading="lazy">`; });
    });
  }
}, { rootMargin: '200px' }) : null;
function lazyThumbs(root) { if (thumbObserver) root.querySelectorAll('[data-sci]').forEach((el) => thumbObserver.observe(el)); }
// ── reviewer reference photos (database v13): the pack's cover photos, used as list thumbnails before iNaturalist;
//    kept on the phone (hw_covers_<pack>) and their files cached by sw.js (hw-media), so they work offline ──
const COVERS = { code: null, map: {}, p: null };
function packCovers(code = PACK()) {
  if (COVERS.code !== code) { COVERS.code = code; COVERS.map = U.lsGet('hw_covers_' + code, {}) || {}; COVERS.p = null; }
  if (!COVERS.p && isOnline()) {
    COVERS.p = api.packPhotos(code).then((m) => { if (COVERS.code === code) COVERS.map = m; try { U.lsSet('hw_covers_' + code, m); } catch {} return m; }).catch(() => COVERS.map);
  }
  return COVERS.map;
}
const coverOf = (id) => { const c = id && packCovers()[id]; return c?.url ? c : null; };
function listThumb(s) {
  const cv = coverOf(s.id);
  if (cv) return `<span class="th"><img src="${esc(cv.url)}" alt="" loading="lazy"></span>`;
  const own = S.unlocked[s.id]?.images?.[0], url = typeof own === 'string' ? own : own?.url;
  if (url) return `<span class="th">${'<img src="' + esc(url) + '" alt="" loading="lazy">'}</span>`;
  const c = EXT.mem[extKey(s.sci || '')] || U.lsGet(extKey(s.sci || ''), null);
  if (c?.photo) return `<span class="th"><img src="${esc(c.photo.url || c.photo.sq)}" alt="" loading="lazy"></span>`;
  return `<span class="th" data-sci="${esc(s.sci || '')}" data-id="${esc(s.id || '')}">${mono(s)}</span>`;
}

// ═════════════════════════ species page (Merlin-style) ═════════════════════════
const MEDIA_CACHE = {};
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
async function renderSpeciesPage() {
  const id = spPage.id, s = byId(id), el = $('spp');
  if (!s) return show('explore');
  const f = S.unlocked[id];
  const entry = (packEntries(S.region) || []).find((e) => e.id === id) || (packEntries(PACK()) || []).find((e) => e.id === id);
  let media = MEDIA_CACHE[id] || U.lsGet('hw_media_' + id, []);
  let ext = EXT.mem[extKey(s.sci)] || U.lsGet(extKey(s.sci), null) || {};
  let pub = null, notes = U.lsGet('hw_notes_' + id, []);
  const draw = () => {
    const own = (f?.images || []).map((i) => (typeof i === 'string' ? { url: i } : i)).filter((i) => i.url);
    const mimg = media.filter((m) => m.kind === 'image' && (!m.pack_code || m.pack_code === PACK()))
      .sort((a, b) => (b.is_cover ? 1 : 0) - (a.is_cover ? 1 : 0) || (a.sort || 0) - (b.sort || 0) || String(a.created_at).localeCompare(String(b.created_at)))
      .map((m) => ({ url: m.url, credit: m.credit, license: m.license, caption: m.caption || m.title, rv: true }));
    if (!mimg.length && coverOf(id)) { const cv = coverOf(id); mimg.push({ url: cv.url, credit: cv.credit, license: cv.license, rv: true }); }
    const inat = mimg.length >= 3 ? [] : (ext.photos?.length ? ext.photos : ext.photo ? [ext.photo] : []).map((p) => ({ url: p.url, credit: p.att, src: 'iNaturalist' }));
    const imgs = [...mimg, ...own, ...inat];
    const videos = media.filter((m) => m.kind === 'video'), calls = media.filter((m) => m.kind === 'audio'), papers = media.filter((m) => m.kind === 'paper');
    const mine = allMyObs().filter((o) => o.species_id === id && o.review_status !== 'rejected').sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    const ownText = [f?.id_notes, f?.behaviour].filter(Boolean).join(' ');
    const SECT = { description: 'Description', identification: 'Identification', habitat: 'Habitat', behaviour: 'Behaviour', distribution: 'Distribution', similar: 'Similar species', notes: 'Notes' };
    const isVid = (u) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u);
    const yt = (u) => (u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/) || [])[1];
    const tag = entry?.tag || '';
    const months = Array(12).fill(0);
    for (const o of pub || []) months[new Date(o.observed_at).getMonth()]++;
    for (const o of mine) if (precOf(o) === 'day' || precOf(o) === 'month') months[new Date(o.observed_at).getMonth()]++;
    const mx = Math.max(1, ...months);
    const fact = (k, v) => (v ? `<div><span>${k}</span><b>${esc(v)}</b></div>` : '');
    el.innerHTML = `
      <div class="sp-hero">
        <div class="sp-gal" id="sp-gal">${imgs.length ? imgs.map((i) => `<figure><img src="${esc(i.url)}" alt="${esc(s.common)}" loading="lazy">${i.credit || i.caption || i.rv ? `<figcaption>${esc((i.rv ? [i.caption, i.credit && 'Photo: ' + i.credit, 'HerpWatch reviewer', i.license] : [i.caption, i.credit && (i.src ? i.credit : '© ' + i.credit), i.license, i.src]).filter(Boolean).join(' · '))}</figcaption>` : ''}</figure>`).join('') : `<figure class="nophoto">${mono(s, true)}</figure>`}</div>
        <button class="sp-fab l" id="sp-back" aria-label="Back">${I('arrow-right', 'rot-left')}</button>
        <button class="sp-fab r" id="sp-share" aria-label="Share">${I('share')}</button>
      </div>
      <div class="sp-count"><span id="sp-n">${imgs.length ? 1 : 0} of ${imgs.length}</span></div>
      <div class="sp-body">
        <div class="row" style="align-items:flex-start;gap:12px"><div class="grow"><h1 class="sp-name">${esc(s.common)}</h1><div class="sp-sci"><i>${esc(s.sci)}</i> ${esc(f?.authority || s.authority || '')}</div>
          <div class="crumbs">${esc(CATS[catOf(s)])} <span>›</span> ${esc(s.family || '')} <span>›</span> <i>${esc(s.genus || s.sci.split(' ')[0])}</i></div></div>
          ${calls.length ? `<button class="sp-sound" id="sp-play" aria-label="Play call">${I('play')}</button>` : ''}</div>
        <div class="chips" style="margin-top:10px">${tag ? `<span class="tagpill ${isEnd(tag) ? 'end' : ''}">${esc(TAGS[tag] || tag)}</span>` : ''}${isEnd(tag) ? pills(s).replace(/<span class="pill end">Endemic<\/span>/, '') : pills(s)}</div>
        <div class="sp-actions"><button class="btn primary grow" id="sp-rec">${I('plus')} ${SES() && !SES().stopped ? 'Add to my checklist' : 'Log an observation'}</button><button class="btn rkbtn" id="sp-rk" aria-label="Log a road-kill of this species" title="Road-killed">${I('car')}<span>Road-kill</span></button><button class="btn wishbtn ${isWished(id) ? 'on' : ''}" id="sp-wish" aria-label="${isWished(id) ? 'Remove bookmark' : 'Bookmark'}" aria-pressed="${isWished(id)}">${I(isWished(id) ? 'bookmark-check' : 'bookmark')}</button></div>
        <div class="mycard"><h3>My observations</h3>${mine.length
          ? `<p class="small muted">${mine.length} record${mine.length > 1 ? 's' : ''} · first ${esc(fmtObsDate(mine[0]))}${mine.length > 1 ? ` · last ${esc(fmtObsDate(mine[mine.length - 1]))}` : ''}</p>${mine.slice(-4).reverse().map((o) => `<button class="myob" data-obs="${esc(o.id)}">${I('circle-check')}<span class="grow">${esc(fmtObsDate(o))}${o.count > 1 ? ' · ' + o.count : ''}<br><span class="tiny muted">${esc(o.location_name || regionName(o.island_code || o.district_code || o.state_code) || 'No place saved')}</span></span>${I('chevron-right')}</button>`).join('')}`
          : `<p class="small muted">You haven't recorded this species yet. You can log it with an exact date, a rough month or year, or no date at all.</p>`}</div>
        ${ownText ? `<p class="sp-desc">${esc(ownText)}</p>` : ''}
        ${notesHtml(notes)}
        ${!ownText && !notes.length ? `<p class="muted small">No description yet. HerpWatch reviewers write the species descriptions; they appear here once approved.</p>` : ''}
        <div class="facts">${fact('Family', s.family)}${fact('Order', s.order)}${fact('Size', f?.size)}${fact('Habitat', f?.habitat)}${fact('Active', { day: 'By day', night: 'At night', dusk: 'Dusk and night', any: 'Day and night' }[f?.traits?.time])}${fact('IUCN', IUCN[s.iucn]?.name)}</div>
        ${f ? '' : packsRequired() ? unlockOffer(s.pack) : ''}
        ${calls.length ? `<h2 class="sp-h">Calls</h2>${calls.map((c, i) => `<div class="sp-audio"><b>${esc(c.title || 'Call ' + (i + 1))}</b><audio controls preload="none" src="${esc(c.url)}" ${i === 0 ? 'id="sp-a0"' : ''}></audio><span class="tiny muted">${esc([c.caption, c.credit && '© ' + c.credit, c.license].filter(Boolean).join(' · '))}</span></div>`).join('')}` : ''}
        ${videos.length ? `<h2 class="sp-h">Videos</h2>${videos.map((v) => `<div class="sp-video">${yt(v.url) ? `<iframe src="https://www.youtube-nocookie.com/embed/${yt(v.url)}" title="${esc(v.title)}" allowfullscreen loading="lazy"></iframe>` : isVid(v.url) ? `<video controls preload="metadata" src="${esc(v.url)}"></video>` : `<a class="btn btn-block" href="${esc(v.url)}" target="_blank" rel="noopener">${I('play')} ${esc(v.title || 'Watch video')}</a>`}</div>`).join('')}` : ''}
        ${months.some(Boolean) ? `<h2 class="sp-h">When it’s seen</h2>
        <div class="season">${months.map((n, i) => `<div title="${n} record(s)"><i style="height:${n ? Math.max(8, (n / mx) * 56) : 3}px" class="${n ? 'on' : ''}"></i><small>${MONTHS[i]}</small></div>`).join('')}</div>
        <p class="tiny muted">Records by month: ${(pub || []).length + mine.length} on HerpWatch</p>` : ''}
        <h2 class="sp-h">Where it occurs</h2>
        <div class="seg3" id="sp-rt"><button data-r="an" class="${spPage.range !== 'world' ? 'on' : ''}">${esc(mapPack() === 'IN-AN' ? 'Andaman & Nicobar' : packName(mapPack()))}</button><button data-r="world" class="${spPage.range === 'world' ? 'on' : ''}">World</button></div>
        <div id="sp-map" class="minimap" style="height:320px"></div>
        <div class="legend" id="sp-leg"></div>
        ${(f?.distribution || s.distribution) && !notes.some((n) => n.section === 'distribution') ? `<div class="kv"><h4>Distribution</h4><p>${esc(f?.distribution || s.distribution)}</p></div>` : ''}
        ${f?.similar ? `<div class="kv"><h4>Similar species</h4><p>${esc(f.similar)}</p></div>` : ''}
        <h2 class="sp-h">References</h2>
        <div class="scroll refs">
          ${papers.map((p) => `<a class="paper" href="${esc(p.doi ? (p.doi.startsWith('http') ? p.doi : 'https://doi.org/' + p.doi) : p.url)}" target="_blank" rel="noopener">${I('book-open')}<span class="grow"><b>${esc(p.title || 'Paper')}</b>${p.year ? ` <span class="muted">(${p.year})</span>` : ''}<br><span class="tiny muted">${esc(p.citation || '')}</span></span></a>`).join('')}
          ${(f?.refs || s.refs) ? `<div class="paper">${I('file-text')}<span class="grow tiny">${esc(f?.refs || s.refs)}</span></div>` : ''}
          ${['frog', 'toad', 'caecilian'].includes(s.group) ? `<a class="paper" href="https://amphibiansoftheworld.amnh.org/amphib/basic_search?basic_query=${encodeURIComponent(s.sci)}" target="_blank" rel="noopener">${I('book-open')}<span class="grow">Amphibian Species of the World</span>${I('chevron-right')}</a>` : `<a class="paper" href="https://reptile-database.reptarium.cz/species?genus=${encodeURIComponent(s.sci.split(' ')[0])}&species=${encodeURIComponent(s.sci.split(' ')[1] || '')}" target="_blank" rel="noopener">${I('book-open')}<span class="grow">The Reptile Database</span>${I('chevron-right')}</a>`}
          ${ext.inat ? `<a class="paper" href="https://www.inaturalist.org/taxa/${ext.inat}" target="_blank" rel="noopener">${I('camera')}<span class="grow">iNaturalist${ext.inatObs ? ` · ${ext.inatObs.toLocaleString('en-IN')} observations worldwide` : ''}</span>${I('chevron-right')}</a>` : ''}
          ${ext.gbif ? `<a class="paper" href="https://www.gbif.org/species/${ext.gbif}" target="_blank" rel="noopener">${I('map')}<span class="grow">GBIF occurrence records</span>${I('chevron-right')}</a>` : ''}
        </div>
        <p class="small" style="margin-top:14px"><a href="feedback.html?species=${encodeURIComponent(s.id)}">${I('flag')} Report a mistake on this page</a></p>
      </div>`;
    $('sp-back').onclick = () => { const b = spPage.back || 'explore'; show(b === 'species' ? 'explore' : b); };
    $('sp-share').onclick = async () => { const text = `${s.common} (${s.sci}) on ${HW.C.APP_NAME}`; try { if (navigator.share) await navigator.share({ title: s.common, text, url: location.href.split('#')[0] }); else { await navigator.clipboard.writeText(text); toast('Copied'); } } catch {} };
    $('sp-play') && ($('sp-play').onclick = () => { const a = $('sp-a0'); if (a) a.paused ? a.play() : a.pause(); });
    $('sp-rk').onclick = () => { const x = SES(); if (x && !x.stopped) { addCarcass(id); toast(`Road-killed ${s.common} added to your checklist`); } else openObservation({ standalone: true, species: id, roadkill: true }); };
    $('sp-rec').onclick = () => { const x = SES(); if (x && !x.stopped) { setCount(id, (entryOf(x, id)?.count || 0) + 1); toast(`${s.common} added to your checklist`); show('submit'); } else openObservation({ standalone: true, species: id }); };
    $('sp-wish').onclick = async () => { const on = await toggleWish(id); toast(on ? 'Bookmarked: find it under Life List › Bookmarks' : 'Bookmark removed'); draw(); };
    el.querySelectorAll('.myob[data-obs]').forEach((b) => (b.onclick = () => openObsDetail(b.dataset.obs)));
    $('sp-rt').onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; spPage.range = b.dataset.r; $('sp-rt').querySelectorAll('[data-r]').forEach((c) => c.classList.toggle('on', c === b)); drawRange(s, ext, pub); };
    const gal = $('sp-gal');
    gal.onscroll = () => { const i = Math.round(gal.scrollLeft / gal.clientWidth); $('sp-n').textContent = `${Math.min(imgs.length, i + 1)} of ${imgs.length}`; };
    drawRange(s, ext, pub);
  };
  draw();
  const still = () => S.view === 'species' && spPage.id === id;
  const jobs = [];
  if (navigator.onLine) jobs.push(extFull(s.sci).then((x) => { if (x && still()) { ext = x; draw(); } }));
  if (isOnline() && S.me && !S.me.guest) {
    jobs.push(api.speciesMedia(id).then((m) => { MEDIA_CACHE[id] = m; try { U.lsSet('hw_media_' + id, m); } catch {} if (still() && JSON.stringify(m) !== JSON.stringify(media)) { media = m; draw(); } }).catch(() => {}));
    jobs.push(api.publicObservations({ species: id, limit: 2000 }).then((p) => { pub = p; if (still()) draw(); }).catch(() => {}));
    jobs.push(api.speciesNotes(id).then((n) => { try { U.lsSet('hw_notes_' + id, n); } catch {} if (still() && JSON.stringify(n) !== JSON.stringify(notes)) { notes = n; draw(); } }).catch(() => {}));
  }
  await Promise.all(jobs);
}
/** Range map on the pack's outline (islands/districts where the pack lists it shaded, checked GBIF records,
 *  HerpWatch records, yours) or the world (checked GBIF records). GBIF records are verified in assets/gbif.js. */
function drawRange(s, ext, pub) {
  if (spPage.map) { try { spPage.map.m.remove(); } catch {} spPage.map = null; }
  const el = $('sp-map'), leg = $('sp-leg');
  if (!el) return;
  if (!window.HWMap) { el.innerHTML = '<div class="empty small">Map unavailable.</div>'; return; }
  const world = spPage.range === 'world', pack = mapPack();
  const m = HWMap.create(el, { label: `Where ${s.common} occurs` }); spPage.map = { m };
  const still = () => spPage.map?.m === m && $('sp-map') === el;
  const GBIF_C = '#e07b1a', HW_C = '#9c3b14', MY_C = '#2b5d8c';
  let shaded = false, sum = '', codes = new Set(), outN = 0;
  const OUT_C = '#9aa3a8';
  const paintLeg = () => {
    if (!still()) return;
    leg.innerHTML = (shaded ? '<span><i style="background:rgba(43,93,140,.28)"></i>On the checklist</span>' : '')
      + (ext.gbif ? `<span><i style="background:${GBIF_C}"></i>GBIF records</span>` : '')
      + (outN ? `<span><i style="background:#fff;box-shadow:inset 0 0 0 2px ${OUT_C}"></i>GBIF, outside the checklist range (${outN})</span>` : '')
      + (world ? '' : `<span><i style="background:${HW_C}"></i>HerpWatch records</span><span><i style="background:${MY_C}"></i>Yours</span>`)
      + (sum ? `<div class="tiny muted" style="flex-basis:100%">${esc(sum)}</div>` : '');
  };
  m.points('gbif', [], { r: 4.5 });   // first, so HerpWatch and own records sit on top
  m.setRegion(world ? 'world' : pack, world ? {} : mapInfo(pack)).then((reg) => {
    if (!still()) return;
    if (!world) {
      const P = window.HW_PACKDATA?.[pack], ps = P?.species.find((x) => x.id === s.id || x.sci === s.sci);
      const subs = P?.subpacks || { 'IN-AN': { 'IN-AN-SA': ['Andaman', 'Andaman & Nicobar'], 'IN-AN-NM': ['Andaman', 'Andaman & Nicobar'], 'IN-AN-NI': ['Nicobar', 'Andaman & Nicobar'] } }[pack];   // as in data/packs/IN-AN.json (packs.js leaves subpacks out)
      codes = new Set([...Object.entries(subs || {}).filter(([, names]) => ps?.range && names.includes(ps.range)).map(([c]) => c),
        ...(s.regions || []).filter((c) => c.startsWith(pack + '-'))]);
      if (codes.size) { m.highlight(codes); shaded = true; }
      m.points('hw', (pub || []).map((o) => ({ lat: o.lat, lng: o.lng, color: HW_C, label: `${fmtDate(o.observed_at)}${o.location_name ? ' · ' + o.location_name : ''}` })), { r: 4.5 });
      m.points('mine', allMyObs().filter((x) => x.species_id === s.id && x.lat != null).map((o) => ({ lat: o.lat, lng: o.lng, color: MY_C, label: 'Your record · ' + fmtObsDate(o) })), { r: 5.5 });
    }
    if (!ext.gbif) { sum = navigator.onLine ? '' : 'Connect once to check GBIF records.'; paintLeg(); return; }
    if (!reg || !window.HWGbif) { paintLeg(); return; }
    sum = 'Checking GBIF records…'; paintLeg();
    // checked against the pack's own area (its island, district, state or country; the circle when it has no outline)
    HWGbif.forSpecies({ key: ext.gbif, region: world ? reg : m.unitRegion() || reg, sci: s.sci, family: s.family }).then((r) => {
      if (!still()) return;
      const basis = { HUMAN_OBSERVATION: 'Observation', PRESERVED_SPECIMEN: 'Museum specimen', MATERIAL_SAMPLE: 'Sample', MATERIAL_CITATION: 'Published record', MACHINE_OBSERVATION: 'Machine observation', OCCURRENCE: 'Record', OBSERVATION: 'Observation' };
      // a GBIF point on an island of a district where the pack does NOT list the species is doubtful (old name, misidentification): shown hollow and counted apart
      const distOf = (k) => { let best = null, bd = 30; for (const f of reg.parts || []) { const d = HWMap.geo.distKm(f, k.lng, k.lat, 30); if (d < bd) { bd = d; best = f; } } return best?.props?.district || best?.props?.code || null; };
      const outside = (k) => !world && codes.size && (() => { const d = distOf(k); return d && !codes.has(d); })();
      outN = 0; for (const k of r.kept) if ((k._out = !!outside(k))) outN++;
      m.points('gbif', r.kept.map((k) => ({ lat: k.lat, lng: k.lng, color: k._out ? OUT_C : GBIF_C, hollow: k._out,
        html: `<b>GBIF record</b><br>${k.year || 'Year not given'} · ${esc(basis[k.basis] || k.basis || '')}${k.dataset ? `<br><span style="opacity:.75">${esc(String(k.dataset).slice(0, 80))}</span>` : ''}${k._out ? '<br><b>Outside the range in this pack’s checklist: possibly an old name or a misidentification</b>' : ''}<br><a href="https://www.gbif.org/occurrence/${encodeURIComponent(k.id)}" target="_blank" rel="noopener">View on GBIF</a>` })), { r: 4.5 });
      m.setCredit(r.credit);
      if (world && r.kept.length) m.fit(r.kept, { pad: 28, minKm: 4500 });
      sum = world ? r.summary.replace('GBIF records checked', 'GBIF records worldwide checked') : r.summary;
      paintLeg();
    }).catch(() => { sum = 'GBIF records could not be loaded (offline?).'; paintLeg(); });
  });
  paintLeg();
}

// ── store (pick only the packs you want) ──
function openStore(region = S.region, preselect = []) {
  if (!S.me || S.me.guest) return toast('Sign in first (Profile)');
  const owned = (pack, reg) => S.ents.some((e) => e.pack === pack && (e.region === reg || e.region === reg.split('-')[0]));
  const render = (reg, picked) => {
    const lines = S.packs.map((p) => { let q = null; try { q = U.quoteFrom(S.prices, [{ pack: p.id, region: reg }]); } catch {} return { p, q, own: owned(p.id, reg) }; });
    const total = lines.filter((l) => picked.has(l.p.id) && l.q && !l.own).reduce((s, l) => s + l.q.total, 0);
    openSheet(`<h2>Choose your packs</h2><p class="small muted" style="margin:4px 0 10px">Pay only for the groups you need. A state pack covers that state; the country pack covers all of it.</p>
      <label class="f">Region</label><select id="st-reg">${regionOptions(reg, { kinds: ['country', 'state', 'ut'] })}</select>
      <div style="margin-top:12px">${lines.map(({ p, q, own }) => `<label class="storeitem ${own ? 'owned' : ''}"><input type="checkbox" data-sp="${p.id}" ${picked.has(p.id) && !own ? 'checked' : ''} ${own || !q ? 'disabled' : ''}>
        <span class="gdot" style="--pc:${p.color};width:12px;height:12px"></span><span class="grow"><b>${esc(p.name)}</b><br><span class="small muted">${esc(p.blurb)}</span></span>
        <span class="price">${own ? 'Owned' : q ? U.rupees(q.total) : '—'}</span></label>`).join('')}</div>
      <div class="row" style="margin-top:10px"><b class="grow">Total <span class="price">${U.rupees(total)}</span> <span class="small muted">/ 1 year</span></b><button class="btn btn-primary" id="st-pay" ${total ? '' : 'disabled'}>Pay with Razorpay</button></div>
      <p class="tiny muted" style="margin-top:8px">Payments are processed by Razorpay (UPI, cards, net-banking). Access is granted by our server once payment is confirmed.</p>`);
    $('st-reg').onchange = (e) => render(e.target.value, picked);
    $('sheetbody').querySelectorAll('[data-sp]').forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.dataset.sp) : picked.delete(c.dataset.sp); render(reg, picked); }));
    $('st-pay').onclick = async () => {
      const items = [...picked].filter((p) => !owned(p, reg)).map((pack) => ({ pack, region: reg }));
      $('st-pay').disabled = true; $('st-pay').textContent = 'Processing…';
      try { await api.checkout(items); await loadUser(); closeSheet(); toast('Unlocked! Packs are now available offline.'); rerender(); }
      catch (e) { toast(e.message); render(reg, picked); }
    };
  };
  const st = region.split('-').slice(0, 2).join('-');
  render(regionOf(st) ? st : region, new Set(preselect));
}


// ═════════════════════════ AUTH ═════════════════════════
$('t-in').onclick = () => { $('t-in').classList.add('on'); $('t-up').classList.remove('on'); $('f-in').classList.remove('hidden'); $('f-up').classList.add('hidden'); };
$('t-up').onclick = () => { $('t-up').classList.add('on'); $('t-in').classList.remove('on'); $('f-up').classList.remove('hidden'); $('f-in').classList.add('hidden'); };
async function paintAuthHints() {
  const h = $('ctxhint');
  if (U.isStandalone()) { h.className = 'ctxhint ok ae d2'; h.innerHTML = `${I('badge-check')}<span><b>You’re in the installed app.</b> Sign in once with internet; after that it opens and records with no signal.</span>`; }
  else if (U.isInAppBrowser()) { h.className = 'ctxhint warn ae d2'; h.innerHTML = `${I('triangle-alert')}<span><b>You opened this inside a chat app’s browser</b> (WhatsApp, Instagram…). Data saved here can be lost. Tap ⋮ → <b>Open in Chrome / Safari</b>, then install the app.</span>`; }
  else { h.className = 'ctxhint ae d2'; h.innerHTML = `${I('smartphone')}<span>For field work, <button type="button" class="linkbtn" data-install>install the app</button> and open it from your home screen. It keeps working with no signal.</span>`; }
  const n = outbox().length + (SES() ? 1 : 0);
  $('diag').innerHTML = !U.storageWorks() ? `${I('triangle-alert')} This browser is blocking storage (private mode?). Records can’t be kept offline here.`
    : n ? `${I('shield-check')} ${n} unsynced record(s) are safe on this device and will upload after you sign in.` : '';
  $('offline-go').classList.toggle('hidden', !(!isOnline() || n));
  $('offline-go').innerHTML = `${I('cloud-off')} ${n ? 'Keep recording offline' : 'No signal? Record offline now'}`;
}
$('offline-go').onclick = async () => {
  S.me = { id: 'guest', username: 'offline', full_name: '', role: 'user', status: 'approved', guest: true };
  await loadChecklist(PACK()); paintSync();
  show('submit'); toast('Recording offline. Sign in from Profile when you have signal to upload.', 5000);
};
function askNewPassword() {
  openSheet(`<h3 class="row" style="gap:8px">${I('lock')} Set a new password</h3>
    <p class="small muted" style="margin:4px 0 10px">For ${esc(S.me?.email || 'your account')}. It works for the app and the dashboard.</p>
    <label class="f" for="np1">New password</label><input id="np1" type="password" minlength="6" autocomplete="new-password">
    <label class="f" for="np2">Repeat it</label><input id="np2" type="password" minlength="6" autocomplete="new-password">
    <button class="btn btn-primary btn-block" id="np-save" style="margin-top:14px">Save new password</button>`);
  $('np1').focus();
  $('np-save').onclick = async () => {
    if ($('np1').value !== $('np2').value) return toast('The two passwords don’t match');
    $('np-save').disabled = true;
    try { await api.updatePassword($('np1').value); closeSheet(); toast('Password changed.', 4000); }
    catch (er) { $('np-save').disabled = false; toast(er.message, 5000); }
  };
}
function authNote(html) { const n = $('auth-note'); n.innerHTML = html; n.classList.toggle('hidden', !html); }
function offerResend(email) {
  authNote(`${I('mail')}<span>Didn’t get the e-mail? <button type="button" class="linkbtn" id="resend">Send it again</button></span>`);
  $('resend').onclick = async () => { try { await api.resendConfirmation(email); toast('Confirmation e-mail sent to ' + email, 4000); } catch (er) { toast(er.message, 4000); } };
}
function showSignIn(email) { $('t-in').click(); if (email) $('in-email').value = email; $('in-pw').focus(); }
$('f-in').onsubmit = async (e) => {
  e.preventDefault(); authNote('');
  const email = $('in-email').value.trim();
  try { S.me = await api.signIn(email, $('in-pw').value); await afterLogin(); }
  catch (er) { toast(HW.isNetError(er) ? 'No connection. You can still record offline and sign in later to upload.' : er.message, 5000); if (er.code === 'email_not_confirmed') offerResend(email); paintAuthHints(); }
};
$('f-up').onsubmit = async (e) => {
  e.preventDefault(); authNote('');
  const email = $('up-email').value.trim();
  try {
    S.me = await api.signUp({ full_name: $('up-name').value.trim(), username: $('up-user').value.trim().toLowerCase(), phone: $('up-phone').value.trim(), email, home_region: $('up-region').value, password: $('up-pw').value });
    if (!S.me) { showSignIn(email); toast(`Almost done: confirm the e-mail we sent to ${email}, then sign in.`, 7000); return offerResend(email); }
    await afterLogin();
  } catch (er) { toast(er.message, 6000); if (er.code === 'already_registered') showSignIn(email); }
};
$('g-in').onclick = async () => { try { await api.signInWithGoogle(location.href.split('#')[0]); } catch (er) { toast(er.message, 4000); } };
document.querySelectorAll('[data-eye]').forEach((b) => (b.onclick = () => { const i = $(b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; b.style.opacity = i.type === 'text' ? 1 : 0.6; }));
$('forgot').onclick = async () => {
  const em = $('in-email').value.trim();
  if (!em.includes('@')) { $('in-email').focus(); return toast('Type your e-mail address above first, then tap Reset password.'); }
  try { await api.resetPassword(em); authNote(`${I('mail')}<span>If <b>${esc(em)}</b> has an account, a reset link is on its way. Open it on this device to choose a new password. Check spam too.</span>`); }
  catch (er) { toast(er.message, 7000); authNote(`${I('triangle-alert')}<span>${esc(er.message)}</span>`); }
};
async function afterLogin() {
  S.region = U.lsGet('hw_region', PACK());
  await Promise.all([loadUser(), loadChecklist(PACK()), loadMine()]);
  if (isOnline() && S.me && !S.me.guest) { api.touchLastSeen(); loadSharedIn(); }   // "last active" on the dashboard (the server writes at most every 10 min)
  refreshPackList(); loadPackEntries(PACK()).then(() => { if (S.view === 'explore') renderExplore(); });
  syncNow(); startLive();
  api.dbVersion().then((v) => { S.dbv = v; if (v < 5 && S.view === 'me') renderMe(); }).catch(() => {});
  loadWishes();
  show(SES() ? 'submit' : 'home');
}
function applyTheme() { document.documentElement.classList.toggle('nightred', !!U.lsGet('hw_night', false)); const t = U.lsGet('hw_theme', ''); t ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme'); }


// ═════════════════════════ dates: an exact day, a month, a year, or not known ═════════════════════════
const ymd = (x) => { const d = new Date(x); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };   // local date, not UTC (India is UTC+5:30)
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const precOf = (o) => o.date_precision || 'day';
function fmtObsDate(o) {
  const p = precOf(o), d = new Date(o.observed_at);
  if (p === 'none') return 'Date not known';
  if (p === 'year') return String(d.getFullYear());
  if (p === 'month') return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  return fmtDate(o.observed_at);
}
/** walk up the region tree and fill state / district / island codes */
function setRegionCodes(o, code) {
  Object.assign(o, { state_code: null, district_code: null, island_code: null, region_code: null });
  let r = regionOf(code);
  while (r) {
    if (r.kind === 'island' && !o.island_code) o.island_code = r.code;
    else if (r.kind === 'district' && !o.district_code) o.district_code = r.code;
    else if ((r.kind === 'state' || r.kind === 'ut') && !o.state_code) o.state_code = r.code;
    r = r.parent ? regionOf(r.parent) : null;
  }
  o.region_code = o.state_code || code || null;
}

// ═════════════════════════ categories (Explore) with simple line icons ═════════════════════════
const CATS = { snakes: 'Snakes', lizards: 'Lizards', geckos: 'Geckos', skinks: 'Skinks', crocs: 'Crocodiles', turtles: 'Turtles', frogs: 'Frogs', toads: 'Toads', caecilians: 'Caecilians' };
const CAT_OF = { snake: 'snakes', frog: 'frogs', toad: 'toads', caecilian: 'caecilians', gecko: 'geckos', skink: 'skinks', crocodilian: 'crocs', turtle: 'turtles', tortoise: 'turtles',
  lizard: 'lizards', agama: 'lizards', monitor: 'lizards', chameleon: 'lizards' };
const catOf = (e) => CAT_OF[e.group || byId(e.id)?.group] || ({ Testudines: 'turtles', Crocodylia: 'crocs', Anura: 'frogs', Gymnophiona: 'caecilians' }[e.order]) || 'lizards';
const CAT_ICON = {   // HerpWatch's own filled silhouettes (side or top view), 64 × 40
  snakes: `<path d="M4 33.5c5 2.6 12 2.6 18-.4 5-2.5 7.5-7.2 13-7.6 5.4-.4 8.6 3.4 13.4 1.6 3.4-1.3 4.4-4.6 3.6-8.6l-1-4.6" fill="none" stroke="currentColor" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/> <path d="M4.6 33.8 1.4 31" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/> <path d="M47.4 13.6c-.8-3.4 1-6.4 4.6-7.4 3.6-1 8.2-.2 10.4 2 1.4 1.4.8 3.2-1.2 3.8l-6 1.6c-2.4.7-4.6 1.6-6.4 2.4z"/> <circle cx="54.2" cy="8.6" r="1.1" fill="var(--sil-bg,#fff)"/>`,
  lizards: `<path d="M2 29.5c7 .8 13 .4 18-.8 4-1 7-2.6 11-3.4 3.4-.7 6.4-.2 9.4-.7 3-.5 5.2-2.2 8-3.6 2.4-1.2 5.4-1.6 8-1 2.6.5 4.6 1.7 5.2 3 .4 1-.4 1.8-1.6 2l-5.6.8c-2 .3-3.4 1.6-5.2 3.2-2.6 2.2-6 3.6-9.8 4-5.2.6-10.4.2-15.6-.4C17.4 32 9.2 31.4 2 29.5z"/> <path d="M27 29l-3.2 5.6h4M44 28.2l2.8 6.4h4M31 30l3.4 4.6M41 29.6l-2.6 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/> <path d="M38.6 25l1.4-4 1.6 3.4 1.6-4.2 1.6 3.6 1.6-4 1.4 3.2 1.4-3 1 2.2" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/> <circle cx="56" cy="22.6" r="1" fill="var(--sil-bg,#fff)"/>`,
  geckos: `<path d="M32 3.5c2.6 0 4.2 2.3 4.2 5 0 1.8-.8 3.2-1.6 4.2 2.2 1.5 3.4 4.4 3.4 8 0 3.5-1.1 6.4-3 8.1.3 2.4 1.5 4.3 3.6 5.5 1.6.9 1.5 2.7-.4 2.8-3.7.2-6.4-2.4-7.3-6.6-1.6-1.8-2.4-4.6-2.4-7.9 0-3.6 1.2-6.5 3.3-8-.8-1-1.6-2.4-1.6-4.2 0-2.7 1.6-4.9 1.8-4.9z"/> <path d="M29.5 15.5l-6.5-3.8-2.4-4M34.5 15.5l6.5-3.8 2.4-4M29.5 25l-6.4 3.4-2 4.2M34.5 25l6.4 3.4 2 4.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/> <g><circle cx="19.2" cy="6.4" r="1.5"/><circle cx="21.6" cy="5.4" r="1.3"/><circle cx="18.4" cy="8.8" r="1.3"/><circle cx="44.8" cy="6.4" r="1.5"/><circle cx="42.4" cy="5.4" r="1.3"/><circle cx="45.6" cy="8.8" r="1.3"/> <circle cx="19.6" cy="33.8" r="1.5"/><circle cx="22" cy="34.8" r="1.3"/><circle cx="18.8" cy="31.6" r="1.3"/><circle cx="44.4" cy="33.8" r="1.5"/><circle cx="42" cy="34.8" r="1.3"/><circle cx="45.2" cy="31.6" r="1.3"/></g> <circle cx="30.4" cy="6.2" r=".8" fill="var(--sil-bg,#fff)"/><circle cx="33.6" cy="6.2" r=".8" fill="var(--sil-bg,#fff)"/>`,
  skinks: `<path d="M3 28c6 .6 11 .4 16-.2 5.4-.7 10-2.2 15.6-3 5-.8 10-.9 14.6-.6 4 .3 7.6 1.2 10 2.6 1.6.9 1.4 2.4-.4 3-2.8 1-6.4 1.6-10 1.9-6 .5-11.6 1-17.4 1.1-6.6.1-12.8-.4-18.4-1.6C9.6 30.5 6 29.6 3 28z"/> <path d="M28.6 30.8l-2 4h3.6M45 30.8l1.8 3.8h3.6M32 31l2 3.4M42 31l-1.6 3.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/> <path d="M22 26.6c9-1.6 19-2.4 30-1.6" fill="none" stroke="var(--sil-bg,#fff)" stroke-width="1" stroke-linecap="round" opacity=".6"/> <circle cx="55.6" cy="26.6" r=".95" fill="var(--sil-bg,#fff)"/>`,
  crocs: `<path d="M1.5 25.5c6 .6 11.5-.2 16.5-1.6 5-1.4 9-3 14-3.6 4.4-.5 8.4 0 11.6.8 1.6-.9 3.4-1.2 5-.9l12 1.6c1.4.2 1.6 1.4.4 1.8l-8.6 1.6c-2.6.5-4.6 1.6-7 2.6-3.8 1.6-8.2 2.2-12.6 2.2-5.4 0-10.6-.6-15.8-1.4-6-.9-11-1.6-15.5-3.1z"/> <path d="M20 22.6l1.4-2.6 1.4 2.4 1.4-2.8 1.4 2.5 1.4-2.8 1.4 2.5 1.4-2.7 1.4 2.4 1.4-2.6 1.4 2.2 1.4-2.3 1.2 2" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/> <path d="M23 28l-2.4 6h4.4M38 27.6l2.4 6h4.4M27 28.6l2.4 5M35 28.4l-1.8 5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/> <path d="M47.2 22.4c0-1.6 1.4-2.8 3-2.8" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="49.4" cy="20.6" r=".75" fill="var(--sil-bg,#fff)"/>`,
  turtles: `<path d="M12 27c0-9.5 8.6-17 20-17s20 7.5 20 17z"/> <path d="M19 27c1-4 3-7.6 6.4-10.2M45 27c-1-4-3-7.6-6.4-10.2M25.4 16.8c4.4-2 8.8-2 13.2 0M26 27c.6-3.6 3-6 6-6s5.4 2.4 6 6M32 10.4V21" fill="none" stroke="var(--sil-bg,#fff)" stroke-width="1.1" stroke-linecap="round" opacity=".85"/> <path d="M51 24c2-1.6 4.4-2.6 7-2.2 2.4.4 3.6 2 3 3.6-.5 1.4-2.4 2-4.4 2H51z"/> <circle cx="58.6" cy="23.9" r=".8" fill="var(--sil-bg,#fff)"/> <path d="M16 27l-2.4 5.6h4.4L20.6 27M41 27l2.4 5.6h4.4L45.6 27M12 26l-4 2.4" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/>`,
  frogs: `<path d="M10 31.5c.4-5 3-9.6 7.6-12.6 4-2.6 8-4.2 12.4-6.6 2-1.1 3.6-3.4 6.4-3.8 2.6-.4 4.8 1.2 5.4 3.4 3.4 1 6.2 2.8 7.6 5 .7 1.2.5 2.6-.8 3l-3.2.4c-1.4 4.6-4.4 8.6-8.4 10.8-3.6 2-8 2.6-12.6 2.4-5.2-.2-10-.8-15.4-1.6z"/> <ellipse cx="19" cy="27" rx="7.2" ry="4.2" transform="rotate(-18 19 27)" fill="none" stroke="var(--sil-bg,#fff)" stroke-width="1.1" opacity=".7"/> <path d="M12 31c-2.4 1.6-3 3-1.6 3.8h12.4M38 30c1 2 .8 3.4-.4 4.6h5M28 34.8h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/> <path d="M44 19.6c2 .6 4 .6 6.2 0" fill="none" stroke="var(--sil-bg,#fff)" stroke-width=".9" stroke-linecap="round"/> <circle cx="39.6" cy="11.8" r="1.6" fill="var(--sil-bg,#fff)"/><circle cx="39.8" cy="11.9" r=".7"/>`,
  toads: `<path d="M10 31c-.6-6.4 3.4-11.6 10-14.4 4-1.7 8-2.6 12.4-2.8 2.2-2.4 5.6-3 8.2-1.6 2.4 1.2 3.4 3.6 3 5.8l3.4 3c1 1 .6 2.4-.8 2.6l-4.4.4c-1.6 4-4 7.2-7.8 8.6-4.8 1.6-10.4 1.4-15.6-.2z"/> <path d="M14 30.4c-1.4 2-1.4 3.6.2 4.4h6M34 30.4l2.4 4.4h4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/> <g fill="var(--sil-bg,#fff)" opacity=".8"><circle cx="20" cy="22" r="1"/><circle cx="25" cy="19.4" r="1"/><circle cx="23" cy="25.4" r="1"/><circle cx="29" cy="23" r="1"/><circle cx="17" cy="26.6" r="1"/><circle cx="28" cy="27.4" r=".9"/><circle cx="32" cy="18.6" r=".9"/></g> <path d="M34.6 15.6c1.6-.6 3.2-.4 4.4.6" fill="none" stroke="var(--sil-bg,#fff)" stroke-width="1.6" stroke-linecap="round"/> <circle cx="40.6" cy="13.8" r="1.3" fill="var(--sil-bg,#fff)"/><circle cx="40.8" cy="13.9" r=".55"/>`,
};
CAT_ICON.caecilians = CAT_ICON.snakes;
const catIcon = (k) => CAT_ICON[k] ? `<svg class="caticon" viewBox="0 0 64 40" fill="currentColor" aria-hidden="true">${CAT_ICON[k]}</svg>` : '';
const ART_GECKO = `<svg class="art" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="var(--accent-soft)"/><g fill="var(--accent)" transform="rotate(-24 60 60)">
  <ellipse cx="60" cy="28" rx="8" ry="10"/><ellipse cx="60" cy="56" rx="10" ry="20"/><path d="M60 74c0 16 14 20 18 32" fill="none" stroke="var(--accent)" stroke-width="7" stroke-linecap="round"/>
  <path d="M51 44 37 34M69 44l14-10M51 68 37 78M69 68l14 10" fill="none" stroke="var(--accent)" stroke-width="5.5" stroke-linecap="round"/>
  <circle cx="35" cy="32" r="4"/><circle cx="85" cy="32" r="4"/><circle cx="35" cy="80" r="4"/><circle cx="85" cy="80" r="4"/></g><circle cx="56" cy="26" r="1.8" fill="#fff"/><circle cx="66" cy="23" r="1.8" fill="#fff"/></svg>`;
const initialsOf = (m) => esc(((m?.full_name || m?.username || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2) || '?').toUpperCase());

// ═════════════════════════ HOME ═════════════════════════
const HOME = { friends: null, trips: [], loading: false };
const friendsKey = () => 'hw_friends_' + (ownerId() || 'guest');
function myLife() {
  const life = {};
  for (const o of allMyObs()) {
    if (!o.species_id || o.review_status === 'rejected') continue;
    const x = (life[o.species_id] ||= { first: o, last: o, n: 0 });
    if (String(o.observed_at) < String(x.first.observed_at)) x.first = o;
    if (String(o.observed_at) > String(x.last.observed_at)) x.last = o;
    x.n++;
  }
  return life;
}
function renderHome() {
  const el = $('home'), m = S.me || {}, ses = SES();
  const fl = HOME.friends ?? U.lsGet(friendsKey(), []);
  const life = myLife(), nLife = Object.keys(life).length, yr = String(new Date().getFullYear());
  const nYear = Object.values(life).filter((x) => allMyObs().some((o) => o.species_id === x.first.species_id && String(o.observed_at).startsWith(yr) && precOf(o) !== 'none' && o.review_status !== 'rejected')).length;
  const hr = new Date().getHours(), hello = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const waiting = outbox().length;
  const card = (f) => {
    const s = byId(f.species_id) || { id: f.species_id, sci: f.scientific_name || '', common: f.common_name || f.species_text || 'Unidentified' };
    const img = f.photo ? `<span class="th"><img src="${esc(f.photo)}" alt="" loading="lazy"></span>` : listThumb(s);
    return `<button class="fcard" data-id="${esc(f.species_id || '')}">${img}${f.lifer ? '<span class="lifer">Lifer</span>' : ''}<span class="fc-b"><b>${esc(s.common || f.species_text)}</b><small>${esc([f.place, fmtObsDate(f)].filter(Boolean).join(' · '))}</small><span class="who">@${esc(f.username)}</span></span></button>`;
  };
  el.innerHTML = `
    <div class="homebar">
      <button class="avatar" id="h-me" aria-label="Me and settings">${initialsOf(m)}</button>
      <span class="grow"><small>${hello}</small><b>${esc(m.username || 'Offline recorder')}</b></span>
      <button class="hbtn" id="h-bell" aria-label="Notifications">${I('bell')}<span class="bdot hidden" id="h-bdot"></span></button>
      <button class="hbtn go" id="h-search" aria-label="Search species">${I('search')}</button>
    </div>
    ${ses ? `<button class="hcard resume" id="h-resume"><span class="pulse"></span><span class="grow"><b>${ses.stopped ? 'Checklist ready to submit' : 'Checklist in progress'}</b><small>${ses.observations.length} species · started ${fmtTime(ses.started_at)}${ses.location_name ? ' · ' + esc(ses.location_name) : ''}</small></span><span class="pillbtn">${ses.stopped ? 'Submit' : 'Resume'}</span></button>` : ''}
    ${waiting ? `<button class="hcard" id="h-wait">${I('cloud-upload')}<span class="grow"><b>${waiting} waiting to upload</b><small>${isOnline() ? 'Uploading…' : 'They upload when you are back online'}</small></span>${I('chevron-right')}</button>` : ''}
    <div id="h-trips">${HOME.trips.length ? tripsCard(HOME.trips) : ''}</div>
    <div class="hsec"><h2>Friends' latest observations</h2>${fl.length ? '<button class="linkbtn" id="h-all">See all</button>' : ''}</div>
    ${fl.length ? `<div class="carousel">${fl.slice(0, 8).map(card).join('')}<button class="fcard more" id="h-all2"><span class="moreic">${I('arrow-right')}</span><b>See all</b><small>${fl.length} observation${fl.length === 1 ? '' : 's'}</small></button></div>`
      : `<div class="hcard empty2"><span class="ic2">${I('users')}</span><span class="grow"><b>${HOME.loading ? 'Loading…' : 'Follow your friends'}</b><small>See their latest finds and lifers here. Search by username.</small></span><button class="btn" id="h-find">Find friends</button></div>`}
    ${nLife ? `<div class="hsec"><h2>Your herping</h2></div>
      <button class="hcard stats" id="h-life"><div><b>${nLife}</b><span>Life list</span></div><div><b>${nYear}</b><span>In ${yr}</span></div><div><b>${allMySessions().length}</b><span>Trips</span></div>${I('chevron-right')}</button>`
      : `<div class="firstcard">${ART_GECKO}<h3>Log your first herp</h3><p>Start a checklist on your next walk, or log something you have already seen, even with only a rough date.</p>
        <button class="btn primary" id="h-first">${I('plus')} Log your first observation</button><button class="linkbtn" id="h-browse">Browse Explore</button></div>`}
    <div class="setlist scroll" style="margin-top:16px">
      <button class="setrow" id="h-top"><span class="rowic">${I('trophy')}</span><span class="grow"><b>Top 100</b><br><span class="small muted">Leaderboard for ${esc(packName(S.region))}</span></span>${I('chevron-right')}</button>
      <button class="setrow" id="h-friends"><span class="rowic">${I('user-plus')}</span><span class="grow"><b>Friends</b><br><span class="small muted">Follow recorders by username</span></span>${I('chevron-right')}</button>
    </div>`;
  $('h-me').onclick = () => show('me');
  $('h-search').onclick = openSearch;
  $('h-bell').onclick = openNotifications;
  $('h-resume') && ($('h-resume').onclick = () => show('submit'));
  $('h-wait') && ($('h-wait').onclick = () => { CK.tab = 'phone'; show('checklists'); });
  const all = () => openFriendsLatest(fl);
  $('h-all') && ($('h-all').onclick = all); $('h-all2') && ($('h-all2').onclick = all);
  $('h-find') && ($('h-find').onclick = openFriends);
  $('h-friends').onclick = openFriends;
  $('h-top').onclick = () => show('top');
  $('h-life') && ($('h-life').onclick = () => show('life'));
  $('h-first') && ($('h-first').onclick = () => openObservation({ standalone: true }));
  $('h-browse') && ($('h-browse').onclick = () => show('explore'));
  el.querySelectorAll('.fcard[data-id]').forEach((b) => (b.onclick = () => b.dataset.id && openSpecies(b.dataset.id)));
  bindTrips();
  lazyThumbs(el);
  paintBell();
  if (!HOME.loading && (!HOME.at || Date.now() - HOME.at > 60000)) loadHome();
}
const tripsCard = (t) => `<button class="hcard live" id="h-livetrips"><span class="avs">${t.slice(0, 3).map((x) => `<span class="avatar sm">${esc(x.username.slice(0, 2).toUpperCase())}</span>`).join('')}</span><span class="grow"><b>${t.length} friend${t.length > 1 ? 's' : ''} on an active trip</b><small>${esc(t.map((x) => '@' + x.username).slice(0, 3).join(', '))}</small></span>${I('chevron-right')}</button>`;
function bindTrips() {
  $('h-livetrips') && ($('h-livetrips').onclick = () => openSheet(`<h2>On a trip now</h2><div class="scroll" style="margin-top:10px">${HOME.trips.map((x) => `<div class="sp"><span class="avatar sm">${esc(x.username.slice(0, 2).toUpperCase())}</span><span class="nm"><b>@${esc(x.username)}</b><i>${esc([x.place, 'since ' + fmtTime(x.started_at)].filter(Boolean).join(' · '))}</i></span></div>`).join('')}</div><p class="tiny muted" style="margin-top:10px">Only friends who follow each other see when the other is out recording, and only the island or district, never the exact place.</p>`));
}
async function loadHome() {
  if (!S.me || S.me.guest || !isOnline()) return;
  HOME.loading = true;
  try {
    const [fl, trips] = await Promise.all([api.friendsLatest(60), api.friendsActiveTrips()]);
    HOME.friends = fl; HOME.trips = trips; HOME.at = Date.now();
    try { U.lsSet(friendsKey(), fl); } catch {}
  } catch {}
  HOME.loading = false;
  if (S.view === 'home') renderHome(); else paintBell();
}
function openFriendsLatest(fl) {
  openSheet(`<h2>Friends' latest</h2><div class="scroll" style="margin-top:10px">${fl.map((f) => {
    const s = byId(f.species_id) || { id: f.species_id, sci: f.scientific_name || '', common: f.common_name || f.species_text || 'Unidentified' };
    return `<button class="sp ph" data-id="${esc(f.species_id || '')}">${f.photo ? `<span class="th"><img src="${esc(f.photo)}" alt="" loading="lazy"></span>` : listThumb(s)}<span class="nm"><b>${esc(s.common)}</b>${f.lifer ? '<span class="lifer inline">Lifer</span>' : ''}<i>@${esc(f.username)}</i><span class="small muted">${esc([f.place, fmtObsDate(f)].filter(Boolean).join(' · '))}</span></span></button>`;
  }).join('')}</div>`);
  lazyThumbs($('sheetbody'));
  $('sheetbody').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => b.dataset.id && openSpecies(b.dataset.id)));
}
/** friends: follow by username; public records only, usernames only */
async function openFriends() {
  if (!S.me || S.me.guest) return toast('Sign in to follow friends');
  openSheet(`<h2>Friends</h2>
    <p class="small muted" style="margin:4px 0 12px">Follow recorders to see their public observations on Home. They see only your username, the species, the island or district and the date, never your exact spot. People who follow each other also see when the other is on a trip.</p>
    <form id="fr-f" class="row2" style="gap:8px"><input id="fr-u" placeholder="Username, e.g. herper.ravi" autocomplete="off" autocapitalize="none" required><button class="btn primary" style="flex:none">Follow</button></form>
    <div id="fr-list"><div class="empty">Loading…</div></div>`);
  let followers = 0;
  const paint = (list) => {
    if (!$('fr-list')) return;
    $('fr-list').innerHTML = `<div class="hsec"><h3 style="margin:0">Following · ${list.length}</h3><span class="small muted">${followers} follower${followers === 1 ? '' : 's'}</span></div>
      <div class="scroll" style="margin-top:8px">${list.map((f) => `<div class="sp"><span class="avatar sm">${esc(f.username.slice(0, 2).toUpperCase())}</span><span class="nm"><b>@${esc(f.username)}</b><i>${f.species} species${f.mutual ? ' · follows you' : ''}</i></span><button class="btn" data-un="${esc(f.username)}">Unfollow</button></div>`).join('') || '<div class="empty">You are not following anyone yet.</div>'}</div>`;
    $('fr-list').querySelectorAll('[data-un]').forEach((b) => (b.onclick = async () => {
      try { await api.unfollow(b.dataset.un); HOME.at = 0; paint(await api.following()); loadHome(); } catch (er) { toast(er.message); }
    }));
  };
  $('fr-f').onsubmit = async (e) => {
    e.preventDefault();
    const u = $('fr-u').value.trim().replace(/^@/, ''); if (!u) return;
    try { const name = await api.follow(u); toast(`Following @${name}`); $('fr-u').value = ''; HOME.at = 0; paint(await api.following()); loadHome(); }
    catch (er) { toast(HW.isNetError(er) ? 'Connect to the internet to follow friends' : er.message, 4000); }
  };
  try { const [l, n] = await Promise.all([api.following(), api.followersCount()]); followers = n; paint(l); } catch { paint([]); }
}
/** notifications: friends' lifers and reviews of your records */
function notifications() {
  const items = [];
  for (const f of HOME.friends ?? U.lsGet(friendsKey(), [])) if (f.lifer && precOf(f) === 'day') items.push({ at: f.observed_at, id: f.species_id, html: `<b>@${esc(f.username)}</b> got a lifer: ${esc(byId(f.species_id)?.common || f.common_name || '')}`, sub: [f.place, fmtObsDate(f)].filter(Boolean).join(' · ') });
  const ACT = { verify: 'verified', reject: 'could not accept', needs_id: 'asked for an ID on', more_info: 'asked for more details on', reidentify: 'changed the species of', suggest_id: 'suggested an ID for', comment: 'commented on', duplicate: 'marked as duplicate' };
  for (const o of S.myObs) for (const r of o.reviews || []) if (ACT[r.action] && r.reviewer_id !== S.me?.id) items.push({ at: r.created_at, obs: o.id, html: `A reviewer ${ACT[r.action]} your <b>${esc(spName(o))}</b>`, sub: r.comment ? '“' + r.comment + '”' : fmtObsDate(o) });
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 60);
}
const bellKey = () => 'hw_bell_' + (ownerId() || 'guest');
function paintBell() { const d = $('h-bdot'); if (!d) return; const seen = U.lsGet(bellKey(), ''); d.classList.toggle('hidden', !notifications().some((n) => String(n.at) > seen)); }
function openNotifications() {
  const list = notifications(), seen = U.lsGet(bellKey(), '');
  U.lsSet(bellKey(), new Date().toISOString()); paintBell();
  openSheet(`<h2>Notifications</h2><div class="scroll" style="margin-top:10px">${list.map((n, i) => `<button class="sp nrow ${String(n.at) > seen ? 'new' : ''}" data-i="${i}"><span class="nm"><span>${n.html}</span><i>${esc(n.sub || '')}</i></span><span class="days">${fmtDate(n.at)}</span></button>`).join('') || '<div class="empty">Nothing new. Friends\' lifers and reviews of your records show up here.</div>'}</div>`);
  $('sheetbody').querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { const n = list[+b.dataset.i]; if (n.obs) { closeSheet(); openObsDetail(n.obs); } else if (n.id) openSpecies(n.id); }));
}
/** search every species in the app (the current pack first) */
function openSearch() {
  openSheet(`<h2>Search species</h2><input type="search" id="gs-q" placeholder="Common or scientific name, family…" style="margin-top:10px" autocomplete="off"><div class="scroll" id="gs-r" style="margin-top:10px"></div>`);
  const inPack = new Set((packEntries(S.region) || []).map((e) => e.id));
  const draw = () => {
    const q = $('gs-q').value.trim().toLowerCase();
    const hits = S.index.filter((s) => !q || `${s.common} ${s.sci} ${s.family}`.toLowerCase().includes(q)).sort((a, b) => (inPack.has(b.id) - inPack.has(a.id)) || a.common.localeCompare(b.common)).slice(0, 40);
    $('gs-r').innerHTML = hits.map((s) => `<button class="sp ph" data-id="${esc(s.id)}">${listThumb(s)}<span class="nm"><b>${esc(s.common)}</b><i>${esc(s.sci)}</i><span class="small muted">${esc(s.family || '')}${inPack.has(s.id) ? '' : ' · not on this pack'}</span></span></button>`).join('') || '<div class="empty">No species found.</div>';
    lazyThumbs($('gs-r'));
    $('gs-r').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
  };
  $('gs-q').oninput = draw; draw(); setTimeout(() => $('gs-q')?.focus(), 250);
}

// ═════════════════════════ + (record) ═════════════════════════
function openPlus() {
  if (SES()) return show('submit');
  if (S.view === 'submit') return;
  openSheet('<div id="plus-panel"></div>', () => clearInterval(recTick));
  startPanel($('plus-panel'), true);
}

// ═════════════════════════ LIFE LIST ═════════════════════════
const LIFE = Object.assign({ sort: 'new', region: '', year: '', layout: 'list', tab: 'life' }, U.lsGet('hw_lifeopts', {}));
const wishKey = () => 'hw_wish_' + (ownerId() || 'guest');
const wishes = () => U.lsGet(wishKey(), {});
const isWished = (id) => !!wishes()[id];
async function toggleWish(id) {
  const w = wishes(), on = !w[id];
  if (on) w[id] = new Date().toISOString(); else delete w[id];
  U.lsSet(wishKey(), w);
  const ops = U.lsGet(wishKey() + '_ops', []).filter((x) => x.id !== id); ops.push({ id, on });
  U.lsSet(wishKey() + '_ops', ops);
  flushWishes();
  return on;
}
async function flushWishes() {
  if (!S.me || S.me.guest || !isOnline()) return;
  const ops = U.lsGet(wishKey() + '_ops', []);
  for (const op of ops) { try { await api.setWish(op.id, op.on); } catch { return; } U.lsSet(wishKey() + '_ops', U.lsGet(wishKey() + '_ops', []).filter((x) => x !== op && !(x.id === op.id && x.on === op.on))); }
}
async function loadWishes() {
  if (!S.me || S.me.guest || !isOnline()) return;
  await flushWishes();
  if (U.lsGet(wishKey() + '_ops', []).length) return;
  try { const rows = await api.wishlist(); if (rows) U.lsSet(wishKey(), Object.fromEntries(rows.map((r) => [r.species_id, r.created_at]))); } catch {}
}
function lifeRows() {
  const life = myLife();
  let rows = Object.entries(life).map(([id, x]) => ({ id, s: byId(id) || { id, common: id, sci: '', family: '' }, ...x }));
  if (LIFE.region) {
    rows = rows.map((r) => { const obs = allMyObs().filter((o) => o.species_id === r.id && o.review_status !== 'rejected' && obsInRegion(o, LIFE.region)).sort((a, b) => String(a.observed_at).localeCompare(String(b.observed_at))); return obs.length ? { ...r, first: obs[0], last: obs[obs.length - 1], n: obs.length } : null; }).filter(Boolean);
  }
  if (LIFE.year) rows = rows.filter((r) => precOf(r.first) !== 'none' && String(r.first.observed_at).startsWith(LIFE.year));
  const by = { new: (a, b) => String(b.first.observed_at).localeCompare(String(a.first.observed_at)), old: (a, b) => String(a.first.observed_at).localeCompare(String(b.first.observed_at)),
    alpha: (a, b) => a.s.common.localeCompare(b.s.common), family: (a, b) => (a.s.order || '').localeCompare(b.s.order || '') || (a.s.family || '').localeCompare(b.s.family || '') || a.s.sci.localeCompare(b.s.sci) };
  return rows.sort(by[LIFE.sort] || by.new);
}
function renderLife() {
  const el = $('life'), w = wishes(), life = myLife();
  const nW = Object.keys(w).length;
  const rows = LIFE.tab === 'life' ? lifeRows() : Object.keys(w).map((id) => ({ id, s: byId(id) || { id, common: id, sci: '' }, at: w[id], seen: !!life[id] })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const filtered = LIFE.region || LIFE.year;
  const item = (r) => {
    const end = r.s.endemic, sub = LIFE.tab === 'life' ? `${r.n > 1 ? r.n + ' records · ' : ''}first ${fmtObsDate(r.first)}` : r.seen ? 'On your life list' : 'Not seen yet';
    return LIFE.layout === 'grid'
      ? `<button class="ltile" data-id="${esc(r.id)}">${listThumb(r.s)}<b class="${end ? 'end' : ''}">${esc(r.s.common)}</b><small>${esc(sub)}</small></button>`
      : `<button class="sp ph ${end ? 'end' : ''} ${LIFE.tab === 'wish' && r.seen ? 'on' : ''}" data-id="${esc(r.id)}">${listThumb(r.s)}<span class="nm"><b>${esc(r.s.common)}</b><i>${esc(r.s.sci)}</i><span class="small muted">${esc(sub)}</span></span></button>`;
  };
  let body = '';
  if (LIFE.layout === 'grid') body = `<div class="lgrid">${rows.map(item).join('')}</div>`;
  else {
    let fam = null; body = '<div class="scroll">';
    for (const r of rows) { if (LIFE.sort === 'family' && LIFE.tab === 'life' && r.s.family !== fam) { fam = r.s.family; body += `<div class="fam"><span>${esc(fam || 'Other')}</span><small>${esc(r.s.order || '')}</small></div>`; } body += item(r); }
    body += '</div>';
  }
  const emptyLife = `<div class="firstcard">${ART_GECKO}<h3>${filtered ? 'No lifers for this filter' : 'No lifers yet'}</h3><p>${filtered ? 'Try another island or year.' : 'Every species you log, on a checklist or on its own, joins your life list. Already keep a list somewhere else? Import it.'}</p>
    ${filtered ? '<button class="btn" id="lf-clear">Clear filters</button>' : `<button class="btn primary" id="lf-first">${I('plus')} Log an observation</button><button class="btn" id="lf-import2">${I('upload')} Import your list</button>`}</div>`;
  const emptyWish = `<div class="firstcard">${ART_GECKO}<h3>No bookmarks yet</h3><p>Tap the bookmark on a species page to keep a list of herps you hope to find.</p><button class="btn primary" id="lf-browse">Browse Explore</button></div>`;
  el.innerHTML = `
    <div class="mehead"><h1 class="page">${LIFE.tab === 'life' ? 'Life List' : 'Bookmarks'}</h1>
      <button class="ses-ic ${LIFE.tab === 'wish' ? 'on' : ''}" id="lf-wish" aria-label="Bookmarks">${I(LIFE.tab === 'wish' ? 'bookmark-check' : 'bookmark')}</button>
      <button class="ses-ic ${filtered ? 'on' : ''}" id="lf-ref" aria-label="Refine life list">${I('sliders-horizontal')}</button></div>
    <div class="pillseg" style="margin:4px 0 14px"><button data-t="life" class="${LIFE.tab === 'life' ? 'on' : ''}">Lifers · ${Object.keys(life).length}</button><button data-t="wish" class="${LIFE.tab === 'wish' ? 'on' : ''}">Bookmarks · ${nW}</button></div>
    ${filtered && LIFE.tab === 'life' ? `<div class="chips scrollx" style="margin-bottom:10px">${LIFE.region ? `<button class="chip on" data-x="region">${esc(regionName(LIFE.region))} ×</button>` : ''}${LIFE.year ? `<button class="chip on" data-x="year">${LIFE.year} ×</button>` : ''}</div>` : ''}
    ${rows.length ? (LIFE.tab === 'life' ? `<p class="small muted" style="margin:0 2px 8px">${rows.length} species${filtered ? ' for this filter' : ''} · sorted ${{ new: 'newest first', old: 'oldest first', alpha: 'A–Z', family: 'by family' }[LIFE.sort]}</p>` : '') + body : LIFE.tab === 'life' ? emptyLife : emptyWish}
    ${LIFE.tab === 'life' && rows.length ? `<button class="btn btn-block" id="lf-import" style="margin-top:14px">${I('upload')} Import your list</button>` : ''}`;
  el.querySelectorAll('.pillseg [data-t]').forEach((b) => (b.onclick = () => { LIFE.tab = b.dataset.t; renderLife(); }));
  $('lf-wish').onclick = () => { LIFE.tab = LIFE.tab === 'wish' ? 'life' : 'wish'; renderLife(); };
  $('lf-ref').onclick = openLifeRefine;
  el.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { LIFE[b.dataset.x] = ''; U.lsSet('hw_lifeopts', LIFE); renderLife(); }));
  el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
  $('lf-clear') && ($('lf-clear').onclick = () => { LIFE.region = ''; LIFE.year = ''; U.lsSet('hw_lifeopts', LIFE); renderLife(); });
  $('lf-first') && ($('lf-first').onclick = () => openObservation({ standalone: true }));
  $('lf-browse') && ($('lf-browse').onclick = () => show('explore'));
  ['lf-import', 'lf-import2'].forEach((k) => $(k) && ($(k).onclick = openImport));
  lazyThumbs(el);
  if (!renderLife._w) { renderLife._w = true; loadWishes().then(() => S.view === 'life' && renderLife()); }
}
function openLifeRefine() {
  const years = [...new Set(allMyObs().filter((o) => o.species_id && precOf(o) !== 'none').map((o) => ymd(o.observed_at).slice(0, 4)))].sort().reverse();
  const opt = (k, list) => list.map(([v, l]) => `<button type="button" data-k="${k}" data-v="${esc(v)}" class="${String(LIFE[k]) === String(v) ? 'on' : ''}">${esc(l)}</button>`).join('');
  openSheet(`<h2>Refine life list</h2>
    <div class="rf"><label>Region</label><select id="lr-reg">${regionOptions(LIFE.region, { blank: 'Everywhere' })}</select></div>
    <div class="rf"><label>Lifer year</label><select id="lr-year"><option value="">Any year</option>${years.map((y) => `<option ${LIFE.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
    <div class="rf"><label>Sort by</label><div class="seg">${opt('sort', [['new', 'Newest'], ['old', 'Oldest'], ['alpha', 'A–Z'], ['family', 'Family']])}</div></div>
    <div class="rf"><label>Layout</label><div class="seg">${opt('layout', [['list', 'List'], ['grid', 'Grid']])}</div></div>
    <button class="btn primary btn-block" id="lr-go" style="margin-top:18px">Show</button>`);
  $('sheetbody').querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { LIFE[b.dataset.k] = b.dataset.v; b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('lr-go').onclick = () => { LIFE.region = $('lr-reg').value; LIFE.year = $('lr-year').value; U.lsSet('hw_lifeopts', LIFE); closeSheet(); renderLife(); };
}
/** import a life list: pasted names or a CSV (common or scientific names, optional dates) */
const normName = (x) => String(x || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]+/g, ' ').trim();
function parseRoughDate(x) {
  x = String(x || '').trim();
  let m;
  if ((m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return { t: new Date(+m[1], +m[2] - 1, +m[3], 12), p: 'day' };
  if ((m = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return { t: new Date(+m[3], +m[2] - 1, +m[1], 12), p: 'day' };
  if ((m = x.match(/^(\d{4})-(\d{1,2})$/))) return { t: new Date(+m[1], +m[2] - 1, 1, 12), p: 'month' };
  if ((m = x.match(/^(\d{1,2})[/.-](\d{4})$/))) return { t: new Date(+m[2], +m[1] - 1, 1, 12), p: 'month' };
  if ((m = x.match(/^(\d{4})$/)) && +m[1] > 1900 && +m[1] <= new Date().getFullYear()) return { t: new Date(+m[1], 0, 1, 12), p: 'year' };
  return null;
}
function matchImport(text) {
  const names = new Map();
  for (const s of S.index) { names.set(normName(s.common), s.id); names.set(normName(s.sci), s.id); }
  const out = { hits: [], miss: [] }, seen = new Set();
  for (const line of String(text).split(/\r?\n/)) {
    const cells = line.split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, '').trim()).filter(Boolean);
    if (!cells.length) continue;
    let id = null, date = null;
    for (const c of cells) { if (!id && names.has(normName(c))) id = names.get(normName(c)); if (!date) date = parseRoughDate(c); }
    if (!id) { const c = cells.find((x) => !parseRoughDate(x)); if (c && !/^(common|scientific|species|name|date|taxon)/i.test(c)) out.miss.push(c); continue; }
    if (seen.has(id)) continue; seen.add(id);
    out.hits.push({ id, date });
  }
  return out;
}
function openImport() {
  if (!S.me) return toast('Sign in first');
  openSheet(`<h2>Import your list</h2>
    <p class="small muted" style="margin:4px 0 10px">Paste one species per line, common or scientific name. Add a date after a comma if you know it: a day (2021-11-04), a month (2019-03) or a year (2016). Lines without a date are saved with no date.</p>
    <textarea id="im-t" rows="7" placeholder="Andaman Day Gecko, 2019-03&#10;Coryphophylax subcristatus, 2021-11-04&#10;Andaman Cobra"></textarea>
    <label class="btn btn-block" style="margin-top:8px">${I('file-text')} Choose a CSV or text file<input type="file" id="im-f" accept=".csv,.txt,text/csv,text/plain" hidden></label>
    <div id="im-p"></div>
    <button class="btn primary btn-block" id="im-go" style="margin-top:12px" disabled>Check names</button>
    <p class="tiny muted" style="margin-top:8px">Imported records are private: they fill your life list but are not shown on public maps or the leaderboard.</p>`);
  let res = null;
  const preview = () => {
    res = matchImport($('im-t').value);
    const life = myLife(), fresh = res.hits.filter((h) => !life[h.id]);
    $('im-p').innerHTML = res.hits.length || res.miss.length ? `<div class="note ${fresh.length ? 'ok' : ''}" style="margin-top:10px">${I('circle-check')}<span><b>${fresh.length}</b> new for your life list${res.hits.length - fresh.length ? `, ${res.hits.length - fresh.length} already on it` : ''}.${res.miss.length ? ` <b>${res.miss.length}</b> not recognised: ${esc(res.miss.slice(0, 6).join(', '))}${res.miss.length > 6 ? '…' : ''}` : ''}</span></div>` : '';
    $('im-go').disabled = !fresh.length; $('im-go').textContent = fresh.length ? `Add ${fresh.length} species to my life list` : 'Check names';
    res.fresh = fresh;
  };
  $('im-t').oninput = () => { clearTimeout(openImport._t); openImport._t = setTimeout(preview, 250); };
  $('im-f').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; $('im-t').value = (await f.text()).slice(0, 200000); preview(); };
  $('im-go').onclick = async () => {
    if (!res?.fresh?.length) return;
    const now = new Date().toISOString();
    const items = res.fresh.map((h) => {
      const o = { id: U.uid(), trip_id: null, species_id: h.id, species_text: '', count: 1, observed_at: (h.date?.t || new Date()).toISOString(), date_precision: h.date?.p || 'none',
        lat: null, lng: null, accuracy_m: null, elevation_m: null, location_name: '', id_confidence: 'certain', evidence: 'direct', mortality: '', origin: 'wild', notes: 'Imported life list', privacy: 'private', photos: [], _photos: [] };
      return { kind: 'obs', id: o.id, observation: cleanObs(o), owner: ownerId(), queued_at: now };
    });
    saveOutbox([...outbox(), ...items]); paintSync(); syncNow();
    closeSheet(); toast(`${items.length} species added to your life list`); LIFE.tab = 'life'; show('life');
  };
}

// ═════════════════════════ EXPLORE: the pack as a simple checklist ═════════════════════════
// Category icons on top (only the categories this pack has), search and a family filter; tap a species for its page.
const EXQ = Object.assign({ q: '', cat: '', family: '' }, U.lsGet('hw_exq2', {}), { q: '' });
const saveEXQ = () => U.lsSet('hw_exq2', { cat: EXQ.cat, family: EXQ.family });
function renderExplore() {
  ['list', 'map'].forEach((t) => $('ex-' + t).classList.toggle('hidden', t !== exTab));
  const pe = packEntries(S.region) || [];
  $('ex-head').innerHTML = `<button class="packline" id="ex-pack"><span class="grow"><small>Pack</small><b>${esc(packName(S.region))}</b></span><span class="chg">Change</span></button>
    <button class="maptoggle ${exTab === 'map' ? 'on' : ''}" id="ex-maptg" aria-label="${exTab === 'map' ? 'Show the list' : 'Show the map'}">${I(exTab === 'map' ? 'list' : 'map')}</button>`;
  $('ex-pack').onclick = () => openPackPicker(() => { EXQ.cat = ''; EXQ.family = ''; saveEXQ(); renderExplore(); }, true);
  $('ex-maptg').onclick = () => { exTab = exTab === 'map' ? 'list' : 'map'; renderExplore(); };
  if (exTab === 'map') return renderExMap();
  if (!pe.length) { $('ex-list').innerHTML = '<div class="empty">Loading…</div>'; loadPackEntries(S.region).then(() => S.view === 'explore' && renderExplore()); return; }
  renderPackList();
}
function renderPackList() {
  const el = $('ex-list'), all = packEntries(S.region) || [];
  const n = {}; for (const e of all) { const c = catOf(e); n[c] = (n[c] || 0) + 1; }
  if (EXQ.cat && !n[EXQ.cat]) EXQ.cat = '';
  const inCat = all.filter((e) => !EXQ.cat || catOf(e) === EXQ.cat);
  const fams = [...new Set(inCat.map((e) => e.family).filter(Boolean))];
  if (EXQ.family && !fams.includes(EXQ.family)) EXQ.family = '';
  const q = EXQ.q.trim().toLowerCase();
  const list = inCat.filter((e) => (!EXQ.family || e.family === EXQ.family) && (!q || `${e.common} ${e.sci} ${e.family}`.toLowerCase().includes(q)));
  const life = myLife();
  let h = `<div class="cats" role="tablist">${[['', 'All', all.length], ...Object.entries(CATS).filter(([k]) => n[k]).map(([k, l]) => [k, l, n[k]])]
      .map(([k, l, c]) => `<button class="cat ${EXQ.cat === k ? 'on' : ''}" data-cat="${k}" role="tab" aria-selected="${EXQ.cat === k}"><span class="ci">${k ? catIcon(k) : `<b class="allnum">${c}</b>`}</span><span class="cl">${l}</span>${k ? `<span class="cn">${c}</span>` : '<span class="cn">species</span>'}</button>`).join('')}</div>
    <div class="exsearch"><input type="search" id="ex-q" placeholder="Search ${inCat.length} species" value="${esc(EXQ.q)}">
      ${fams.length > 1 ? `<select id="ex-fam" aria-label="Family"><option value="">All families</option>${fams.map((f) => `<option ${EXQ.family === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>` : ''}</div>
    <div id="ex-rows" class="scroll">`;
  let fam = null;
  for (const e of list) {
    if (e.family !== fam) { fam = e.family; h += `<div class="fam"><span>${esc(e.family || 'Other')}</span><small>${esc(e.order || '')}</small></div>`; }
    const s = byId(e.id) || e;
    h += `<button class="sp ph ${isEnd(e.tag) ? 'end' : ''} ${life[e.id] ? 'on' : ''}" data-id="${esc(e.id)}">${listThumb(s)}<span class="nm"><b>${esc(e.common)}</b>${e.tag ? `<span class="tag">${esc(e.tag)}</span>` : ''}${s.venom === 'venomous' ? '<span class="ven" title="Venomous">Venomous</span>' : ''}<i>${esc(e.sci)}</i></span>${I('chevron-right')}</button>`;
  }
  if (!list.length) h += `<div class="empty">No species match.</div>`;
  h += `</div><div class="legend">${Object.entries(TAGS).map(([k, v]) => `<span><span class="tag">${k}</span> ${esc(v)}</span>`).join('')}</div>`;
  if (packsRequired() && all.some((e) => !isUnlocked(e.id))) h += `<button class="linkbtn unlockline" id="ex-buy">${I('lock')} Unlock ID notes, calls and field notes for this pack</button>`;
  el.innerHTML = h;
  el.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { EXQ.cat = b.dataset.cat; EXQ.family = ''; saveEXQ(); renderPackList(); }));
  $('ex-fam') && ($('ex-fam').onchange = (e) => { EXQ.family = e.target.value; saveEXQ(); renderPackList(); });
  $('ex-q').oninput = (ev) => { EXQ.q = ev.target.value; clearTimeout(renderPackList._t); renderPackList._t = setTimeout(() => { renderPackList(); const i = $('ex-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200); };
  lazyThumbs(el);
  el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
  $('ex-buy') && ($('ex-buy').onclick = () => openStore(S.region.split('-').slice(0, 2).join('-')));
  const on = el.querySelector('.cat.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// ═════════════════════════ boot ═════════════════════════
(async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});   // first, so guests and first sign-ins also get the offline copy
  applyTheme();
  $('brand').textContent = HW.C.APP_NAME; document.title = HW.C.APP_NAME + ' Field App'; $('tagline').textContent = HW.C.TAGLINE || '';
  $('auth-app').textContent = $('auth-name').textContent = HW.C.APP_NAME;
  document.querySelectorAll('[data-ic]').forEach((el) => (el.innerHTML = I(el.dataset.ic)));
  document.querySelectorAll('.iconbtn[data-install]').forEach((el) => (el.innerHTML = I('download')));
  await Promise.all(['hw_session', 'hw_outbox'].map((k) => U.durGet(k)));   // re-seed localStorage if the browser cleared it
  // with a cached catalogue don't wait for the network (offline with an expired token every request waits for a refresh that cannot happen)
  await (U.lsGet('hw_cat', null) ? Promise.race([loadCatalog(), new Promise((ok) => setTimeout(ok, 3000))]) : loadCatalog());
  $('up-region').innerHTML = regionOptions(S.me?.home_region || S.region, { kinds: ['country', 'state', 'ut'] });
  if (SES()) Geo.start(onSessionFix);                      // a session survives app restarts: keep tracking
  try { S.me = await api.session(); } catch { S.me = null; }
  const linkErr = api.linkError();
  if (!S.me) {
    paintSync(); paintAuthHints(); show('auth');
    if (linkErr) { authNote(`${I('triangle-alert')}<span>${esc(linkErr)}</span>`); toast(linkErr, 7000); }
    return;
  }
  if (api.isRecovery()) { await afterLogin(); return askNewPassword(); }
  await afterLogin();
  const h = location.hash.slice(1);
  if (new URLSearchParams(location.search).get('app') === 'roadkill' && !SES()) { U.lsSet('hw_last_type', 'road'); show('submit'); }   // road-kill launcher
  else if (!SES() && VIEWS[h]) show(h);
})();
if (HW.CONFIGURED) { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.async = true; document.head.appendChild(s); }
