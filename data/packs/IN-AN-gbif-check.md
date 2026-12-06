# GBIF check: Andaman & Nicobar Islands (IN-AN)

Generated 2026-12-06 by `scripts/check-gbif.mjs` from the pack in `data/packs/IN-AN.json` and the outline in `data/geo/IN-AN.topo.json`.
Each name was matched on GBIF (`species/match`, strict), then its occurrence records inside a hull around the pack were fetched and checked with the
same rules the app uses on species maps (`assets/gbif.js`): same species key, on the islands/land of the region (point-in-polygon, with 2 km tolerance
for the coarse coastline; 22 km for marine species), not a fossil or living (captive) specimen, coordinate uncertainty ≤ 10 km, and no coordinate issues.

**119 species · 1,016 GBIF records kept · 201 removed.**
Occurrence data: GBIF.org (2026-12-06). A record count is not a measure of how common a species is; it reflects who has published data.

## Names with no GBIF match (5)
| Species | Common name | Note |
|---|---|---|
| *Hylarana chozhai* | Chola Copper-cheeked Frog | no match on GBIF |
| *Coryphophylax krishnani* | Car Nicobar Forest Lizard | no match on GBIF |
| *Coryphophylax maximiliani* | Nicobar Forest Lizard | no match on GBIF |
| *Lycodon irwini* | Irwin's Wolf Snake | no match on GBIF |
| *Dinodon subcinctus* | Malayan Banded Wolf Snake | no match on GBIF |

