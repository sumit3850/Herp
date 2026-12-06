# Species account drafts (IN-AN)

`IN-AN-reptiles.json` (99) and `IN-AN-amphibians.json` (20): one draft per species on the checklist, written from the literature listed in each `sources` field (no Wikipedia). Fields: `description` (brief, plain language), `identification` (3–5 points), `similar` ("vs Common (Scientific): how to tell them apart"), `habitat` (where to look), `distribution` (within the pack).

`node scripts/build-seed.mjs` turns them into **pending** `species_notes` (author "HerpWatch team draft") in `supabase/species-accounts.sql`, also appended to `setup.sql`. Nothing shows in the app until the Admin reads, edits if needed, and approves each species on the dashboard (Species → notes → Edit / Approve all pending). Running it again never duplicates a section.

## Check these first
- **Few or old specimens:** Gerrhopilus andamanensis, Gongylosoma nicobariensis, Scincella macrotis, Cnemaspis wicksi (type locality Preparis, Myanmar).
- **Thin characters:**
  - Snakes: Boiga wallachi, Lycodon tiwarii, Oligodon woodmasoni, Sibynophis bistrigatus, Dendrelaphis humayuni, Trimeresurus cantori, Xenochrophis trianguligerus, Hypsiscopus plumbeus.
  - Lizards: Dasia nicobarensis and D. olivacea, Eutropis andamanensis vs E. tytleri, Cyrtodactylus camortensis, Cnemaspis andersonii, C. nicobaricus, Phelsuma andamanensis.
  - Frogs: Hylarana chozhai, H. nicobariensis, Kaloula ghoshi (no life colours or call), Minervarya agricola, Limnonectes shompenorum.
- **Doubtful records, written as doubtful:**
  - Reptiles: Caretta caretta, Cuora amboinensis, Bronchocela cristatella, Hemidactylus brookii, H. garnotii, Lepidodactylus lugubris, Eutropis multifasciata, E. rudis, Gekko kuhli, Dinodon subcinctus, Amphiesma stolatum, Hydrophis cyanocinctus.
  - Frogs: Limnonectes hascheanus, Micryletta inornata.

## Checklist notes the research questions (IN-AN.json not changed)
- Pseudocalotes andamanensis has a neck crest of 11–15 spines, so "crestless" is wrong. It is confirmed only from South Andaman, Rutland and Long Island (Harikrishnan & Vasudevan 2013).
- Trimeresurus labialis has been restricted to Car Nicobar since Vogel et al. 2014.
- Gekko kuhli: the old Nicobar records are treated as Gekko nicobarensis (Chandramouli et al. 2021).
- Dasia nicobarensis was described from Car Nicobar; the checklist says Great Nicobar only.
- Lipinia macrotympanum: the type locality is South Andaman, but recent records come from Great and Little Nicobar.
- Minervarya nicobariensis occurs in the central and southern Nicobars, not "central and northern" (Garg et al. 2022).
