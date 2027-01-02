# DroneWars Scenario Framework (DW-MISSION-001)

Juhend arendajale: kuidas lisada DroneWars'i uus mängitav missioon
(scenario) ilma common shell'i, clock'i või debriefing'ut muutmata.

## Arhitektuur lühidalt

```
App.tsx (shell)                  scenario definition (registry)
├── phase machine                ├── card meta (nimi, premise, kestus, art)
│   selection → briefing →       ├── briefing (objective, rules, defeat)
│   loading → running ⇄ paused   ├── difficulties + capability lipud
│        → finished              └── createSession() → MissionSession
├── täpselt ÜKS session korraga       ├── subscribe / getHud / getResult
├── double-click guard               ├── pause / resume / isPaused (optional)
├── tulemus commit'itakse 1×         ├── dispose()
└── recovery menu'sse vigade korral  └── Screen (scenario enda in-mission UI)
```

- **Shell omab**: menu/briefing navigeerimist, session'i elutsüklit, clock'i
  (session'i sees), pause/confirmation flow'd, tulemuse käitlemist, disposal'i.
- **Scenario omab**: reegleid, andmeid, oma in-mission screen'i, metric'eid,
  terminal result'i. Shell EI key'edi loogikat scenario ID järgi — ainult
  `MissionSession` interface + capability lipud.

## Võtmefailid

| Fail | Roll |
|---|---|
| `src/scenarios/types.ts` | `ScenarioDefinition`, `MissionSession`, `MissionResult`, `MissionHud`, `ShellPhase` + valideeritud siirded (`canTransition`), `FinishGatedSession` |
| `src/scenarios/registry.ts` | `ScenarioRegistry` (class + shared `scenarioRegistry`); valdideerimine, duplikaat-ID kaitse, tundmatu ID → `undefined` |
| `src/scenarios/index.ts` | **ÜKS koht**, kus playable stsenaariumid registreeritakse |
| `src/scenarios/borderWar.tsx` | Olemasolev kampaania adapteri taga (ID `border-war`, "Border War" / "Piirisõda") — näidis-adapter |
| `src/scenarios/fixtures/syntheticScenario.tsx` | Kahjutu counter-fixture testideks — **EI** ole playable card |
| `src/screens/*` | Shell'i ekraanid: `ScenarioSelectScreen`, `BriefingScreen`, `DebriefingScreen`, `MissionShellContext` |
| `src/ui/PauseMenu.tsx` | Konsistentne pause menu (Resume/Restart/Quit/Settings + kinnitused) |
| `src/screens/CampaignScreen.tsx` | Border War'i in-mission UI (endine App'i sisu) |

## Kuidas lisada uus missioon

1. **Kirjuta `ScenarioDefinition`** (vt `borderWar.tsx` näidisena):
   - `id`: stabiilne sisemine ID (nt `'the-strait'`).
   - `card`: `name`/`premise`/`duration` (kõik `LocalizedText` = `{en, et}`) +
     `art` võti. Card art on hetkel selgelt märgistatud placeholder
     (`ScenarioSelectScreen.tsx` → `ART` map) — lisa oma võti sinna või
     asenda õigustega pildiga.
   - `briefing`: `objective`, `rules[]`, `defeatCondition` (kõik EN+ET).
   - `difficulties`: shared identifier'id (`'recruit' | 'veteran' | 'commander'`).
     Iga scenario defineerib oma konfiguratsiooni — väärtused EI ole
     automaatselt vahetatavad.
   - `capabilities`: lippud, mida common UI austab (hetkel `seedInput`).
   - `createSession({difficulty, seed})`: tagasta `MissionSession`.

