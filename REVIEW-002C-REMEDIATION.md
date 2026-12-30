# DRONEWARS — REVIEW-002C REMEDIATION — LÕPPARUANNE

**Kuupäev:** 2026-12-30
**Review alus:** commit `e3f42e4` (Codex REVIEW-002C verification)
**Baseline checkpoint:** branch `checkpoint-pre-review-002c`, tag `review-002c-baseline` @ `e3f42e4`
**Uus checkpoint/tag:** `technical-baseline-002c`
**Deploy:** DEV ONLY — LIVE ootab owner'i heakskiitu
**Balancing:** EI tehtud. Gameplay parameetrid muutmata. 3D rünnakuvaade jäi välja lülitatuks. Audio otsused muutmata.

---

## 1. KOKKUVÕTE

| Probleem | Prioriteet | Staatus |
|----------|-----------|---------|
| Issue 1 — Map generator final fallback failure (seed 22896) | P2 | **FIXED & VERIFIED** |
| Issue 2 — En-route exposure: confidence-korrutus + peidetud info leke | P2 | **FIXED & VERIFIED** |
| Issue 3A — worstStarterRoute metric vigane | P3 | **FIXED & VERIFIED** |
| Issue 3B — Hardcoded Windows output path'id testides | P3 | **FIXED & VERIFIED** |
| Issue 3C — Brauseri regressioonikomplekt repo'sse | P3 | **FIXED & VERIFIED** |
| Issue 3D — Individuaalsete kampaaniate artifact | P3 | **FIXED & VERIFIED** |

---

## 2. ISSUE 1 — MAP GENERATOR FINAL FALLBACK FAILURE

### Algpõhjus
`generateWorld()` lõplik fallback (Samm 2) otsis grid-search'iga kehtivat asukohta `targets[0]` jaoks. Kui `bestPos` jäi `null`'iks (ükski kandidaat ei mahtunud piirangutesse), tagastati kaart **ikka** — starter opportunity'ta, vaikselt. Seed 22896 puhul olid kõik linnad liiga kaugel läänes (max city x = 539) ja ida-ala 40 sihtmärgiga tihedalt täis, mistõttu ükski kandidaat ei läbinud kõiki piiranguid (rindest ida pool +50, ≥175 km teistest sihtmärkidest, route ≤800 km).

### Reproduktsioon (enne parandust)
```
seed 22896: bestStraight=988.48 km, bestRoute=998.70 km, successful launches=0
(city xs: 465,141,166,428,237,422,364,220,477,252,539,168)
```
Kattub täpselt Codexi mõõtmistega (988.48 / 998.70 / 0).

### Parandus
**a) Kohustuslik invariantide valideerimine** — uus eksport `validateWorldMap(map, cities, targets)` kontrollib ENNE tagastamist KÕIKI nõutud invariante:
- linnade (12) ja sihtmärkide (40) arvud, heightmap'i dimensioonid
- linnade vahekaugused ≥225 km, sihtmärkide ≥175 km
- linnad lääne pool rinnet, sihtmärgid ida pool, kehtivad piirid
- tsooni koordinaadid = sihtmärgi koordinaadid
- vähemalt üks tegelikult käivitatav Shrike'i starter (TEGELIK kumer route geomeetria)

**b) Deterministlik piiratud final recovery** — `generateWorld(seed)` wrapper:
1. Esimene katse kasutab **täpselt sama RNG voogu** kui varem (`createRng(seed)`) — kõik varem kehtivad kaardid säilivad baidi-pealt identsetena.
2. Tulemus valideeritakse `validateWorldMap`'iga.
3. Rikkumise korral tehakse deterministlik regeneratsioon derived seed'idega (`deriveAttemptSeed` — hash-põhine, sama (seed, attempt) → alati sama tulemus), max **24 katset**.
4. Kui ÜKSKI katse ei anna kehtivat kaarti → `throw Error` — vigast kaarti EI aktsepteerita kunagi vaikselt.

`map.seed` jääb alati ALGSEKS seed'iks (UI, cache key, baseline'id), kuigi regeneratsiooni korral pärineb terrain derived RNG voost. Gameplay RNG (`state.rng`, `state.botRng`) on eraldi voogudes ja ei muutu.

