# HerpWatch: notes for future work

## What the app is
An eBird-style recorder for the **herpetofauna of the Andaman & Nicobar Islands** (the default pack), with no extra structures:
**Home** (the landing page: avatar → Me, notifications bell, species search; checklist in progress; friends on an active trip; friends' latest observations with Lifer badges; "Log your first herp" when empty) · **Explore** (the pack's checklist by category, Merlin-style species pages, map) · a raised round **+** in the middle (start a checklist in one tap, log a single observation, log a snake rescue) · **Life List** (lifers, bookmarks, import) · **Trips** (checklists not submitted / submitted, single observations, rescues, exports). **Me** (stats, packs, friends, settings) opens from the Home avatar; **Top 100** (leaderboard) from Home and Me.

The structure follows the Agama app the owner liked, in HerpWatch's own design, but the recording checklist stays eBird-style.
- **Explore**: a simple checklist of the chosen pack, nothing else (no hero, counts, "likely now", refine sheet or month bars). On top: a pack line (Change) and a map toggle, then a row of **category icons** (All, Snakes, Lizards, Geckos, Skinks, Crocodiles, Turtles, Frogs, Toads; only those present in the pack, with counts), then search and a family filter. Rows: photo · common name (endemics rufous) · "Venomous" in red · *scientific name*, grouped by family. Tap a species = its page. Icons are HerpWatch's own filled animal silhouettes (`CAT_ICON` in app.js), not generic UI icons. The header shows the logo only, no "HerpWatch" wordmark.
- **Single observations** (log a species) keep the form short: species, count, photos, then one line each for **When** and **Where** (tap Change to edit), notes, More details. They can have a rough date: day, month, year or not known (`date_precision`), plus island/district, "use current location" and an optional place name. A past date never takes today's GPS unless the user taps Use current location. Year-only and undated records stay off the public map.
- **Life List**: sort newest / oldest / A–Z / family, filter by region and lifer year, list or grid; **Bookmarks** (a wish list, from the species page); **Import your list** (pasted names or a CSV, optional dates; imported records are private).

**Packs** (like eBird packs): a pack is a region's checklist (any country, state, district, island or area) published from the dashboard/server. The app lists the packs on the server, downloads them for offline use, and records checklists against the chosen pack. Default pack: Andaman & Nicobar Islands (`IN-AN`).

