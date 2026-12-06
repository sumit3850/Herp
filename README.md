# HerpWatch

A field recording and species documentation platform for the **reptiles and amphibians** of India: herping sessions with GPS tracks, observations with photos, regional checklists down to districts and islands, expert review and a public map.

| Surface | File | Who |
|---|---|---|
| **Field app** (installable, works offline) | `app.html` + `app.js` | Everyone with an account |
| **Website + live data report** | `index.html` | Public |
| **Dashboard** (React + TypeScript + Tailwind + shadcn/ui) | `dashboard/` → served at `/dashboard/` | Reviewers and the Admin |

## Roles

| Role | Can |
|---|---|
| **User** (observer) | Record sessions and observations, edit or delete their own unverified records, reply to reviewers, see checklists, maps, life list and stats, export their data. |
| **Reviewer** | Everything a user can, plus: verify, reject, ask for more information, mark “needs identification”, suggest or change an identification, mark duplicates, comment; add species to regional checklists; update distribution, endemism, conservation status, reference photos and references; propose new species, taxonomy corrections and regional checklists. |
| **Admin** (platform owner) | Everything, plus: user management (assign/revoke Reviewer, suspend), species and taxonomy, regions, approving reviewer proposals, deleting records, platform settings, full export and audit log. |

**There is exactly one Admin: the platform owner.** The database enforces this (`platform_owner` table, `is_admin()`, the `guard_profile` trigger): no user or reviewer can become Admin, request it, or grant it, through the app or the API. Ownership can only be set or transferred in the Supabase SQL Editor with `select public.set_platform_owner('email');`. When an older database is upgraded, the earliest existing admin becomes the owner automatically and any other admins become reviewers.

## Field app

An eBird-style recorder for the **herpetofauna of the Andaman & Nicobar Islands**, with a clean, card-based look (Inter type, soft cards, family headings, endemics in rust-red). Five sections, with a top bar on desktop and a bottom bar on phones (no sidebar): **Home · Explore · + · Life List · Trips**. Home is the landing page; **Me** opens from the avatar on Home.

