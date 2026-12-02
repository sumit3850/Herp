# Packs

A **pack** is a region's checklist (any country, state, district, island or area). Packs are published from the
dashboard (Checklists page: species, status and tag) and the app downloads them (Me → Packs).
Files in this folder are researched packs that `node scripts/build-seed.mjs` loads into `supabase/setup.sql`.

## IN-AN — Herpetofauna of the Andaman & Nicobar Islands (default pack)

112 entries (20 amphibians, 92 reptiles; family-wise list in `IN-AN-checklist.md` / `.csv`) in checklist order: amphibians, then turtles, crocodile, lizards, snakes.
Tags: **E** endemic to the Andaman & Nicobar Islands · **A** Andaman endemic · **N** Nicobar endemic · **I** introduced ·
**M** marine · **?** doubtful record (kept, status "uncertain") · blank = native.
The Andaman districts (IN-AN-SA, IN-AN-NM) and the Nicobar district (IN-AN-NI) get sub-packs from each species' range.

Compiled in December 2026 from published literature found by web search (several full texts could not be opened
from the build environment, so entries were checked against abstracts, species descriptions and checklist summaries):

- Harikrishnan & Vasudevan 2018, *Alytes* 36: 238–265 — amphibians of the A&N Islands
- Garg et al. 2022, *Vertebrate Zoology* 72: 169–199; Garg et al. 2022, *Zoological Studies* 61: 2 (*Microhyla nakkavaram*)
- Chandramouli et al. 2016, *ZooKeys* 555 (*Blythophryne beryet*); Chandramouli 2018, *Spixiana* 41; Chandramouli et al. 2020, *Taprobanica* 9(2)
- Naveen et al. 2025 (*Hylarana chozhai*); Biju et al. 2020 (*Rohanixalus*); Mohanty & Measey 2018, *PeerJ*
- Chandramouli 2022, *Zootaxa* 5209(3) — snakes of the Andaman Islands
- Vijayakumar & David 2006 — snakes of the Nicobar Islands
- Harikrishnan et al. 2010, *Journal of Threatened Taxa* 2(11) — reptiles of the A&N Islands
- Chandramouli 2020, *AJCB* 9(1) (*Cyrtodactylus*, *Cnemaspis*); Chandramouli et al. 2021 (*Gekko stoliczkai*); Chandramouli et al. 2023, *Zootaxa* 5254 (*Bronchocela*)
- Chandramouli, Campbell & Vogel 2020 (*Trimeresurus davidi*); Amarasinghe et al. 2020 (*Eutropis dattaroyi*); Naveen et al. 2025 (*Lycodon irwini*)
- Mirza et al. 2025, *PeerJ*; Chandramouli 2026, *Zootaxa* 5768 (*Coryphophylax*)
- Gaitonde et al. 2020, *Scientific Reports*; A&N Forest Department reptile list; Amphibian Species of the World; AmphibiaWeb
- Corrections applied by hand: *Trimeresurus andersonii* (spelling), *Coryphophylax brevicaudus* (Andaman, tag A), *Limnonectes shompenorum* and *Microhyla nakkavaram* (Nicobar endemics).

**Second pass (December 2026):** added *Hydrophis ornatus* (its synonym *Distira andamanica* Annandale, 1905 was described from the Andamans), *H. spiralis*, *H. cyanocinctus* (secondary range lists only: verify), *Xenopeltis unicolor* (Great Nicobar; Tiwari 1992, Sivaperuman et al. 2023) and *Lycodon subcinctus* as doubtful (central Nicobar records; Great Nicobar records are now *L. irwini*). Removed as misidentifications: *Gekko gecko* (Nicobar = *G. stoliczkai*, Andaman = *G. verreauxi*; Chandramouli et al. 2021), *Polypedates leucomystax* (Nicobar = *P. insularis*) and *Microhyla ornata* (Andaman = *M. chakrapanii*, Nicobar = *M. nakkavaram*). *Boiga cyanea* is known in A&N only from Narcondam.

**Before relying on it:** have a herpetologist review the pack in the dashboard. Known gaps: the full species lists of the 2026 *Zootaxa* Great Nicobar checklist (5750(4)) and Chandramouli 2022 (5209(3)) could not be opened and should be checked against this pack. Several English names were
coined where none exists, and IUCN categories marked NE should be checked.