## Name mismatches and synonyms (3)
| Pack name | GBIF name used | Key | Note |
|---|---|---|---|
| *Minervarya charlesdarwini* | *Ingerana charlesdarwini* | [2430443](https://www.gbif.org/species/2430443) | GBIF treats it as a synonym of Ingerana charlesdarwini; accepted name Ingerana charlesdarwini |
| *Hylarana nicobariensis* | *Amnirana nicobariensis* | [10782410](https://www.gbif.org/species/10782410) | GBIF treats it as a synonym of Amnirana nicobariensis; accepted name Amnirana nicobariensis |
| *Hypsiscopus plumbeus* | *Hypsiscopus plumbea* | [9542943](https://www.gbif.org/species/9542943) | fuzzy match (Hypsiscopus plumbea) |

## No verified GBIF record in the region (31)
| Species | Range (pack) | GBIF records in the hull | Removed because |
|---|---|---|---|
| *Fejervarya limnocharis* (Common Grass Frog) | Nicobar | 0 | — |
| *Limnonectes hascheanus* (Hasche's Frog) | Andaman | 1 | 1 outside the region |
| *Minervarya agricola* (Agricultural Cricket Frog) | Andaman | 0 | — |
| *Micryletta inornata* (Burmese Chorus Frog) | Andaman | 1 | 1 outside the region |
| *Caretta caretta* (Loggerhead Sea Turtle) | Andaman & Nicobar | 0 | — |
| *Lepidochelys olivacea* (Olive Ridley Sea Turtle) | Andaman & Nicobar | 6 | 6 location uncertain by more than 10 km |
| *Cnemaspis nicobaricus* (Nicobar Rock Gecko) | Nicobar | 0 | — |
| *Cnemaspis wicksi* (Wicks's Day Gecko) | Andaman | 0 | — |
| *Cyrtodactylus camortensis* (Camorta Bent-toed Gecko) | Nicobar | 0 | — |
| *Cyrtodactylus nicobaricus* (Car Nicobar Bent-toed Gecko) | Nicobar | 0 | — |
| *Gekko kuhli* (Kuhl's Flying Gecko) | Nicobar | 0 | — |
| *Hemidactylus garnotii* (Indo-Pacific Gecko) | Andaman & Nicobar | 0 | — |
| *Eutropis dattaroyi* (Datta-Roy's Sun Skink) | Nicobar | 0 | — |
| *Eutropis rudis* (Rough-scaled Sun Skink) | Nicobar | 0 | — |
| *Lipinia macrotympanum* (Nicobar Lipinia) | Nicobar | 1 | 1 location uncertain by more than 10 km |
| *Scincella macrotis* (Nicobar Ground Skink) | Nicobar | 0 | — |
| *Subdoluseps bowringii* (Bowring's Supple Skink) | Andaman | 1 | 1 location uncertain by more than 10 km |
| *Argyrophis oatesii* (Oates's Blind Snake) | Andaman | 1 | 1 outside the region |
| *Gerrhopilus andamanensis* (Andaman Worm Snake) | Andaman | 1 | 1 outside the region |
| *Cantoria violacea* (Cantor's Mud Snake) | Andaman | 0 | — |
| *Gerarda prevostiana* (Gerard's Water Snake) | Andaman | 0 | — |
| *Boiga cyanea* (Green Cat Snake) | Andaman | 0 | — |
| *Gongylosoma nicobariensis* (Camorta Stripe-necked Snake) | Nicobar | 0 | — |
| *Sibynophis bistrigatus* (Two-striped Many-toothed Snake) | Nicobar | 1 | 1 outside the region |
| *Amphiesma stolatum* (Buff-striped Keelback) | Andaman | 1 | 1 outside the region |
| *Hydrophis platurus* (Yellow-bellied Sea Snake) | Andaman & Nicobar | 0 | — |
| *Hydrophis jerdonii* (Jerdon's Sea Snake) | Andaman & Nicobar | 0 | — |
| *Hydrophis curtus* (Short Sea Snake) | Andaman & Nicobar | 0 | — |
| *Microcephalophis cantoris* (Cantor's Small-headed Sea Snake) | Andaman & Nicobar | 0 | — |
| *Hydrophis ornatus* (Ornate Reef Sea Snake) | Andaman & Nicobar | 0 | — |
| *Hydrophis spiralis* (Yellow Sea Snake) | Andaman & Nicobar | 0 | — |

## Only 3 or fewer verified records (36)
| Species | Range (pack) | Kept | Years | Removed because |
|---|---|---|---|---|
| *Minervarya nicobariensis* (Nicobar Cricket Frog) | Nicobar | 1 | 1901–1901 | 1 outside the region |
| *Kaloula ghoshi* (Andaman Balloon Frog) | Andaman | 3 | 2010–2025 | 2 location uncertain by more than 10 km |
| *Microhyla nakkavaram* (Nicobar Narrow-mouthed Frog) | Nicobar | 2 | 2020–2025 | 2 location uncertain by more than 10 km |
| *Polypedates insularis* (Nicobar Tree Frog) | Nicobar | 3 | 2003–2020 | 5 location uncertain by more than 10 km |
| *Feihyla vittata* (Striped Bubble-nest Frog) | Andaman | 1 | 2021–2021 | — |
| *Chelonia mydas* (Green Sea Turtle) | Andaman & Nicobar | 2 | 2012–2013 | 10 location uncertain by more than 10 km |
| *Eretmochelys imbricata* (Hawksbill Sea Turtle) | Andaman & Nicobar | 1 | 2004–2004 | 6 location uncertain by more than 10 km; 1 outside the region |
| *Dermochelys coriacea* (Leatherback Sea Turtle) | Andaman & Nicobar | 1 | 2018–2018 | 2 location uncertain by more than 10 km |
| *Cuora amboinensis* (Nicobar Box Turtle (amboinensis complex)) | Nicobar | 2 | 2013–2014 | 1 outside the region |
| *Lissemys punctata* (Indian Flapshell Turtle) | Andaman | 2 |  | 1 outside the region |
| *Bronchocela cyanopalpebra* (Blue-eyelid Long-tailed Agama) | Nicobar | 1 | 2017–2017 | — |
| *Bronchocela nicobarica* (Nicobar Long-tailed Agama) | Nicobar | 2 | 2017–2017 | — |
| *Bronchocela cristatella* (Green Crested Lizard) | Nicobar | 2 | 1901–1901 | — |
| *Coryphophylax brevicauda* (Short-tailed Bay Island Forest Lizard) | Andaman | 3 | 2023–2025 | — |
| *Pseudocalotes andamanensis* (Andaman Crestless Forest Lizard) | Andaman & Nicobar | 3 | 2011–2025 | — |
| *Dibamus nicobaricum* (Nicobar Blind Skink) | Nicobar | 2 | 2013–2022 | — |
| *Cnemaspis andersonii* (Anderson's Rock Gecko) | Andaman | 2 | 2024–2026 | — |
| *Gekko stoliczkai* (Stoliczka's Giant Gecko) | Nicobar | 2 | 2018–2018 | — |
| *Hemidactylus brookii* (Brooke's House Gecko) | Andaman | 1 | 2010–2010 | — |
| *Hemidactylus leschenaultii* (Bark Gecko) | Andaman | 1 | 2026–2026 | — |
| *Hemidactylus platyurus* (Flat-tailed House Gecko) | Andaman | 2 | 2010–2025 | — |
| *Dasia nicobarensis* (Nicobar Tree Skink) | Nicobar | 3 | 2013–2018 | 1 outside the region |
| *Dasia olivacea* (Olive Tree Skink) | Nicobar | 2 | 2012–2019 | 1 outside the region |
| *Eutropis rugifera* (Rough-scaled Sun Skink) | Nicobar | 1 | 2012–2012 | 2 location uncertain by more than 10 km |
| *Indotyphlops braminus* (Brahminy Blind Snake) | Andaman & Nicobar | 2 | 2024–2026 | 1 location uncertain by more than 10 km |
| *Xenopeltis unicolor* (Sunbeam Snake) | Nicobar | 2 | 2012–2018 | 1 outside the region |
| *Boiga andamanensis* (Andaman Cat Snake) | Andaman | 1 | 2010–2010 | 13 location uncertain by more than 10 km |
| *Chrysopelea paradisi* (Paradise Flying Snake) | Andaman | 2 | 1905–1970 | 1 outside the region |
| *Gonyosoma oxycephalum* (Red-tailed Racer) | Andaman | 3 | 2022–2024 | 2 location uncertain by more than 10 km; 1 outside the region |
| *Lycodon tiwarii* (Tiwari's Wolf Snake) | Andaman & Nicobar | 1 |  | — |
| *Oligodon woodmasoni* (Andaman Kukri Snake) | Andaman & Nicobar | 1 | 2008–2008 | 1 location uncertain by more than 10 km; 1 outside the region |
| *Xenochrophis trianguligerus* (Triangle Keelback) | Nicobar | 3 | 2012–2018 | 1 outside the region |
| *Hydrophis cyanocinctus* (Annulated Sea Snake) | Andaman | 1 | 2019–2019 | — |
| *Trimeresurus davidi* (Car Nicobar Green Pit Viper) | Nicobar | 1 | 2025–2025 | — |
| *Trimeresurus labialis* (Nicobar Bamboo Pit Viper) | Nicobar | 2 | 1901–2014 | 1 location uncertain by more than 10 km; 1 outside the region |
| *Trimeresurus mutabilis* (Central Nicobar Pit Viper) | Nicobar | 2 | 2014–2014 | — |

## Records that fall outside the islands (35 records, 34 species)
GBIF returned these inside the search hull, but they are not on (or near enough to) the region's land. Typically: points at sea from rounded or
mis-typed coordinates, or records placed on the wrong island chain.
| Species | Outside | Examples (lat, lng · km from coast · year · dataset) |
|---|---|---|
| *Limnonectes hascheanus* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57268598) · 9.5 km · ? · NCL |
| *Limnonectes shompenorum* | 1 | [10, 93](https://www.gbif.org/occurrence/57134060) · 77.3 km · ? · NCL |
| *Minervarya nicobariensis* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/90165451) · 3 km · ? · NCL |
| *Micryletta inornata* | 1 | [10, 93](https://www.gbif.org/occurrence/90226570) · 77.3 km · ? · NCL |
| *Hylarana erythraea* | 1 | [10, 93](https://www.gbif.org/occurrence/57230766) · 77.3 km · ? · NCL |
| *Eretmochelys imbricata* | 1 | [10, 93](https://www.gbif.org/occurrence/57003861) · 77.3 km · ? · NCL |
| *Cuora amboinensis* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/56955202) · 3 km · ? · NCL |
| *Lissemys punctata* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57118797) · 9.5 km · ? · NCL |
| *Cyrtodactylus rubidus* | 1 | [10, 93](https://www.gbif.org/occurrence/57059392) · 77.3 km · ? · NCL |
| *Hemidactylus frenatus* | 1 | [10, 93](https://www.gbif.org/occurrence/90179475) · 77.3 km · ? · NCL |
| *Phelsuma andamanensis* | 2 | [11.48, 92.419998](https://www.gbif.org/occurrence/2598673836) · 14.6 km · 2009 · c6b86c40-ff71-4e5e-902c-111f400d0d56<br>[10, 93](https://www.gbif.org/occurrence/476647080) · 77.3 km · ? · MCZ |
| *Dasia nicobarensis* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/90142129) · 3 km · ? · NCL |
| *Dasia olivacea* | 1 | [10, 93](https://www.gbif.org/occurrence/90144285) · 77.3 km · ? · NCL |
| *Eutropis andamanensis* | 1 | [10, 93](https://www.gbif.org/occurrence/57134094) · 77.3 km · ? · NCL |
| *Eutropis tytleri* | 1 | [10, 93](https://www.gbif.org/occurrence/476647241) · 77.3 km · ? · MCZ |
| *Sphenomorphus maculatus* | 1 | [10, 93](https://www.gbif.org/occurrence/57251111) · 77.3 km · ? · NCL |
| *Varanus salvator* | 1 | [10, 93](https://www.gbif.org/occurrence/90291911) · 77.3 km · ? · NCL |
| *Argyrophis oatesii* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57295345) · 9.5 km · ? · NCL |
| *Gerrhopilus andamanensis* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57295344) · 9.5 km · ? · NCL |
| *Xenopeltis unicolor* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57311529) · 9.5 km · ? · NCL |
| *Boiga wallachi* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/56869888) · 3 km · ? · NCL |
| *Chrysopelea paradisi* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/56916690) · 9.5 km · ? · NCL |
| *Gonyosoma oxycephalum* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57046560) · 9.5 km · ? · NCL |
| *Dendrelaphis humayuni* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/56960595) · 3 km · ? · NCL |
| *Oligodon woodmasoni* | 1 | [10, 93](https://www.gbif.org/occurrence/57186072) · 77.3 km · ? · NCL |
| *Sibynophis bistrigatus* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/90271736) · 3 km · ? · NCL |
| *Amphiesma stolatum* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/56801223) · 9.5 km · ? · NCL |
| *Xenochrophis trianguligerus* | 1 | [7.237777, 93.736111](https://www.gbif.org/occurrence/57312438) · 3 km · ? · NCL |
| *Bungarus andamanensis* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/56881059) · 9.5 km · ? · NCL |
| *Laticauda colubrina* | 1 | [10, 93](https://www.gbif.org/occurrence/90204295) · 77.3 km · ? · NCL |
| *Ophiophagus hannah* | 1 | [10, 93](https://www.gbif.org/occurrence/57182850) · 77.3 km · ? · NCL |
| *Trimeresurus andersonii* | 1 | [11.116667, 92.816666](https://www.gbif.org/occurrence/57283693) · 9.5 km · ? · NCL |
| *Trimeresurus cantori* | 1 | [10, 93](https://www.gbif.org/occurrence/57287053) · 77.3 km · ? · NCL |
| *Trimeresurus labialis* | 1 | [10, 93](https://www.gbif.org/occurrence/57287057) · 77.3 km · ? · NCL |

## All species
| Species | Range (pack) | GBIF key | Kept | Removed | Years | Basis of kept records |
|---|---|---|---|---|---|---|
| *Blythophryne beryet* | Andaman | 10795599 | 6 | 0 | 2015–2025 | human observation 6 |
| *Duttaphrynus melanostictus* | Andaman & Nicobar | 2422538 | 59 | 5 | 1901–2026 | human observation 51, material citation 1, preserved specimen 7 |
| *Fejervarya limnocharis* | Nicobar | 2430396 | 0 | 0 |  |  |
| *Fejervarya moodiei* | Andaman | 2430424 | 4 | 1 | 2006–2023 | human observation 4 |
| *Hoplobatrachus tigerinus* | Andaman | 2430380 | 26 | 9 | 2012–2026 | human observation 26 |
| *Limnonectes hascheanus* | Andaman | 2430454 | 0 | 1 |  |  |
| *Limnonectes shompenorum* | Nicobar | 2430480 | 6 | 4 | 2008–2026 | human observation 6 |
| *Minervarya agricola* | Andaman | 10849155 | 0 | 0 |  |  |
| *Minervarya andamanensis* | Andaman | 10688233 | 12 | 0 | 1974–2023 | human observation 10, preserved specimen 2 |
| *Minervarya charlesdarwini* | Andaman | 2430443 | 6 | 1 | 2003–2012 | human observation 5, material citation 1 |
| *Minervarya nicobariensis* | Nicobar | 10762560 | 1 | 1 | 1901–1901 | preserved specimen 1 |
| *Kaloula ghoshi* | Andaman | 10824099 | 3 | 2 | 2010–2025 | human observation 2, material citation 1 |
| *Microhyla chakrapanii* | Andaman | 2422093 | 8 | 5 | 2010–2023 | human observation 6, material citation 1, occurrence 1 |
| *Micryletta inornata* | Andaman | 2421622 | 0 | 1 |  |  |
| *Microhyla nakkavaram* | Nicobar | 12179883 | 2 | 2 | 2020–2025 | human observation 2 |
| *Hylarana chozhai* | Nicobar | — | 0 | 0 |  |  |
| *Hylarana erythraea* | Nicobar | 2426893 | 8 | 1 | 2008–2025 | human observation 8 |
| *Hylarana nicobariensis* | Nicobar | 10782410 | 4 | 1 | 2003–2026 | human observation 4 |
| *Polypedates insularis* | Nicobar | 2423775 | 3 | 5 | 2003–2020 | human observation 3 |
| *Feihyla vittata* | Andaman | 10747786 | 1 | 0 | 2021–2021 | human observation 1 |
| *Caretta caretta* | Andaman & Nicobar | 8894817 | 0 | 0 |  |  |
| *Chelonia mydas* | Andaman & Nicobar | 2442225 | 2 | 10 | 2012–2013 | human observation 2 |
| *Eretmochelys imbricata* | Andaman & Nicobar | 8841716 | 1 | 7 | 2004–2004 | human observation 1 |
| *Lepidochelys olivacea* | Andaman & Nicobar | 2442153 | 0 | 6 |  |  |
| *Dermochelys coriacea* | Andaman & Nicobar | 9789983 | 1 | 2 | 2018–2018 | human observation 1 |
| *Cuora amboinensis* | Nicobar | 2443521 | 2 | 1 | 2013–2014 | human observation 2 |
| *Lissemys punctata* | Andaman | 2442758 | 2 | 1 |  | occurrence 2 |
| *Crocodylus porosus* | Andaman & Nicobar | 2441333 | 9 | 0 | 2013–2024 | human observation 9 |
| *Bronchocela danieli* | Nicobar | 2466842 | 9 | 3 | 2003–2026 | human observation 7, material citation 2 |
| *Bronchocela cyanopalpebra* | Nicobar | 12171747 | 1 | 0 | 2017–2017 | material citation 1 |
| *Bronchocela nicobarica* | Nicobar | 12242964 | 2 | 0 | 2017–2017 | material citation 2 |
| *Bronchocela rubrigularis* | Nicobar | 7408916 | 5 | 0 | 2008–2022 | human observation 5 |
| *Bronchocela cristatella* | Nicobar | 2466852 | 2 | 0 | 1901–1901 | preserved specimen 2 |
| *Calotes versicolor* | Andaman | 9125207 | 21 | 0 | 1974–2026 | human observation 19, preserved specimen 2 |
| *Coryphophylax brevicauda* | Andaman | 8255797 | 3 | 0 | 2023–2025 | human observation 3 |
| *Coryphophylax krishnani* | Nicobar | — | 0 | 0 |  |  |
| *Coryphophylax maximiliani* | Nicobar | — | 0 | 0 |  |  |
| *Coryphophylax subcristatus* | Andaman | 2465388 | 132 | 5 | 1901–2026 | human observation 75, material citation 1, preserved specimen 55, occurrence 1 |
| *Pseudocalotes andamanensis* | Andaman & Nicobar | 9541489 | 3 | 0 | 2011–2025 | human observation 3 |
| *Dibamus nicobaricum* | Nicobar | 2451707 | 2 | 0 | 2013–2022 | human observation 2 |
| *Cnemaspis andersonii* | Andaman | 6066651 | 2 | 0 | 2024–2026 | human observation 2 |
| *Cnemaspis nicobaricus* | Nicobar | 11183899 | 0 | 0 |  |  |
| *Cnemaspis wicksi* | Andaman | 6066628 | 0 | 0 |  |  |
| *Cyrtodactylus adleri* | Nicobar | 5960251 | 5 | 2 | 2008–2025 | human observation 5 |
| *Cyrtodactylus camortensis* | Nicobar | 11141041 | 0 | 0 |  |  |
| *Cyrtodactylus nicobaricus* | Nicobar | 11210316 | 0 | 0 |  |  |
| *Cyrtodactylus rubidus* | Andaman | 5960197 | 34 | 11 | 2008–2026 | human observation 32, material citation 1, preserved specimen 1 |
| *Gehyra mutilata* | Andaman & Nicobar | 2446249 | 5 | 0 | 2008–2026 | human observation 4, material citation 1 |
| *Gekko nicobarensis* | Nicobar | 11145516 | 5 | 0 | 2008–2025 | human observation 2, material citation 3 |
| *Gekko stoliczkai* | Nicobar | 11507958 | 2 | 0 | 2018–2018 | human observation 1, material citation 1 |
| *Gekko verreauxi* | Andaman | 2447345 | 30 | 1 | 2009–2026 | human observation 25, material citation 5 |
| *Gekko kuhli* | Nicobar | 11192822 | 0 | 0 |  |  |
| *Hemidactylus brookii* | Andaman | 5960063 | 1 | 0 | 2010–2010 | material citation 1 |
| *Hemidactylus frenatus* | Andaman & Nicobar | 9537238 | 20 | 1 | 2010–2026 | human observation 19, material citation 1 |
| *Hemidactylus garnotii* | Andaman & Nicobar | 9066541 | 0 | 0 |  |  |
| *Hemidactylus leschenaultii* | Andaman | 5960023 | 1 | 0 | 2026–2026 | human observation 1 |
| *Hemidactylus platyurus* | Andaman | 5816059 | 2 | 0 | 2010–2025 | human observation 1, material citation 1 |
| *Hemiphyllodactylus typus* | Andaman & Nicobar | 2446913 | 7 | 0 | 2010–2026 | human observation 6, material citation 1 |
| *Lepidodactylus lugubris* | Andaman & Nicobar | 9164170 | 6 | 0 | 2012–2026 | human observation 6 |
| *Phelsuma andamanensis* | Andaman | 7761164 | 84 | 11 | 1972–2026 | human observation 81, material citation 1, preserved specimen 2 |
| *Dasia nicobarensis* | Nicobar | 5225564 | 3 | 1 | 2013–2018 | human observation 3 |
| *Dasia olivacea* | Nicobar | 5225573 | 2 | 1 | 2012–2019 | human observation 2 |
| *Eutropis andamanensis* | Andaman | 2460849 | 19 | 5 | 2010–2026 | human observation 18, material citation 1 |
| *Eutropis dattaroyi* | Nicobar | 11213619 | 0 | 0 |  |  |
| *Eutropis multifasciata* | Andaman & Nicobar | 2460886 | 18 | 0 | 1901–2026 | human observation 1, preserved specimen 17 |
| *Eutropis rugifera* | Nicobar | 2460912 | 1 | 2 | 2012–2012 | human observation 1 |
| *Eutropis tytleri* | Andaman | 7990334 | 12 | 2 | 1969–2025 | human observation 7, material citation 1, preserved specimen 4 |
| *Eutropis rudis* | Nicobar | 2460851 | 0 | 0 |  |  |
| *Lipinia macrotympanum* | Nicobar | 2461241 | 0 | 1 |  |  |
| *Sphenomorphus maculatus* | Andaman & Nicobar | 2464494 | 11 | 3 | 1901–2021 | human observation 2, preserved specimen 9 |
| *Scincella macrotis* | Nicobar | 2461407 | 0 | 0 |  |  |
| *Subdoluseps bowringii* | Andaman | 11168769 | 0 | 1 |  |  |
| *Varanus salvator* | Andaman & Nicobar | 2470685 | 55 | 6 | 1901–2026 | human observation 51, material citation 1, preserved specimen 3 |
| *Argyrophis oatesii* | Andaman | 9427378 | 0 | 1 |  |  |
| *Indotyphlops braminus* | Andaman & Nicobar | 9357542 | 2 | 1 | 2024–2026 | human observation 2 |
| *Gerrhopilus andamanensis* | Andaman | 8312029 | 0 | 1 |  |  |
| *Malayopython reticulatus* | Nicobar | 9260388 | 6 | 0 | 2008–2026 | human observation 6 |
| *Xenopeltis unicolor* | Nicobar | 7356155 | 2 | 1 | 2012–2018 | human observation 2 |
| *Acrochordus granulatus* | Andaman | 2472757 | 4 | 1 | 2022–2024 | human observation 3, occurrence 1 |
| *Cantoria violacea* | Andaman | 5223091 | 0 | 0 |  |  |
| *Cerberus rynchops* | Andaman & Nicobar | 9388716 | 29 | 2 | 1941–2025 | human observation 26, material sample 1, material citation 1, preserved specimen 1 |
| *Hypsiscopus plumbeus* | Nicobar | 9542943 | 6 | 0 | 2018–2026 | human observation 6 |
| *Gerarda prevostiana* | Andaman | 2457717 | 0 | 0 |  |  |
| *Boiga andamanensis* | Andaman | 8077737 | 1 | 13 | 2010–2010 | material citation 1 |
| *Boiga cyanea* | Andaman | 2457838 | 0 | 0 |  |  |
| *Boiga wallachi* | Nicobar | 2457946 | 7 | 2 | 2012–2026 | human observation 7 |
| *Chrysopelea paradisi* | Andaman | 2457115 | 2 | 1 | 1905–1970 | preserved specimen 2 |
| *Coelognathus flavolineatus* | Andaman | 5224323 | 4 | 0 | 2011–2024 | human observation 4 |
| *Gonyosoma oxycephalum* | Andaman | 2456135 | 3 | 3 | 2022–2024 | human observation 3 |
| *Dendrelaphis andamanensis* | Andaman | 8306488 | 32 | 8 | 2008–2026 | human observation 31, material citation 1 |
| *Dendrelaphis humayuni* | Nicobar | 2459288 | 7 | 1 | 2012–2026 | human observation 7 |
| *Gongylosoma nicobariensis* | Nicobar | 2452534 | 0 | 0 |  |  |
| *Lycodon hypsirhinoides* | Andaman | 9474624 | 35 | 2 | 2008–2026 | human observation 35 |
| *Lycodon irwini* | Nicobar | — | 0 | 0 |  |  |
| *Dinodon subcinctus* | Nicobar | — | 0 | 0 |  |  |
| *Lycodon tiwarii* | Andaman & Nicobar | 5222824 | 1 | 0 |  | occurrence 1 |
| *Oligodon woodmasoni* | Andaman & Nicobar | 5222499 | 1 | 2 | 2008–2008 | human observation 1 |
| *Sibynophis bistrigatus* | Nicobar | 2456243 | 0 | 1 |  |  |
| *Ptyas mucosa* | Andaman | 5224052 | 6 | 1 | 2010–2026 | human observation 5, material citation 1 |
| *Fowlea tytleri* | Andaman | 11112160 | 57 | 6 | 2009–2026 | human observation 56, material citation 1 |
| *Amphiesma stolatum* | Andaman | 2458024 | 0 | 1 |  |  |
| *Xenochrophis trianguligerus* | Nicobar | 2454920 | 3 | 1 | 2012–2018 | human observation 3 |
| *Bungarus andamanensis* | Andaman | 5226825 | 15 | 16 | 2009–2020 | material sample 12, human observation 2, material citation 1 |
| *Hydrophis platurus* | Andaman & Nicobar | 7674056 | 0 | 0 |  |  |
| *Hydrophis jerdonii* | Andaman & Nicobar | 8210242 | 0 | 0 |  |  |
| *Hydrophis curtus* | Andaman & Nicobar | 7606013 | 0 | 0 |  |  |
| *Microcephalophis cantoris* | Andaman & Nicobar | 2449736 | 0 | 0 |  |  |
| *Hydrophis ornatus* | Andaman & Nicobar | 5789639 | 0 | 0 |  |  |
| *Hydrophis spiralis* | Andaman & Nicobar | 5960401 | 0 | 0 |  |  |
| *Hydrophis cyanocinctus* | Andaman | 5960375 | 1 | 0 | 2019–2019 | human observation 1 |
| *Laticauda colubrina* | Andaman & Nicobar | 8374394 | 44 | 3 | 1969–2026 | human observation 41, material sample 2, preserved specimen 1 |
| *Laticauda laticaudata* | Andaman & Nicobar | 5222167 | 8 | 0 | 1901–2025 | human observation 5, preserved specimen 2, occurrence 1 |
| *Naja sagittifera* | Andaman | 2470365 | 5 | 0 | 2008–2020 | material sample 1, human observation 4 |
| *Ophiophagus hannah* | Andaman | 2469850 | 8 | 2 | 2011–2026 | human observation 5, material citation 3 |
| *Trimeresurus andersonii* | Andaman & Nicobar | 7654364 | 43 | 6 | 2006–2026 | human observation 42, material citation 1 |
| *Trimeresurus cantori* | Nicobar | 2444772 | 8 | 1 | 1901–2018 | human observation 7, preserved specimen 1 |
| *Trimeresurus davidi* | Nicobar | 11171838 | 1 | 0 | 2025–2025 | human observation 1 |
| *Trimeresurus labialis* | Nicobar | 2444806 | 2 | 2 | 1901–2014 | human observation 1, preserved specimen 1 |
| *Trimeresurus mutabilis* | Nicobar | 2444805 | 2 | 0 | 2014–2014 | human observation 2 |
