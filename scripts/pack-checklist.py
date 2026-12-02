"""Write data/packs/IN-AN-checklist.md and .csv from data/packs/IN-AN.json.

Families keep the order they first appear in the pack. Run: python3 scripts/pack-checklist.py
"""
import csv, json, collections, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
P = json.loads((ROOT / 'data/packs/IN-AN.json').read_text())
S = P['species']
STATUS = {'': 'Native', 'E': 'A&N endemic', 'A': 'Andaman endemic', 'N': 'Nicobar endemic',
          'I': 'Introduced', 'M': 'Marine', '?': 'Doubtful record'}
CLASS = lambda s: 'Amphibia' if s['order'] in ('Anura', 'Caudata', 'Gymnophiona') else 'Reptilia'
ORDERS = ['Anura', 'Testudines', 'Crocodylia', 'Squamata']
S = sorted(S, key=lambda s: (CLASS(s), ORDERS.index(s['order'])))  # stable: keeps pack order inside an order
fams = list(dict.fromkeys(s['family'] for s in S))
S = sorted(S, key=lambda s: (CLASS(s), ORDERS.index(s['order']), fams.index(s['family'])))
amph = sum(CLASS(s) == 'Amphibia' for s in S)
tags = collections.Counter(s['tag'] for s in S)
end = tags['E'] + tags['A'] + tags['N']

with open(ROOT / 'data/packs/IN-AN-checklist.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['No.', 'Class', 'Order', 'Family', 'Common name', 'Scientific name', 'Authority', 'Tag', 'Status', 'Range', 'IUCN', 'Notes', 'Source'])
    for i, s in enumerate(S, 1):
        w.writerow([i, CLASS(s), s['order'], s['family'], s['common'], s['sci'], s['authority'], s['tag'], STATUS[s['tag']], s['range'], s['iucn'], s['notes'], s['source']])

L = ['# Checklist of the Herpetofauna of the Andaman & Nicobar Islands', '',
     f"{len(S)} species: {amph} amphibians, {len(S) - amph} reptiles. Endemics: {end} ({tags['A']} Andaman, {tags['N']} Nicobar, {tags['E']} both). "
     f"Marine {tags['M']} · introduced {tags['I']} · doubtful {tags['?']}.", '',
     'Tags: **E** endemic to the Andaman & Nicobar Islands · **A** Andaman endemic · **N** Nicobar endemic · **I** introduced · **M** marine · **?** doubtful record.', '',
     'Names follow the Reptile Database and Amphibian Species of the World (checked December 2026). Sources and changes in `data/packs/README.md`. For review by a herpetologist before publication.', '']
cls = order = fam = None
n = 0
for s in S:
    if CLASS(s) != cls:
        cls = CLASS(s); L += [f'## {cls.upper()}', '']
    if s['order'] != order:
        order = s['order']; L += [f'### {order}', '']
    if s['family'] != fam:
        fam = s['family']
        L += ['', f"**{fam}** ({sum(x['family'] == fam for x in S)})", '', '| No. | Common name | Scientific name | Tag | Range |', '|---:|---|---|:-:|---|']
    n += 1
    L.append(f"| {n} | {s['common']} | *{s['sci']}* {s['authority']} | {s['tag']} | {s['range']} |")
if P.get('dropped'):
    L += ['', '## Removed from earlier lists', '', '| Species | Why |', '|---|---|'] + [f"| *{d['sci']}* | {d['why']} |" for d in P['dropped']]
L += ['', '## Species per family', '', '| Family | Species |', '|---|---:|'] + [f'| {f} | {sum(s["family"] == f for s in S)} |' for f in fams]
(ROOT / 'data/packs/IN-AN-checklist.md').write_text('\n'.join(L) + '\n')
print(len(S), 'species')
