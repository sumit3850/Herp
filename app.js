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
const packOf = (id) => S.packs.find((p) => p.id === id) || { name: id || 'Other', emoji: '', color: '#0a7b65' };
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
  await loadPreview(region);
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
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { scheduleLive(); loadMine().then(() => ['home', 'obs'].includes(S.view) && rerender()); } });
setInterval(() => { if (document.visibilityState === 'visible') refreshLive(); }, 3 * 60 * 1000);

// ───────────────────────── GPS ─────────────────────────
const fixOf = (p) => ({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude, t: p.timestamp });
const Geo = {
  wid: null, last: null, subs: new Set(), lock: null, err: '',
  start(fn) {
    if (fn) this.subs.add(fn);
    if (this.wid != null || !navigator.geolocation) return;
    this.wid = navigator.geolocation.watchPosition((p) => { this.err = ''; this.last = fixOf(p); this.subs.forEach((f) => f(this.last)); },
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
      const done = () => { clearTimeout(t); this.stop(fn); res(best); };
      const t = setTimeout(done, ms);
      this.start(fn);
    });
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
const rawSES = () => U.lsGet('hw_session', null);
const SES = () => { const x = rawSES(); return x && isMine(x) ? x : null; };           // the session being recorded
const saveSES = (s, durable = true) => { if (s && s.owner === undefined) s.owner = ownerId(); return durable ? U.durSet('hw_session', s) : U.lsSet('hw_session', s); };
const rawOutbox = () => U.lsGet('hw_outbox', []);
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
  let o = outbox(), changed = false;
  for (const item of [...o]) {
    try {
      if (item.kind === 'session') {
        const photos = [];
        for (const ob of item.observations) photos.push(...(await uploadPhotosOf(ob)));
        o = o.map((x) => (x === item ? item : x)); saveOutbox(o);    // keep uploaded photo URLs if the next step fails
        await api.saveSession({ session: item.session, observations: item.observations, removed: item.removed || [], points: item.points || [], photos });
      } else if (item.kind === 'obs') {
        const photos = await uploadPhotosOf(item.observation);
        saveOutbox(o);
        await api.saveObservation({ observation: item.observation, photos });
      } else if (item.kind === 'rescue') await api.saveRescue(item.rescue);
      else if (item.kind === 'del_rescue') await api.deleteRescue(item.id);
      else if (item.kind === 'del_obs') await api.deleteObservation(item.id);
      else if (item.kind === 'del_session') await api.deleteSession(item.id);
      const done = item.kind === 'session' ? item.observations : item.kind === 'obs' ? [item.observation] : [];
      for (const ob of done) for (const p of ob._photos || []) U.photoStore.del(p.id);
      o = o.filter((x) => x !== item); saveOutbox(o); changed = true;
    } catch (e) {
      console.warn('sync failed', e);
      if (HW.isNetError(e)) break;                                   // offline: retried automatically
      item.error = e.message; saveOutbox(o);
      toast('Could not upload a record: ' + e.message, 6000);
      if (e.code === 'db_update_needed') break;
    }
  }
  syncing = false; paintSync();
  if (changed) { await loadMine(); if (['checklists', 'me', 'explore'].includes(S.view)) rerender(); }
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
// eBird-style: Submit · Checklists · Explore · Top 100 · Me
const VIEWS = { explore: renderExplore, submit: renderSubmit, checklists: renderChecklists, top: renderTopPage, me: renderMe, species: () => renderSpeciesPage() };
const TITLES = { submit: 'Submit', checklists: 'Checklists', explore: 'Explore', top: 'Top 100', me: 'Me', species: 'Species' };
function show(v) {
  if (v !== 'auth' && !VIEWS[v]) v = 'explore';
  if (S.view === 'submit' && v !== 'submit') recLeave();
  if (S.view === 'species' && v !== 'species' && spPage.map) { try { spPage.map.m.remove(); } catch {} spPage.map = null; }
  S.view = v;
  document.querySelectorAll('.view').forEach((x) => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === (v === 'species' ? 'explore' : v)));
  document.body.classList.toggle('authing', v === 'auth');
  document.body.classList.toggle('sppage', v === 'species');
  paintChrome(v);
  VIEWS[v]?.();
  if (v !== 'auth') history.replaceState(null, '', '#' + v);
  const y0 = v === spPage.back && spPage.y ? spPage.y : 0; if (y0) spPage.y = 0;
  scrollTo(0, y0);
}
const rerender = () => VIEWS[S.view]?.();
$('tabs').onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v); };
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
  try { const l = await api.listPacks(); U.lsSet('hw_packs', l); return l; } catch { return packList(); }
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
async function usePack(code) {
  U.lsSet('hw_pack', code); S.region = code; U.lsSet('hw_region', code);
  await loadChecklist(code); await loadPackEntries(code);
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
  startOffset = 0;
  const el = $('sub');
  const paint = () => { const t = new Date(Date.now() + startOffset * 60000); $('s-date').textContent = t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); $('s-time').textContent = t.toTimeString().slice(0, 5); };
  el.innerHTML = `
    <div class="submit">
      <button class="packchip" id="s-pack">${I('layers')}<span class="grow"><small>Pack</small><b>${esc(packName())}</b></span>${I('chevron-right')}</button>
      <div class="sblock"><span class="lab">Date</span><b class="big" id="s-date"></b></div>
      <div class="sblock"><span class="lab">Start time</span><b class="big" id="s-time"></b>
        <div class="pm"><button class="round" id="s-minus" aria-label="5 minutes earlier">−</button><button class="round plain" id="s-plus" aria-label="5 minutes later">+</button></div></div>
      <button class="btn primary bigstart" id="s-go">Start checklist</button>
      <button class="linkbtn" id="s-single">Add a single observation instead</button>
    </div>
    <button class="packchip" id="s-rescue" style="margin-top:12px">${I('route')}<span class="grow"><small>For rescuers</small><b>Log a snake rescue</b></span>${I('chevron-right')}</button>`;
  paint(); recTick = setInterval(() => $('s-time') && paint(), 15000);
  $('s-minus').onclick = () => { startOffset -= 5; paint(); };
  $('s-plus').onclick = () => { if (startOffset < 0) startOffset += 5; paint(); };
  $('s-pack').onclick = () => openPackPicker(() => renderSubmit());
  $('s-go').onclick = () => (U.lsGet('hw_ethics_ok', false) ? startSession() : ethicsNote(startSession));
  $('s-rescue').onclick = () => openRescue();
  $('s-single').onclick = () => openObservation({ standalone: true });
  Geo.start();   // warm up GPS so the first entries have a good fix
}
async function startSession() {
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
    status: 'active', started_at: new Date(Date.now() + startOffset * 60000).toISOString(), paused_ms: 0, paused_at: null, track_on: true,
    lat: f0 ? +f0.lat.toFixed(6) : null, lng: f0 ? +f0.lng.toFixed(6) : null, start_accuracy_m: f0 ? Math.round(f0.acc) : null, start_elevation_m: elev(f0), location_name: '', ...(await placeOf(f0)),
    track: [], points: [], observations: [], removed: [],
  };
  saveSES(s);
  renderSubmit();
  loadPackEntries(s.pack).then(() => { if (S.view === 'submit' && SES()?.id === s.id) paintRows(); });
  const f = await Geo.best(15, 10000);
  const x = SES(); if (!f || !x || x.id !== s.id) return;
  if (x.start_accuracy_m == null || f.acc < x.start_accuracy_m) { Object.assign(x, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), start_accuracy_m: Math.round(f.acc), start_elevation_m: elev(f) }, await placeOf(f)); saveSES(x); }
  U.placeName(f.lat, f.lng).then((n) => { const y = SES(); if (n && y && y.id === s.id && !y.location_name) { y.location_name = n; saveSES(y); if ($('r-locname')) $('r-locname').textContent = n; } });
}