- **Home.** Your avatar (→ Me), notifications (friends' lifers, reviews of your records) and species search; the checklist in progress; friends on an active trip; **friends' latest observations** (with a *Lifer* badge on a friend's first record of a species); “Log your first herp” when you have no records yet; links to Top 100 and Friends.
- **+ (Record).** Pack, date and start time (− / +), then **Start checklist**, or *Log a single observation* or *Log a snake rescue*. The checklist is the pack's species list grouped by family: **common name** · *scientific name* · tag and one count bubble. **Tap a species to add one; tap its number to change it** (type a number, present-not-counted, heard only, photos & notes, remove). A **red night mode** keeps your night vision. Search, filters, a live timer, distance, GPS accuracy and place; species not on the list can be added. **Stop** asks “Are you done herping?”, then the submission page asks for the protocol, observers, minutes, distance, complete list yes/no, weather and comments.
- **Single observations** keep an exact day, a month, a year or no date at all (“When did you see it?” with *Today* and *Don't remember*), the island or district, *Use current location*, and an optional place name.
- **Explore.** What is likely **around now**: choose where (a pack, your location, or any island, district or state), when (around now, a month, all year), taxon (snakes, lizards, turtles, crocs, frogs), family and genus, sort (most likely, family, A–Z), *only native species* and *hide species on my life list*. Each row has a photo, the endemic pin, a red “!” for venomous species and **Jan–Dec bars** of records by month (HerpWatch records plus iNaturalist counts for the area). A map of public records sits next to the list. **Species pages are Merlin-style**: photo gallery, Group › Family › Genus, *Log an observation* and a bookmark, *My observations*, reviewer-written descriptions (shown after Admin approval), quick facts, the months it is seen, *Where it occurs* (Andaman & Nicobar or the world), calls, videos and references. Photos come from the team's uploads first, then iNaturalist; world ranges from GBIF occurrence records. All are credited and cached for offline use. Nothing comes from Wikipedia.
- **Life List.** Your lifers, sorted newest, oldest, A–Z or by family, filtered by region and lifer year, as a list or grid; **Bookmarks** (species you hope to find); **Import your list** from pasted names or a CSV (imported records are private).
- **Trips.** Checklists *not submitted* (on this phone) and *submitted*, single observations and snake rescues; export to CSV, Excel, PDF or iNaturalist CSV.
- **Top 100.** Recorders ranked by distinct species (all time, this year, this month; by pack and group), like iNaturalist and eBird’s Top 100.
- **Me.** Species and checklists in the current pack, *your species by year* and *for this month*, Life list, Friends, Top 100, and settings: **Packs**, species name display, distance units, default privacy, appearance, account.
- **Friends.** Follow recorders by username. You see their public records only, with the island or district and the date (never the exact point); people who follow each other also see when the other is on a trip.

### Packs

A **pack** is the checklist of a country, state, district, island or any area. Add one from the dashboard (Regions → add the area; Checklists → add species with status and tag) and it appears in the app under **Me → Packs**, where it can be downloaded for offline use. The default pack is the **Andaman & Nicobar Islands** herpetofauna: 119 species from the literature (see `data/packs/README.md` for sources and known gaps), with sub-packs for the Andaman and Nicobar districts. Tags: E endemic to A&N · A Andaman endemic · N Nicobar endemic · I introduced · M marine · ? doubtful.

### Verification

Statuses: **Pending review · Verified · Needs identification · More information required · Rejected.** Every reviewer action is stored in `observation_reviews` (append-only) and the observer sees it in the app. **The original identification is never overwritten**: `original_species_id` / `original_species_text` are set when the record is created and can’t be changed. If an observer edits the species, count, place, time, evidence or life stage of a reviewed record, it goes back to *Pending*. Verified records can’t be deleted by the observer.

**Two-reviewer agreement.** Records of sensitive species and of IUCN CR/EN/VU species (setting `two_reviewer_rule`: `{"enabled", "sensitive", "iucn": [...], "species": [...]}`) become *Verified* only when two different reviewers verify the same identification. The first verification keeps the record *Pending* and stores `first_verified_by`; the same reviewer cannot verify it twice, and a direct status change through the API is refused. Both steps are in `observation_reviews`.

**Review flags** (`review_flags(status, region)`, `sighting_flags(id)`): not on the checklist of the record’s region · outside the months recorded for the species there (with ≥ 10 records) · count much higher than usual · sensitive or threatened species without a photo · far from every island/district centre of the pack (setting `flag_far_km`, default 60) · date in the future or before 1900. Shown as badges in the dashboard review queue, with a *Flagged* filter.

### Privacy

- *Public*: on the public map. *Restricted*: counted in statistics, exact point hidden from the public. *Private*: only the observer and reviewers.
- **Sensitive species** are always blurred on public maps to 0.1° (~11 km; the Admin may choose coarser, never finer), whatever the observer chooses; their place names and notes are hidden too. A species is sensitive automatically when its IUCN category is CR, EN or VU or it is marked *trade risk*; the Admin can override either way (`species.sensitive_override`, dashboard → Taxonomy). With the setting `sensitive_embargo_days` > 0 their records stay off every public page (map points, Explore, friends’ feed, Darwin Core export) until that many days after the observation date.

### GPS accuracy

The app asks for high-accuracy GPS with no cached positions. A session starts with the best fix it can get within 8 s (aiming for ±20 m); each observation waits up to 4 s for ±10 m and keeps improving its position while the form is open (unless you set it by hand). The recording bar shows the live accuracy: green ≤ 10 m, amber ≤ 30 m, red above.

### Offline

Everything is written to the phone first (localStorage, IndexedDB and the Cache API, so one cleared store doesn’t lose data). Photos taken offline are kept in IndexedDB and uploaded at sync. Records get their ID on the phone and are sent with upserts, so re-sending never creates duplicates and timestamps stay as recorded. Connectivity is judged by real requests, not `navigator.onLine`. Signed-out users can record offline and upload after signing in.

## Database

`supabase/schema.sql` (one re-runnable file, also bundled into `supabase/setup.sql`):

| Area | Tables |
|---|---|
| Accounts & roles | `profiles`, `platform_owner`, `access_requests` |
| Taxonomy & species | `species_media` (photos, videos, calls, papers), `species` (common/scientific name, authority, family, genus, order, group, IUCN, venom, endemic, sensitive, references, photos), `packs` |
| Regions & checklists | `regions` (country, state, UT, district, island, region, protected area; with centre coordinates), `checklist` |
| Field data | `trips` (sessions), `track_points`, `sightings` (observations), `photos` |
| Review | `observation_reviews`, `reviewer_submissions` (proposals) |
| Taxonomy changes | `species_synonyms` (seeded from `data/synonyms.json`); `sightings.original_scientific_name` and `taxonomy_version` keep the name each record was entered as |
| Platform | `platform_settings`, `audit_log`, `feedback`, `pack_prices`, `entitlements`, `orders` |

Security is row-level security plus triggers; the apps hold only the public key. Every record belongs to the account that made it: users can read only their own sessions, observations, GPS points, photos and profile; `user_id` can never be changed after saving; reviewers can read and review everyone’s records but only the Admin can delete them. Records waiting on a shared phone are tagged with their owner and upload only for that account. Public pages and the leaderboard show usernames only. Public data comes through `public_stats`, `public_points`, `public_observations` and `public_leaderboard`, which apply the privacy rules.

**Schema v12 (data publishing).** `dwc_occurrences(pack, include_pending, from, to, limit, offset)` and `dwc_events(pack, from, to, limit, offset)` return Darwin Core rows for GBIF (reviewers and the Admin only): verified (optionally also pending) public and restricted records, never private ones, never undated ones; restricted records and sensitive species are generalised to 0.1° with a larger `coordinateUncertaintyInMeters` and `dataGeneralizations`; `recordedBy`/`rightsHolder` are usernames; `license` is each recorder’s choice (`profiles.data_license`: CC0, CC-BY (default) or CC-BY-NC). `admin_retaxon(from, to, 'merge'|'split', region, note)` moves records between species for taxonomy changes (original identification kept, a `taxon_change` entry in each record’s review history, audit log). `resolve_species_name(name)` matches scientific names, common names and synonyms.

## Install as an app

The website and the field app have **Install app** buttons (`install.js`). On Android and desktop Chrome/Edge they open the browser's install prompt; on iPhone/iPad they show the *Share → Add to Home Screen* steps. Once installed, HerpWatch opens full-screen from the home screen, works offline, and has shortcuts to *New checklist* and *Road-kill survey*. Icons are in `assets/` (`icon-192.png`, `icon-512.png`, maskable, Apple touch).

## Design system

The website, field app and dashboard share one look:
- **Type:** Geist and Geist Mono throughout.
- **Icons:** [Lucide](https://lucide.dev) line icons (ISC). The plain-HTML pages use `assets/icons.js`, generated by `scripts/build-icons.mjs`; the dashboard uses `lucide-react`.
- **Groups:** each group (snakes, lizards, frogs, turtles) is shown by a colour dot, not emoji.
- **Thumbnails:** species without a photo show a specimen-label monogram (e.g. *Nn* for *Naja naja*) on the group colour.
- **Hero:** `assets/hero-herp.svg` is a topographic-contour illustration. Replace it with a licensed field photograph if you prefer.

## Admin dashboard (source `dashboard-app/`, built into `dashboard/`)

An EST-style operations dashboard built on the shadcn **App1** layout: a collapsible sidebar, KPI cards, area charts and activity feeds. It works in light and dark mode, uses a slide-in sidebar on phones, and animates between pages.

- **Sign in / sign up.** Uses the `SignInPage` component, plus a matching `SignUpPage`, with the hero illustration (`assets/hero-herp.svg`) and feature highlights. *Continue with Google* uses Supabase OAuth; enable the Google provider in Supabase → Authentication.
- **Overview.** KPIs, a 12-week chart, checklist coverage per state, recent activity.
- **Observations.** Every observation and session, filtered by status, region (incl. districts and islands), survey type, dates and text; off-checklist records flagged. The review panel shows photos, map and all fields, the observer’s original ID, and the review history, with **Verify, Needs ID, Ask for info, Change ID, Suggest ID, Duplicate, Reject, Comment, Re-open**. CSV export.
- **Checklists.** Reviewers add species and set status; only the Admin removes. Paste a published list, copy another region, export CSV.
- **Species media.** Admin and reviewers add **photos, videos, calls (audio) and research papers** to any species: upload a file (stored in the `species` bucket, up to 50 MB) or paste a link (YouTube, publisher, DOI), with title, credit, licence, caption, full reference and year. Table `species_media`; photos, videos and calls follow the pack rules, papers are public. Reviewers can remove their own items; the Admin can remove any.
- **Photos** (database v13). One page per pack listing its species with the number of reviewer photos, a *No photo yet* filter, and drag-and-drop or multi-file upload onto a species. Photos are resized in the browser to 1600 px WebP/JPEG (about 300 KB, location data removed), credited with the reviewer's chosen name and licence (remembered), and can be reordered and given a **cover** (one per species: the app's thumbnail and first gallery photo). Reviewers edit and delete only their own photos (the file is removed from storage too); the Admin can edit all; every change is in the audit log. In the app, reviewer photos come first on the species page ("Photo: name · HerpWatch reviewer · licence"); iNaturalist photos are added only when a species has fewer than three. `pack_photos(region)` gives each species' photo count and cover.
- **Species.** Admin: full editing incl. taxonomy (genus, order, group, authority) and bulk import. Reviewers: *Annotate* (distribution, habitat, endemic, IUCN, sensitive, reference photos, references).
- **Darwin Core** (reviewers and Admin): export for GBIF: `occurrence.txt` and `event.txt` (tab-separated) with `meta.xml` and an `eml.xml` template, as one zip ready to upload to an IPT. Filters: pack, dates, verified only or verified + pending.
- **Taxonomy** (Admin; reviewers read-only): sensitive species (reason, trade risk, override, two-reviewer rule), synonyms, and merge / split of species.
- **Proposals / Approvals.** Reviewers propose new species, taxonomy changes, regional checklists and reference photos; the Admin approves (applied automatically) or rejects with a note.
- **Regions** (Admin): add districts, islands, protected areas, with centre coordinates.
- **Users** (Admin): assign or revoke Reviewer, suspend, approve reviewer applications, grant packs. The Admin role is shown as *Admin (owner)* and can’t be assigned.
- **Settings** (Admin): paid packs on/off, default privacy, sensitive-species precision and embargo, two-reviewer rule, **full export** (Excel or JSON backup), ownership info.
- **Road-kill, Map, Feedback, Audit log, Packs & pricing, Public report.**

```bash
cd dashboard-app
```
```bash
npm install
```
```bash
npm run dev
```
Open the URL Vite prints. After changing the dashboard, run `npm run build`. It writes the production build into `../dashboard/`, which is committed so GitHub Pages works in either deploy mode. The dashboard reads the shared `../config.js`, `../common.js` and `../data/seed.js`, so it uses the same data as the field app.

`bash scripts/build-site.sh` builds everything into `_site/`. On every push to `main`, `.github/workflows/pages.yml` publishes it to GitHub Pages (set Settings → Pages → Source to **GitHub Actions** once).

### shadcn/ui structure
`dashboard-app/` is a standard shadcn project: `components.json`, the `@/*` path alias, Tailwind v4 with CSS variables in `src/index.css`, and components in **`src/components/ui`**. That folder matters because the shadcn CLI (`npx shadcn@latest add <component>`) and every shadcn component import from `@/components/ui/...`. Keeping that path means new components from the CLI or 21st.dev drop in without editing imports. `App1` (with its `app-1-utils/` sidebar, data and nav) and `SignInPage` live there unchanged; HerpWatch screens are in `src/pages/`.

## Architecture

The architecture deliberately reuses the patterns of the two reference repositories:

| From | Reused here |
|---|---|
| `sumit3850/Tour-management-` (front end + database) | Single-file HTML pages with no build step; the card, pill and button design language and Geist/Calistoga fonts; the Supabase sign-up trigger that creates the profile row from user metadata; idempotent, re-runnable SQL. |
| `sumit3850/EST-v2.0` (back end) | Supabase Auth + RLS as the only security boundary; **licences decided on the server** (`entitlements`, like EST's `licenses`); the Razorpay webhook with HMAC check and idempotency (`supabase/functions/razorpay-webhook`); offline-first PWA with an outbox; GPS `watchPosition` with jitter filtering; satellite and OSM map layers; CSV and GeoJSON exports; Capacitor Android shell. |

```
config.js        deployment settings (the only file you edit)
common.js        HW.api: the shared data layer (Supabase) for app, website and dashboard
data/seed.js     species catalogue, regions, packs, default prices (single source of truth)
style.css        shared design tokens, with light and dark modes
app.html/app.js  field app        index.html  website + report     admin.html → dashboard/
dashboard-app/   React + TS + Tailwind + shadcn admin dashboard source (Vite)
dashboard/       its committed production build (served at /dashboard/)
sw.js            offline cache (app shell + map tiles)
supabase/schema.sql                       tables, RLS, views, RPCs, storage buckets
supabase/seed.sql                         generated: node scripts/build-seed.mjs
supabase/tests/selftest.sql               214 checks with simulated users (rolled back)
tests/local-supabase/                     a small local stand-in for Supabase used for end-to-end tests
supabase/functions/create-order           prices the cart server-side, creates the Razorpay order
supabase/functions/razorpay-webhook       verifies the payment, writes entitlements
```

## Run the tests locally

The tests use a local PostgreSQL 16: load `tests/local-supabase/supabase-stub.sql` (a minimal stand-in for Supabase's `auth`/`storage` schemas and roles), then `supabase/setup.sql`, then run `supabase/tests/selftest.sql`. For browser tests, `tests/local-supabase/server.mjs` stands in for Supabase Auth, the REST API and Storage. None of this is needed to run the app.

## Go live (Supabase project `xjsigggtlxsscivwgzzl`)

`config.js` already points the website, field app and dashboard at **https://xjsigggtlxsscivwgzzl.supabase.co** with the publishable key. That key is public by design; row-level security in `supabase/schema.sql` protects the data.

**1. Create the back end.** Pick one option.
- **Option A, GitHub Action** (recommended; re-runs automatically when `supabase/**` changes):
  1. Supabase → **Connect** → copy the **Session pooler** URI and put your database password in it.
  2. GitHub → Settings → Secrets and variables → Actions → New repository secret: `SUPABASE_DB_URL` = that URI.
  3. Actions → **Supabase setup (database + backend)** → Run workflow.
- **Option B, SQL Editor:** open `supabase/setup.sql` (schema + catalogue in one file), paste it into Supabase → SQL Editor, and Run.

**Test it.** Paste `supabase/tests/selftest.sql` into the SQL Editor and Run. It runs 214 checks with simulated users: accounts, the sole-Admin rule, sessions, track points, photos, privacy, the review workflow (original ID kept, history, verified records protected), reviewer proposals, reviewer reference photos (own-only edits, one cover per species), purchases and live updates. All its test data is rolled back, so your real data is never touched. Every row should show `ok = true`. The GitHub Action runs the same test after each setup.

**2. Auth settings.** In Supabase → Authentication:
- **URL Configuration → Site URL:** `https://sumit3850.github.io/Herp/app.html`.
- **Redirect URLs:** add `https://sumit3850.github.io/Herp/**`.
- **Providers → Email:** decide whether new users must confirm their e-mail (on by default).
- **Providers → Google:** optional, for "Continue with Google".

**3. The Admin (platform owner).** If you already were admin, running the new `setup.sql` makes you the owner automatically. On a new project: sign up in the app, then in the SQL Editor run `select public.set_platform_owner('you@example.com');` (or run the workflow with **admin_email**). The dashboard is at `/Herp/dashboard/`.

**4. Payments (optional).**
1. Add the secrets `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access Tokens), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`.
2. Re-run the workflow. It deploys `create-order` and `razorpay-webhook` and sets the function secrets.
3. In Razorpay → Settings → Webhooks, add `https://xjsigggtlxsscivwgzzl.functions.supabase.co/razorpay-webhook` for the events `payment.captured` and `refund.processed`.

## Backups and restore

Supabase keeps its own daily backups (Project → Database → Backups). In addition, `.github/workflows/backup.yml` runs **every Sunday** (and on demand: Actions → *Database backup (encrypted)* → Run workflow). It uses the same `SUPABASE_DB_URL` secret as the setup workflow plus **`BACKUP_PASSPHRASE`** (a long random passphrase; keep a copy in a password manager: without it the backup cannot be opened). It uploads one encrypted artifact, kept for **90 days**, containing:

- `herpwatch-public.dump`: `pg_dump --format=custom --schema=public` (all HerpWatch tables, data, functions and policies);
- `auth_users.csv`: account ids, e-mails and sign-up metadata (no passwords);
- `storage_objects.csv`: the list of photo / media files in Storage (the files stay in Supabase Storage);
- `row_counts.txt`: rows per table, to check a restore.

The workflow never prints secrets and refuses to upload an unencrypted backup (artifacts can be downloaded by anyone who can read the repository).

**Restore** (needs `psql` / `pg_restore` 17 or newer, and `gpg`):

1. Download the artifact (Actions → the backup run → Artifacts), unzip it, then decrypt and unpack:
   ```bash
   gpg --decrypt herpwatch-backup-YYYYMMDD-HHMM.tar.gpg > backup.tar && mkdir backup && tar -C backup -xf backup.tar
   ```
2. **Into a new, empty Supabase project:** recreate the accounts first (users then set a new password with *Reset password*):
   ```bash
   psql "$TARGET_DB_URL" <<'SQL'
   create temp table _u (id uuid, email text, raw_user_meta_data jsonb, created_at timestamptz, email_confirmed_at timestamptz, last_sign_in_at timestamptz);
   \copy _u from 'backup/auth_users.csv' csv header
   insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, email_confirmed_at)
     select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, raw_user_meta_data, created_at, email_confirmed_at
     from _u on conflict (id) do nothing;
   SQL
   ```
   then restore the schema and data, and re-run the setup (idempotent: it re-creates the triggers on `auth.users`, grants and storage buckets):
   ```bash
   pg_restore --no-owner --no-privileges -d "$TARGET_DB_URL" backup/herpwatch-public.dump   # "schema public already exists" is expected
   psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -f supabase/setup.sql
   ```
3. **Into the same project after partial data loss:** restore single tables with `pg_restore --data-only --table=<name>` into an emptied table, or restore everything into a new project (step 2) and copy back what is missing.
4. Compare row counts with `backup/row_counts.txt`, then run `supabase/tests/selftest.sql`. If the Storage bucket was lost too, `storage_objects.csv` lists the files that were there.

## Before publishing: verify the data

The 32 seed species, their IUCN categories, ranges and notes are **starter data for the prototype**. Check every record against the [IUCN Red List](https://www.iucnredlist.org), the [Reptile Database](https://reptile-database.reptarium.cz) and [Amphibian Species of the World](https://amphibiansoftheworld.amnh.org). Add licensed photos (with credit and licence) from the admin console.

## Roadmap ideas

- Photo identification: a model trained on reviewed sighting photos, as in Merlin Photo ID.
- Frog call identification from audio recordings.
- Reviewer workflow by region, with automatic flagging of out-of-range records.
- Darwin Core / GBIF export.
- Google Play billing for the store build.
