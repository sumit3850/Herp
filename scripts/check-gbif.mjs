#!/usr/bin/env node
// Check every species of a pack against GBIF, with the same rules the app uses (assets/gbif.js):
// match the name, then count verified occurrence records inside the pack's outline (data/geo/<pack>.topo.json).
// Writes data/packs/<PACK>-gbif-check.md and .csv.
//   node scripts/check-gbif.mjs            → IN-AN
//   node scripts/check-gbif.mjs IN-KL      → another pack (its data/packs/<code>.json and data/geo outline)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const HWMap = require(path.join(ROOT, 'assets/hwmap.js'));
const HWGbif = require(path.join(ROOT, 'assets/gbif.js'));

const code = process.argv[2] || 'IN-AN';
const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/packs', `${code}.json`), 'utf8'));
const geoFile = path.join(ROOT, 'data/geo', `${HWMap.geo.regionFile(code)}.topo.json`);
const whole = HWMap.geo.makeRegion(HWMap.geo.regionFile(code), JSON.parse(fs.readFileSync(geoFile, 'utf8')));
const region = HWMap.geo.subRegion(whole, code) || whole;   // a district/island/province pack: only its own outline, as in the app
const FEW = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchJSON(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'HerpWatch-check-gbif/1.0' } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    await sleep(800 * (i + 1));
  }
  throw new Error('GBIF not reachable: ' + url);
}

const rows = [];
let n = 0;
for (const s of pack.species) {
  n++;
  process.stdout.write(`\r${n}/${pack.species.length} ${s.sci.padEnd(40)}`);
  const m = await HWGbif.match(s.sci, fetchJSON);
  const row = { common: s.common, sci: s.sci, family: s.family, range: s.range || '', tag: s.tag || '', gbifKey: m.key || '', gbifName: m.accepted || '', matchType: m.matchType, status: m.status || '', note: m.note || '',
    total: 0, fetched: 0, kept: 0, removed: 0, reasons: {}, outside: [], tolKm: 0, years: '' };
  if (m.key) {
    const r = await HWGbif.forSpecies({ key: m.key, region, sci: s.sci, family: s.family, fetchJSON, cache: false, cap: 3000 });
    Object.assign(row, { total: r.total, fetched: r.fetched, kept: r.kept.length, removed: r.removed, reasons: r.reasons, outside: r.outside, tolKm: r.tolKm });
    const ys = r.kept.map((k) => k.year).filter(Boolean).sort();
    row.years = ys.length ? `${ys[0]}–${ys[ys.length - 1]}` : '';
    row.basis = Object.entries(r.kept.reduce((a, k) => ((a[k.basis] = (a[k.basis] || 0) + 1), a), {})).map(([b, c]) => `${b.toLowerCase().replace(/_/g, ' ')} ${c}`).join(', ');
  }
  rows.push(row);
  await sleep(120);
}
process.stdout.write('\n');

// ── report ──
const why = (r) => Object.entries(r.reasons).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${HWGbif.REASONS[k] || k}`).join('; ');
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const date = new Date().toISOString().slice(0, 10);
const noKey = rows.filter((r) => !r.gbifKey);
const nameIssues = rows.filter((r) => r.gbifKey && r.note);
const zero = rows.filter((r) => r.gbifKey && r.kept === 0);
const few = rows.filter((r) => r.gbifKey && r.kept > 0 && r.kept <= FEW);
const outs = rows.filter((r) => r.reasons.outside);
const totalKept = rows.reduce((s, r) => s + r.kept, 0), totalRemoved = rows.reduce((s, r) => s + r.removed, 0);

let md = `# GBIF check: ${pack.name} (${code})

