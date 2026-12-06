# Map outlines (data/geo)

HerpWatch draws its maps from these small TopoJSON files with `assets/hwmap.js`. There are no map tiles.

| File | Objects | Size |
|---|---|---|
| `IN-AN.topo.json` | `islands` (113 islands; 15 carry HerpWatch island codes such as `IN-AN-I-SAI`, and 9 more have names only), `districts` (`IN-AN-NM`, `IN-AN-SA`, `IN-AN-NI`), `region` (the UT outline) | 37 KB |
| `IN-XX.topo.json` (the other 35 states/UTs) | `districts` (name), `region` (state code, name) | 1–135 KB |
| `IN.topo.json` | `states` (code, name), `region` (India outline) | 100 KB |
| `world.topo.json` | `land` (no political boundaries) | 97 KB |

The app precaches `IN-AN`, `IN` and `world` (see `sw.js`). It fetches the other state files when they are first needed, and the service worker then keeps them.
State codes follow the app's region table (`data/seed.js`). Odisha is `IN-OR`.

## Sources and licences

**India, its states/UTs, districts and the Andaman & Nicobar islands** come from the npm package
[`vardhan-maps`](https://www.npmjs.com/package/vardhan-maps) 0.21.0 (Vardhan Systems), which builds its state and district polygons from
**OpenStreetMap** data. The package's code is under the MIT licence. **The boundary data is under the Open Database License (ODbL 1.0)**:
- Every map must credit **"© OpenStreetMap contributors"**. `hwmap.js` shows this credit in the corner of every map.
- These files are an adapted database. If they are published on their own, they must also be offered under ODbL. A rendered map is a Produced Work and needs only the credit.

*India's boundaries.* The package edits OSM's boundaries in the disputed sectors to follow the **Government of India depiction**: Jammu & Kashmir includes PoK, Ladakh includes Gilgit-Baltistan and Aksai Chin, and Arunachal Pradesh is shown as part of India. The authors call these edits a best-effort approximation, not Survey of India data. **This is not an official map of India.** We did not use datameet's Survey-of-India-based shapefiles because GitHub hosts were not reachable from the build machine.
If the project needs a certified depiction, replace these files with Survey of India / datameet outlines in the same TopoJSON layout. The app does not need any other change.

**World land**: [Natural Earth](https://www.naturalearthdata.com/) 1:50m land, which is public domain. It came through the npm package `world-atlas` 2.0.2 (ISC).
It is land only, with no country borders, so the World view never draws an international boundary. Polygons south of 58° S (Antarctica) are dropped.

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
mapshaper -i node_modules/world-atlas/land-50m.json name=land -explode -filter "this.bounds[3] > -58" \
  -simplify dp interval=15000 keep-shapes -filter-slivers min-area=150km2 -o format=topojson target=* quantization=30000 world.topo.json
```

The A&N coastline is OSM's, already simplified by the package to about 1–2 km between vertices. It shows the islands clearly at island scale but not at street scale.
`assets/gbif.js` allows for this by accepting points within 2 km of the coast, or within 22 km for marine species.
