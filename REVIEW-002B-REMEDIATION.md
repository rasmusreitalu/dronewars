# DRONEWARS — REVIEW-002B REMEDIATION — LÕPPARUANNE

**Kuupäev:** 2026-03-29
**Review alus:** commit `057a654` (Codex REVIEW-002B verification)
**Baseline checkpoint:** branch `checkpoint-pre-review-002b`, tag `review-002b-baseline` @ `001089d`
**Lõpp-commit:** `911a7bc` (+ aruande commit)
**Pre-balancing tag:** `pre-balancing-001`
**Deploy:** DEV ONLY — LIVE ootab owner'i heakskiitu

---

## 1. KOKKUVÕTE

Mõlemad REVIEW-002B probleemid lahendatud ja sõltumatult verifitseeritud:

| Probleem | Prioriteet | Staatus |
|----------|-----------|---------|
| Issue 1 — Invalid starter opportunity (sirge kaugus ≠ route pikkus) | P2 | **FIXED & VERIFIED** |
| Issue 2A — Terminal risk korrutatud confidence'iga (unknown ≈ safe) | P2 | **FIXED & VERIFIED** |
| Issue 2B — Exposure esitatud kui statistiline "expected losses" | P2 | **FIXED & VERIFIED** |

**Gameplay balancing EI tehtud.** Kõik gameplay parameetrid muutmata. 3D rünnakuvaade jäi välja lülitatuks. Audio otsused muutmata.

---

## 2. ISSUE 1 — INVALID STARTER OPPORTUNITY