Generated ${date} by \`scripts/check-gbif.mjs\` from the pack in \`data/packs/${code}.json\` and the outline in \`data/geo/${path.basename(geoFile)}\`.
Each name was matched on GBIF (\`species/match\`, strict), then its occurrence records inside a hull around the pack were fetched and checked with the
same rules the app uses on species maps (\`assets/gbif.js\`): same species key, on the islands/land of the region (point-in-polygon, with ${rows.find((r) => r.tolKm === 2) ? '2 km' : 'a small'} tolerance
for the coarse coastline; 22 km for marine species), not a fossil or living (captive) specimen, coordinate uncertainty ≤ 10 km, and no coordinate issues.

**${pack.species.length} species · ${totalKept.toLocaleString('en-IN')} GBIF records kept · ${totalRemoved.toLocaleString('en-IN')} removed.**
Occurrence data: GBIF.org (${date}). A record count is not a measure of how common a species is; it reflects who has published data.

## Names with no GBIF match (${noKey.length})
${noKey.length ? '| Species | Common name | Note |\n|---|---|---|\n' + noKey.map((r) => `| *${esc(r.sci)}* | ${esc(r.common)} | ${esc(r.note)} |`).join('\n') : 'None.'}

## Name mismatches and synonyms (${nameIssues.length})
${nameIssues.length ? '| Pack name | GBIF name used | Key | Note |\n|---|---|---|---|\n' + nameIssues.map((r) => `| *${esc(r.sci)}* | *${esc(r.gbifName)}* | [${r.gbifKey}](https://www.gbif.org/species/${r.gbifKey}) | ${esc(r.note)} |`).join('\n') : 'None.'}

## No verified GBIF record in the region (${zero.length})
${zero.length ? '| Species | Range (pack) | GBIF records in the hull | Removed because |\n|---|---|---|---|\n' + zero.map((r) => `| *${esc(r.sci)}* (${esc(r.common)}) | ${esc(r.range)} | ${r.fetched} | ${esc(why(r)) || '—'} |`).join('\n') : 'None.'}

## Only ${FEW} or fewer verified records (${few.length})
${few.length ? '| Species | Range (pack) | Kept | Years | Removed because |\n|---|---|---|---|---|\n' + few.map((r) => `| *${esc(r.sci)}* (${esc(r.common)}) | ${esc(r.range)} | ${r.kept} | ${r.years} | ${esc(why(r)) || '—'} |`).join('\n') : 'None.'}

## Records that fall outside the islands (${outs.reduce((s, r) => s + r.reasons.outside, 0)} records, ${outs.length} species)
GBIF returned these inside the search hull, but they are not on (or near enough to) the region's land. Typically: points at sea from rounded or
mis-typed coordinates, or records placed on the wrong island chain.
${outs.length ? '| Species | Outside | Examples (lat, lng · km from coast · year · dataset) |\n|---|---|---|\n' + outs.map((r) => `| *${esc(r.sci)}* | ${r.reasons.outside} | ${r.outside.slice(0, 3).map((o) => `[${o.lat}, ${o.lng}](https://www.gbif.org/occurrence/${o.id}) · ${o.km ?? '?'} km · ${o.year || '?'} · ${esc(String(o.dataset).slice(0, 40))}`).join('<br>')} |`).join('\n') : 'None.'}

## All species
| Species | Range (pack) | GBIF key | Kept | Removed | Years | Basis of kept records |
|---|---|---|---|---|---|---|
${rows.map((r) => `| *${esc(r.sci)}* | ${esc(r.range)} | ${r.gbifKey || '—'} | ${r.kept} | ${r.removed} | ${r.years} | ${esc(r.basis || '')} |`).join('\n')}
`;
fs.writeFileSync(path.join(ROOT, 'data/packs', `${code}-gbif-check.md`), md);

const cols = ['sci', 'common', 'family', 'range', 'tag', 'gbifKey', 'gbifName', 'matchType', 'status', 'note', 'total_in_hull', 'kept', 'removed', 'outside', 'taxon', 'basis_removed', 'uncertain', 'issue', 'years', 'kept_basis'];
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = [cols.join(',')].concat(rows.map((r) => [r.sci, r.common, r.family, r.range, r.tag, r.gbifKey, r.gbifName, r.matchType, r.status, r.note, r.fetched, r.kept, r.removed,
  r.reasons.outside || 0, r.reasons.taxon || 0, r.reasons.basis || 0, r.reasons.uncertain || 0, r.reasons.issue || 0, r.years, r.basis || ''].map(q).join(','))).join('\n') + '\n';
fs.writeFileSync(path.join(ROOT, 'data/packs', `${code}-gbif-check.csv`), csv);
console.log(`kept ${totalKept}, removed ${totalRemoved}; no match ${noKey.length}, name notes ${nameIssues.length}, zero ${zero.length}, few ${few.length}, with outside records ${outs.length}`);