## Design preferences (from the owner)
- **Original, not a copy** of Agama, eBird, Merlin or any other app. Light and professional, **not all green**: colour is used sparingly (actions, the selected state, endemics). The owner chose **palette A, slate & ocean blue**, and **logo 3, the Scale** (a hexagonal reptile scale with a keel, one half ocean blue, on a slate tile: `assets/icon.svg`; PNGs rendered from it).
- **No sidebars.** Navigation is a horizontal top bar on desktop and a bottom bar on phones, with the round + in the middle (a blue Record pill on desktop).
- Keep the app simple and uncluttered: no repeated sections or duplicate stats.
- **Professional, not boxy** (owner disliked the bordered, boxy look and the condensed number font): cards have no borders, only a soft shadow and 14px corners; lists use inset hairlines; family names are quiet uppercase labels, not grey bands; chips scroll sideways instead of wrapping; Explore opens with a plain pack line, no gradient header.
- **Uniform type**: one standard family, **Inter** (self-hosted in `assets/fonts/`, so it works offline), weights 400/500/600/700, six sizes only: 11 · 12 · 14 · 16 · 20 · 26 px (body and buttons 14, inputs 16 so iOS doesn't zoom). Numbers use the same font with tabular figures, never a condensed face.
- Colours (tokens in the v12 layer of `app.html`, palette A): background #f6f7f9, white surfaces, ink (slate) #1b2430, muted #56616e, hairlines #edf0f3, accent ocean blue #2b5d8c (buttons, + , seen counts), rufous #a24b1f for endemics, amber #b26a00 for heard. Selected category chips are solid slate, not colour. Dark mode (light blue accent with dark text) and red night mode have their own token sets.
- Recording checklist is the simplest possible (not a copy of eBird): each row is **common name** (endemics in rufous) · *scientific name* · tag, and one count bubble. **Tap the number = +1; tap the species name = a dialog** (− / + / type, present-not-counted, heard only, photos & notes, remove). Stop, pause, notes, map and night mode sit in a sticky bar at the **top** of the checklist (never only at the bottom), with category silhouettes (All, Snakes, Lizards, Geckos, Skinks, Crocodiles, Turtles, Frogs, Toads) and search under it. A **Seen / Road-killed** switch: in Road-killed, each tap on the number is one dead animal saved as its own record (`mortality='roadkill'`, own GPS point); the checklist track gives the km surveyed for kills-per-km reports. Checklist type is small (14px names, 12px scientific names). Explore lists show photo thumbnails.
- Species pages are Merlin-style: photo gallery (own photos, then iNaturalist with credits), quick facts, months seen, range map, references. **Descriptions are written by reviewers and shown only after the Admin approves them** (several reviewers can contribute, each credited). **Nothing from Wikipedia.**
- **Maps are HerpWatch's own SVG vector maps** (`assets/hwmap.js`, outlines in `data/geo/`, OpenStreetMap-derived ODbL data, so every map shows the OSM credit). No Leaflet or tile maps in the app. The pack's state/islands are drawn with district/island lines; the World view shows land only (no international borders).
- **GBIF on species maps is checked** (`assets/gbif.js`, same rules in `scripts/check-gbif.mjs`): exact species key only, inside the pack's outline, no fossil/captive records, location uncertainty ≤ 10 km. Points on islands of districts where the pack does not list the species are shown hollow grey as "outside the checklist range" (often old names). The legend says how many were kept and removed. Re-run `node scripts/check-gbif.mjs IN-AN` after checklist changes; the report is in `data/packs/IN-AN-gbif-check.md`.
- **Dashboard** (`dashboard-app/` → `dashboard/`, at `/Herp/dashboard/`): Overview, Users (search, filters, counts, suspend/reinstate with reason, reviewer role, admin notes, all audited), Road-kill (Report: survey km, kills per 100 km by group/species/month/road, ~1 km hotspots, CSV; Surveys). Admin data only through SECURITY DEFINER RPCs that check the caller (schema v11).
- It is a monitoring app: **no snakebite, hospital, anti-venom or rescue-helpline content.** A snake **rescue log** (for rescuers to record rescues and releases) is fine.
- Red night mode in the recording screen (keeps night vision).
- Recording must be quick: **Start is one tap**; protocol, observers, duration, distance, complete-list and comments are asked at the end (submission page).
- Forms show only the essentials (species, count, photos, notes); everything else goes under "More details".
- Taps must respond instantly: never wait for GPS before reacting; refine the position in the background.

## Data quality and publishing (schema v12)
- **Darwin Core** export on the dashboard (occurrence or sampling-event dataset, zip with meta.xml and an eml.xml template to fill in). Each user picks a data licence in Me (CC0 / CC BY / CC BY-NC, default CC BY); the dataset takes the most restrictive one.
- **Review flags** (not on the checklist, month never recorded, very high count, rare species without a photo, far from the region, impossible date) and a **two-reviewer rule** for sensitive and IUCN CR/EN/VU species; one reviewer can't verify twice.
- **Taxonomy**: `species_synonyms` (`data/synonyms.json`), Admin merge/split on the dashboard; each record keeps its original scientific name.
- **Sensitive species** are automatic (IUCN CR/EN/VU or trade risk, Admin can override): public points generalised to ≥0.1°, place names hidden, optional embargo days.
- **Backups**: `.github/workflows/backup.yml` makes an encrypted dump; needs the `SUPABASE_DB_URL` and `BACKUP_PASSPHRASE` secrets. Restore steps in README.

- Unsent data (outbox, the checklist in progress) is stored in IndexedDB first with a localStorage mirror (`U.durSet`/`durGet`/`durPeek` in common.js); the newer copy wins. A `hw-storage-full` event shows a warning.
- Me → **Save unsent data to a file** writes a JSON file (records and photos); **Restore from a file** reads it back. Use it before clearing a phone.
- Photos keep their EXIF date and GPS (`U.readExif`); a new single observation takes them while When is still today.
- `sw.js`: core files must cache or the old version stays active; the shell opens from cache after 3.5 s on a weak signal. Bump `CACHE` on every release.

## Privacy rules
- Every record belongs to the account that made it (`user_id` can't change; RLS: users see only their own rows).
- Unsent records on a shared phone are tagged with their owner and only upload for that account.
- Public pages show usernames only, never full names, e-mails or phone numbers.
- Friends: anyone can follow a recorder by username. Followers see only that person's **public** records, with the island/district and date (never the point or the place name). An active trip is shown only between people who follow each other, again with the island/district only.