// ═════════════════════════ the checklist (recording) ═════════════════════════
// One entry per species, like a printed checklist: − count + · X (present, not counted) · H (heard) · ✎ details
const REC = { q: '', flt: 'all' };
function elapsed(s) {
  const end = s.status === 'paused' ? new Date(s.paused_at) : new Date();
  return end - new Date(s.started_at) - (s.paused_ms || 0);
}
function onSessionFix(f) {
  const s = SES(); if (!s) return;
  if (f && s.status === 'active' && !s.stopped && f.acc <= 60) {
    const p = [+f.lat.toFixed(6), +f.lng.toFixed(6)], prev = s.track[s.track.length - 1];
    const d = prev ? U.haversineKm(prev, p) * 1000 : 1e9;
    if (!prev || (d >= 8 && d <= 3000)) {
      s.track.push(p);
      s.points.push({ t: new Date(f.t).toISOString(), lat: p[0], lng: p[1], accuracy_m: Math.round(f.acc), elevation_m: elev(f) });
      saveSES(s, s.points.length % 10 === 0);
    }
  }
  paintLive(s, f);
}
const entryOf = (s, key) => s.observations.find((o) => (o.species_id || 'x:' + o.species_text) === key);
function renderChecklist() {
  const s = SES(); if (!s) return renderSubmit();
  Geo.start(onSessionFix);
  document.body.classList.add('recording');
  const el = $('sub');
  el.innerHTML = `
    <div class="ses-top">
      <button class="ses-ic" id="r-mapbtn" aria-label="Map">${I('map')}</button>
      <b class="mono" id="r-timer">${mmss(elapsed(s))}</b><b class="mono" id="r-km">${dist(U.trackKm(s.track))}</b><span class="acc" id="r-gps">GPS…</span>
      <button class="ses-loc" id="r-loc">${I('map-pin')}<span id="r-locname">${esc(s.location_name || regionName(s.island_code || s.district_code || s.state_code) || 'Locating…')}</span></button>
    </div>
    <div id="recmap" class="hidden"></div>
    <div class="lbar">
      <div class="row2"><input type="search" id="r-q" placeholder="Find a species" aria-label="Find a species" value="${esc(REC.q)}" autocomplete="off">
        <button class="chip" id="r-mine" aria-pressed="${REC.flt === 'on'}"><span id="r-sum">0</span> on my list</button></div>
      <button class="addq hidden" id="r-addq"></button>
    </div>
    <div id="rows"><div class="empty">Loading the checklist…</div></div>
    <p class="tiny muted" style="margin-top:10px">Tap a species to add one. Tap its number to change it, mark it heard, or add photos. Tags: ${Object.entries(TAGS).map(([k, v]) => `<b>${k}</b> ${esc(v.toLowerCase())}`).join(' · ')}.</p>
    <div class="ses-bar">
      <button class="ses-ic" id="r-notes" aria-label="Checklist comments">${I('message-square')}${s.notes ? '<i class="dotmark"></i>' : ''}</button>
      <button class="ses-ic" id="r-pause" aria-label="${s.status === 'active' ? 'Pause' : 'Resume'}">${I(s.status === 'active' ? 'pause' : 'play')}</button>
      <button class="ses-ic ${document.documentElement.classList.contains('nightred') ? 'on' : ''}" id="r-night" aria-label="Red night mode" title="Red night mode: keeps your night vision">${I('moon')}</button>
      <span class="grow"></span>
      <button class="btn primary ses-stop" id="r-stop">Stop</button>
    </div>`;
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
  box.innerHTML = h || `<div class="empty">This pack has no species yet. Open <b>Me → Packs</b> to download one, or add species below.</div>`;
  for (const r of box.querySelectorAll('.sr')) paintRow(r);
  applyFilter(); paintSum();
  box.onclick = onRowClick;
}
function rowHtml(key, n, common, sci, tag) {
  const sp = byId(key);
  return `<div class="sr ${isEnd(tag) ? 'end' : ''}" data-key="${esc(key)}" data-end="${isEnd(tag) ? 1 : 0}" data-text="${esc(`${common} ${sci} ${sp?.family || ''}`.toLowerCase())}">
    <button class="sr-tap" aria-label="Add one ${esc(common)}"><b>${esc(common)}</b>${tag ? `<span class="tag" title="${esc(TAGS[tag] || '')}">${esc(tag)}</span>` : ''}${sp?.venom === 'venomous' ? `<span class="vtag" title="Venomous: do not handle">${I('triangle-alert')}</span>` : ''}<i>${esc(sci)}</i></button>
    <button class="sr-cnt" aria-label="Change the number">+</button></div>`;
}
function paintRow(r) {
  const s = SES(); const o = s && entryOf(s, r.dataset.key);
  const c = r.querySelector('.sr-cnt');
  r.classList.toggle('on', !!o); r.classList.toggle('heard', !!o && o.evidence === 'call');
  c.textContent = !o ? '+' : o._x ? 'X' : String(o.count);
  c.classList.toggle('has', !!o);
}
function paintSum() {
  const s = SES(); if (!s || !$('r-sum')) return;
  $('r-sum').textContent = s.observations.length;
}
function applyFilter() {
  const box = $('rows'); if (!box) return;
  const s = SES(), q = REC.q.trim().toLowerCase();
  let last = null, any = false;
  for (const r of box.children) {
    if (r.dataset.fam) { if (last) last.hidden = !any; last = r; any = false; continue; }
    if (!r.classList.contains('sr')) continue;
    const ok = (!q || r.dataset.text.includes(q)) && (REC.flt === 'all' || (REC.flt === 'on' && !!entryOf(s, r.dataset.key)) || (REC.flt === 'end' && r.dataset.end === '1'));
    r.hidden = !ok; if (ok) any = true;
  }
  if (last) last.hidden = !any;
  const shown = [...box.children].some((r) => r.classList.contains('sr') && !r.hidden);
  const qa = $('r-addq'); if (qa) { qa.classList.toggle('hidden', !q || (shown && q.length < 3)); qa.innerHTML = `${I('plus')} Add “${esc(REC.q.trim())}”${shown ? '' : ' (not on this pack)'}`; }
}
function newEntry(x, patch) {
  const f = Geo.last && Date.now() - Geo.last.t < 60000 ? Geo.last : null;
  const o = { id: U.uid(), trip_id: x.id, species_id: null, species_text: '', count: 1, observed_at: new Date().toISOString(),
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
function onRowClick(e) {
  const r = e.target.closest('.sr'); if (!r) return;
  const key = r.dataset.key, o = entryOf(SES(), key);
  if (e.target.closest('.sr-cnt')) return o ? editCount(key, r) : (setCount(key, 1), bump(r));
  setCount(key, o ? (o._x ? 1 : +o.count + 1) : 1); bump(r);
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
  const s = SES(), o = entryOf(s, key); if (!o) return;
  const sp = byId(o.species_id);
  openSheet(`<h3>${esc(sp ? sp.common : o.species_text)}</h3>${sp ? `<p class="small muted"><i>${esc(sp.sci)}</i></p>` : ''}
    <div class="numedit"><button id="ne-m" aria-label="One less">−</button><input id="ne-v" inputmode="numeric" value="${o._x ? '' : o.count}" placeholder="X" aria-label="Number"><button id="ne-p" aria-label="One more">+</button></div>
    <div class="chips" style="justify-content:center;margin-top:12px"><button class="chip" id="ne-x" aria-pressed="${!!o._x}">Present, not counted</button><button class="chip" id="ne-h" aria-pressed="${o.evidence === 'call'}">Heard only</button><button class="chip" id="ne-rk" aria-pressed="${o.mortality === 'roadkill'}">Road-killed</button></div>
    <p class="lab2">Where was it?</p>
    <div class="chips" id="ne-mh">${QUICK_MH.map((m) => `<button class="chip small" data-mh="${esc(m.toLowerCase())}" aria-pressed="${(o.microhabitat || '') === m.toLowerCase()}">${esc(m)}</button>`).join('')}</div>
    ${['frog', 'toad'].includes(sp?.group) ? `<button class="btn btn-block" id="ne-rec" style="margin-top:12px">${I('play')} Record its call</button><p class="tiny muted" id="ne-recmsg">${(o._photos || []).some((p) => p.feature === 'call') ? 'A call is attached.' : ''}</p>` : ''}
    <div class="row2" style="margin-top:16px"><button class="btn grow" id="ne-d">${I('camera')} Photos & notes</button><button class="btn danger" id="ne-rm">${I('trash-2')} Remove</button></div>
    <button class="btn primary btn-block" id="ne-ok" style="margin-top:12px;min-height:50px">Done</button>`, () => { paintRow(r); paintSum(); });
  const v = $('ne-v');
  const set = (n) => { v.value = n; o._x = false; $('ne-x').setAttribute('aria-pressed', false); };
  $('ne-m').onclick = () => set(Math.max(1, (parseInt(v.value, 10) || 1) - 1));
  $('ne-p').onclick = () => set((parseInt(v.value, 10) || 0) + 1);
  $('ne-x').onclick = () => { const on = $('ne-x').getAttribute('aria-pressed') !== 'true'; $('ne-x').setAttribute('aria-pressed', on); if (on) v.value = ''; };
  $('ne-h').onclick = () => { const on = $('ne-h').getAttribute('aria-pressed') !== 'true'; $('ne-h').setAttribute('aria-pressed', on); };
  $('ne-rk').onclick = () => { const on = $('ne-rk').getAttribute('aria-pressed') !== 'true'; $('ne-rk').setAttribute('aria-pressed', on); };
  $('ne-mh').onclick = (e) => { const b = e.target.closest('[data-mh]'); if (!b) return; const on = b.getAttribute('aria-pressed') !== 'true'; $('ne-mh').querySelectorAll('[data-mh]').forEach((c) => c.setAttribute('aria-pressed', c === b && on)); };
  $('ne-rec') && ($('ne-rec').onclick = () => recordCall(key));
  const save = () => {
    const x = $('ne-x').getAttribute('aria-pressed') === 'true' || v.value.trim().toUpperCase() === 'X';
    const n = parseInt(v.value, 10);
    setCount(key, x ? 'X' : n > 0 ? n : 0);
    const cur = SES(), y = entryOf(cur, key);
    if (y) {
      y.evidence = $('ne-h').getAttribute('aria-pressed') === 'true' ? 'call' : y.evidence === 'call' ? 'direct' : y.evidence;
      y.mortality = $('ne-rk').getAttribute('aria-pressed') === 'true' ? 'roadkill' : y.mortality === 'roadkill' ? '' : y.mortality;
      const mh = $('ne-mh').querySelector('[aria-pressed=true]'); y.microhabitat = mh ? mh.dataset.mh : (QUICK_MH.map((m) => m.toLowerCase()).includes(y.microhabitat) ? '' : y.microhabitat);
      saveSES(cur);
    }
  };
  $('ne-ok').onclick = () => { save(); closeSheet(); };
  $('ne-rm').onclick = () => { setCount(key, 0); closeSheet(); };
  $('ne-d').onclick = () => { save(); closeSheet(); const y = entryOf(SES(), key); if (y) openObservation({ session: true, edit: y }); };
  v.focus(); v.select();
}
function paintLive(s, f) {
  if (S.view !== 'submit' || !$('r-km')) return;
  $('r-km').textContent = dist(U.trackKm(s.track));
  const a = f ? Math.round(f.acc) : null;
  $('r-gps').className = 'acc ' + (a == null ? 'poor' : a <= 10 ? 'good' : a <= 30 ? 'ok' : 'poor');
  $('r-gps').textContent = a == null ? (Geo.err ? 'No GPS' : 'GPS…') : `±${a} m`;
  if (recMap?.m && f) { recMap.line.setLatLngs(s.track); recMap.me ? recMap.me.setLatLng([f.lat, f.lng]) : (recMap.me = L.circleMarker([f.lat, f.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#0b77d4', fillOpacity: 1 }).addTo(recMap.m)); }
  if (f && s.lat == null) { const x = SES(); if (x && x.lat == null) { Object.assign(x, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), start_accuracy_m: Math.round(f.acc), start_elevation_m: elev(f) }); placeOf(f).then((r) => { Object.assign(x, r); saveSES(x); }); } }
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
    x.manual_min = Math.round(elapsed({ ...x, status: 'paused', paused_at: x.ended_at }) / 60000); x.manual_km = +U.trackKm(x.track).toFixed(2);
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
        <div><label for="rv-km">${miles() ? 'Miles' : 'Km'}</label><div class="rv-box"><input id="rv-km" type="number" min="0" step="0.01" inputmode="decimal" value="${s.manual_km == null ? '' : miles() ? (s.manual_km * 0.621371).toFixed(2) : s.manual_km}">${I('route')}</div></div>
      </div>
    </div>
    <p style="margin:18px 0 10px">Are you submitting a complete checklist of the reptiles and amphibians you were able to identify?</p>
    <div class="pillseg" id="rv-comp"><button data-c="1" class="${s.complete ? 'on' : ''}">Yes</button><button data-c="0" class="${s.complete ? '' : 'on'}">No</button></div>
    <div class="fld" style="margin-top:14px"><label for="rv-wx">Weather</label><select id="rv-wx"><option value="">—</option>${WEATHER.map((w) => `<option ${w === s.weather ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
    <button class="rv-comment" id="rv-cm">${I('message-square')} ${s.notes ? esc(s.notes.slice(0, 80)) + (s.notes.length > 80 ? '…' : '') : 'Add comments'}</button>
    <div class="row" style="justify-content:space-between;margin-top:18px"><h2 style="margin:0">${list.length} species</h2><button class="btn" id="rv-edit">Edit</button></div>
    <div class="scroll" style="margin-top:8px">${list.map((o) => { const e = num[o.species_id]; const sp = byId(o.species_id); return `<div class="sp ${isEnd(e?.tag) ? 'end' : ''}"><span class="n">${e?.n ?? ''}</span><span class="nm"><b>${esc(sp ? sp.common : o.species_text)}</b>${e?.tag ? `<span class="tag">${e.tag}</span>` : ''}<i>${esc(sp?.sci || '')}</i></span><b class="cntv">${o._x ? 'X' : o.count}${o.evidence === 'call' ? ' <span class="hd">H</span>' : ''}</b></div>`; }).join('') || '<div class="empty">No species. You can still submit it: a survey that found nothing is useful data.</div>'}</div>
    <div class="ses-bar"><button class="ses-ic" id="rv-back" aria-label="Back to the checklist">${I('chevron-right', 'rot-left')}</button><span class="grow"></span><button class="btn primary ses-stop" id="rv-go">Submit</button></div>
  </div>`;
  const upd = (fn) => { const x = SES(); fn(x); saveSES(x); };
  $('rv-type').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; upd((x) => (x.survey_type = b.dataset.t)); U.lsSet('hw_last_type', b.dataset.t); $('rv-type').querySelectorAll('[data-t]').forEach((c) => c.classList.toggle('on', c === b)); };
  $('rv-obsp').onclick = () => upd((x) => { x.observers = (x.observers || 1) + 1; $('rv-obs').textContent = x.observers; });
  $('rv-obs').onclick = () => upd((x) => { x.observers = Math.max(1, (x.observers || 1) - 1); $('rv-obs').textContent = x.observers; });
  $('rv-min').onchange = (e) => upd((x) => (x.manual_min = e.target.value === '' ? null : Math.max(0, +e.target.value)));
  $('rv-km').onchange = (e) => upd((x) => (x.manual_km = e.target.value === '' ? null : Math.max(0, miles() ? +e.target.value / 0.621371 : +e.target.value)));
  $('rv-wx').onchange = (e) => upd((x) => (x.weather = e.target.value));
  $('rv-comp').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; upd((x) => (x.complete = b.dataset.c === '1')); renderReview(); };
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
  $('rv-x').onclick = () => {
    if (!confirm(`Delete this checklist and its ${s.observations.length} species? This cannot be undone.`)) return;
    for (const o of s.observations) for (const p of o._photos || []) U.photoStore.del(p.id);
    U.durSet('hw_session', null); Geo.stop(onSessionFix); toast('Checklist deleted'); renderSubmit();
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
    <div class="fld"><label for="rs-sp">Species</label><select id="rs-sp"><option value="">Not sure / other</option>${snakes.map((x) => `<option value="${esc(x.id)}" ${r.species_id === x.id ? 'selected' : ''}>${esc(x.common)} (${esc(x.sci)})</option>`).join('')}</select>
      <input id="rs-txt" style="margin-top:6px" placeholder="If not in the list: what was it?" value="${esc(r.species_text)}"></div>
    <div class="grid2"><div class="fld"><label for="rs-n">How many</label><input id="rs-n" type="number" min="1" value="${r.count}"></div><div class="fld"><label for="rs-t">When</label><input id="rs-t" type="datetime-local" value="${toLocalInput(r.rescued_at)}"></div></div>
    <div class="fld"><label>Where was it found?</label><div class="chips" id="rs-sit">${RESCUE_SITUATION.map((x) => `<button class="chip small" data-v="${esc(x)}" aria-pressed="${r.situation === x}">${esc(x)}</button>`).join('')}</div></div>
    <div class="loc" id="rs-loc">${I('map-pin')}<span>${r.lat != null ? esc([r.location_name, regionName(r.island_code || r.district_code || r.state_code)].filter(Boolean).join(', ') || `${r.lat}, ${r.lng}`) : 'Getting GPS…'}</span></div>
    <div class="fld"><label>What happened?</label><div class="chips" id="rs-out">${Object.entries(RESCUE_OUTCOME).map(([k, v]) => `<button class="chip small" data-v="${k}" aria-pressed="${r.outcome === k}">${esc(v)}</button>`).join('')}</div></div>
    <div class="fld"><label for="rs-rel">Release place</label><input id="rs-rel" placeholder="e.g. forest edge, 2 km from the house" value="${esc(r.release_place)}"><button class="btn btn-sm" id="rs-relgps" style="margin-top:6px">${I('crosshair')} I am at the release place now</button><span class="tiny muted" id="rs-relmsg">${r.release_lat != null ? ' Release position saved.' : ''}</span></div>
    <div class="fld"><label for="rs-notes">Notes</label><textarea id="rs-notes" rows="2" placeholder="Size, condition, who called…">${esc(r.notes)}</textarea></div>
    <button class="btn primary btn-block" id="rs-save" style="margin-top:14px;min-height:50px">Save rescue</button>
    ${edit ? `<button class="btn danger btn-block" id="rs-del" style="margin-top:8px">${I('trash-2')} Delete</button>` : ''}`);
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
function renderChecklists() {
  const el = $('cks'), all = allMyObs(), ses = allMySessions(), live = SES();
  const local = ses.filter((s) => s._pending), up = ses.filter((s) => !s._pending);
  const nSp = (id) => new Set(all.filter((o) => o.trip_id === id).map((o) => o.species_id || o.species_text)).size;
  const single = all.filter((o) => !o.trip_id);
  const rows = CK.tab === 'phone' ? local : up;
  const rescues = U.lsGet('hw_rescues_' + (ownerId() || 'guest'), []);
  el.innerHTML = `<h1 class="page">${ses.length + (live ? 1 : 0)} Checklists</h1>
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
  return `<button class="sp" data-obs="${esc(o.id)}"><span class="n"></span><span class="nm"><b>${esc(spName(o))}</b><i>${esc(sp?.sci || '')} · ${fmtDate(o.observed_at)}</i></span>
    ${o._pending ? `<span class="badge">${o._live ? 'On checklist' : 'Not uploaded'}</span>` : statusBadge(o.review_status)}</button>`;
}

// ═════════════════════════ EXPLORE: the pack checklist · map · nearby ═════════════════════════
let exTab = 'list', exMap = null;
$('ex-tabs').onclick = (e) => { const b = e.target.closest('[data-x]'); if (b) { exTab = b.dataset.x; renderExplore(); } };
function renderExplore() {
  const pe = packEntries(S.region) || [], { here } = seenMaps();
  $('ex-pack').innerHTML = `<span class="hero-top"><span class="grow"><small>Herpetofauna pack</small><b class="hn">${esc(packName(S.region))}</b></span><span class="chg">Change ${I('chevron-right')}</span></span>
    <span class="hero-k" id="ex-kpis"><div><b>${pe.length || '–'}</b><span>Species</span></div><div><b>${pe.filter((e) => isEnd(e.tag)).length}</b><span>Endemics</span></div><div><b>${pe.filter((e) => here[e.id]).length}</b><span>Seen by you</span></div></span>`;
  $('ex-pack').onclick = () => openPackPicker(() => renderExplore(), true);
  document.querySelectorAll('#ex-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.x === exTab));
  ['list', 'map', 'nearby'].forEach((t) => $('ex-' + t).classList.toggle('hidden', t !== exTab));
  ({ list: renderPackList, map: renderExMap, nearby: renderNearby })[exTab]();
}
async function renderPackList() {
  const el = $('ex-list');
  let entries = packEntries(S.region);
  if (!entries) { el.innerHTML = '<div class="empty">Loading…</div>'; entries = await loadPackEntries(S.region); }
  const { here, any } = seenMaps();
  const seen = entries.filter((e) => here[e.id]).length;
  const q = (EXQ.q || '').toLowerCase();
  $('ex-kpis') && ($('ex-kpis').innerHTML = `<div><b>${entries.length}</b><span>Species</span></div><div><b>${entries.filter((e) => isEnd(e.tag)).length}</b><span>Endemics</span></div><div><b>${seen}</b><span>Seen by you</span></div>`);
  let h = `<div class="lbar" style="position:static"><div class="row2"><input type="search" id="ex-q" placeholder="Search ${entries.length} species" value="${esc(EXQ.q || '')}"></div>
    <div class="chips">${[['', 'All'], ['snakes', 'Snakes'], ['lizards', 'Lizards'], ['frogs', 'Frogs & toads'], ['turtles', 'Turtles & crocodile']].map(([k, l]) => `<button class="chip" data-g="${k}" aria-pressed="${(EXQ.g || '') === k}">${l}</button>`).join('')}</div>
    <div class="chips">${[['all', 'Any'], ['month', 'Seen in ' + new Date().toLocaleString('en', { month: 'long' })], ['seen', 'Seen by me'], ['not', 'Not yet seen'], ['end', 'Endemics']].map(([k, l]) => `<button class="chip small" data-f="${k}" aria-pressed="${(EXQ.f || 'all') === k}">${l}</button>`).join('')}</div></div>`;
  const lockedN = packsRequired() ? entries.filter((e) => !isUnlocked(e.id)).length : 0;
  if (lockedN) h += `<div class="lockpanel">${I('lock')}<span class="grow"><b>Photos, maps and descriptions are free.</b> Unlock the team's ID notes, calls and field notes for all ${entries.length} species.</span><button class="btn primary" id="ex-buy">Unlock</button></div>`;
  h += '<div id="ex-rows" class="scroll">';
  let fam = null;
  for (const e of entries) {
    const f = EXQ.f || 'all';
    if (q && !`${e.common} ${e.sci} ${e.family}`.toLowerCase().includes(q)) continue;
    if ((f === 'seen' && !here[e.id]) || (f === 'not' && here[e.id]) || (f === 'end' && !isEnd(e.tag))) continue;
    if (EXQ.g && (byId(e.id)?.pack || '') !== EXQ.g) continue;
    if (f === 'month' && !(MONTHSEEN[S.region] || new Set()).has(e.id)) continue;
    if (e.family !== fam) { fam = e.family; h += `<div class="fam"><span>${esc(e.family || 'Other')}</span><small>${esc(e.order || '')}</small></div>`; }
    const lk = packsRequired() && !isUnlocked(e.id);
    h += `<button class="sp ph ${isEnd(e.tag) ? 'end' : ''} ${here[e.id] ? 'on' : ''}" data-id="${esc(e.id)}">${listThumb(byId(e.id) || e)}<span class="nm"><b>${esc(e.common)}</b>${e.tag ? `<span class="tag">${esc(e.tag)}</span>` : ''}${lk ? `<span class="lk">${I('lock')}</span>` : ''}<i>${esc(e.sci)}</i>${byId(e.id)?.venom === 'venomous' ? `<span class="vline">${I('triangle-alert')} Venomous</span>` : ''}</span>
      <span class="days">${here[e.id] ? fmtDate(here[e.id].last) : any[e.id] ? 'seen elsewhere' : ''}</span></button>`;
  }
  h += '</div><div class="legend">' + Object.entries(TAGS).map(([k, v]) => `<span><span class="tag">${k}</span> ${esc(v)}</span>`).join('') + '</div>';
  el.innerHTML = h;
  $('ex-q').oninput = (ev) => { EXQ.q = ev.target.value; clearTimeout(renderPackList._t); renderPackList._t = setTimeout(() => { renderPackList(); const i = $('ex-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200); };
  el.querySelectorAll('[data-f]').forEach((b) => (b.onclick = async () => { EXQ.f = b.dataset.f; if (EXQ.f === 'month' && !MONTHSEEN[S.region]) await loadMonthSeen(S.region); renderPackList(); }));
  el.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { EXQ.g = b.dataset.g; renderPackList(); }));
  lazyThumbs(el);
  el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
  $('ex-buy') && ($('ex-buy').onclick = () => openStore(S.region.split('-').slice(0, 2).join('-')));
}
const EXQ = { q: '', f: 'all', g: '' };
/** species recorded in this calendar month (any year) in the pack's area: public records + your own */
const MONTHSEEN = {};
async function loadMonthSeen(region) {
  const m = new Date().getMonth(), set = new Set();
  for (const o of allMyObs()) if (o.species_id && new Date(o.observed_at).getMonth() === m && obsInRegion(o, region)) set.add(o.species_id);
  if (isOnline() && S.me && !S.me.guest) { try { for (const o of await api.publicObservations({ region, limit: 5000 })) if (o.species_id && new Date(o.observed_at).getMonth() === m) set.add(o.species_id); } catch {} }
  MONTHSEEN[region] = set;
}

/** choose a pack (downloaded first, then the ones on the server) */
async function openPackPicker(after, forExplore) {
  const draw = (list) => {
    const dl = downloadedPacks();
    const cur = forExplore ? S.region : PACK();
    openSheet(`<h3>Choose a pack</h3><p class="small muted" style="margin:4px 0 10px">A pack is the checklist of a country, state, district, island or area, published by the HerpWatch team.</p>
      <div class="scroll">${list.map((p) => `<button class="packrow ${p.code === cur ? 'on' : ''}" data-p="${esc(p.code)}"><span class="grow"><b>${esc(p.name)}</b><br><span class="small muted">${p.species} species${dl[p.code] ? ' · downloaded' : ''}</span></span>${p.code === cur ? I('check') : ''}</button>`).join('') || '<div class="empty">Connect to the internet to see the packs.</div>'}</div>`);
    $('sheetbody').querySelectorAll('[data-p]').forEach((b) => (b.onclick = async () => {
      closeSheet();
      if (forExplore) { S.region = b.dataset.p; U.lsSet('hw_region', S.region); await loadChecklist(S.region); await loadPackEntries(S.region); }
      else await usePack(b.dataset.p);
      after?.();
    }));
  };
  draw(packList());
  const fresh = await refreshPackList();
  if ($('sheet').classList.contains('on') && $('sheetbody').querySelector('.packrow, .empty')) draw(fresh);
}

// ═════════════════════════ TOP 100 ═════════════════════════
function renderTopPage() { $('top').innerHTML = '<div id="ex-top"></div>'; renderTop(); }

// ═════════════════════════ ME (stats, life list, packs, settings) ═════════════════════════
async function renderMe() {
  const el = $('me'), m = S.me || {};
  const all = allMyObs().filter((o) => o.species_id && o.review_status !== 'rejected');
  const region = PACK(), inPack = all.filter((o) => obsInRegion(o, region));
  const nSp = new Set(inPack.map((o) => o.species_id)).size, nCk = allMySessions().filter((s) => obsInRegion(s, region) || !s.state_code).length;
  const md = new Date().toISOString().slice(5, 10), mon = new Date().toISOString().slice(5, 7), years = {};
  for (const o of inPack) { const y = o.observed_at.slice(0, 4), Y = (years[y] ||= { ytd: new Set(), all: new Set(), mon: new Set(), monAll: new Set() }); Y.all.add(o.species_id); if (o.observed_at.slice(5, 10) <= md) Y.ytd.add(o.species_id); if (o.observed_at.slice(5, 7) === mon) { Y.monAll.add(o.species_id); if (o.observed_at.slice(8, 10) <= md.slice(3)) Y.mon.add(o.species_id); } }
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
    <div class="row2" style="margin-top:12px"><button class="btn" id="me-life">${I('list')} Life list</button></div>
    <h2>Settings</h2>
    <div class="scroll setlist">
      <div class="setrow"><span class="av">${esc((m.full_name || m.username || '?').trim()[0]?.toUpperCase() || '?')}</span><span class="grow"><b>${esc(m.username || 'Offline recorder')}</b><br><span class="small muted">${m.guest ? 'Not signed in' : esc(m.email || '')} · ${esc({ user: 'Observer', reviewer: 'Reviewer', admin: 'Admin' }[m.role] || '')}</span></span></div>
      <button class="setrow" id="me-packs"><span class="grow"><b>Packs</b><br><span class="small muted">${esc(Object.keys(dl).map((c) => packName(c)).join(', ') || 'None downloaded yet')}</span></span>${I('chevron-right')}</button>
      <div class="setrow col"><b>Species name display</b><div class="seg" id="me-names">${[['common', 'Common name'], ['sci', 'Scientific name'], ['both', 'Both']].map(([k, l]) => `<button data-k="${k}" class="${nameMode() === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="setrow col"><b>Show distance in</b><div class="seg" id="me-units"><button data-k="km" class="${miles() ? '' : 'on'}">Kilometers</button><button data-k="mi" class="${miles() ? 'on' : ''}">Miles</button></div></div>
      <div class="setrow col"><b>Default privacy</b><div class="seg" id="me-priv">${Object.entries(PRIVACY).map(([k, l]) => `<button data-k="${k}" class="${U.lsGet('hw_privacy', 'public') === k ? 'on' : ''}">${esc(l.split(' (')[0])}</button>`).join('')}</div></div>
      <div class="setrow col"><b>Appearance</b><div class="seg" id="me-theme"><button data-k="" class="${!theme ? 'on' : ''}">System</button><button data-k="light" class="${theme === 'light' ? 'on' : ''}">Light</button><button data-k="dark" class="${theme === 'dark' ? 'on' : ''}">Dark</button></div></div>
      ${m.role === 'reviewer' || m.role === 'admin' ? `<a class="setrow" href="dashboard/"><span class="grow"><b>Dashboard</b><br><span class="small muted">Review records, packs and checklists</span></span>${I('chevron-right')}</a>` : !m.guest ? `<button class="setrow" id="me-rev"><span class="grow"><b>Become a reviewer</b></span>${I('chevron-right')}</button>` : ''}
      <a class="setrow" href="feedback.html"><b class="grow">Send us feedback</b>${I('chevron-right')}</a>
      <button class="setrow" id="me-share"><b class="grow">Tell a friend</b>${I('chevron-right')}</button>
      <a class="setrow" href="index.html"><b class="grow">About HerpWatch</b>${I('chevron-right')}</a>
      <button class="setrow" data-install><b class="grow">Install the app</b>${I('chevron-right')}</button>
    </div>
    <p class="small muted" style="margin:14px 2px">Sync: ${outbox().length ? `${outbox().length} waiting to upload` : 'everything uploaded'} · Pack updated ${dl[region] ? fmtDate(dl[region].at) : 'not downloaded'}</p>
    <div class="row2"><button class="btn" id="me-sync">${I('refresh-cw')} Check for updates</button>${m.guest ? `<button class="btn primary" id="me-signin">Sign in</button>` : `<button class="btn" id="me-pw">Update password</button><button class="btn danger" id="me-out">Sign out</button>`}</div>`;
  $('me-pack').onclick = () => openPackPicker(() => renderMe());
  $('me-packs').onclick = openPacksManager;
  $('me-life').onclick = openLifeList;
  const seg = (id, fn) => ($(id).onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { fn(b.dataset.k); renderMe(); } });
  seg('me-names', (k) => U.lsSet('hw_names', k)); seg('me-units', (k) => U.lsSet('hw_units', k)); seg('me-priv', (k) => U.lsSet('hw_privacy', k));
  seg('me-theme', (k) => { k ? U.lsSet('hw_theme', k) : localStorage.removeItem('hw_theme'); applyTheme(); });
  $('me-share').onclick = async () => { const url = location.href.split('#')[0]; try { if (navigator.share) await navigator.share({ title: HW.C.APP_NAME, text: 'Record reptiles and amphibians with ' + HW.C.APP_NAME, url }); else { await navigator.clipboard.writeText(url); toast('Link copied'); } } catch {} };
  $('me-sync').onclick = async () => { toast('Checking…'); await syncNow(); await loadCatalog(); await refreshPackList(); await loadPackEntries(PACK()); await loadMine(); toast(isOnline() ? 'Up to date' : 'Offline: try again with signal'); renderMe(); };
  $('me-signin') && ($('me-signin').onclick = () => show('auth'));
  $('me-pw') && ($('me-pw').onclick = askNewPassword);
  $('me-out') && ($('me-out').onclick = async () => {
    if ((outbox().length || SES()) && !confirm('Some checklists are not uploaded yet. They stay on this phone and upload after you sign in again. Sign out?')) return;
    await api.signOut(); S.me = null; liveOff?.(); show('auth'); paintAuthHints();
  });
  $('me-rev') && ($('me-rev').onclick = () => {
    openSheet(`<h2>Apply to be a reviewer</h2><p class="small muted" style="margin:4px 0 10px">Reviewers verify records and help keep the packs accurate. The Admin decides.</p>
      <textarea id="rv-note" rows="4" maxlength="1000" placeholder="Groups and islands you know well, publications, field years…"></textarea><button class="btn primary btn-block" id="rv-send" style="margin-top:12px">Send application</button>`);
    $('rv-send').onclick = async () => { try { await api.requestAccess($('rv-note').value.trim()); closeSheet(); toast('Application sent'); } catch (e) { toast(e.message, 6000); } };
  });
}
function openLifeList() {
  const seen = {};
  for (const o of allMyObs()) { if (!o.species_id || o.review_status === 'rejected') continue; const x = (seen[o.species_id] ||= { first: o.observed_at, last: o.observed_at, n: 0 }); if (o.observed_at < x.first) x.first = o.observed_at; if (o.observed_at > x.last) x.last = o.observed_at; x.n++; }
  const rows = Object.entries(seen).map(([id, x]) => ({ s: byId(id) || { common: id, sci: '' }, id, ...x })).sort((a, b) => a.first.localeCompare(b.first));
  openSheet(`<h2>Life list · ${rows.length} species</h2><div class="scroll" style="margin-top:10px">${rows.map((r, i) => `<button class="sp" data-id="${esc(r.id)}"><span class="n">${i + 1}</span><span class="nm"><b>${esc(r.s.common)}</b><i>${esc(r.s.sci)}</i></span><span class="days">${fmtDate(r.first)}</span></button>`).join('') || '<div class="empty">Your life list fills up as you submit checklists.</div>'}</div>`);
  $('sheetbody').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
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
  for (let i = 11; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString('en', { month: 'narrow' }), n: 0 }); }
  for (const o of obs) { const m = months.find((x) => x.key === String(o.observed_at).slice(0, 7)); if (m) m.n += +o.count || 1; }
  const byGroup = {};
  for (const o of obs) { const g = byId(o.species_id)?.group || 'other'; byGroup[g] = (byGroup[g] || 0) + 1; }
  const md = new Date().toISOString().slice(5, 10), years = {};
  for (const o of obs) {
    if (!o.species_id) continue;
    const y = String(o.observed_at).slice(0, 4), d = String(o.observed_at).slice(5, 10);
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
      distance_km: Math.max(0, +km || 0), observers: s.observers, complete: !!s.complete, track: s.track, lat: s.lat, lng: s.lng,
      start_accuracy_m: s.start_accuracy_m, start_elevation_m: s.start_elevation_m, end_lat: last?.[0] ?? null, end_lng: last?.[1] ?? null,
      location_name: s.location_name || '', region_code: s.region_code || s.state_code || null, state_code: s.state_code, district_code: s.district_code, island_code: s.island_code,
      weather: s.weather || '', notes: s.notes || '',
    },
    observations: s.observations.map(({ _quick, ...o }) => o), removed: s.removed || [], points: s.points,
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
  const mm = drawMap('locmap', [], pick ? [{ lat: pick[0], lng: pick[1], label: 'Session' }] : []);
  let mk = null;
  if (mm.m) mm.m.on('click', (e) => { pick = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]; mk ? mk.setLatLng(pick) : (mk = L.marker(pick).addTo(mm.m)); mm.layer.clearLayers(); });
  $('lc-gps').onclick = async () => { const f = await Geo.once(0); if (!f) return toast('No GPS fix'); pick = [+f.lat.toFixed(6), +f.lng.toFixed(6)]; if (mm.m) { mk ? mk.setLatLng(pick) : (mk = L.marker(pick).addTo(mm.m)); mm.m.setView(pick, 15); } };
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
    privacy: U.lsGet('hw_privacy', defPrivacy), photos: [], _photos: [],
  };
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
  openSheet(`<h2>${isNew ? 'New observation' : 'Edit observation'}</h2>
    ${locked ? `<div class="note">${I('badge-check')}<span>Verified record: changing species, count, place or time sends it back for review.</span></div>` : ''}
    <div class="fld"><label>What did you see?</label><div id="o-spbox">${speciesBlock()}</div></div>
    <div class="obs-row2">
      <div class="fld"><label for="o-count">How many?</label><div class="cnt big"><button type="button" id="o-minus" aria-label="One less">−</button><input id="o-count" type="number" min="0" inputmode="numeric" value="${+o.count || 1}"><button type="button" class="plus" id="o-plus" aria-label="One more">+</button></div></div>
      <div class="fld"><label>Photos</label><div class="photos" id="o-photos"></div></div>
    </div>
    <div class="fld"><label for="o-notes">Notes</label><textarea id="o-notes" rows="2" maxlength="4000" placeholder="Optional: size, marks, what it was doing…">${esc(o.notes || '')}</textarea></div>
    <div class="loc" id="o-loc"></div>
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
      <div class="fld"><label for="o-time">Date & time</label><input id="o-time" type="datetime-local" value="${toLocalInput(o.observed_at)}"></div>
      <div class="fld"><label>Position</label><div class="grid2"><input id="o-lat" inputmode="decimal" placeholder="Latitude" value="${o.lat ?? ''}"><input id="o-lng" inputmode="decimal" placeholder="Longitude" value="${o.lng ?? ''}"></div>
        <input id="o-place" style="margin-top:6px" placeholder="Place name" value="${esc(o.location_name || '')}"><button type="button" class="btn btn-ghost btn-sm" id="o-regps" style="margin-top:6px">${I('crosshair')} Use current GPS</button></div>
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
    $('o-loc').innerHTML = o.lat != null
      ? `${I('map-pin')}<span class="grow"><b>${esc(o.location_name || regionName(o.island_code || o.district_code || o.state_code) || 'Location saved')}</b><br><span class="tiny muted">${(+o.lat).toFixed(5)}, ${(+o.lng).toFixed(5)}${o.elevation_m != null ? ` · ${o.elevation_m} m` : ''}</span></span>${o.accuracy_m != null ? `<span class="acc ${o.accuracy_m <= 10 ? 'good' : o.accuracy_m <= 30 ? 'ok' : 'poor'}">±${o.accuracy_m} m</span>` : ''}`
      : `${I('locate-fixed')}<span>Getting GPS position…</span>`;
  };
  paintLoc();
  // keep improving the position for the first minute while the form is open (unless edited by hand)
  if (isNew) {
    const opened = Date.now();
    const better = (f) => {
      if (!f || o._manual || Date.now() - opened > 60000 || !$('o-loc')) return Geo.stop(better);
      if (o.accuracy_m == null || f.acc < o.accuracy_m - 1) {
        const first = o.lat == null;
        Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }); $('o-lat').value = o.lat; $('o-lng').value = o.lng; paintLoc();
        if (first || !o.state_code) placeOf(f).then((r) => { Object.assign(o, r); paintLoc(); if (!o.location_name) U.placeName(f.lat, f.lng).then((n) => { if (n && !o.location_name && $('o-loc')) { o.location_name = n; $('o-place').value = n; paintLoc(); } }); });
      }
    };
    Geo.start(better);
  }
  if (isNew && o.lat != null && !o.location_name) U.placeName(o.lat, o.lng).then((n) => { if (n && !o.location_name && $('o-loc')) { o.location_name = n; $('o-place').value = n; paintLoc(); } });
  $('o-regps').onclick = async () => {
    const f = await Geo.once(0); if (!f) return toast('No GPS fix');
    Object.assign(o, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), accuracy_m: Math.round(f.acc), elevation_m: elev(f) }, await placeOf(f));
    $('o-lat').value = o.lat; $('o-lng').value = o.lng; paintLoc();
  };
  const manualPos = () => {
    const la = parseFloat($('o-lat').value), ln = parseFloat($('o-lng').value);
    if (Number.isFinite(la) && Number.isFinite(ln) && (la !== o.lat || ln !== o.lng)) { o._manual = true; Object.assign(o, { lat: la, lng: ln, accuracy_m: null, elevation_m: null }); placeOf({ lat: la, lng: ln }).then((r) => { Object.assign(o, r); paintLoc(); }); }
  };
  $('o-lat').onchange = manualPos; $('o-lng').onchange = manualPos;
  $('o-place').oninput = () => { o.location_name = $('o-place').value.trim(); };
  // photos
  const paintPhotos = async () => {
    const all = [...existingPhotos, ...o._photos.filter((p) => !existingPhotos.some((e) => e.id === p.id))];
    const parts = await Promise.all(all.map(async (p) => `<div class="ph"><img src="${esc(await photoSrc(p))}" alt="">${p.saved ? '' : `<button type="button" class="rm" data-rm="${p.id}" aria-label="Remove photo">×</button>`}
      <select data-feat="${p.id}" ${p.saved ? 'disabled' : ''}>${Object.entries(FEATURES).map(([k, l]) => `<option value="${k}" ${k === (p.feature || '') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`));
    $('o-photos').innerHTML = parts.join('') + `<label class="add" for="photo-in" title="Add photos">${I('camera')}</label>`;
  };
  paintPhotos();
  $('o-photos').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { o._photos = o._photos.filter((p) => p.id !== b.dataset.rm); U.photoStore.del(b.dataset.rm); paintPhotos(); } };
  $('o-photos').onchange = (e) => { const s = e.target.closest('[data-feat]'); if (s) { const p = o._photos.find((x) => x.id === s.dataset.feat); if (p) p.feature = s.value; } };
  $('photo-in').value = '';
  $('photo-in').onchange = async (e) => {
    for (const file of [...e.target.files].slice(0, 10)) {
      try {
        const r = await U.processPhoto(file), id = U.uid();
        await U.photoStore.put(id, r.blob);
        o._photos.push({ id, feature: '', taken_at: r.taken_at, width: r.width, height: r.height, size_bytes: r.size_bytes, lat: o.lat, lng: o.lng });
      } catch (er) { toast('Photo: ' + er.message); }
    }
    e.target.value = ''; paintPhotos();
  };
  // save
  $('o-save').onclick = async () => {
    manualPos();
    const typed = $('o-sp')?.value.trim() || '';
    if (!o.species_id) o.species_text = typed;
    if (!o.species_id && !o.species_text) { toast('Choose a species, or type what you think it is'); return $('o-sp')?.focus(); }
    const t = $('o-time').value ? new Date($('o-time').value) : new Date(o.observed_at);
    if (t > new Date(Date.now() + 5 * 60000)) return toast('The time is in the future');
    Object.assign(o, {
      count: Math.max(0, parseInt($('o-count').value, 10) || 0), observed_at: t.toISOString(), life_stage: $('o-stage').value, sex: $('o-sex').value,
      habitat: $('o-hab').value, microhabitat: $('o-micro').value, behaviour: $('o-beh').value, activity: $('o-act').value, weather: $('o-wx').value,
      temperature_c: $('o-temp').value === '' ? null : +$('o-temp').value, notes: $('o-notes').value.trim(), location_name: $('o-place').value.trim() || o.location_name,
    });
    if (o.lat == null) {   // GPS hadn't answered yet: use the last fix, else the session start
      const g = Geo.last && Date.now() - Geo.last.t < 120000 ? Geo.last : null;
      if (g) Object.assign(o, { lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), accuracy_m: Math.round(g.acc), elevation_m: elev(g) }, await placeOf(g));
      else if (ses && ses.lat != null) Object.assign(o, { lat: ses.lat, lng: ses.lng, accuracy_m: ses.start_accuracy_m, state_code: ses.state_code, district_code: ses.district_code, island_code: ses.island_code });
    }
    if (!o.region_code) o.region_code = o.state_code || null;
    const clean = cleanObs(o);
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
  'location_name', 'life_stage', 'sex', 'notes', 'photos', 'id_confidence', 'evidence', 'mortality', 'origin', 'habitat', 'microhabitat', 'behaviour', 'activity', 'weather', 'temperature_c', 'privacy', '_photos'];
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
    <dl class="kvgrid">${dl('When', fmtDT(o.observed_at))}${dl('Where', [o.location_name, regionName(o.island_code), regionName(o.district_code), regionName(o.state_code)].filter(Boolean).join(' · '))}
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
async function openSessionDetail(id) {
  const s = allMySessions().find((x) => x.id === id); if (!s) return;
  const obs = allMyObs().filter((o) => o.trip_id === id);
  openSheet(`<h2>${esc(s.title || SURVEY_TYPES[s.survey_type] || 'Session')}</h2><p class="small muted">${esc(SURVEY_TYPES[s.survey_type] || '')} · ${fmtDT(s.started_at)}${s.ended_at ? ' – ' + fmtTime(s.ended_at) : ''}</p>
    <div id="sesmap"></div>
    <dl class="kvgrid"><dt>Duration</dt><dd>${Math.round(s.duration_min || 0)} min${s.paused_min ? ` (+${s.paused_min} min paused)` : ''}</dd><dt>Distance</dt><dd>${dist(+s.distance_km || 0)}</dd>
      <dt>Place</dt><dd>${esc([s.location_name, regionName(s.island_code), regionName(s.district_code), regionName(s.state_code)].filter(Boolean).join(' · ') || '—')}</dd>
      ${s.lat != null ? `<dt>Start</dt><dd>${(+s.lat).toFixed(5)}, ${(+s.lng).toFixed(5)}${s.start_accuracy_m != null ? ` ±${s.start_accuracy_m} m` : ''}${s.start_elevation_m != null ? ` · ${s.start_elevation_m} m` : ''}</dd>` : ''}
      <dt>Observers</dt><dd>${s.observers || 1}</dd>${s.weather ? `<dt>Weather</dt><dd>${esc(s.weather)}</dd>` : ''}<dt>Complete list</dt><dd>${s.complete ? 'Yes' : 'No'}</dd>${s.notes ? `<dt>Notes</dt><dd>${esc(s.notes)}</dd>` : ''}</dl>
    <h4 style="margin-top:14px">${obs.length} observation${obs.length === 1 ? '' : 's'}</h4><div class="card" style="margin-top:6px">${obs.map(obsRow).join('') || '<div class="empty small">None</div>'}</div>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn btn-ghost grow" id="sd-gpx">${I('download')} GPX track</button>${obs.every((o) => o.review_status !== 'verified') ? `<button class="btn btn-ghost" id="sd-del" style="color:var(--red)">${I('trash-2')} Delete</button>` : ''}</div>`);
  let track = s.track || [];
  const pending = outbox().find((x) => x.kind === 'session' && x.id === id);
  if (pending) track = pending.session.track;
  else if (!track.length) { try { track = (await api.sessionTrack(id)).map((p) => [p.lat, p.lng]); } catch {} }
  if ($('sesmap')) drawMap('sesmap', track, obs.filter((o) => o.lat != null).map((o) => ({ lat: o.lat, lng: o.lng, label: spName(o) })));
  $('sheetbody').querySelectorAll('[data-obs]').forEach((b) => (b.onclick = () => openObsDetail(b.dataset.obs)));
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
      observation_id: o.id, date: d.toISOString().slice(0, 10), time: d.toTimeString().slice(0, 5), common_name: s?.common || '', scientific_name: s?.sci || '', family: s?.family || '', order: s?.order || '',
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
        'Distance (km)': +s.distance_km || 0, Observers: s.observers || 1, Location: s.location_name || '', 'State/UT': regionName(s.state_code), District: regionName(s.district_code), Island: regionName(s.island_code), Weather: s.weather || '', Notes: s.notes || '' }));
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

const NB = { days: 30, km: 50 };
async function renderNearby() {
  const el = $('ex-nearby'), reg = regionOf(S.region);
  const from = NB.days ? new Date(Date.now() - NB.days * 864e5).toISOString().slice(0, 10) : null;
  el.innerHTML = `<div class="nbhead"><div class="grow"><b>Seen in ${esc(reg?.name || S.region)}</b></div>
      <select id="nb-days" style="width:auto">${[[7, '7 days'], [30, '30 days'], [365, '1 year'], [0, 'All time']].map(([d, l]) => `<option value="${d}" ${NB.days === d ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="search"><input id="nb-q" type="search" placeholder="Search species seen in this area"></div>
    <div id="nb-body"><div class="empty small">Loading…</div></div>`;
  $('nb-days').onchange = (e) => { NB.days = +e.target.value; renderNearby(); };
  let pub = [];
  try { pub = await api.publicObservations({ region: S.region, from, limit: 5000 }); } catch (e) { if (!HW.isNetError(e)) toast(e.message); }
  if (exTab !== 'nearby' || !$('nb-body')) return;
  const mine = allMyObs().filter((o) => o.species_id && o.review_status !== 'rejected');
  const life = new Set(mine.map((o) => o.species_id));
  const y = String(new Date().getFullYear()), m = new Date().toISOString().slice(0, 7);
  const year = new Set(mine.filter((o) => String(o.observed_at).startsWith(y)).map((o) => o.species_id));
  const month = new Set(mine.filter((o) => String(o.observed_at).startsWith(m)).map((o) => o.species_id));
  const seenHere = {};
  for (const p of pub) if (p.species_id) { const x = (seenHere[p.species_id] ||= { n: 0, last: p.observed_at, places: new Set() }); x.n++; if (p.observed_at > x.last) x.last = p.observed_at; if (p.location_name) x.places.add(p.location_name); }
  const ids = Object.keys(seenHere);
  const observers = new Set(pub.map((p) => p.observer)).size;
  const places = new Set(pub.map((p) => p.location_name).filter(Boolean)).size;
  const tgt = (set) => ids.filter((id) => !set.has(id));
  const lists = { life: tgt(life), year: tgt(year), month: tgt(month) };
  const listHtml = (arr) => arr.map((id) => byId(id)).filter(Boolean).sort((a, b) => seenHere[b.id].n - seenHere[a.id].n).map((s) => `<button class="cl-row" data-id="${esc(s.id)}"><span class="th mini">${thumb(s)}</span>
    <span class="grow"><b>${nmHtml(s)}</b><br><span class="tiny muted">${seenHere[s.id].n} record${seenHere[s.id].n > 1 ? 's' : ''} · last ${fmtDate(seenHere[s.id].last)}${[...seenHere[s.id].places].slice(0, 2).map((p) => ' · ' + esc(p)).join('')}</span></span>${life.has(s.id) ? I('circle-check') : ''}</button>`).join('');
  const body = $('nb-body');
  body.innerHTML = `<div class="sect" style="margin-top:4px"><h3>Species observed</h3><span class="small muted">${NB.days ? 'last ' + NB.days + ' days' : 'all time'}</span></div>
    <div class="tiles" style="grid-template-columns:1fr 1fr;margin-top:0"><button class="tile big" data-l="all"><b>${ids.length}</b><span>Species</span></button><button class="tile big" data-l="life"><b>${lists.life.length}</b><span>Targets (new for you)</span></button></div>
    <div class="sect"><h3>Activity</h3></div>
    <div class="tiles" style="margin-top:0"><div class="tile"><b>${pub.length}</b><span>Public records</span></div><div class="tile"><b>${observers}</b><span>Observers</span></div><div class="tile"><b>${places}</b><span>Places</span></div></div>
    <div class="sect"><h3>Targets</h3></div><p class="small muted" style="margin:-4px 0 8px">Species recently seen in ${esc(reg?.name || S.region)} that are missing from your lists.</p>
    <div class="card menu nav">${[['life', 'Life targets', 'Never recorded by you'], ['year', 'Year targets', `Not yet in ${y}`], ['month', 'Month targets', `Not yet this ${new Date().toLocaleString('en', { month: 'long' })}`]]
      .map(([k, t, d]) => `<button data-l="${k}"><span class="grow"><b>${t}</b><br><span class="tiny muted">${d}</span></span><span class="badge">${lists[k].length}</span>${I('chevron-right')}</button>`).join('')}</div>
    <div class="sect"><h3>Top herpers here</h3></div>
    <div class="card menu nav"><button data-top="1"><span class="grow"><b>${esc(reg?.name || S.region)}</b><br><span class="tiny muted">Ranked by distinct species</span></span>${I('chevron-right')}</button></div>
    <div id="nb-list"></div>`;
  const showList = (k) => {
    const arr = k === 'all' ? ids : lists[k];
    $('nb-list').innerHTML = `<div class="sect"><h3>${{ all: 'All species', life: 'Life targets', year: 'Year targets', month: 'Month targets' }[k]}</h3><span class="small muted">${arr.length}</span></div><div class="card">${listHtml(arr) || '<div class="empty small">Nothing here. Well done!</div>'}</div>`;
    $('nb-list').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
    $('nb-list').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  body.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => showList(b.dataset.l)));
  body.querySelector('[data-top]').onclick = () => { openSheet('<div id="ex-top"></div>'); renderTop(); };
  $('nb-q').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) { $('nb-list').innerHTML = ''; return; }
    const arr = ids.filter((id) => { const s = byId(id); return s && `${s.common} ${s.sci} ${s.family}`.toLowerCase().includes(q); });
    $('nb-list').innerHTML = `<div class="card" style="margin-top:12px">${listHtml(arr) || '<div class="empty small">Not seen here in this period.</div>'}</div>`;
    $('nb-list').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => openSpecies(b.dataset.id)));
  };
}
const TOP = { period: 'all', group: '' };
async function renderTop() {
  const el = $('ex-top'), reg = regionOf(S.region);
  const from = TOP.period === 'year' ? `${new Date().getFullYear()}-01-01` : TOP.period === 'month' ? new Date().toISOString().slice(0, 7) + '-01' : null;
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
  exMap = drawMap('exmap', [], []);
  if (exMap.m) { exMap.obs = L.layerGroup().addTo(exMap.m); exMap.routes = L.layerGroup().addTo(exMap.m); }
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
  exMap.obs.clearLayers(); exMap.routes.clearLayers();
  const pts = [], groups = new Set();
  const add = (lat, lng, color, html) => { pts.push([lat, lng]); L.circleMarker([lat, lng], { radius: 6, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 0.95 }).bindPopup(html).addTo(exMap.obs); };
  const pubIds = new Set();
  for (const p of pub) {
    pubIds.add(p.id); groups.add(p.taxon_group);
    add(p.lat, p.lng, GROUP_COLOR[p.taxon_group] || '#555', `<b>${esc(p.common_name || 'Unidentified')}</b><br><i>${esc(p.scientific_name || '')}</i><br>${fmtDate(p.observed_at)} · ${esc(p.observer || '')}<br>${esc(STATUSES[p.review_status]?.label || '')}${p.precise ? '' : '<br><small>Location blurred (sensitive species)</small>'}${p.photo ? `<br><img src="${esc(p.photo)}" style="width:160px;border-radius:6px;margin-top:4px">` : ''}`);
  }
  if (EX.mine) {
    for (const o of allMyObs()) {
      if (o.lat == null || pubIds.has(o.id) || !obsInRegion(o, S.region) && S.region !== 'IN') continue;
      const s = byId(o.species_id);
      if ((EX.species && o.species_id !== EX.species) || (EX.family && s?.family !== EX.family) || (EX.status && o.review_status !== EX.status) || (EX.from && o.observed_at < EX.from) || (EX.to && o.observed_at.slice(0, 10) > EX.to)) continue;
      groups.add(s?.group);
      add(o.lat, o.lng, GROUP_COLOR[s?.group] || '#555', `<b>${esc(spName(o))}</b> (yours)<br>${fmtDT(o.observed_at)}<br>${o._pending ? 'Not uploaded' : esc(STATUSES[o.review_status]?.label || '')}`);
    }
  }
  if (EX.routes) {
    for (const s of allMySessions()) {
      const pend = outbox().find((x) => x.kind === 'session' && x.id === s.id);
      const tr = pend?.session.track || s.track || [];
      if (tr.length > 1) L.polyline(tr, { color: '#0a7b65', weight: 3, opacity: 0.8 }).bindPopup(`${esc(s.title || SURVEY_TYPES[s.survey_type])}<br>${fmtDT(s.started_at)} · ${(+s.distance_km || 0).toFixed(2)} km`).addTo(exMap.routes);
    }
    const live = SES(); if (live?.track.length > 1) L.polyline(live.track, { color: '#c53030', weight: 3, dashArray: '6 6' }).bindPopup('Session in progress').addTo(exMap.routes);
  }
  $('ex-n').textContent = `${pts.length} records`;
  $('ex-leg').innerHTML = [...groups].filter(Boolean).map((g) => `<span><i style="background:${GROUP_COLOR[g] || '#555'}"></i>${esc(GROUPS[g] || g)}</span>`).join('') + (EX.routes ? '<span><i style="background:#2f7d4f;border-radius:2px;height:4px"></i>Route</span>' : '');
  if (pts.length) exMap.m.fitBounds(pts, { padding: [24, 24], maxZoom: 13 });
  else { const r = regionOf(S.region); exMap.m.setView(r?.lat != null ? [+r.lat, +r.lng] : [22.5, 79], r?.kind === 'country' ? 4 : r?.kind === 'island' ? 10 : 7); }
}

function drawMap(elId, track, pts, opts = {}) {
  const el = $(elId);
  if (!window.L) { if (el) el.innerHTML = '<div class="empty small">Map unavailable offline. GPS is still recorded.</div>'; return {}; }
  const m = L.map(elId, { zoomControl: true, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false });
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri' });
  L.control.layers({ Map: osm, Satellite: sat }).addTo(m);
  const line = L.polyline(track || [], { color: '#0a7b65', weight: 4 }).addTo(m);
  const layer = L.layerGroup().addTo(m);
  (pts || []).forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 2, fillColor: p.color || '#c53030', fillOpacity: 1 }).bindPopup(esc(p.label || '')).addTo(layer));
  const all = [...(track || []), ...(pts || []).map((p) => [p.lat, p.lng])];
  if (opts.me) all.push([opts.me.lat, opts.me.lng]);
  if (all.length > 1) m.fitBounds(all, { padding: [20, 20], maxZoom: 17 }); else if (all.length) m.setView(all[0], 16);
  else { const r = regionOf(S.region); m.setView(r?.lat != null ? [+r.lat, +r.lng] : [22.5, 79], 6); }
  const out = { m, line, layer, panned: false };
  m.on('dragstart', () => (out.panned = true));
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
    gbif: gbif?.usageKey && gbif.matchType !== 'NONE' ? gbif.usageKey : null,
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
    extBasic(el.dataset.sci).then((x) => { if (x?.photo?.sq || x?.photo?.url) el.innerHTML = `<img src="${esc(x.photo.url || x.photo.sq)}" alt="" loading="lazy">`; });
  }
}, { rootMargin: '200px' }) : null;
function lazyThumbs(root) { if (thumbObserver) root.querySelectorAll('[data-sci]').forEach((el) => thumbObserver.observe(el)); }
function listThumb(s) {
  const own = S.unlocked[s.id]?.images?.[0], url = typeof own === 'string' ? own : own?.url;
  if (url) return `<span class="th">${'<img src="' + esc(url) + '" alt="" loading="lazy">'}</span>`;
  const c = EXT.mem[extKey(s.sci || '')] || U.lsGet(extKey(s.sci || ''), null);
  if (c?.photo) return `<span class="th"><img src="${esc(c.photo.url || c.photo.sq)}" alt="" loading="lazy"></span>`;
  return `<span class="th" data-sci="${esc(s.sci || '')}">${mono(s)}</span>`;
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
    const mimg = media.filter((m) => m.kind === 'image').map((m) => ({ url: m.url, credit: m.credit, license: m.license, caption: m.caption || m.title }));
    const inat = (ext.photos?.length ? ext.photos : ext.photo ? [ext.photo] : []).map((p) => ({ url: p.url, credit: p.att, src: 'iNaturalist' }));
    const imgs = [...own, ...mimg, ...inat];
    const videos = media.filter((m) => m.kind === 'video'), calls = media.filter((m) => m.kind === 'audio'), papers = media.filter((m) => m.kind === 'paper');
    const mine = allMyObs().filter((o) => o.species_id === id && o.review_status !== 'rejected').sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    const ownText = [f?.id_notes, f?.behaviour].filter(Boolean).join(' ');
    const SECT = { description: 'Description', identification: 'Identification', habitat: 'Habitat', behaviour: 'Behaviour', distribution: 'Distribution', similar: 'Similar species', notes: 'Notes' };
    const isVid = (u) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u);
    const yt = (u) => (u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/) || [])[1];
    const tag = entry?.tag || '';
    const months = Array(12).fill(0);
    for (const o of pub || []) months[new Date(o.observed_at).getMonth()]++;
    for (const o of mine) months[new Date(o.observed_at).getMonth()]++;
    const mx = Math.max(1, ...months);
    const fact = (k, v) => (v ? `<div><span>${k}</span><b>${esc(v)}</b></div>` : '');
    el.innerHTML = `
      <div class="sp-hero">
        <div class="sp-gal" id="sp-gal">${imgs.length ? imgs.map((i) => `<figure><img src="${esc(i.url)}" alt="${esc(s.common)}" loading="lazy">${i.credit || i.caption ? `<figcaption>${esc([i.caption, i.credit && (i.src ? i.credit : '© ' + i.credit), i.license, i.src].filter(Boolean).join(' · '))}</figcaption>` : ''}</figure>`).join('') : `<figure class="nophoto">${mono(s, true)}</figure>`}</div>
        <button class="sp-fab l" id="sp-back" aria-label="Back">${I('arrow-right', 'rot-left')}</button>
        <button class="sp-fab r" id="sp-share" aria-label="Share">${I('share')}</button>
      </div>
      <div class="sp-count"><span id="sp-n">${imgs.length ? 1 : 0} of ${imgs.length}</span></div>
      <div class="sp-body">
        <div class="row" style="align-items:flex-start;gap:12px"><div class="grow"><h1 class="sp-name">${esc(s.common)}</h1><div class="sp-sci"><i>${esc(s.sci)}</i> ${esc(f?.authority || s.authority || '')}</div></div>
          ${calls.length ? `<button class="sp-sound" id="sp-play" aria-label="Play call">${I('play')}</button>` : ''}</div>
        <div class="chips" style="margin-top:10px">${tag ? `<span class="tagpill ${isEnd(tag) ? 'end' : ''}">${esc(TAGS[tag] || tag)}</span>` : ''}${isEnd(tag) ? pills(s).replace(/<span class="pill end">Endemic<\/span>/, '') : pills(s)}</div>
        ${mine.length ? `<div class="note ok">${I('circle-check')}<span>You have recorded it ${mine.length} time${mine.length > 1 ? 's' : ''}: first ${fmtDate(mine[0].observed_at)}, last ${fmtDate(mine[mine.length - 1].observed_at)}.</span></div>` : ''}
        ${ownText ? `<p class="sp-desc">${esc(ownText)}</p>` : ''}
        ${notes.map((n) => `<div class="rnote"><h4>${esc(SECT[n.section] || 'Description')}</h4><p>${esc(n.body)}</p>${n.sources ? `<p class="tiny muted">Sources: ${esc(n.sources)}</p>` : ''}<p class="tiny muted">Written by @${esc(n.author_name || 'reviewer')} · approved ${fmtDate(n.decided_at || n.created_at)}</p></div>`).join('')}
        ${!ownText && !notes.length ? `<p class="muted small">No description yet. HerpWatch reviewers write the species descriptions; they appear here once approved.</p>` : ''}
        <div class="facts">${fact('Family', s.family)}${fact('Order', s.order)}${fact('Size', f?.size)}${fact('Habitat', f?.habitat)}${fact('Active', { day: 'By day', night: 'At night', dusk: 'Dusk and night', any: 'Day and night' }[f?.traits?.time])}${fact('IUCN', IUCN[s.iucn]?.name)}</div>
        ${f ? '' : packsRequired() ? unlockOffer(s.pack) : ''}
        ${calls.length ? `<h2 class="sp-h">Calls</h2>${calls.map((c, i) => `<div class="sp-audio"><b>${esc(c.title || 'Call ' + (i + 1))}</b><audio controls preload="none" src="${esc(c.url)}" ${i === 0 ? 'id="sp-a0"' : ''}></audio><span class="tiny muted">${esc([c.caption, c.credit && '© ' + c.credit, c.license].filter(Boolean).join(' · '))}</span></div>`).join('')}` : ''}
        ${videos.length ? `<h2 class="sp-h">Videos</h2>${videos.map((v) => `<div class="sp-video">${yt(v.url) ? `<iframe src="https://www.youtube-nocookie.com/embed/${yt(v.url)}" title="${esc(v.title)}" allowfullscreen loading="lazy"></iframe>` : isVid(v.url) ? `<video controls preload="metadata" src="${esc(v.url)}"></video>` : `<a class="btn btn-block" href="${esc(v.url)}" target="_blank" rel="noopener">${I('play')} ${esc(v.title || 'Watch video')}</a>`}</div>`).join('')}` : ''}
        <h2 class="sp-h">When it’s seen</h2>
        <div class="season">${months.map((n, i) => `<div title="${n} record(s)"><i style="height:${n ? Math.max(8, (n / mx) * 56) : 3}px" class="${n ? 'on' : ''}"></i><small>${MONTHS[i]}</small></div>`).join('')}</div>
        <p class="tiny muted">${pub ? `${(pub || []).length + mine.length} HerpWatch records by month` : 'Records by month'}</p>
        <h2 class="sp-h">Range</h2>
        <div class="seg3" id="sp-rt"><button data-r="an" class="${spPage.range !== 'world' ? 'on' : ''}">Andaman & Nicobar</button><button data-r="world" class="${spPage.range === 'world' ? 'on' : ''}">World</button></div>
        <div id="sp-map" class="minimap" style="height:320px"></div>
        <div class="legend" id="sp-leg"></div>
        ${f?.distribution || s.distribution ? `<div class="kv"><h4>Distribution</h4><p>${esc(f?.distribution || s.distribution)}</p></div>` : ''}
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
        <button class="btn primary btn-block" id="sp-rec" style="margin:16px 0 8px;min-height:50px">${I('plus')} ${SES() && !SES().stopped ? 'Add to my checklist' : 'Record this species'}</button>
      </div>`;
    $('sp-back').onclick = () => { const b = spPage.back || 'explore'; show(b === 'species' ? 'explore' : b); };
    $('sp-share').onclick = async () => { const text = `${s.common} (${s.sci}) on ${HW.C.APP_NAME}`; try { if (navigator.share) await navigator.share({ title: s.common, text, url: location.href.split('#')[0] }); else { await navigator.clipboard.writeText(text); toast('Copied'); } } catch {} };
    $('sp-play') && ($('sp-play').onclick = () => { const a = $('sp-a0'); if (a) a.paused ? a.play() : a.pause(); });
    $('sp-rec').onclick = () => { const x = SES(); if (x && !x.stopped) { setCount(id, (entryOf(x, id)?.count || 0) + 1); toast(`${s.common} added to your checklist`); show('submit'); } else openObservation({ standalone: true, species: id }); };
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
/** Range map: Andaman & Nicobar (checklists + records) or the world (GBIF occurrence density) */
function drawRange(s, ext, pub) {
  if (spPage.map) { try { spPage.map.m.remove(); } catch {} spPage.map = null; }
  const m = drawMap('sp-map', [], []); spPage.map = m;
  if (!m.m) return;
  const leg = $('sp-leg');
  if (spPage.range === 'world') {
    if (ext.gbif) {
      L.tileLayer(`https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@1x.png?taxonKey=${ext.gbif}&bin=hex&hexPerTile=40&style=orange.marker`, { attribution: 'Occurrences © GBIF.org', opacity: 0.9 }).addTo(m.m);
      leg.innerHTML = `<span><i style="background:#f97316"></i>Where it has been recorded (GBIF occurrence records)</span>`;
    } else leg.innerHTML = navigator.onLine ? '<span>Looking up world records…</span>' : '<span>Connect once to load the world map.</span>';
    m.m.setView([12, 95], 3);
    return;
  }
  const rad = { state: 120000, ut: 60000, district: 30000, island: 9000, region: 40000, protected_area: 8000 };
  const pts = [[13.6, 92.2], [6.7, 93.9]];   // the island chain
  for (const code of s.regions || []) {
    const r = regionOf(code); if (!r || r.lat == null || !rad[r.kind] || !code.startsWith('IN-AN')) continue;
    L.circle([+r.lat, +r.lng], { radius: rad[r.kind], color: '#0b77d4', weight: 1, fillColor: '#0b77d4', fillOpacity: 0.18 }).bindPopup(esc(r.name)).addTo(m.layer);
  }
  if (ext.gbif) L.tileLayer(`https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@1x.png?taxonKey=${ext.gbif}&bin=hex&hexPerTile=60&style=orange.marker`, { attribution: 'GBIF.org', opacity: 0.75 }).addTo(m.m);
  for (const o of pub || []) L.circleMarker([o.lat, o.lng], { radius: 4, color: '#fff', weight: 1, fillColor: '#9c3b14', fillOpacity: 0.95 }).bindPopup(`${fmtDate(o.observed_at)}${o.location_name ? ' · ' + esc(o.location_name) : ''}`).addTo(m.layer);
  for (const o of allMyObs().filter((x) => x.species_id === s.id && x.lat != null)) L.circleMarker([o.lat, o.lng], { radius: 5, color: '#fff', weight: 1.5, fillColor: '#1b7a4b', fillOpacity: 1 }).bindPopup('Your record · ' + fmtDate(o.observed_at)).addTo(m.layer);
  m.m.fitBounds(pts, { padding: [10, 10] });
  leg.innerHTML = `<span><i style="background:#0b77d4;opacity:.5"></i>On the checklist</span>${ext.gbif ? '<span><i style="background:#f97316"></i>GBIF records</span>' : ''}<span><i style="background:#9c3b14"></i>HerpWatch records</span><span><i style="background:#1b7a4b"></i>Yours</span>`;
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
  refreshPackList(); loadPackEntries(PACK()).then(() => { if (S.view === 'explore') renderExplore(); });
  syncNow(); startLive();
  api.dbVersion().then((v) => { S.dbv = v; if (v < 5 && S.view === 'me') renderMe(); }).catch(() => {});
  show(SES() ? 'submit' : 'explore');
}
function applyTheme() { document.documentElement.classList.toggle('nightred', !!U.lsGet('hw_night', false)); const t = U.lsGet('hw_theme', ''); t ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme'); }


// ═════════════════════════ boot ═════════════════════════
(async function boot() {
  applyTheme();
  $('brand').textContent = HW.C.APP_NAME; document.title = HW.C.APP_NAME + ' Field App'; $('tagline').textContent = HW.C.TAGLINE || '';
  $('auth-app').textContent = $('auth-name').textContent = HW.C.APP_NAME;
  document.querySelectorAll('[data-ic]').forEach((el) => (el.innerHTML = I(el.dataset.ic)));
  document.querySelectorAll('.iconbtn[data-install]').forEach((el) => (el.innerHTML = I('download')));
  await Promise.all(['hw_session', 'hw_outbox'].map((k) => U.durGet(k)));   // re-seed localStorage if the browser cleared it
  await loadCatalog();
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
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
if (HW.CONFIGURED) { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.async = true; document.head.appendChild(s); }