### Algpõhjus
Mapgen'i starter opportunity valideerimine kasutas sirget `Math.hypot()` kaugust, aga engine kasutab kumerat route'i (`buildRoute` lisab midpoint offset'i kuni 150km). Tulemus: 6 seed'i läbisid sirge kauguse testi (≤800km), aga tegelik route ületas 800km → ükski Shrike launch ei õnnestunud.

| Seed | Sirge kaugus | Tegelik route | Shrike range |
|------|-------------|---------------|--------------|
| 764 | 763.67 km | 801.41 km | 800 km ❌ |
| 2201 | 773.63 km | 817.69 km | 800 km ❌ |
| 3612 | 761.40 km | 817.12 km | 800 km ❌ |
| 4442 | 773.96 km | 827.67 km | 800 km ❌ |
| 5804 | 792.59 km | 829.58 km | 800 km ❌ |
| 9467 | 791.45 km | 805.81 km | 800 km ❌ |

### Parandus

**Jagatud route geomeetria moodul** (`src/sim/routeGeometry.ts`):
- `dist`, `cumLengths`, `pointAtRoute` — puhtad funktsioonid
- `buildRouteFromPoints(launchPts, targetPos)` — sama kumer geomeetria mida engine kasutab
- `routeLengthFromPoints(launchPts, targetPos)` — tegelik route pikkus
- EI impordi engine'i ega mapgen'i — circular dependency välditud

**engine.ts:** `buildRoute` delegeerib nüüd `buildRouteFromPoints`'ile. Lokaalsed `dist`/`cumLengths`/`pointAtRoute` eemaldatud, asendatud importidega.

**mapgen.ts:** starter valideerimine kasutab nüüd `routeLengthFromPoints` (tegelik kumer route) mitte `Math.hypot` (sirge). Final fallback grid-search hindab kandidaate route pikkuse järgi.

### Tulemused

**6 seed'i enne/pärast:**
| Seed | Enne (launchMission) | Pärast (launchMission) |
|------|---------------------|------------------------|
| 764 | 0 успешных | ✅ ≥1 успешный |
| 2201 | 0 | ✅ ≥1 |
| 3612 | 0 | ✅ ≥1 |
| 4442 | 0 | ✅ ≥1 |
| 5804 | 0 | ✅ ≥1 |
| 9467 | 0 | ✅ ≥1 |

**10,000-map valideerimine (seeds 1–10000):**
```
targetViolations: 0    (min 175.0003 km)
cityViolations:   0    (min 225.0016 km)
missingStarter:   0    (route-põhine kontroll)
launchFailures:   0    (reaalne launchMission API)
failedSeeds:      []
avgMsPerMap:      2.59
```

**Holdout valideerimine (seeds 10001–12000, 2000 seed'i):**
```
targetViolations: 0    (min 175.0036 km)
cityViolations:   0    (min 225.0004 km)
missingStarter:   0
launchFailures:   0
failedSeeds:      []
avgMsPerMap:      2.76
```

**Layout muutused:** fallback'id käivitusid varem ~29/1000 seed'il (city spacing). Nüüd kasutavad need seed'id route-põhist valideerimist. Ülejäänud seed'id (99.7%) on identsed eelmise versiooniga.

### Regression testid
`src/sim/starter-review002b.test.ts` — 9 testi:
- Iga 6 seed'i kohta: vähemalt üks Shrike launch õnnestub reaalse API kaudu
- routeLengthFromPoints ≤ 800 ⟺ launchMission õnnestub (API consistency)
- Kumer route ≥ sirge kaugus (geomeetria sanity check)

---

## 3. ISSUE 2A — TERMINAL RISK (confidence korrutus)

### Algpõhjus
`estimateTerminalRisk()` tagastas `knownAirDefense × intel.confidence`. See tähendas:
- Confidence 0 → displayed risk 0 → unknown target näib täiesti ohutu
- Confidence vähendamine vähendab automaatselt näidatud ohtu
- Codex'i näide: tegelik 63.49%, known 69.60%, confidence 70.43% → kuvatud 49.02% (vale)

### Parandus
`estimateTerminalRisk()` tagastab nüüd `Math.min(0.95, knownAirDefense)` — **ilma confidence korrutuseta**. Confidence kuvatakse UI-s eraldi real.

UI käitumine:
- Confidence ≥ 0.3: `≈XX%` (õhutõrje hinnanguline tugevus)
- Confidence < 0.3: `Andmed puuduvad` / `Data insufficient`
- Confidence kuvatakse alati eraldi: `Luureandmete usaldusväärsus: XX%`

Täieliku ja täpse luure korral (knownAirDefense == airDefense, confidence == 1) kattub kuvatud hinnang engine'i tegeliku interception roll'iga (kaasaarvatud 0.95 cap).

### Varjatud info leke — EI
Test kinnitab: hidden `airDefense` muutmine (0.5 → 0.9) EI muuda kuvatud hinnangut, kui player-visible intel (`knownAirDefense`, `confidence`) jääb samaks.

---

## 4. ISSUE 2B — EN-ROUTE EXPOSURE ESITUS

### Algpõhjus
UI nimetas accumulated counter'it "Expected losses en route" ja näitas `X.XX / N`. Aga 0.34 exposure EI tähenda 0.34 statistilist eeldatavat kaotust — engine eemaldab drooni deterministlikult iga kord kui counter ületab täisarvu.

### Parandus
Uus funktsioon `presentEnRouteExposure(exposure, count)`:
- `certainLosses` = `min(count, floor(exposure))` — terved droonid mis KINDLASTI kaovad
- `progressToNext` = murdosa järgmise kaotuse läveni (0..1)
- `allLost` = exposure ≥ count

UI kuvab:
- `0 certain losses` → `XX% to first loss` / `XX% esimese kaotuseni`
- `N certain losses (XX%)` → `N kindlat (XX%)`
- `All drones lost en route` / `Kõik droonid kaovad teel`

Kaotused ei ületa kunagi valitud missiooni suurust (cap count'ini).

### Uued i18n võtmed (EN + ET)
| Key | EN | ET |
|-----|-----|-----|
| `cc.enRouteThreat` | Threat en route | Oht lennuteel |
| `cc.allLostEnRoute` | All drones lost en route | Kõik droonid kaovad teel |
| `cc.certainLosses` | certain | kindlat |
| `cc.toFirstLoss` | to first loss | esimese kaotuseni |
| `cc.terminalRisk` | AA defence estimate | Õhutõrje hinnanguline tugevus |
| `cc.intelConfidence` | Intel confidence | Luureandmete usaldusväärsus |
| `cc.dataInsufficient` | Data insufficient | Andmed puuduvad |
| `cc.low` | low | madal |

---

## 5. PHASE C — REGRESSION TESTID

`src/sim/risk-review002b.test.ts` — 19 testi:

**Terminal risk:**
- Full intelligence → estimate = knownAirDefense (cap 0.95)
- Partial intelligence → estimate EI vähene confidence'iga
- Zero intelligence → estimate EI ole 0 (unknown ≠ safe)
- Identical knownAirDefense + erinev confidence → sama estimate
- Hidden airDefense muutus → displayed estimate EI muutu (no leak)
- Destroyed target → 0

**En-route exposure:**
- Vahetult alla läveni (0.99) → 0 certain losses, 99% progress
- Vahetult üle läveni (1.01) → 1 certain loss
- Täpselt lävel (1.0) → 1 certain loss, 0 progress
- Mitu läve (3.7) → 3 certain losses, 70% progress
- Exposure > count → all lost, capped at count
- Erinevad missiooni kogused → erinevad tulemused sama exposure'iga
- Certain losses ei ületa kunagi count'i

**Separatsioon ja cache:**
- Terminal risk ja en-route exposure on sõltumatud väärtused
- Intel muutus invalidiseerib exposure cache'i
- Hidden zone strength muutus EI mõjuta estimate'i (intel-põhine)

---

## 6. VERIFIKATSIOONİ TULEMUSED

| Test | Tulemus |
|------|---------|
| `npm run build` | ✅ PASS |
| `npm test` | ✅ **156/156** (was 127; +29 uut) |
| Original Codex `review.test.ts` | ✅ 11/11 (muutmata) |
| `DroneWars-check.mjs --quick --diagnostics` | ✅ Kõik PASS (citiesBelow225: 0) |
| `DroneWars-check.mjs --extra` | ✅ Balance unchanged |
| Browser regression (review002b) | ✅ **9/9** |
| Performance benchmark | ✅ Cold 0.06–0.47ms, cached ~0.01ms (säilinud) |
| 10,000-map validation | ✅ 0/0/0/0 violations |
| Holdout 2,000-map validation | ✅ 0/0/0/0 violations |
| 6-seed starter regression | ✅ 9/9 |

### Brauseritesti infrastruktuuri parandus
Vite dev HMR timestamp'id tekitavad eraldi mooduli instantsi, mistõttu prototype patch'imine Playwright'ist oli ebausaldusväärne. Lahendus: App.tsx eksponeerib dev-režiimis `window.__dwStore` ja `window.__dwState` (import.meta.env.DEV guard). Browser test uuendatud seda hook'i kasutama. See on testitaristu parandus, mitte mängu funktsioon.

### REVIEW-001/002 fix'id säilinud
- ✅ Pausil cancellation redraw (272 joonistuskutset)
- ✅ 3D rünnakuvaade EI avane ('attacking', 0 modal)
- ✅ Launch dialoog ilma whoosh'ita
- ✅ New Scenario pärast defeat'i klikitav
- ✅ Small-screen map nähtav (359×240)
- ✅ Text input keyboard handling
- ✅ Fractional quantities rejected
- ✅ Repair crew release
- ✅ Bot duplicate-order prevention (aborted: 0)

---

## 7. PHASE D — PRE-BALANCING BASELINE

**Tag:** `pre-balancing-001`
**Commit:** `911a7bc`
**Artifact:** `balance-baseline-pre-balancing-001.json` (repo's) + `C:\DroneWars-review-work\pre-balancing-001-baseline.json`

### Veteran Expert — 36 fixed seeds (12 base + 24 extra)

| Aken | Victories | Defeats | Timeouts |
|------|-----------|---------|----------|
| 60 min (36000 tick'i) | 22 | 1 | 13 |
| 120 min (72000 tick'i) | 33 | 3 | 0 |

**Võrdlus REVIEW-002 baseline'iga:** identne. Mapgen'i parandused (route-põhine starter valideerimine) ei muutnud balance tulemusi mõõdetud seed'idel.

### Baseline parameetrid
- **Seeds:** 1, 7, 11, 21, 42, 55, 66, 77, 88, 99, 123, 777 + 1001–1024
- **Policies:** novice, average, expert, turtle, rush, tech-lance, shrike-rush, speed-raider
- **Difficulties:** recruit, veteran, commander
- **Time limits:** 36000 tick'i (60 min), 72000 tick'i (120 min)
- **Mapgen version:** REVIEW-002B (route-geometry starter validation + deterministic fallbacks)

---

## 8. MUUDETUD FAILID

| Fail | Muudatus |
|------|----------|
| `src/sim/routeGeometry.ts` | **Uus:** jagatud puhas route geomeetria |
| `src/sim/engine.ts` | buildRoute delegeerib routeGeometry'le; estimateTerminalRisk ilma confidence korrutuseta; presentEnRouteExposure; getIntelConfidence |
| `src/sim/mapgen.ts` | Starter valideerimine kasutab routeLengthFromPoints; final fallback hindab route pikkuse järgi |
| `src/sim/index.ts` | Ekspordib routeGeometry |
| `src/ui/MissionPanel.tsx` | Uus riski esitus: certain losses + progress, terminal estimate + confidence eraldi |
| `src/i18n.tsx` | Uued võtmed EN+ET (cc.enRouteThreat, cc.intelConfidence, cc.dataInsufficient jne) |
| `src/App.tsx` | Dev-only `window.__dwStore` / `window.__dwState` E2E hook |
| `src/sim/starter-review002b.test.ts` | **Uus:** 9 starter regression testi |
| `src/sim/risk-review002b.test.ts` | **Uus:** 19 risk correctness testi |
| `src/sim/mapgen-review002.test.ts` | Uuendatud: launchMission API valideerimine + holdout |
| `balance-baseline-pre-balancing-001.json` | **Uus:** versioned pre-balancing baseline artifact |

---

## 9. ALLESJÄÄNUD PIIRANGUD

1. **Confidence threshold (0.3) on heuristiline:** alla selle kuvatakse "Andmed puuduvad". Threshold võiks olla konfigureeritav, aga praegune väärtus põhineb intel decay määrä (0.0001/tick) ja satellite interval'l (1500 tick'i).

2. **Terminal estimate täpsus sõltub intel kvaliteedist:** knownAirDefense on hinnang (võib erineda tegelikust airDefense'st kuni ±0.25). See on tahtlik fog-of-war disain, mitte bug.

3. **Browser test hook on dev-only:** `window.__dwStore` eksisteerib ainult `import.meta.env.DEV` korral. Production build'is hook'i pole.

4. **Route geometry offset on deterministlik aga meelevaldne:** `150 * sin(x*0.004 + y*0.005)` annab kuni ±150km kõrvalekalde sirgest. See on mängu disain (kumerad teekonnad), mitte arvutusviga.

---

## 10. COMMITID JA DEPLOY

```
911a7bc REVIEW-002B: Add dev-only __dwStore E2E hook
<eelmine> REVIEW-002B Issue 2: Honest risk display
<eelmine> REVIEW-002B Issue 1: Starter opportunity uses actual route geometry
001089d Map visuals (baseline)
```

- **DEV:** deploy'itud — https://dronewars-dev.pages.dev
- **GitHub:** push'itud Codex'i sõltumatuks review'ks
- **LIVE:** EI deploy'itud — ootab owner'i heakskiitu
- **Tag:** `pre-balancing-001` loodud