2. **Implementeri `MissionSession`**:
   - `subscribe(listener)` — telli uuendused; tagasta unsubscribe.
   - `getHud(lang)` — jooksvad metric'id (pause menu kuvab neid).
   - `getResult(lang)` — `MissionResult | null`; null = missioon kestab.
     Shell pollen'b seda subscribe'i kaudu ja commit'ib tulemuse **ühe korra**.
   - `pause?() / resume?() / isPaused?()` — optional capability pause menu
     jaoks; peavad olema **idempotentsed** (shell otsustab `isPaused`'i
     põhjal, kas tema pausi sim'i ise).
   - `dispose()` — vabasta KÕIK session-scoped ressursid: clock/loop
     (`store.stopLoop()`), listenerid, pending callback'id, UI valikud.
     Peab olema idempotentne.
   - `Screen` — scenario enda in-mission React component
     (`ComponentType<{ session: MissionSession }>`). Shell renderdab selle
     `MissionShellContext.Provider` sees; context annab `scenarioName` +
     `onOpenPauseMenu`.

3. **Kui tulemus sõltub in-mission UI-st** (nt modal'id peavad enne
   debriefing'ut saama kinnitatud): implementeri `FinishGatedSession`
   (`openFinishGate()`) — `getResult` tagastab null'i kuni gate on avatud.
   Vt `borderWar.tsx` (city loss modal'id) ja `CampaignScreen.tsx`
   (gate'i avamine).

4. **Registreeri** `src/scenarios/index.ts`-s:
   ```ts
   import { myScenario } from './myScenario'
   if (!scenarioRegistry.has(myScenario.id)) scenarioRegistry.register(myScenario)
   ```
   Valideerimine (`validateScenarioDefinition`) viskab vea vigase
   definitsiooni või duplikaat-ID korral. Tundmatu ID → shell recover'ib
   selection'isse veateatega.

## State ownership

- **Session state** (map, missioonid, skoori jne) elab session'i sees
  (Border War: `GameStore`). Ei persistence'erita — refresh/quit/restart
  kustutab. Globaalsed eelistused (keel, heli, animatsioonide lüliti
  localStorage's) on eraldi ja neid EI tohi sessiooni lõpetamisel puhastada.
- **UI state** (valikud, overlay'd) elab scenario screen'i sees; uus
  session = värske mount = stale state'i ei pärita.
- **Shell state** (phase, active scenarioId, session viide, tulemus) elab
  `App.tsx`-s. Faasisiirded valideeritakse `canTransition`'iga
  (`types.ts` → `TRANSITIONS`).

## Difficulty

Shared identifier'id: `'recruit' | 'veteran' | 'commander'` (label'id
`diff.*` i18n võtmetes). Briefing kuvab `def.difficulties` nimekirja; iga
scenario annab oma konfiguratsiooni `createSession`'ile. Border War kasutab
olemasolevat `DIFFICULTY` config'i (`src/sim`) — balance'i ei muudeta.

## Metrics ja terminal result

- Scenario defineerib oma metric label'id ja formatting'u
  (`getHud` / `getResult().stats`) — shell EI sunni kõiki campaign'i
  objective count'i vormi.
- `MissionResult`: `outcome` ('victory'|'defeat'), `reason`, `stats[]`,
  `summary`. Debriefing kuvab selle + scenario nime + difficulty +
  sessiooni kestuse; **Retry** = clean session sama scenario+difficulty,
  **Select Mission** = tagasi valikusse. Lõppenud simulatsiooni ei resuumita.

## Cleanup checklist (dispose)

- [ ] clock/loop peatatud (`stopLoop`)
- [ ] store/listener subscription'id eemaldatud
- [ ] pending timer'id/callback'id tühistatud
- [ ] UI valikud/overlay'd unmount'uvad (screen'i unmount)
- [ ] audio eventlistenerid ei leki (screen'i effect cleanup)
- [ ] globaalsed eelistused (localStorage) PUUTUMATA
- [ ] `dispose()` idempotentne

## Näide: kahjutu synthetic objective

`src/scenarios/fixtures/syntheticScenario.tsx` on töötav näidis: counter,
mis jõuab 3-ni → victory tulemus. See tõestab, et uus scenario töötab
**ilma campaign-spetsiifiliste muudatusteta**. Fixture EI ole
registreeritud playable card'ina — testid (`src/scenarios/scenarios.test.ts`)
registreerivad selle enda isoleeritud `ScenarioRegistry` instantsi.

Minimaalne scenario skelet:

```ts
export const myScenario: ScenarioDefinition = {
  id: 'my-scenario',
  card: {
    name: { en: 'My Scenario', et: 'Minu stsenaarium' },
    premise: { en: '...', et: '...' },
    duration: { en: '30 min', et: '30 min' },
    art: 'my-scenario', // lisa ART map'i ScenarioSelectScreen'is
  },
  briefing: {
    objective: { en: '...', et: '...' },
    rules: [{ en: '...', et: '...' }],
    defeatCondition: { en: '...', et: '...' },
  },
  difficulties: ['veteran'],
  capabilities: {},
  createSession: ({ difficulty, seed }) => new MySession(difficulty, seed),
}
```

## Testimine

- Unit: `npx vitest run src/scenarios` (registry, siirded, session
  elutsükkel, isolatsioon, idempotentne dispose).
- Journey E2E: `.test-output/smoke-journey.py` (41 check'i: selection ilma
  sessionita, invalid ID recovery, double-click guard, pause/restart/quit
  kinnitused, forced defeat → debriefing → retry, repeated cycles,
  responsive 1280×720 / 390×844).
- Campaign regression: `tests/browser/DroneWars-browser-regression.py`
  (20 check'i) — käivita `run-suite.ps1` mustriga (Vite + Playwright).
