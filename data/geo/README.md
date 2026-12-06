# Map outlines (data/geo)

HerpWatch draws its maps from these small TopoJSON files with `assets/hwmap.js`. There are no map tiles.

| File | Objects | Size |
|---|---|---|
| `IN-AN.topo.json` | `islands` (113 islands; 15 carry HerpWatch island codes such as `IN-AN-I-SAI`, and 9 more have names only), `districts` (`IN-AN-NM`, `IN-AN-SA`, `IN-AN-NI`), `region` (the UT outline) | 37 KB |
| `IN-XX.topo.json` (the other 35 states/UTs) | `districts` (name), `region` (state code, name) | 1–135 KB |
| `IN.topo.json` | `states` (code, name), `region` (India outline) | 100 KB |
| `world.topo.json` | `land` (no political boundaries) | 656 KB (≈190 KB gzipped) |
| `<ISO2>.topo.json` (238 countries and territories, all but India) | `states` (first-level divisions: ISO 3166-2 `code` such as `BD-C`, name), `region` (the country: ISO 3166-1 code, name, `src: "ne"`) | 2–175 KB, 5 MB in all |

The app precaches `IN-AN`, `IN` and `world` (see `sw.js`). It fetches every other file (states, countries) the first time a pack's map needs it, and the service worker keeps it in the `hw-geo-v2` cache (bump the name in `sw.js` when the outlines change).
State codes follow the app's region table (`data/seed.js`). Odisha is `IN-OR`.

**Which file a pack draws** (`HWMap.geo.regionFile`, used by every map and by `assets/gbif.js`):
`IN` → `IN`; `IN-XX` and anything under it (`IN-AN-SA`, `IN-AN-I-SAI`, `IN-AN-D-…`) → `IN-XX`; another country or anything under it (`BD`, `BD-C`) → `<ISO2>`;
any other code → `world`. A unit is shown by zooming its file to it (`subRegion`). When the file is missing, or the unit is not in it, the map draws a
dashed circle around the pack's centre (its `lat`/`lng` in the regions table) with a note; it never falls back to another pack's area.
Countries that cross 180° (Russia, the USA, Fiji, Kiribati, New Zealand's outer islands) store their western longitudes plus 360 so each stays one shape; `hwmap.js` wraps points to match.

## Sources and licences

**India, its states/UTs, districts and the Andaman & Nicobar islands** come from the npm package
[`vardhan-maps`](https://www.npmjs.com/package/vardhan-maps) 0.21.0 (Vardhan Systems), which builds its state and district polygons from
**OpenStreetMap** data. The package's code is under the MIT licence. **The boundary data is under the Open Database License (ODbL 1.0)**:
- Every map must credit **"© OpenStreetMap contributors"**. `hwmap.js` shows this credit in the corner of every map.
- These files are an adapted database. If they are published on their own, they must also be offered under ODbL. A rendered map is a Produced Work and needs only the credit.

*India's boundaries.* The package edits OSM's boundaries in the disputed sectors to follow the **Government of India depiction**: Jammu & Kashmir includes PoK, Ladakh includes Gilgit-Baltistan and Aksai Chin, and Arunachal Pradesh is shown as part of India. The authors call these edits a best-effort approximation, not Survey of India data. **This is not an official map of India.** We did not use datameet's Survey-of-India-based shapefiles because GitHub hosts were not reachable from the build machine.
If the project needs a certified depiction, replace these files with Survey of India / datameet outlines in the same TopoJSON layout. The app does not need any other change.

**World land**: [Natural Earth](https://www.naturalearthdata.com/) 1:10m land, which is public domain. It came through the npm package `world-atlas` 2.0.2 (ISC).
It is land only, with no country borders, so the World view never draws an international boundary. Polygons south of 58° S (Antarctica) are dropped.

**Other countries and their first-level divisions**: [Natural Earth](https://www.naturalearthdata.com/) 1:10m *Admin 0 – Countries* and
*Admin 1 – States, Provinces* (version 5.x, public domain), read as GeoJSON from the `natural-earth-vector` repository. Maps drawn from these files
credit "Boundaries: Natural Earth" (no OSM credit, since no OSM data is drawn). Natural Earth shows *de facto* boundaries; its divisions can be out of
date (for example Bangladesh's Mymensingh Division, created in 2015, is still part of Dhaka). Replace a country's file with a better one in the same
layout (`states` + `region`) when a pack needs it; nothing else changes.
Built with `python3 -I scripts/geo-countries.py ne_10m_admin_0_countries.geojson ne_10m_admin_1_states_provinces.geojson <mapshaper> data/geo`
(mapshaper 0.6: Douglas–Peucker at about half a metre per km of the main landmass, 100 m–6 km; slivers dropped; quantization 40 000).

## How the files were made

The geometry was read as data from the `vardhan-maps` package: its `states.high` file and the `districts/high/<state>` files. None of the package's code was run.
The files were then simplified with [mapshaper](https://www.npmjs.com/package/mapshaper) 0.6:

```sh
# A&N: one feature per island, tagged with HerpWatch codes (scripts/geo-an-islands.py), then the districts and the UT outline dissolved from them
python3 scripts/geo-an-islands.py an-districts-high.geojson an-islands.geojson
mapshaper -i an-islands.geojson name=islands -each 'kind="island"' -dissolve district copy-fields=dname + name=districts \
  -each 'code=district,name=dname,kind="district",delete district,delete dname' -target islands -each 'delete dname,delete area' \
  -dissolve + name=region -each 'code="IN-AN",name="Andaman & Nicobar Islands",kind="state"' \
  -o format=topojson target=* quantization=200000 IN-AN.topo.json
# other states: districts at about 600 m tolerance, plus the dissolved state outline
mapshaper -i districts-high-<state>.geojson name=districts -simplify dp interval=600 keep-shapes -filter-slivers min-area=0.05km2 \
  -each "kind='district',delete state" -filter-fields name,kind -dissolve + name=region -each "code='IN-XX',name='…',kind='state'" \
  -o format=topojson target=* quantization=30000 IN-XX.topo.json
# India: states at about 2.5 km tolerance
mapshaper -i states-high.geojson name=states -simplify dp interval=2500 keep-shapes -filter-slivers min-area=1km2 \
  -each "kind='state'" -dissolve + name=region -each "code='IN',name='India',kind='country'" -o format=topojson target=* quantization=50000 IN.topo.json
# World
# 3 km simplification keeps real coastlines when the World view is zoomed to a species range (15 km gave triangles)
mapshaper -i node_modules/world-atlas/land-10m.json name=land -explode -filter "this.bounds[3] > -58" \
  -simplify dp interval=3000 keep-shapes -filter-slivers min-area=3km2 -o format=topojson target=* quantization=100000 world.topo.json
```

The A&N coastline is OSM's, already simplified by the package to about 1–2 km between vertices. It shows the islands clearly at island scale but not at street scale.
`assets/gbif.js` allows for this by accepting points within 2 km of the coast, or within 22 km for marine species.
