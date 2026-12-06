/* GBIF occurrences, checked before they go on a HerpWatch map.
 * Records are fetched for one species inside a region (a hull around the pack's outline), then kept only if they:
 *   - are really that species (speciesKey or acceptedTaxonKey equals the matched species key),
 *   - fall on the region's land (point-in-polygon) or within a short distance of its coast
 *     (2 km by default for the coarse outlines; 22 km = territorial waters for marine species),
 *   - are not fossils or captive/garden animals (FOSSIL_SPECIMEN, LIVING_SPECIMEN),
 *   - have coordinateUncertaintyInMeters ≤ 10 km when it is given,
 *   - carry none of the coordinate issues below, and are not recorded as absent.
 * The region is the current pack's own outline (HWMap: an Indian state/island/district file, another country's Natural Earth
 * file or one of its states, or the stand-in circle of a pack with no outline), so a Bangladesh pack keeps Bangladesh's points.
 * Works in the browser (global HWGbif, cached in localStorage for two weeks) and in Node (require), where
 * scripts/check-gbif.mjs uses the very same rules.
 */
(function (root) {
  'use strict';
  const API = 'https://api.gbif.org/v1';
  const BAD_ISSUES = ['ZERO_COORDINATE', 'COORDINATE_INVALID', 'COUNTRY_COORDINATE_MISMATCH', 'PRESUMED_SWAPPED_COORDINATE', 'COORDINATE_OUT_OF_RANGE',
    'PRESUMED_NEGATED_LATITUDE', 'PRESUMED_NEGATED_LONGITUDE'];
  const BAD_BASIS = ['FOSSIL_SPECIMEN', 'LIVING_SPECIMEN'];
  const MAX_UNCERTAINTY_M = 10000;
  const TTL = 14 * 864e5;
  const REASONS = {
    taxon: 'identified as another taxon', outside: 'outside the region', basis: 'fossil or captive specimen',
    uncertain: 'location uncertain by more than 10 km', issue: 'coordinate problem flagged by GBIF', absent: 'recorded as absent', nocoord: 'no coordinates',
  };
  // sea turtles, sea snakes, sea kraits, saltwater crocodile, file snakes: records at sea still belong to the region
  const MARINE_FAMILIES = ['Cheloniidae', 'Dermochelyidae', 'Acrochordidae'];
  const MARINE_GENERA = ['Hydrophis', 'Laticauda', 'Aipysurus', 'Emydocephalus', 'Microcephalophis', 'Crocodylus', 'Cerberus', 'Fordonia', 'Gerarda', 'Kolpophis', 'Thalassophis'];
  const isMarine = (sci, family) => MARINE_FAMILIES.includes(family) || MARINE_GENERA.includes(String(sci || '').split(' ')[0]);

  const geo = () => (root.HWMap && root.HWMap.geo) || (typeof require === 'function' ? require('./hwmap.js').geo : null);

  /** match a scientific name: { key (species key to use), usageKey, status, matchType, canonical, accepted, note } */
  async function match(name, fetchJSON = defaultFetch) {
    const j = await fetchJSON(`${API}/species/match?name=${encodeURIComponent(name)}&strict=true`);
    if (!j || j.matchType === 'NONE' || !j.usageKey) return { key: null, matchType: 'NONE', note: 'no match on GBIF' };
    const key = j.speciesKey || (j.status === 'SYNONYM' ? j.acceptedUsageKey : j.usageKey);
    const out = { key, usageKey: j.usageKey, status: j.status, matchType: j.matchType, rank: j.rank, canonical: j.canonicalName, accepted: j.species || j.canonicalName, family: j.family, confidence: j.confidence };
    const notes = [];
    if (j.matchType !== 'EXACT') notes.push(`${j.matchType.toLowerCase()} match (${j.canonicalName})`);
    if (j.status === 'SYNONYM') notes.push(`GBIF treats it as a synonym of ${j.species || '?'}`);
    if (j.rank && j.rank !== 'SPECIES' && j.rank !== 'SUBSPECIES') notes.push(`matched at rank ${j.rank.toLowerCase()}`);
    if (j.species && j.canonicalName && j.species !== j.canonicalName && j.rank === 'SPECIES') notes.push(`accepted name ${j.species}`);
    out.note = notes.join('; ');
    return out;
  }

  /** apply the rules to raw GBIF records. Returns { kept, removed, reasons: {key: n}, outside: [records] } */
  function verify(records, { key, region, tolKm = 2 }) {
    const G = geo();
    const kept = [], outside = [], reasons = {};
    const no = (r) => { reasons[r] = (reasons[r] || 0) + 1; };
    for (const o of records) {
      const lat = o.decimalLatitude, lng = o.decimalLongitude;
      if (lat == null || lng == null) { no('nocoord'); continue; }
      if (o.occurrenceStatus === 'ABSENT') { no('absent'); continue; }
      if (key && o.speciesKey !== key && o.acceptedTaxonKey !== key) { no('taxon'); continue; }
      if (BAD_BASIS.includes(o.basisOfRecord)) { no('basis'); continue; }
      if (o.coordinateUncertaintyInMeters != null && o.coordinateUncertaintyInMeters > MAX_UNCERTAINTY_M) { no('uncertain'); continue; }
      if ((o.issues || []).some((i) => BAD_ISSUES.includes(i))) { no('issue'); continue; }
      if (region && region.code !== 'world') {
        const t = G.regionTest(region, lat, lng, tolKm, true);
        if (!t.inside) { no('outside'); outside.push({ ...slim(o), km: Number.isFinite(t.km) ? Math.round(t.km * 10) / 10 : null }); continue; }
      }
      kept.push(slim(o));
    }
    return { kept, removed: records.length - kept.length, reasons, outside };
  }
  function slim(o) {
    return { lat: o.decimalLatitude, lng: o.decimalLongitude, year: o.year || null, basis: o.basisOfRecord, id: o.gbifID || o.key, dataset: o.datasetName || o.institutionCode || o.datasetKey || '',
      locality: o.locality || '', name: o.scientificName || '', country: o.countryCode || '' };
  }

  /** fetch records of species `key` in `region` (or the world), page by page up to `cap` */
  async function fetchRaw(key, region, { cap = 1500, tolKm = 2, fetchJSON = defaultFetch } = {}) {
    const G = geo();
    const q = [`taxonKey=${key}`, 'hasCoordinate=true', 'hasGeospatialIssue=false', 'occurrenceStatus=PRESENT'];
    // a whole country outside India (Natural Earth outline): ask GBIF by country, as a hull of France or Russia would cover half
    // the world (or cross 180 degrees); the points are still checked against the outline in verify()
    if (region && region.code !== 'world' && region.kind === 'country' && region.src === 'ne' && /^[A-Z]{2}$/.test(region.code)) q.push('country=' + region.code);
    else if (region && region.code !== 'world') q.push('geometry=' + encodeURIComponent(G.regionWKT(region, Math.max(10, tolKm + 8))));
    const rows = []; let total = null, offset = 0;
    while (offset < cap) {
      const j = await fetchJSON(`${API}/occurrence/search?${q.join('&')}&limit=300&offset=${offset}`);
      if (!j) { if (!rows.length) throw new Error('GBIF not reachable'); break; }
      total = j.count ?? total;
      rows.push(...(j.results || []));
      if (j.endOfRecords || !(j.results || []).length) break;
      offset += 300;
    }
    return { rows, total: total ?? rows.length };
  }

  /** the whole job, cached: { kept, removed, reasons, total, fetched, at, credit, summary } */
  const inflight = {};
  async function forSpecies(o) {
    if (!o.key) return null;
    const ck = `hw_gbif_${o.key}_${o.region?.code || 'world'}`;
    if (o.cache !== false && !o.force) { const c = lsGet(ck); if (c && Date.now() - c.at < TTL) return c; }
    if (!inflight[ck]) inflight[ck] = run(o, ck).finally(() => delete inflight[ck]);   // a page redrawn mid-fetch shares the request
    return inflight[ck];
  }
  async function run({ key, region, sci, family, cap, fetchJSON, cache = true }, ck) {
    const code = region?.code || 'world';
    const tolKm = code === 'world' ? 0 : isMarine(sci, family) ? 22.2 : 2;
    const { rows, total } = await fetchRaw(key, region, { cap: cap || (code === 'world' ? 900 : 1500), tolKm, fetchJSON });
    const v = verify(rows, { key, region, tolKm });
    const out = { key, region: code, at: Date.now(), total, fetched: rows.length, kept: v.kept, removed: v.removed, reasons: v.reasons, tolKm,
      outside: v.outside.slice(0, 50), credit: creditLine() };
    out.summary = summary(out);
    if (cache) lsSet(ck, out);
    return out;
  }
  function summary(r) {
    const why = Object.entries(r.reasons || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${REASONS[k] || k}`).join(', ');
    return `GBIF records checked: ${r.kept.length} kept, ${r.removed} removed${why ? ` (${why})` : ''}${r.total > r.fetched ? `; first ${r.fetched.toLocaleString('en-IN')} of ${r.total.toLocaleString('en-IN')} checked` : ''}`;
  }
  function creditLine(d = new Date()) {
    return `<a href="https://www.gbif.org" target="_blank" rel="noopener">GBIF.org</a> ${d.toISOString().slice(0, 10)}`;
  }
  async function defaultFetch(url) {
    try { const r = await fetch(url); return r.ok ? r.json() : null; } catch { return null; }
  }
  function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch { return null; } }
  function lsSet(k, v) {
    try { root.localStorage.setItem(k, JSON.stringify(v)); }
    catch {   // storage full: drop older GBIF caches and try once more
      try { Object.keys(root.localStorage).filter((x) => x.startsWith('hw_gbif_') && x !== k).forEach((x) => root.localStorage.removeItem(x)); root.localStorage.setItem(k, JSON.stringify(v)); } catch {}
    }
  }

  const HWGbif = { match, verify, fetchRaw, forSpecies, summary, isMarine, REASONS, BAD_ISSUES, BAD_BASIS, MAX_UNCERTAINTY_M, creditLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = HWGbif;
  else root.HWGbif = HWGbif;
})(typeof window !== 'undefined' ? window : globalThis);
