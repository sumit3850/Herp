# HerpWatch: notes for future work

## What the app is
An eBird-style recorder for the **herpetofauna of the Andaman & Nicobar Islands** (the default pack), with no extra structures:
**Explore** (the landing page: the pack's species with photos, Merlin-style species pages, map, nearby) · **Record** (start a checklist) · **Checklists** (not submitted / submitted) · **Top 100** (leaderboard) · **Me** (stats, life list, packs, settings).

**Packs** (like eBird packs): a pack is a region's checklist (any country, state, district, island or area) published from the dashboard/server. The app lists the packs on the server, downloads them for offline use, and records checklists against the chosen pack. Default pack: Andaman & Nicobar Islands (`IN-AN`).

## Design preferences (from the owner)
- **No sidebars.** Navigation is a horizontal top bar on desktop and a bottom bar on phones.
- Keep the app simple and uncluttered: no repeated sections or duplicate stats.
- **Uniform type**: one font family (**Barlow**), weights 400/600/700, six sizes only: 12 · 14 · 16 · 20 · 28 · 44 px. Colours follow the owner's "Island Explorer Checklist" artifact: background #f4f7fa, white surfaces, ink #14212b, muted #5b6b78, lines #d5dee6, blue accent #0b77d4, rufous #9c3b14 for endemics, green #1b7a4b for seen, amber #b26a00 for heard; light grey family bands (#e7eef4).
- Recording checklist is the simplest possible (not a copy of eBird): each row is **common name** (endemics in rufous) · *scientific name* · tag, and one count bubble. **Tap the species = +1; tap the number = edit** (− / + / type, present-not-counted, heard only, photos & notes, remove). Explore lists keep running numbers and photo thumbnails.
- Species pages are Merlin-style: photo gallery (own photos, then iNaturalist with credits), quick facts, months seen, range map (Andaman & Nicobar / World via GBIF), references. **Descriptions are written by reviewers and shown only after the Admin approves them** (several reviewers can contribute, each credited). **Nothing from Wikipedia.**
- It is a monitoring app: **no snakebite, hospital, anti-venom or rescue-helpline content.** A snake **rescue log** (for rescuers to record rescues and releases) is fine.
- Red night mode in the recording screen (keeps night vision).
- Recording must be quick: **Start is one tap**; protocol, observers, duration, distance, complete-list and comments are asked at the end (submission page).
- Forms show only the essentials (species, count, photos, notes); everything else goes under "More details".
- Taps must respond instantly: never wait for GPS before reacting; refine the position in the background.

## Privacy rules
- Every record belongs to the account that made it (`user_id` can't change; RLS: users see only their own rows).
- Unsent records on a shared phone are tagged with their owner and only upload for that account.
- Public pages show usernames only, never full names, e-mails or phone numbers.
