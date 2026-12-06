#!/usr/bin/env python3
"""Build data/geo/<ISO2>.topo.json for every country (except India, which has its own OSM-based files).

Each file has two layers, read by assets/hwmap.js:
  states  first-level divisions (Natural Earth admin-1): code (ISO 3166-2, e.g. BD-C), name, kind="state"
  region  the country outline dissolved from them: code (ISO 3166-1 alpha-2), name, kind="country", src="ne"
A country with no admin-1 units in Natural Earth gets its admin-0 polygon as the only part.

Source: Natural Earth 1:10m Admin 0 countries and Admin 1 states/provinces (public domain),
        GeoJSON from the natural-earth-vector repository (v5.x).

Usage:
  python3 -I scripts/geo-countries.py <ne_10m_admin_0_countries.geojson> <ne_10m_admin_1_states_provinces.geojson> <mapshaper bin> <out dir>
Countries that cross the antimeridian (Russia, the USA, Fiji, New Zealand, Kiribati) get their western-hemisphere
longitudes shifted by +360 so the country is one continuous shape; hwmap.js wraps points to match.
"""
import json, math, os, re, subprocess, sys, tempfile

A0, A1, MAPSHAPER, OUT = sys.argv[1:5]
SKIP = {'IN'}   # data/geo/IN*.topo.json (OpenStreetMap / vardhan-maps)

a0 = json.load(open(A0))['features']
a1 = json.load(open(A1))['features']

def iso2(p):
    for k in ('ISO_A2_EH', 'ISO_A2'):
        v = p.get(k)
        if v and re.fullmatch(r'[A-Z]{2}', v): return v
    return None

countries = {}   # iso2 -> {name, a3s, a0 features}
for f in a0:
    p = f['properties']; c = iso2(p)
    if not c or c in SKIP: continue
    e = countries.setdefault(c, {'name': p.get('NAME') or p.get('NAME_EN') or c, 'a3': set(), 'a0': []})
    e['a3'].add(p.get('ADM0_A3')); e['a0'].append(f)
by_a3 = {}
for f in a1: by_a3.setdefault(f['properties'].get('adm0_a3'), []).append(f)

def coords_iter(g):
    t = g['type']; c = g['coordinates']
    polys = [c] if t == 'Polygon' else c if t == 'MultiPolygon' else []
    for poly in polys:
        for ring in poly:
            for pt in ring: yield pt

def bbox(feats):
    b = [math.inf, math.inf, -math.inf, -math.inf]
    for f in feats:
        if not f.get('geometry'): continue
        for x, y in coords_iter(f['geometry']):
            b[0] = min(b[0], x); b[1] = min(b[1], y); b[2] = max(b[2], x); b[3] = max(b[3], y)
    return b

def shift_geom(g):
    t = g['type']; c = g['coordinates']
    fix = lambda ring: [[x + 360 if x < 0 else x, y] for x, y in ring]
    if t == 'Polygon': g['coordinates'] = [fix(r) for r in c]
    elif t == 'MultiPolygon': g['coordinates'] = [[fix(r) for r in p] for p in c]

def run(*args):
    r = subprocess.run([MAPSHAPER, *args], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr)

os.makedirs(OUT, exist_ok=True)
report = []
with tempfile.TemporaryDirectory() as tmp:
    for c, e in sorted(countries.items()):
        units = [f for a3 in e['a3'] for f in by_a3.get(a3, [])]
        feats = []
        for f in units:
            p = f['properties']; code = p.get('iso_3166_2') or ''
            if not re.fullmatch(r'[A-Z]{2}-[A-Z0-9]{1,4}', code): code = ''
            feats.append({'type': 'Feature', 'geometry': f['geometry'], 'properties': {'code': code, 'name': p.get('name_en') or p.get('name') or '', 'kind': 'state'}})
        if not feats:
            feats = [{'type': 'Feature', 'geometry': f['geometry'], 'properties': {'code': c, 'name': e['name'], 'kind': 'state'}} for f in e['a0']]
        feats = [f for f in feats if f['geometry']]
        if not feats: continue
        b = bbox(feats)
        wrap = b[0] < -170 and b[2] > 170 and (b[2] - b[0]) > 300
        # detail follows the size of the main landmass (the largest polygon), not overseas territories
        best = 0
        for f in feats:
            g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
            for poly in polys:
                xs = [x + 360 if wrap and x < 0 else x for x, _ in poly[0]]; ys = [y for _, y in poly[0]]
                d = math.hypot((max(xs) - min(xs)) * 111.32 * math.cos(math.radians((max(ys) + min(ys)) / 2)), (max(ys) - min(ys)) * 111.32)
                best = max(best, d)
        diag = best
        interval = int(min(6000, max(100, diag * 0.5)))          # metres between vertices
        sliver = round(max(0.2, (diag / 450) ** 2), 2)          # km², tiny islets dropped
        src = os.path.join(tmp, c + '.geojson'); simp = os.path.join(tmp, c + '-s.geojson'); dst = os.path.join(OUT, c + '.topo.json')
        json.dump({'type': 'FeatureCollection', 'features': feats}, open(src, 'w'))
        run('-i', src, 'name=states', '-simplify', 'dp', f'interval={interval}', 'keep-shapes', '-filter-slivers', f'min-area={sliver}km2',
            '-o', 'format=geojson', simp)
        if wrap:
            g = json.load(open(simp))
            for f in g['features']:
                if f.get('geometry'): shift_geom(f['geometry'])
            json.dump(g, open(simp, 'w'))
        name = e['name'].replace("'", "\\'")
        run('-i', simp, 'name=states', '-dissolve', '+', 'name=region',
            '-each', f"code='{c}',name='{name}',kind='country',src='ne'", '-o', 'format=topojson', 'target=*', 'quantization=40000', dst)
        report.append((c, e['name'], len(feats), interval, os.path.getsize(dst)))
        print(f'{c} {e["name"]}: {len(feats)} units, interval {interval} m, {os.path.getsize(dst) // 1024} KB', flush=True)
total = sum(r[4] for r in report)
print(f'{len(report)} countries, {total / 1e6:.1f} MB in all, largest {max(report, key=lambda r: r[4])}')
