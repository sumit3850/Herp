# HerpWatch: notes for future work

## What the app is
An eBird-style recorder for the **herpetofauna of the Andaman & Nicobar Islands** (the default pack), with no extra structures:
**Submit** (start a checklist) · **Checklists** (not submitted / submitted) · **Explore** (pack checklist, map, species pages) · **Top 100** (leaderboard, iNaturalist/eBird style) · **Me** (stats, life list, packs, settings).

**Packs** (like eBird packs): a pack is a region's checklist (any country, state, district, island or area) published from the dashboard/server. The app lists the packs on the server, downloads them for offline use, and records checklists against the chosen pack. Default pack: Andaman & Nicobar Islands (`IN-AN`).

## Design preferences (from the owner)
- **No sidebars.** Navigation is a horizontal top bar on desktop and a bottom bar on phones.
- Keep the app simple and uncluttered: no repeated sections or duplicate stats.
- **Look follows the owner's "Island Explorer Checklist" artifact**: fonts **Barlow** (body) and **Barlow Semi Condensed** (headings, family bands, numbers); background #f4f7fa, white surfaces, ink #14212b, muted #5b6b78, lines #d5dee6, blue accent #0b77d4, rufous #9c3b14 for endemics, green #1b7a4b for seen, amber #b26a00 for heard; light grey family bands (#e7eef4).
- Checklist rows: running number · **common name** (endemics in rufous) · *scientific name* below · status tag (E endemic to A&N, A Andaman endemic, N Nicobar endemic, I introduced, M marine, ? doubtful) · count controls (− count + · X present · H heard).
- Recording must be quick: **Start is one tap**; protocol, observers, duration, distance, complete-list and comments are asked at the end (submission page).
- Forms show only the essentials (species, count, photos, notes); everything else goes under "More details".
- Taps must respond instantly: never wait for GPS before reacting; refine the position in the background.

## Privacy rules
- Every record belongs to the account that made it (`user_id` can't change; RLS: users see only their own rows).
- Unsent records on a shared phone are tagged with their owner and only upload for that account.
- Public pages show usernames only, never full names, e-mails or phone numbers.