**c) Fallback loendurid** — `mapgenStats` (cityGridFallbacks, targetGridFallbacks, starterPairGridFallbacks, finalTargetRelocations, regenerationAttempts) diagnostika jaoks; ei mõjuta determinismi.

### Tulemused (pärast parandust)
**Seed 22896:** bestRoute=442.67 km, 8 edukat launch'i, 1 regeneratsioon. ✅

**50 000 kaardi valideerimine (seeds 1–50000, päris launchMission API):**
| Mõõdik | Tulemus |
|--------|---------|
| targetViolations | **0** (min 175.00004 km, seed 20632) |
| cityViolations | **0** (min 225.00011 km, seed 34470) |
| missingStarter | **0** |
| launchFailures | **0** |
| worstStarterRoute | 799.97 km (seed 26060) — max-of-mins, ≤800 ✅ |
| failedSeeds | [] |
| Keskmine aeg | 1.283 ms/kaart |
| Fallback'id | cityGrid 1807, targetGrid 0, starterPairGrid 1447, finalTargetReloc 1371, **regeneratsioone 6** |

**Holdout 5000 seed'i (deterministlik juhuslik sample vahemikust 106 294 – 9 992 356):**
| Mõõdik | Tulemus |
|--------|---------|
| Kõik violatsioonid | **0** |
| minTargetDist | 175.00046 km (seed 8187015) |
| minCityDist | 225.00043 km (seed 1454305) |
| worstStarterRoute | 790.70 km (seed 4638785) |
| Keskmine aeg | 1.305 ms/kaart |
| Regeneratsioone | 0 |

