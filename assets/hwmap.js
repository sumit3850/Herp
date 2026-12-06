/* HerpWatch vector maps: no tiles, no libraries.
 * Draws the outline of a region (pack / state, with its islands or districts in a lighter line) from the
 * small TopoJSON files in data/geo/, plus points, tracks, a pick-a-point marker and highlighted areas.
 * Equirectangular projection with a cos(latitude) correction around the region's centre.
 * Colours come from CSS variables (--hwm-*), so light, dark and the red night mode all work.
 *
 * HWMap.geo holds the pure geometry helpers (TopoJSON decoding, point-in-polygon, distance to coast,
 * hull → WKT). They have no DOM dependency, so assets/gbif.js and scripts/check-gbif.mjs use them in Node too.
 */
(function (root) {
  'use strict';
  const KM = 111.32;   // km per degree of latitude

  // ───────────────────────── pure geometry ─────────────────────────
  function bboxOf(rings, b = [Infinity, Infinity, -Infinity, -Infinity]) {
    for (const r of rings) for (const [x, y] of r) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
    return b;
  }
  function ringArea(r) { let a = 0; for (let i = 0, n = r.length - 1; i < n; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; }
  function makeFeature(props, polys) {
    const outers = polys.map((p) => p[0]);
    const bbox = bboxOf(outers);
    let big = null, ba = -1;
    for (const r of outers) { const a = Math.abs(ringArea(r)); if (a > ba) { ba = a; big = r; } }
    // label anchor: centre of the largest ring's bbox, nudged inside when it falls in the sea
    let anchor = null;
    if (big) { const bb = bboxOf([big]); anchor = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]; if (!inRing(anchor[0], anchor[1], big)) anchor = big[Math.floor(big.length / 3)]; }
    return { props, polys, bbox, anchor, area: outers.reduce((s, r) => s + Math.abs(ringArea(r)), 0) };
  }
  /** TopoJSON → { layerName: [feature] }, feature = { props, polys: [[outer, ...holes]], bbox, anchor, area } */
  function decodeTopo(topo) {
    const tf = topo.transform;
    const arcs = topo.arcs.map((a) => {
      let x = 0, y = 0;
      return a.map((p) => {
        if (!tf) return [p[0], p[1]];
        x += p[0]; y += p[1];
        return [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]];
      });
    });
    const ring = (ids) => {
      const out = [];
      ids.forEach((i, k) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; for (let j = k ? 1 : 0; j < a.length; j++) out.push(a[j]); });
      return out;
    };
    const layers = {};
    for (const [name, obj] of Object.entries(topo.objects || {})) {
      const geoms = obj.type === 'GeometryCollection' ? obj.geometries : [obj];
      layers[name] = geoms.filter((g) => g.arcs).map((g) => makeFeature(g.properties || {},
        g.type === 'Polygon' ? [g.arcs.map(ring)] : g.type === 'MultiPolygon' ? g.arcs.map((p) => p.map(ring)) : []));
    }
    return layers;
  }
  function inRing(x, y, r) {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function inFeature(f, lng, lat) {
    const b = f.bbox;
    if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) return false;
    for (const p of f.polys) if (inRing(lng, lat, p[0]) && !p.slice(1).some((h) => inRing(lng, lat, h))) return true;
    return false;
  }
  /** distance in km from a point to the edge of a feature (0 inside) */
  function distKm(f, lng, lat, maxKm = Infinity) {
    if (inFeature(f, lng, lat)) return 0;
    const c = Math.cos((lat * Math.PI) / 180), b = f.bbox, pad = maxKm / KM;
    if (Number.isFinite(maxKm) && (lng < b[0] - pad / c || lng > b[2] + pad / c || lat < b[1] - pad || lat > b[3] + pad)) return Infinity;
    let best = Infinity;
    for (const p of f.polys) for (const r of p) for (let i = 0; i < r.length - 1; i++) {
      const ax = (r[i][0] - lng) * c, ay = r[i][1] - lat, bx = (r[i + 1][0] - lng) * c, by = r[i + 1][1] - lat;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const ex = ax + t * dx, ey = ay + t * dy, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best) * KM;
  }
  /** region from a decoded topology: outline (region layer), parts (islands / districts / states / land), groups (districts when parts are islands) */
  function makeRegion(code, topo) {
    const L = decodeTopo(topo);
    const parts = L.islands || L.districts || L.states || L.land || [];
    const outline = L.region || [];
    const groups = L.islands && L.districts ? L.districts : [];
    const bbox = bboxOf([...outline, ...parts].flatMap((f) => f.polys.map((p) => p[0])));
    const p0 = outline[0]?.props || {};
    return { code, name: p0.name || code, kind: p0.kind || (code === 'world' ? 'world' : ''), src: code === 'world' ? 'ne' : p0.src || 'osm',
      outline: outline.length ? outline : parts, parts, groups, bbox, home: code === 'world' ? bbox : homeBox(outline.length ? outline : parts, bbox) };
  }
  /** the box to open on: the main landmass and everything chained to it by short gaps (France without its overseas departments,
   *  the USA without Hawaii, Indonesia whole). Far-off parts are still drawn and reached by zooming out. */
  function homeBox(fs, full) {
    const polys = [];
    for (const f of fs) for (const p of f.polys) polys.push({ b: bboxOf([p[0]]), a: Math.abs(ringArea(p[0])) });
    if (polys.length < 2) return full;
    polys.sort((x, y) => y.a - x.a);
    const box = polys[0].b.slice(), used = new Set([0]);
    const span = (b) => Math.hypot((b[2] - b[0]) * Math.cos(((b[1] + b[3]) / 2) * Math.PI / 180), b[3] - b[1]) * KM;
    for (let grew = true; grew;) {
      grew = false;
      const gap = Math.max(500, span(box) * 0.5) / KM;   // degrees
      const c = Math.cos(((box[1] + box[3]) / 2) * Math.PI / 180) || 1;
      polys.forEach((q, i) => {
        if (used.has(i)) return;
        const dx = Math.max(0, q.b[0] - box[2], box[0] - q.b[2]) * c, dy = Math.max(0, q.b[1] - box[3], box[1] - q.b[3]);
        if (Math.hypot(dx, dy) <= gap) { used.add(i); box[0] = Math.min(box[0], q.b[0]); box[1] = Math.min(box[1], q.b[1]); box[2] = Math.max(box[2], q.b[2]); box[3] = Math.max(box[3], q.b[3]); grew = true; }
      });
    }
    return box;
  }
  /** longitudes of a region drawn east of 180 degrees (Russia, the USA, Fiji): bring a point onto the same side */
  const wrapLng = (region, lng) => (region && region.bbox[2] > 180 && lng < region.bbox[0] ? lng + 360 : lng);
  /** the part of a region a pack covers: an island, a district (its islands), a state of a country file, or the region itself */
  function subRegion(region, code) {
    if (!region || !code || code === region.code) return region;
    const f = region.parts.find((x) => x.props.code === code) || region.groups.find((x) => x.props.code === code);
    if (!f) return null;
    const parts = region.groups.includes(f) ? region.parts.filter((x) => x.props.district === code) : [f];
    return { code, name: f.props.name || code, kind: f.props.kind || '', src: region.src, outline: [f], parts: parts.length ? parts : [f], groups: [], bbox: f.bbox, home: f.bbox };
  }
  /** a circle (km) as a feature: the stand-in outline of a pack with no shape yet */
  function circleFeature(props, lat, lng, km, n = 64) {
    const c = Math.cos((lat * Math.PI) / 180) || 1, ring = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; ring.push([lng + (Math.cos(a) * km) / KM / c, lat + (Math.sin(a) * km) / KM]); }
    return makeFeature(props, [[ring]]);
  }
  /** is (lat, lng) in the region? Inside a polygon, or within tolKm of its coast (coarse outlines, beaches, mangroves, the sea for marine species) */
  function regionTest(region, lat, lng, tolKm = 0, exact = false) {
    lng = wrapLng(region, lng);
    const b = region.bbox, pad = tolKm / KM + 0.01, c = Math.cos((lat * Math.PI) / 180) || 1;
    if (lat < b[1] - pad || lat > b[3] + pad || lng < b[0] - pad / c || lng > b[2] + pad / c) return { inside: false, km: Infinity };
    const fs = region.parts.length ? region.parts : region.outline;
    let best = Infinity;
    for (const f of fs) { const d = distKm(f, lng, lat, Math.max(tolKm, 1) * 3); if (d < best) best = d; if (best === 0) break; }
    if (exact && best > tolKm) for (const f of fs) best = Math.min(best, distKm(f, lng, lat));   // how far off, for reports
    return { inside: best <= tolKm, km: best };
  }
  function featureAt(region, lat, lng) {
    lng = wrapLng(region, lng);
    for (const f of region.parts) if (inFeature(f, lng, lat)) return f;
    return null;
  }
  /** convex hull (counter-clockwise, as GBIF wants) of the region, pushed out by bufKm, as WKT */
  function regionWKT(region, bufKm = 10, maxPts = 48) {
    const pts = [];
    for (const f of region.outline) for (const p of f.polys) for (const q of p[0]) pts.push(q);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], hi = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    let hull = lo.slice(0, -1).concat(hi.slice(0, -1));   // counter-clockwise
    if (hull.length > maxPts) { const step = hull.length / maxPts; hull = Array.from({ length: maxPts }, (_, i) => hull[Math.floor(i * step)]); }
    const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length, cy = hull.reduce((s, p) => s + p[1], 0) / hull.length;
    const c = Math.cos((cy * Math.PI) / 180);
    const out = hull.map(([x, y]) => {   // radial push from the centre; 1.6× covers the perpendicular shortfall at hull corners
      const dx = (x - cx) * c, dy = y - cy, d = Math.hypot(dx, dy) || 1, k = (bufKm * 1.6) / KM / d;
      return [Math.max(-180, Math.min(180, x + (dx * k) / c)), Math.max(-90, Math.min(90, y + dy * k))];
    });
    out.push(out[0]);
    return 'POLYGON((' + out.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join(',') + '))';
  }
  /** which file holds a region: an Indian state/UT file (also for its districts and islands), India, another country's file
   *  (also for its states/provinces, e.g. BD-C -> BD), or the world (an area code we have no outline for) */
  function regionFile(code) {
    if (!code || code === 'world') return 'world';
    if (code === 'IN') return 'IN';
    const m = /^IN-[A-Z]{2}/.exec(code);
    if (m) return m[0];
    const c = /^([A-Z]{2})(?:-|$)/.exec(code);
    return c ? c[1] : 'world';
  }
  const geo = { decodeTopo, makeRegion, regionTest, featureAt, inFeature, distKm, regionWKT, regionFile, subRegion, circleFeature, wrapLng, bboxOf, KM };

  // ───────────────────────── loading (browser) ─────────────────────────
  const CACHE = {};
  function base() {
    if (root.HWMap_BASE) return root.HWMap_BASE;
    const s = typeof document !== 'undefined' && [...document.scripts].find((x) => /assets\/hwmap\.js/.test(x.src));
    return s ? s.src.replace(/assets\/hwmap\.js.*$/, '') : '';
  }
  /** load the file that holds a code. An Indian state falls back to India's file; anything else missing falls back to the
   *  world land map (the caller sees region.code !== regionFile(code) and marks the area itself), never to another pack's area. */
  function load(code) {
    const file = regionFile(code);
    if (CACHE[file]) return CACHE[file];
    return (CACHE[file] = fetch(`${base()}data/geo/${file}.topo.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((t) => makeRegion(file, t))
      .catch((e) => { delete CACHE[file]; if (file === 'world') throw e; return load(/^IN-/.test(file) ? 'IN' : 'world'); }));
  }

  // ───────────────────────── styles ─────────────────────────
  const CSS = `
.hwmap{position:relative;overflow:hidden;background:var(--hwm-sea);border-radius:inherit;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  --hwm-sea:#dce5ed;--hwm-land:#fdfdfe;--hwm-coast:#6d8089;--hwm-inner:#cdd7db;--hwm-hl:rgba(43,93,140,.17);--hwm-hl-line:#2b5d8c;--hwm-label:#56666e;--hwm-halo:#fbfcfb;
  --hwm-btn:#fff;--hwm-btn-ink:#33444c;--hwm-tip:#fff;--hwm-tip-ink:#1b2430;--hwm-me:#1a73e8;--hwm-mk:#c2352b;--hwm-track:#2b5d8c}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]):not(.nightred) .hwmap{--hwm-sea:#0e171b;--hwm-land:#1a252a;--hwm-coast:#80949c;--hwm-inner:#2e3c43;--hwm-hl:rgba(127,178,229,.22);--hwm-hl-line:#7fb2e5;
  --hwm-label:#9fb0b6;--hwm-halo:#1a252a;--hwm-btn:#1d272c;--hwm-btn-ink:#e8eef0;--hwm-tip:#1d272c;--hwm-tip-ink:#e8eef0;--hwm-me:#5aa2ff;--hwm-mk:#ff7a6b;--hwm-track:#7fb2e5}}
:root[data-theme="dark"]:not(.nightred) .hwmap{--hwm-sea:#0e171b;--hwm-land:#1a252a;--hwm-coast:#80949c;--hwm-inner:#2e3c43;--hwm-hl:rgba(127,178,229,.22);--hwm-hl-line:#7fb2e5;
  --hwm-label:#9fb0b6;--hwm-halo:#1a252a;--hwm-btn:#1d272c;--hwm-btn-ink:#e8eef0;--hwm-tip:#1d272c;--hwm-tip-ink:#e8eef0;--hwm-me:#5aa2ff;--hwm-mk:#ff7a6b;--hwm-track:#7fb2e5}
:root.nightred .hwmap{--hwm-sea:#000;--hwm-land:#0b0000;--hwm-coast:#b8322a;--hwm-inner:#3a0a06;--hwm-hl:rgba(255,77,61,.16);--hwm-hl-line:#ff4d3d;--hwm-label:#b8322a;--hwm-halo:#000;
  --hwm-btn:#140000;--hwm-btn-ink:#ff4d3d;--hwm-tip:#140000;--hwm-tip-ink:#ff4d3d;--hwm-me:#ff4d3d;--hwm-mk:#ff4d3d;--hwm-track:#ff4d3d}
:root.nightred .hwmap .hwm-pts,:root.nightred .hwmap .hwm-lines,:root.nightred .hwm-tip img{filter:grayscale(1) sepia(1) saturate(5) hue-rotate(-40deg) brightness(.75)}
.hwmap svg{display:block;width:100%;height:100%;touch-action:none;cursor:grab}
.hwmap.picking svg{cursor:crosshair}
.hwmap svg:active{cursor:grabbing}
.hwmap path,.hwmap circle{vector-effect:non-scaling-stroke}
.hwm-land path{fill:var(--hwm-land);stroke:var(--hwm-inner);stroke-width:.8;stroke-linejoin:round}
.hwm-land path.hl{fill:var(--hwm-hl)}
.hwm-coast path{fill:none;stroke:var(--hwm-coast);stroke-width:1.1;stroke-linejoin:round}
.hwm-lines path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.hwm-pts circle{stroke:#fff;stroke-width:1.5}
.hwm-ov text{font:500 11px/1 var(--font,Inter,system-ui,sans-serif);fill:var(--hwm-label);paint-order:stroke;stroke:var(--hwm-halo);stroke-width:3px;stroke-linejoin:round;text-anchor:middle;pointer-events:none}
.hwm-ov text.grp{font-weight:600;letter-spacing:.04em;text-transform:uppercase;font-size:11px}
.hwm-ctl{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:6px;z-index:2}
.hwm-ctl button{width:34px;height:34px;min-height:0;padding:0;border:0;border-radius:10px;background:var(--hwm-btn);color:var(--hwm-btn-ink);box-shadow:0 1px 2px rgba(15,28,34,.12),0 2px 8px rgba(15,28,34,.10);display:grid;place-items:center;cursor:pointer}
.hwm-ctl button svg{width:16px;height:16px;cursor:inherit}
.hwm-ctl button:active{transform:scale(.94)}
.hwm-credit{position:absolute;right:6px;bottom:6px;font:400 11px/1.3 var(--font,Inter,system-ui,sans-serif);color:var(--hwm-label);text-align:right;max-width:72%;z-index:2;pointer-events:auto;
  background:color-mix(in srgb,var(--hwm-sea) 80%,transparent);padding:1px 6px;border-radius:6px}
.hwm-credit a{color:inherit}
.hwm-scale{position:absolute;left:10px;bottom:8px;font:500 11px/1 var(--font,Inter,system-ui,sans-serif);color:var(--hwm-label);z-index:2;pointer-events:none}
.hwm-scale i{display:block;height:5px;border:1.5px solid var(--hwm-label);border-top:0;margin-top:3px}
.hwm-tip{position:absolute;z-index:3;max-width:230px;padding:8px 10px;border-radius:10px;background:var(--hwm-tip);color:var(--hwm-tip-ink);font:400 12px/1.4 var(--font,Inter,system-ui,sans-serif);
  box-shadow:0 4px 16px rgba(15,28,34,.16),0 1px 3px rgba(15,28,34,.08);transform:translate(-50%,calc(-100% - 12px));pointer-events:auto}
.hwm-tip img{display:block;max-width:100%;border-radius:6px;margin-top:4px}
.hwm-tip:after{content:"";position:absolute;left:50%;bottom:-5px;width:10px;height:10px;background:inherit;transform:translateX(-50%) rotate(45deg)}
.hwm-tip.below{transform:translate(-50%,12px)}.hwm-tip.below:after{bottom:auto;top:-5px}
.hwm-note{position:absolute;left:8px;top:8px;right:52px;font:400 12px/1.35 var(--font,Inter,system-ui,sans-serif);color:var(--hwm-label);z-index:2;pointer-events:none}
.hwm-note span{display:inline-block;background:color-mix(in srgb,var(--hwm-sea) 85%,transparent);padding:3px 8px;border-radius:8px}
.hwm-msg{position:absolute;inset:0;display:grid;place-items:center;font:400 12px/1.4 var(--font,Inter,system-ui,sans-serif);color:var(--hwm-label);pointer-events:none}`;
  function injectCSS() {
    if (typeof document === 'undefined' || document.getElementById('hwmap-css')) return;
    const s = document.createElement('style'); s.id = 'hwmap-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  // ───────────────────────── the map ─────────────────────────
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  };

  function create(el, opts = {}) {
    if (typeof el === 'string') el = document.getElementById(el);
    injectCSS();
    el.innerHTML = '';
    el.classList.add('hwmap');
    const svg = mk('svg', { role: 'img', 'aria-label': opts.label || 'Map' }, el);
    const view = mk('g', {}, svg);
    const gLand = mk('g', { class: 'hwm-land' }, view), gCoast = mk('g', { class: 'hwm-coast' }, view);
    const gLines = mk('g', { class: 'hwm-lines' }, view), gPts = mk('g', { class: 'hwm-pts' }, view);
    const ov = mk('g', { class: 'hwm-ov' }, svg);   // screen-space: labels, marker, my position
    const gLab = mk('g', {}, ov), gMk = mk('g', {}, ov);
    const ctl = document.createElement('div'); ctl.className = 'hwm-ctl';
    ctl.innerHTML = `<button type="button" data-z="in" aria-label="Zoom in">${ICON.plus}</button><button type="button" data-z="out" aria-label="Zoom out">${ICON.minus}</button><button type="button" data-z="reset" aria-label="Show the whole area">${ICON.reset}</button>`;
    el.appendChild(ctl);
    const credit = document.createElement('div'); credit.className = 'hwm-credit'; el.appendChild(credit);
    const scale = document.createElement('div'); scale.className = 'hwm-scale'; el.appendChild(scale);
    const tip = document.createElement('div'); tip.className = 'hwm-tip'; tip.hidden = true; el.appendChild(tip);
    const note = document.createElement('div'); note.className = 'hwm-note'; note.hidden = true; el.appendChild(note);

    const st = {
      region: null, proj: { lng0: 0, lat0: 0, c: 1 }, k: 1, tx: 0, ty: 0, w: 0, h: 0, kR: 0,
      layers: new Map(), hl: null, marker: null, me: null, pick: null, extraCredit: '', handlers: {}, pending: null, tipAt: null, dead: false, fitted: false,
    };
    // ── projection ──
    // outside the world view, longitudes are taken the short way round, so a region across 180 degrees (Russia, Fiji) stays whole
    const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
    const P = (lat, lng) => [(st.wrap ? wrap180(lng - st.proj.lng0) : lng - st.proj.lng0) * st.proj.c, -(lat - st.proj.lat0)];
    const toScreen = (lat, lng) => { const [x, y] = P(lat, lng); return [x * st.k + st.tx, y * st.k + st.ty]; };
    const toLatLng = (sx, sy) => { const x = (sx - st.tx) / st.k, y = (sy - st.ty) / st.k, lng = st.proj.lng0 + x / st.proj.c; return [st.proj.lat0 - y, st.wrap ? wrap180(lng) : lng]; };
    const setProj = (lat0, lng0) => { st.proj = { lat0, lng0, c: Math.cos((lat0 * Math.PI) / 180) }; };
    const R5 = (v) => Math.round(v * 1e5) / 1e5;
    const ringD = (r) => {   // rings that cross the antimeridian (world land) are unwrapped instead of drawn across the map
      let d = '', off = 0, sum = 0;
      const xs = r.map((q, i) => { if (i && Math.abs(q[0] - r[i - 1][0]) > 180) off += q[0] > r[i - 1][0] ? -360 : 360; sum += q[0] + off; return q[0] + off; });
      const shift = -360 * Math.round(sum / r.length / 360);   // keep the bulk of the ring on the map
      for (let i = 0; i < r.length; i++) { const [x, y] = P(r[i][1], xs[i] + shift); d += (i ? 'L' : 'M') + R5(x) + ' ' + R5(y); }
      return d + 'Z';
    };
    const featD = (f) => f.polys.map((p) => p.map(ringD).join('')).join('');

    // ── drawing ──
    function drawRegion() {
      gLand.textContent = ''; gCoast.textContent = '';
      const r = st.region; if (!r) return;
      for (const f of r.parts) { const p = mk('path', { d: featD(f) }, gLand); p._f = f; }
      if (r.parts !== r.outline) for (const f of r.outline) mk('path', { d: featD(f) }, gCoast);
      else for (const f of r.parts) mk('path', { d: featD(f) }, gCoast);
      paintHL();
    }
    function paintHL() {
      const sel = st.hl;
      for (const p of gLand.children) {
        const pr = p._f.props;
        const on = !!sel && (typeof sel === 'function' ? sel(pr) : sel.has(pr.code) || sel.has(pr.district) || sel.has(pr.name));
        p.classList.toggle('hl', on);
      }
    }
    function drawLayers() {
      gLines.textContent = ''; gPts.textContent = '';
      for (const [id, L] of st.layers) {
        if (L.type === 'line') {
          if (L.pts.length < 2) continue;
          const d = L.pts.map((q, i) => { const [x, y] = P(q[0], q[1]); return (i ? 'L' : 'M') + R5(x) + ' ' + R5(y); }).join('');
          const p = mk('path', { d, stroke: L.o.color || 'var(--hwm-track)', 'stroke-width': L.o.width || 3, opacity: L.o.opacity ?? 1 }, gLines);
          if (L.o.dash) p.setAttribute('stroke-dasharray', L.o.dash);
          p.dataset.layer = id;
        } else {
          const g = mk('g', {}, gPts); g.dataset.layer = id;
          for (const q of L.pts) { const [x, y] = P(q.lat, q.lng); const col = q.color || L.o.color || '#c2352b'; const c = mk('circle', { cx: R5(x), cy: R5(y), r: 1, fill: q.hollow ? 'var(--hwm-land, #fff)' : col }, g); if (q.hollow) { c.style.stroke = col; c.style.strokeWidth = '2px'; } else if (L.o.stroke) c.style.stroke = L.o.stroke; }
        }
      }
      st.kR = 0;
    }
    const redraw = () => { st.dirty = true; render(); };
    function drawOverlay() {
      gMk.textContent = '';
      if (st.me) {
        const [x, y] = toScreen(st.me.lat, st.me.lng);
        if (st.me.acc) { const rpx = (st.me.acc / 1000 / KM) * st.k; if (rpx > 9) mk('circle', { cx: x, cy: y, r: rpx, fill: 'var(--hwm-me)', 'fill-opacity': 0.12, stroke: 'none' }, gMk); }
        mk('circle', { cx: x, cy: y, r: 7, fill: 'var(--hwm-me)', stroke: '#fff', 'stroke-width': 2.5 }, gMk);
      }
      if (st.marker) {
        const [x, y] = toScreen(st.marker.lat, st.marker.lng);
        mk('path', { d: `M${x} ${y}c-1.6-6-9-9.5-9-16a9 9 0 0 1 18 0c0 6.5-7.4 10-9 16z`, fill: 'var(--hwm-mk)', stroke: '#fff', 'stroke-width': 2 }, gMk);
        mk('circle', { cx: x, cy: y - 16, r: 3.2, fill: '#fff' }, gMk);
      }
    }
    function drawLabels() {
      gLab.textContent = '';
      const r = st.region; if (!r || opts.labels === false) return;
      const placed = [];
      const cands = [];
      for (const f of r.parts) if (f.props.name && f.anchor) cands.push({ f, grp: false });
      for (const f of r.groups) if (f.props.name && f.anchor) cands.push({ f, grp: true });
      const scr = (f) => { const a = toScreen(f.bbox[1], f.bbox[0]), b = toScreen(f.bbox[3], f.bbox[2]); return [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; };
      const shown = [];
      for (const c of cands) {
        const [w, h] = scr(c.f);
        if (c.grp) { if (Math.max(w, h) > Math.max(st.w, st.h) * 2.2) continue; c.pri = 1e9; }   // district names until zoomed far in
        else { if (Math.max(w, h) < 46) continue; c.pri = w * h; }
        shown.push(c);
      }
      shown.sort((a, b) => (b.grp - a.grp) || b.pri - a.pri);
      for (const c of shown) {
        const t = c.f.props.name.replace(/ \(district\)$/, '');
        // district labels go beside the group (west edge) so they don't sit on the islands
        let lat = c.f.anchor[1], lng = c.f.anchor[0], anchorEnd = false;
        if (c.grp) { lat = (c.f.bbox[1] + c.f.bbox[3]) / 2; lng = c.f.bbox[0]; anchorEnd = true; }
        let [x, y] = toScreen(lat, lng);
        const tw = t.length * (c.grp ? 7.4 : 6.3) + 6;
        let box;
        if (c.grp) {   // left of the group; on its right when there is no room
          box = [x - 8 - tw, y - 8, x - 8, y + 6];
          if (box[0] < 4) { const [ex] = toScreen(lat, c.f.bbox[2]); box = [ex + 8, y - 8, ex + 8 + tw, y + 6]; anchorEnd = false; }
          if (box[2] > st.w - 50) { box = [4, y - 8, 4 + tw, y + 6]; anchorEnd = false; }   // 50: the zoom buttons
          x = anchorEnd ? box[2] : box[0];
        } else box = [x - tw / 2, y - 8, x + tw / 2, y + 6];
        if (box[0] < 2 || box[2] > st.w - 2 || box[1] < 2 || box[3] > st.h - 2) continue;
        if (placed.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
        placed.push(box);
        const e = mk('text', { x, y: y + 4, class: c.grp ? 'grp' : '' }, gLab);
        if (c.grp) e.style.textAnchor = anchorEnd ? 'end' : 'start';
        e.textContent = t;
      }
    }
    function drawScale() {
      if (!st.w) return;
      const kmPerPx = KM / st.k * (st.region?.code === 'world' ? 1 : 1);
      const target = kmPerPx * 80;
      const pow = Math.pow(10, Math.floor(Math.log10(target)));
      const nice = [1, 2, 5, 10].map((m) => m * pow).filter((v) => v <= target).pop() || pow;
      const px = nice / kmPerPx;
      scale.innerHTML = `${nice >= 1 ? nice.toLocaleString('en-IN') + ' km' : Math.round(nice * 1000) + ' m'}<i style="width:${Math.round(px)}px"></i>`;
      scale.hidden = st.region?.code === 'world';
    }
    let raf = 0;
    function render() {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (st.dead) return;
        if (st.dirty) { st.dirty = false; drawLayers(); }
        view.setAttribute('transform', `matrix(${st.k} 0 0 ${st.k} ${st.tx} ${st.ty})`);
        if (st.kR !== st.k) {   // keep dots the same size on screen
          st.kR = st.k;
          for (const g of gPts.children) { const L = st.layers.get(g.dataset.layer); const rr = ((L && L.o.r) || 5) / st.k; for (const c of g.children) c.setAttribute('r', rr); }
        }
        drawOverlay(); drawLabels(); drawScale(); placeTip();
      });
    }
    // ── view ──
    function limits() {
      const r = st.region, b = r ? r.bbox : [-180, -60, 180, 80];
      const kFit = Math.min(st.w / ((b[2] - b[0]) * st.proj.c || 1), st.h / ((b[3] - b[1]) || 1));
      return [Math.min(kFit * 0.6, 2), 111320 * 2];   // out to a little beyond the region, in to ~0.5 m per px
    }
    function clampK(k) { const [a, b] = limits(); return Math.max(a, Math.min(b, k)); }
    function fitBox(b, o = {}) {
      if (!st.w || !st.h) { st.pending = true; return api; }
      const pad = o.pad ?? 16;
      const [x0, y1] = P(b[1], b[0]), [x1, y0] = P(b[3], b[2]);
      const bw = Math.max(x1 - x0, 1e-9), bh = Math.max(y1 - y0, 1e-9);
      let k = Math.min((st.w - 2 * pad) / bw, (st.h - 2 * pad) / bh);
      if (o.minKm) k = Math.min(k, Math.min(st.w, st.h) / (o.minKm / KM));
      if (o.maxKm) k = Math.max(k, Math.min(st.w, st.h) / (o.maxKm / KM));
      st.k = clampK(k);
      st.tx = st.w / 2 - ((x0 + x1) / 2) * st.k; st.ty = st.h / 2 - ((y0 + y1) / 2) * st.k;
      st.fitted = true;
      render(); return api;
    }
    function zoomAt(f, sx = st.w / 2, sy = st.h / 2) {
      st.user = true;
      const k = clampK(st.k * f), r = k / st.k;
      st.tx = sx - (sx - st.tx) * r; st.ty = sy - (sy - st.ty) * r; st.k = k; render();
    }
    /** show again what was last asked for: the data given to fit()/setView(), else the region */
    function refit() { return st.lastFit ? fitBox(...st.lastFit) : fitBox(regionBox(), st.regionFitOpts || {}); }
    function regionBox() { return st.focus?.bbox || st.region?.home || st.region?.bbox || [68, 6, 98, 37]; }

    // ── tooltip ──
    function placeTip() {
      if (tip.hidden || !st.tipAt) return;
      const [x, y] = toScreen(st.tipAt.lat, st.tipAt.lng);
      tip.style.left = Math.max(70, Math.min(st.w - 70, x)) + 'px'; tip.style.top = y + 'px';
      tip.classList.toggle('below', y - tip.offsetHeight - 16 < 0);
      tip.style.visibility = x < -10 || x > st.w + 10 || y < 0 || y > st.h + 20 ? 'hidden' : '';
    }
    function showTip(lat, lng, html) { st.tipAt = { lat, lng }; tip.innerHTML = html; tip.hidden = false; placeTip(); }
    function hideTip() { tip.hidden = true; st.tipAt = null; }

    function hitPoint(sx, sy) {
      let best = null, bd = 16 * 16;
      const layers = [...st.layers.values()].reverse();
      for (const L of layers) {
        if (L.type === 'line') continue;
        for (const q of L.pts) { const [x, y] = toScreen(q.lat, q.lng); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = q; } }
      }
      return best;
    }
    function hitLine(sx, sy) {
      for (const L of [...st.layers.values()].reverse()) {
        if (L.type !== 'line' || !L.o.label || L.pts.length < 2) continue;
        for (let i = 0; i < L.pts.length - 1; i++) {
          const [ax, ay] = toScreen(L.pts[i][0], L.pts[i][1]), [bx, by] = toScreen(L.pts[i + 1][0], L.pts[i + 1][1]);
          const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / l)) : 0;
          if ((ax + t * dx - sx) ** 2 + (ay + t * dy - sy) ** 2 < 100) return L;
        }
      }
      return null;
    }
    function onTap(sx, sy) {
      const [lat, lng] = toLatLng(sx, sy);
      if (st.pick) { hideTip(); api.setMarker(lat, lng); st.pick(+lat.toFixed(6), +lng.toFixed(6)); emit('pick', lat, lng); return; }
      const q = hitPoint(sx, sy);
      if (q) { const h = q.html || (q.label ? escH(q.label) : ''); if (h) return showTip(q.lat, q.lng, h); }
      const L = hitLine(sx, sy);
      if (L) return showTip(lat, lng, L.o.label);
      if (!tip.hidden) return hideTip();
      const f = st.region && featureAt(st.region, lat, lng);
      if (f) {
        const grp = f.props.district && st.region.groups.find((g) => g.props.code === f.props.district);
        const name = [f.props.name, grp?.props.name].filter(Boolean).join(' · ');
        if (name) showTip(lat, lng, escH(name));
      }
    }

    // ── gestures: drag, pinch, wheel, double-tap ──
    const ptrs = new Map();
    const pos = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    let gest = null, lastTap = 0;
    svg.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      svg.setPointerCapture?.(e.pointerId);
      ptrs.set(e.pointerId, pos(e));
      const ps = [...ptrs.values()];
      if (ps.length === 1) gest = { mode: 'pan', x0: ps[0].x, y0: ps[0].y, tx: st.tx, ty: st.ty, t: Date.now(), moved: false };
      else if (ps.length === 2) {
        const [a, b] = ps, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        st.user = true;
        gest = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: st.k, ll: toLatLng(mx, my), moved: true };
      }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId) || !gest) return;
      ptrs.set(e.pointerId, pos(e));
      const ps = [...ptrs.values()];
      if (gest.mode === 'pan' && ps.length === 1) {
        const dx = ps[0].x - gest.x0, dy = ps[0].y - gest.y0;
        if (!gest.moved && dx * dx + dy * dy < 36) return;
        if (!gest.moved) { gest.moved = true; st.user = true; emit('pan'); }
        st.tx = gest.tx + dx; st.ty = gest.ty + dy; render();
      } else if (gest.mode === 'pinch' && ps.length >= 2) {
        const [a, b] = ps, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        st.k = clampK(gest.k0 * (Math.hypot(a.x - b.x, a.y - b.y) / gest.d0));
        const [x, y] = P(gest.ll[0], gest.ll[1]);
        st.tx = mx - x * st.k; st.ty = my - y * st.k; render();
      }
    });
    const up = (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (gest && gest.mode === 'pan' && !gest.moved && e.type === 'pointerup' && Date.now() - gest.t < 600) {
        const now = Date.now(), q = pos(e);
        if (now - lastTap < 320 && !st.pick) { zoomAt(2, q.x, q.y); lastTap = 0; }
        else { lastTap = now; onTap(q.x, q.y); }
      }
      const ps = [...ptrs.values()];
      gest = ps.length === 1 ? { mode: 'pan', x0: ps[0].x, y0: ps[0].y, tx: st.tx, ty: st.ty, t: 0, moved: true } : null;
    };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    ctl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      if (b.dataset.z === 'in') zoomAt(2); else if (b.dataset.z === 'out') zoomAt(0.5); else { hideTip(); st.user = false; st.lastFit = null; fitBox(regionBox()); }
    });
    // ── size ──
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || (w === st.w && h === st.h)) return;
      const keep = st.w && st.fitted && st.user;
      if (keep) { st.tx += (w - st.w) / 2; st.ty += (h - st.h) / 2; }
      st.w = w; st.h = h;
      if (st.pending || (!keep && st.fitted)) { st.pending = false; refit(); }   // not moved by hand yet: keep showing what was asked for
      else render();
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro ? ro.observe(el) : setTimeout(resize, 0);
    resize();

    function emit(ev, ...a) { (st.handlers[ev] || []).forEach((f) => { try { f(...a); } catch (err) { console.error(err); } }); }
    function paintCredit() {
      // the credit follows the data drawn: Natural Earth (public domain) for the world and other countries, OSM (ODbL) for India's files
      const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a>';
      const base = !st.region ? '' : st.region.code === 'world' ? 'Land: ' + NE : st.region.src === 'ne' ? 'Boundaries: ' + NE
        : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
      credit.innerHTML = [st.extraCredit, base].filter(Boolean).join(' · ');
    }

    const api = {
      el, get region() { return st.region; }, get focus() { return st.focus || null; },
      /** the area the current code covers, for point checks (GBIF): the unit (island, district, state), the stand-in circle, or the whole region */
      unitRegion() {
        const r = st.region, f = st.focus; if (!r) return null;
        if (!f) return r;
        if (f.props.kind === 'area') return { code: st.code, name: f.props.name, kind: 'area', src: r.src, outline: [f], parts: [f], groups: [], bbox: f.bbox, home: f.bbox };
        return subRegion(r, f.props.code) || r;
      },
      /** load and draw a region outline; districts/islands focus their parent state's map on themselves */
      setRegion(code, info = {}) {
        st.code = code;
        return load(code).then((r) => {
          if (st.dead || st.code !== code) return r;
          st.region = r; st.wrap = r.code !== 'world';
          st.focus = r.parts.find((f) => f.props.code === code) || r.groups.find((f) => f.props.code === code) || null;
          // no outline for this pack (no file for it, or the unit is not in its state's / country's file): a circle around its centre
          st.layers.delete('_area'); note.hidden = true;
          const missing = code !== 'world' && r.code === 'world';
          const noUnit = !missing && !st.focus && code !== r.code && !(r.code === 'IN' && /^IN-[A-Z]{2}$/.test(code));
          const name = info.name || code;
          if ((missing || noUnit) && info.lat != null && info.lng != null && Number.isFinite(+info.lat) && Number.isFinite(+info.lng)) {
            const km = info.km || { country: 350, state: 150, ut: 150, district: 40, island: 12 }[info.kind] || 50;
            st.focus = circleFeature({ code, name, kind: 'area' }, +info.lat, +info.lng, km);
            st.layers.set('_area', { type: 'line', pts: st.focus.polys[0][0].map(([x, y]) => [y, x]), o: { color: 'var(--hwm-hl-line)', width: 2, dash: '5 5' } });
            note.innerHTML = `<span>${escH(missing ? `No outline for ${name} yet: the circle marks its approximate area.` : `${name} is not outlined on this map yet: the circle marks its approximate area.`)}</span>`;
            note.hidden = false;
          } else if (missing) { note.innerHTML = `<span>${escH(`No outline for ${name} yet.`)}</span>`; note.hidden = false; }
          const b = missing && st.focus ? st.focus.bbox : r.home || r.bbox; setProj((b[1] + b[3]) / 2, (b[0] + b[2]) / 2);
          if (r.code === 'world' && !st.focus) setProj(15, 0);
          drawRegion(); redraw(); paintCredit();
          if (opts.refit) st.lastFit = null;
          refit();
          emit('region', r);
          return r;
        }).catch(() => { if (!st.region) { const m = document.createElement('div'); m.className = 'hwm-msg'; m.textContent = 'Map outline not available offline yet.'; el.appendChild(m); } return null; });
      },
      /** points layer: [{ lat, lng, color, label (text) or html, r }]; opts { r, color, stroke } */
      points(id, pts, o = {}) { st.layers.set(id, { type: 'pts', pts: (pts || []).filter((q) => Number.isFinite(+q.lat) && Number.isFinite(+q.lng)).map((q) => ({ ...q, lat: +q.lat, lng: +q.lng })), o }); redraw(); return api; },
      /** polyline layer: [[lat, lng], ...]; opts { color, width, dash, opacity, label (html) } */
      line(id, latlngs, o = {}) { st.layers.set(id, { type: 'line', pts: (latlngs || []).map((q) => (Array.isArray(q) ? [+q[0], +q[1]] : [+q.lat, +q.lng])), o }); redraw(); return api; },
      clear(id) { if (id == null) { for (const k of [...st.layers.keys()]) if (k !== '_area') st.layers.delete(k); } else st.layers.delete(id); redraw(); hideTip(); return api; },   // the stand-in circle stays
      layerIds() { return [...st.layers.keys()]; },
      /** shade islands/districts: a Set/array of codes (or district codes or names), or a function(props) → bool */
      highlight(sel) { st.hl = sel == null ? null : typeof sel === 'function' ? sel : new Set(sel); paintHL(); return api; },
      /** fit the view: 'region', a bbox [w, s, e, n], or [[lat, lng], ...]; opts { pad, minKm (narrowest span), maxKm } */
      fit(what = 'region', o = {}) {
        st.user = false;
        if (what === 'region') { st.lastFit = null; st.regionFitOpts = o; return fitBox(regionBox(), o); }
        if (what.length === 4 && typeof what[0] === 'number') { st.lastFit = [what, o]; return fitBox(what, o); }
        const ll = what.map((q) => (Array.isArray(q) ? q : [q.lat, q.lng])).filter((q) => Number.isFinite(+q[0]) && Number.isFinite(+q[1]));
        if (!ll.length) { st.lastFit = null; return fitBox(regionBox(), o); }
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [la, ln] of ll) { b[0] = Math.min(b[0], ln); b[1] = Math.min(b[1], la); b[2] = Math.max(b[2], ln); b[3] = Math.max(b[3], la); }
        st.lastFit = [b, { minKm: 1, ...o }];
        return fitBox(...st.lastFit);
      },
      /** centre on a point showing about spanKm across */
      setView(lat, lng, spanKm = 5) { const d = spanKm / KM / 2; st.user = false; st.lastFit = [[lng - d / st.proj.c, lat - d, lng + d / st.proj.c, lat + d], { pad: 0 }]; return fitBox([lng - d / st.proj.c, lat - d, lng + d / st.proj.c, lat + d], { pad: 0 }); },
      setMarker(lat, lng) { st.marker = lat == null ? null : { lat: +lat, lng: +lng }; render(); return api; },
      setMe(lat, lng, acc) { st.me = lat == null ? null : { lat: +lat, lng: +lng, acc }; render(); return api; },
      /** tap-to-pick mode: fn(lat, lng) gets each tapped point (rounded to 6 decimals); pass null to stop */
      pick(fn) { st.pick = fn || null; el.classList.toggle('picking', !!fn); return api; },
      setCredit(html) { st.extraCredit = html || ''; paintCredit(); return api; },
      showTip, hideTip, toLatLng, toScreen,
      on(ev, fn) { (st.handlers[ev] ||= []).push(fn); return api; },
      remove() { st.dead = true; ro?.disconnect(); cancelAnimationFrame(raf); el.innerHTML = ''; el.classList.remove('hwmap', 'picking'); },
    };
    paintCredit();
    const startView = opts.region === undefined ? null : opts.region;
    if (startView) api.setRegion(startView);
    return api;
  }

  const HWMap = { create, load, geo };
  if (typeof module !== 'undefined' && module.exports) module.exports = HWMap;
  else root.HWMap = HWMap;
})(typeof window !== 'undefined' ? window : globalThis);
