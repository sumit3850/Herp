"""Explode the A&N district multipolygons into one feature per island and tag islands with HerpWatch codes."""
import json, math, sys
src, out = sys.argv[1], sys.argv[2]
DIST = {'North and Middle Andaman': ('IN-AN-NM', 'North & Middle Andaman'), 'South Andaman': ('IN-AN-SA', 'South Andaman'), 'Nicobar': ('IN-AN-NI', 'Nicobar')}
# HerpWatch island codes (data/seed.js) with a point inside each island
CODED = [('IN-AN-I-SAI', 'South Andaman Island', 92.70, 11.65), ('IN-AN-I-RUT', 'Rutland Island', 92.65, 11.42),
         ('IN-AN-I-SWD', 'Swaraj Dweep (Havelock)', 92.98, 11.98), ('IN-AN-I-SHD', 'Shaheed Dweep (Neil)', 93.03, 11.83),
         ('IN-AN-I-LAI', 'Little Andaman', 92.53, 10.65), ('IN-AN-I-BAR', 'Baratang Island', 92.78, 12.12),
         ('IN-AN-I-MAI', 'Middle Andaman', 92.85, 12.55), ('IN-AN-I-NAI', 'North Andaman', 92.93, 13.20),
         ('IN-AN-I-NAR', 'Narcondam Island', 94.27, 13.45), ('IN-AN-I-CAR', 'Car Nicobar', 92.79, 9.17),
         ('IN-AN-I-KAM', 'Kamorta', 93.52, 8.08), ('IN-AN-I-KAT', 'Katchal', 93.40, 7.95), ('IN-AN-I-TER', 'Teressa', 93.13, 8.28),
         ('IN-AN-I-LNI', 'Little Nicobar', 93.68, 7.33), ('IN-AN-I-GNI', 'Great Nicobar', 93.85, 7.00)]
# well-known islands without a HerpWatch code (name only)
NAMED = [('Interview Island', 92.69, 12.89), ('North Sentinel Island', 92.24, 11.55), ('Barren Island', 93.86, 12.28),
         ('Tillangchong', 93.62, 8.50), ('Nancowry', 93.54, 8.00), ('Bompoka', 93.24, 8.24), ('Chowra', 93.05, 8.45),
         ('Batti Malv', 92.86, 8.83), ('Long Island', 92.93, 12.39)]

def inside(x, y, ring):
    c = False
    for i in range(len(ring) - 1):
        (x1, y1), (x2, y2) = ring[i], ring[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
def area(r):
    a = sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))
    return abs(a) / 2 * 111.32 ** 2 * math.cos(math.radians(r[0][1]))
def centroid(r):
    return sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)

d = json.load(open(src))
feats = []
for f in d['features']:
    dc, dn = DIST[f['properties']['name']]
    g = f['geometry']
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for p in polys:
        a = area(p[0])
        if a < 0.03: continue        # rocks below ~3 ha
        feats.append({'type': 'Feature', 'properties': {'district': dc, 'dname': dn, 'area': round(a, 2)}, 'geometry': {'type': 'Polygon', 'coordinates': p}})

def tag(lst, coded):
    for item in lst:
        code, name, x, y = (item if coded else (None,) + item)
        hit = [f for f in feats if inside(x, y, f['geometry']['coordinates'][0])]
        if not hit:   # point just off a coarse coast: nearest island centroid within 12 km
            near = min(feats, key=lambda f: math.dist(centroid(f['geometry']['coordinates'][0]), (x, y)))
            if math.dist(centroid(near['geometry']['coordinates'][0]), (x, y)) * 111 < 12: hit = [near]
        if not hit: print('NOT FOUND', name); continue
        h = max(hit, key=lambda f: f['properties']['area'])
        if 'name' in h['properties']: print('DUP', name, h['properties']['name']); continue
        if code: h['properties']['code'] = code
        h['properties']['name'] = name
        print('%-26s %8.1f km2 %s' % (name, h['properties']['area'], h['properties']['district']))
tag(CODED, True); tag(NAMED, False)
print(len(feats), 'islands')
json.dump({'type': 'FeatureCollection', 'features': feats}, open(out, 'w'))