**Layout'de muutus vs eelmine generaator (seeds 1–50000, baidi-täpsus võrdlus):**
- **Muutunud: 6 seed'i** — `12220, 22896, 25095, 28069, 28805, 35736`
- Kõik 6 olid **varem vigased** kaardid, mille vana generaator vaikselt aktsepteeris (kinnitatud võrdlusega: just need seed'id, kus regeneratsioon käivitus).
- **49 994 / 50 000 (99.988%) layout'i on baidi-pealt identsed.**
- Vigaseid kaarte enne: 6/50000 (≈1/8333); pärast: **0**.

**Märkus seed reproduktiivsuse kohta:** varem kehtivate seed'ide kaardid ei muutu. Ainult varem vigased seed'id (6/50000) saavad uue (nüüd kehtiva) layout'i — see on tahtlik ja vältimatu parandus.

### Regression testid
`src/sim/starter-review002c.test.ts` — 9 testi: seed 22896 + kuus REVIEW-002B seed'i (764, 2201, 3612, 4442, 5804, 9467) läbivad `validateWorldMap` + päris `launchMission` API; determinism; `validateWorldMap` tuvastab tahtlikult rikutud invariandid (city/target spacing, side-of-front, zone coords, starter, count).

Bulk valideerimine eraldi käsuna: **`npm run validate:maps`** (`src/sim/mapgen.bulk.test.ts`, välja arvatud tavalisest `npm test`'ist `*.bulk.test.ts` mustriga).

---

## 3. ISSUE 2 — EN-ROUTE EXPOSURE JA LUURE MÄÄRAMATUS

### Algpõhjused
1. `computeSpatialExposure()` kasutas `knownStrength = knownAirDefense × confidence` — sama semantikaviga mis terminali riski puhul parandatud: confidence 0 → exposure 0 → tundmatu teekond näis ohutu.
2. `computeSpatialExposure()` kontrollis **peidetud** `t.zone.strength <= 0` enne known intel'i kasutamist — peidetud tegelik tugevus mõjutas mängijale kuvatavat hinnangut (hidden info leakage).
3. UI esitas hinnangut kui "kindlaid kaotusi" ("certain losses", "all drones lost", "negligible") — kuigi hinnang põhineb mittetäielikul luurel ja ruumilisel sampling'ul.
4. Lisaboonus: cache key sisaldas `intel.confidence`, mis decay'ib **iga tick** (0.0001/tick) — cache invalidiseerus pidevalt ka aktiivse mängu ajal.

### Parandus (`src/sim/engine.ts`)
- `computeSpatialExposure`: tsoon jäetakse vahele AINULT mängijale nähtava info põhjal (`destroyed` või `knownAirDefense <= 0`). `knownStrength = knownAirDefense` **ilma confidence korrutuseta**. Peidetud `zone.strength`'i ei loeta kuskil.
- `exposureCacheKey`: eemaldatud `zone.strength` ja `intel.confidence` — key katab nüüd TÄPSELT arvutuse sisendid. Confidence decay ei invalidiseeri enam cache'i (jõudlusvõit ka aktiivsel mängul).
- `presentEnRouteExposure(exposure, count, confidence)` uus signatuur → `{ level: 'unknown'|'low'|'moderate'|'high', estimatedLosses, progressToNext, allLostEstimated, confidence }`. Level läved: exposure <0.5 low, <1.5 moderate, ≥1.5 high; confidence <0.3 → alati 'unknown' (mitte kunagi "ohutu").
- Terminal risk (`estimateTerminalRisk`) jäi muutmata (Codex aktsepteeris).

### UI (`src/ui/MissionPanel.tsx` + `src/i18n.tsx`, EN+ET)
| Element | EN | ET |
|---------|----|----|
| Rea label | Estimated route exposure | Hinnanguline oht lennuteel |
| Tase | low / moderate / high | madal / mõõdukas / kõrge |
| Kaotused | `≈N est. losses` | `≈N hinnang. kaotused` |
| Ebapiisav luure | Data insufficient | Andmed puuduvad |
| Progress | `X% to first est. loss` | `X% esimese hinnang. kaotuseni` |

Eemaldatud eksitavad sildid: "certain losses", "All drones lost en route", "negligible". Terminal estimate + intel confidence read jäid eraldi (nagu REVIEW-002B).

### Testide muudatused (dokumenteeritud)
- `risk-review002.test.ts`: 1 test ("zero exposure: no AA zones on route") **asendatud** — algne versioon nullis peidetud `zone.strength`'i ja eeldas estimate'i nulliks, kodeerides keelatud hidden-info sõltuvust. Uus versioon nullib mängijale nähtava `knownAirDefense`'i + eraldi test tõestab, et peidetud strength'i muutmine estimate'i EI muuda.
- `risk-review002b.test.ts`: Issue 2B plokk uuendatud uuele API-le (`estimatedLosses`/`allLostEstimated`/`level`), algsed kontrolli-eesmärgid (läved, kogused, cap'id) säilitatud tugevamal kujul + uued unknown-level testid.
- `risk-review002c.test.ts` (**uus, 23 testi**): zero/partial/full intel, identical known defence erineva confidence'iga, hidden strength positive→zero ja zero→positive (cache cleared + warm), unknown never safe, threshold'id, kogused, cache invalidation ilma manuaalse clear'ita, terminal vs en-route separatsioon.
- Originaalne Codexi `review.test.ts` (11 testi): **muutmata**.

### Balance mõju: PUUDUB (verifitseeritud)
Bot policy'd (`src/sim/balance/policies.ts`) **ei kasuta** riski-hinnanguid — kinnitatud grep'iga. 36 Expert/Veteran kampaania agregaat on **identne** pre-balancing-001 baseline'iga: @60 **22W/1D/13T**, @120 **33W/3D/0T**.

---

## 4. ISSUE 3 — TESTIMISE INFRASTRUKTUUR

**3A — worstStarterRoute metric:** `src/sim/mapgenValidation.ts` (uus jagatud helper) — metric inicialiseeritakse 0-ks (oli Infinity mittetäieliku uuendusloogikaga), tracks MAXIMUM of each map's MINIMUM valid route + seed. Assertion'id: finite, >0, ≤800 (Shrike range), seed ≥1. Tulemus 50K peal: 799.97 km (seed 26060).

**3B — Portatiivsed output path'id:** `src/sim/testOutput.ts` — `DW_OUTPUT_DIR` env või `<repo>/.test-output/` (auto-mkdir, `path.join` → Windows+Linux). `.test-output/` lisatud `.gitignore`'i. Uuendatud `bench-review002.test.ts` ja `mapgen-review002.test.ts`. Enam pole ühtegi kõvakodeeritud `C:\` teed src/scripts/tests all (kinnitatud grep'iga).

**3C — Brauseri regressioonikomplekt repo's:** `tests/browser/DroneWars-browser-regression.py` + `README.md` + `npm run test:browser`. 12 kontrolli (14 PASS rida): 9 originaalset + 3 uut (idle-paused redraws = 0, FOB placement/relocation cancellation, risk UI ausus). Originaalid Codexi testid säilivad muutmata `C:\DroneWars-review-work\tests\`. Dev-hook'id (`__dwStore`/`__dwState`) on `import.meta.env.DEV` guard'iga — **verifitseeritud: production bundle `index-BcjtMbjA.js` EI sisalda `__dwStore`**.

**3D — Individuaalne kampaania artifact:** `balance-campaigns-expert36.json` (repo juur) — 36 Expert/Veteran kampaania kirjet: seed, difficulty, policy, outcome @60/@120, kestus (tick'id+minutid), allesjäänud linnad, hävitatud/kokku sihtmärgid, player/enemy missioonid, aborted missioonid, source commit, mapgen versioon. Kogumine: `npm run collect:baseline`. Agregaat identne baseline'iga. Varasem `balance-baseline-pre-balancing-001.json` jäi muutmata.

---

## 5. LÕPPVERIFIKATSIOON — KÕIK TULEMUSED

| Kontroll | Tulemus |
|----------|---------|
| `npm test` | ✅ **187/187** (13 faili; oli 156, +31 uut) |
| `npm run build` | ✅ PASS (bundle `index-BcjtMbjA.js`) |
| Originaal Codexi `review.test.ts` | ✅ 11/11 (fail muutmata) |
| Brauseri regressioonikomplekt | ✅ **14/14 PASS** (Chromium 161) |
| Performance benchmark | ✅ cold 0.10–0.60 ms, cached 0.005–0.016 ms (säilinud; cache key parandus parandas ka cached hiti määra) |
| 50 000 kaardi valideerimine | ✅ 0 violatsiooni (1.283 ms/kaart) |
| 5 000 holdout valideerimine | ✅ 0 violatsiooni (1.305 ms/kaart) |
| Layout võrdlus 1–50000 | ✅ 6 muutunud (kõik varem vigased), 99.988% identsed |
| 36-seed Expert võrdlus | ✅ identne: @60 22/1/13, @120 33/3/0 |
| `__dwStore` production bundle'is | ✅ EI ole (DEV-only guard töötab) |
| Pausil cancellation redraw | ✅ 272 joonistuskutset |
| Idle paused redraws | ✅ 0 kutset / 700 ms |
| 3D rünnakuvaade | ✅ EI avane ('attacking', 0 modali) |
| Launch dialoog ilma whoosh'ita | ✅ (`dlg-en-orders-received.mp3`) |

**Brauseri kontrolli detailid:** otsing ei käivita kiirklahve ✅; riski UI "ESTIMATED ROUTE EXPOSURE" + ei "certain" ✅; madal luure → "Data insufficient" ✅; murdarvuline kogus 1.5 tagasi lükatud ✅; kaart nähtav 1366×650 / 1024×768 / 390×844 ✅; FOB ehitusrežiimi tühistamine UI-s ✅; relokatsioon: vigane asukoht (100,100) tagasi lükatud + positsioon muutmata, kehtiv (1306,200) aktsepteeritud constructionTicks=900 ✅; New Scenario pärast kaotust klõpsatav ✅.

---

## 6. MUUDETUD / LISATUD FAILID

| Fail | Muudatus |
|------|----------|
| `src/sim/mapgen.ts` | validateWorldMap + bounded deterministic regeneration wrapper + mapgenStats |
| `src/sim/engine.ts` | computeSpatialExposure (hidden info + confidence eemaldatud), exposureCacheKey, presentEnRouteExposure uus API, INTEL_CONFIDENCE_THRESHOLD |
| `src/ui/MissionPanel.tsx` | Uus aus en-route esitus (level + ≈hinnangulised kaotused + data insufficient) |
| `src/i18n.tsx` | Uued/värskendatud võtmed EN+ET (cc.enRouteThreat, cc.moderate, cc.high, cc.estimatedLosses, cc.toFirstLoss, cc.enRouteLossesHint); eemaldatud cc.allLostEnRoute/cc.certainLosses/cc.negligible |
| `src/sim/mapgenValidation.ts` | **Uus:** jagatud valideerimisloogika + 3A metric fix |
| `src/sim/testOutput.ts` | **Uus:** portatiivne test-väljund (3B) |
| `src/sim/mapgen.bulk.test.ts` | **Uus:** 50K + 5K holdout bulk valideerimine (`npm run validate:maps`) |
| `src/sim/starter-review002c.test.ts` | **Uus:** 9 regression testi (22896 + 6 seed'i + validateWorldMap) |
| `src/sim/risk-review002c.test.ts` | **Uus:** 23 riski korrektsuse testi |
| `src/sim/balance/collect-baseline.bulk.test.ts` | **Uus:** 36 kampaania artifact'i koguja (`npm run collect:baseline`) |
| `src/sim/mapgen-review002.test.ts` | 3A/3B fix'id + bulk eraldatud, smoke range 1–1000 |
| `src/sim/bench-review002.test.ts` | 3B portatiivne output |
| `src/sim/risk-review002.test.ts` | 1 test asendatud (dokumenteeritud, vt §3) |
| `src/sim/risk-review002b.test.ts` | 2B plokk uuele API-le (dokumenteeritud, vt §3) |
| `tests/browser/DroneWars-browser-regression.py` | **Uus:** konsolideeritud brauseri suite (3C) |
| `tests/browser/README.md` | **Uus:** käivitusjuhend |
| `balance-campaigns-expert36.json` | **Uus:** individuaalsed kampaania kirjed (3D) |
| `package.json` | test exclude `*.bulk.test.ts`; validate:maps; collect:baseline; test:browser |
| `.gitignore` | `.test-output/` |

---

## 7. ALLESJÄÄNUD PIIRANGUD JA TEHNILINE VÕLG

1. **Regeneratsiooni teoreetiline piir:** 24 katset; kui kõik ebaõnnestuvad, viskab generateWorld vea (mitte vaikset vigast kaarti). Praktiliselt mõõdetud ebaõnnestumise määr ~1/8333 katse kohta → 24 järjestikuse ebaõnnestumise tõenäosus on tühine, aga mitte matemaatiliselt null. Alternatiiv (garanteeritud konstruktsioon viimase abinõuna) on võimalik tulevase iteratsiooni teema.
2. **worstStarterRoute 799.97 km (seed 26060)** on väga lähedal 800 km piirile — kaart on kehtiv, aga starter on napilt ulatuses. See on olemasoleva disainiküsimus (Shrike range vs kaardi mõõtmed), mitte generaatori viga; balancing-projekt võib seda vaadata.
3. **Confidence threshold 0.3** on heuristiline (nagu REVIEW-002B-s); võiks tulevikus olla konfigureeritav.
4. **Terminal estimate täpsus** sõltub endiselt knownAirDefense hinnangu veast (±0.25 generatsioonil) — tahtlik fog-of-war disain.
5. **balance.test.ts** (full policy matrix) võtab endiselt ~170 s tavalises `npm test`'is; soovi korral saab ka selle `*.bulk.test.ts` alla viia.
6. Brauseri suite eeldab lokaalset Python+Playwright seadistust; CI integratsioon (nt GitHub Actions) on tulevase töö teema.

---

## 8. COMMITID, TAG'ID JA DEPLOY

- Baseline: `e3f42e4` (tag `review-002c-baseline`, branch `checkpoint-pre-review-002c`)
- Parandused committ'itud loogiliste gruppidena (mapgen fix → risk fix → testinfra → artifact+raport)
- Uus tag: **`technical-baseline-002c`**
- Varasem tag `pre-balancing-001` säilitatud muutmata
- **DEV:** deploy'itud — https://dronewars-dev.pages.dev
- **GitHub:** push'itud (main + tag) Codexi sõltumatuks review'ks
- **LIVE:** EI deploy'itud — ootab owner'i heakskiitu
- Balancing-projekti EI alustatud (owner otsus: postponed kuni uute gameplay funktsioonide disainini)
