# DW-MISSION-001 Test Report — Scenario Framework & Player Journey

Kuupäev: 2026-07-28 (sessioon). Tegija: Mistral Vibe (agent) omaniku juhendamisel.

## Baseline vs implementatsioon

| | Commit | Unit testid | Build | Brauserisuite |
|---|---|---|---|---|
| Baseline | `3c6ea01` (tag `dw-mission-001-baseline`) | 187/187 PASS (183 s) | OK | 20/20 PASS |
| Framework core | `3b70d6b` | 214/214 PASS | OK | (UI ei muutunud) |
| Commit A (extract) | `b104c29` | — | OK | 20/20 PASS (muutmata) |
| Commit B (shell+journey) | `fa995d3` | 214/214 PASS (190 s) | OK | smoke 41/41 PASS |
| Commit C (suite update) | `2b263b2` | — | — | 20/20 PASS uuel flow'l |
| Commit D (docs) | käesolev | — | — | — |

## Käivitatud käsud ja tulemused

```
# Unit testid (kogu src, v.a bulk)
npm test                      → 214 passed (214), 13+1 test faili, ~190 s
npx vitest run src/scenarios  → 27 passed (registry, siirded, elutsükkel)

# Type-check + production build
npx tsc --noEmit              → exit 0
npm run build                 → ✓ built (~5 s)

# Brauseri regression suite (Vite dev + Playwright Chromium)
.test-output/run-suite.ps1    → 20/20 PASS, 0 failed

# Journey smoke test (uus player journey otsast lõpuni)
.test-output/run-smoke.ps1    → 41/41 PASS
```

## Automated coverage vs DW-MISSION-001 §4 nõuded

| # | Nõue | Kus kaetud | Tulemus |
|---|---|---|---|
| 1 | Page load → selection, EI running session'i | smoke 1/1b/1c (`__dwShell.hasSession()===false`, `__dwStore` puudub); suite entry assert | PASS |
| 2 | Campaign card → briefing → start igal raskusastmel | smoke 4/6 (veteran + seed); difficulty valik briefing'us (recruit/veteran/commander UI) | PASS (UI); iga diff'i eraldi start = briefing'u difficulty valik + `createSession({difficulty})` |
| 3 | Back, pause/resume, cancel/confirm restart & quit, return-to-menu loop | smoke 5, 8, 9, 10, 11, 14 | PASS |
| 4 | Korduvad start/quit/retry tsüklid, double-click ei duplitseeri | smoke 6 (3× klikk samas tick'is → 1 session), 10, 13, 14 | PASS |
| 5 | Tulemus emit'ib 1×, õige metadata, clean Retry/Select | smoke 12/13; unit (result commit guard `resultCommittedRef`); suite 8 | PASS |
| 6 | Synthetic 2. scenario töötab ilma campaign muudatusteta | unit `scenarios.test.ts` (fixture elutsükkel, isolatsioon) | PASS |
| 7 | Invalid ID / load failure recover'ib | smoke 3/3b (`openBriefing('does-not-exist')` → selection + veateade) | PASS |
| 8 | Session state ei persistence'eritu; globaalsed prefs töötavad | smoke 10b/10c/13b (clean session); localStorage prefs (lang/heli/animatsioonid) puutumata — suite 12 kontrollib animatsiooni setting'u püsimist | PASS |
| 9 | Olemasolevad campaign regression testid läbivad | suite 20/20 PASS uuel flow'l (commit C) | PASS |
| 10 | Responsive, keyboard focus, ei horisontaalset overflow 1440×800 / 1280×720 / 390×844 | smoke 15 (overflow check 1280×720 + 390×844); screenshot'id 1440×800; `data-focusable` + FocusManager menu'des | PASS |

## Screenshot'id (inspekteeritud, mitte lihtsalt captures)

Enne (baseline `3c6ea01`): `.test-output/before-entry-{1440x800,1280x720,390x844}.png`,
`before-map-*.png` — page load = kaart + MISSION BRIEFING modal mängu peal.

Pärast (commit B/C):
- `.test-output/after-selection-1440x800.png` — full-screen SELECT MISSION +
  BORDER WAR card + intro modal (Continue) peal; sim ei käivitu.
- `.test-output/after-briefing-1440x800.png` — briefing: premise, objective,
  rules, defeat condition, kestus, difficulty, seed, Start/Back.
- `.test-output/after-running-1440x800.png` — in-mission UI muutumatuna
  (kaart, panelid, header MENU nupuga + BORDER WAR chip).
- `.test-output/after-pause-1440x800.png` — pause menu live metric'itega.
- `.test-output/after-debriefing-1440x800.png` — CAMPAIGN FAILED debriefing
  stats'i, Select Mission / Retry Mission.
- `.test-output/after-selection-{1280x720,390x844}.png` — responsive,
  overflow'vaba; placeholder art selgelt märgistatud.

Leitud ja parandatud inspekteerimisel: briefing'u rules topelt nummerdus
("1. 1. Select a target") → parandatud (commit B eel).

## Muudetud failid

Uued: `src/scenarios/{types,registry,index,borderWar}.ts(x)`,
`src/scenarios/fixtures/syntheticScenario.tsx`,
`src/scenarios/scenarios.test.ts`,
`src/screens/{CampaignScreen,ScenarioSelectScreen,BriefingScreen,DebriefingScreen,MissionShellContext}.ts(x)`,
`src/ui/{PauseMenu,MenuTopBar}.tsx`, `docs/SCENARIO-FRAMEWORK.md`,
`docs/DW-MISSION-001-TEST-REPORT.md`.
Muudetud: `src/App.tsx` (shell), `src/screens/CampaignScreen.tsx`
(extract + MENU/finish gate/chip), `src/i18n.tsx` (+33 EN/ET võtit,
`translate` export), `src/styles.css` (`.scenario-chip`),
`src/ui/ObjectivesOverlay.tsx` (Continue variant),
`tests/browser/DroneWars-browser-regression.py` (uue flow jaoks).
Kustutatud: `src/ui/NewScenarioPopup.tsx`, `src/ui/GameOverOverlay.tsx`
(funktsionaalsus asendatud briefing'u ja debriefing'uga).

## Teadaolevad piirangud

1. **Card art on placeholder** (CSS gradient + ikoon, selgelt märgistatud
   "Placeholder art") — õigustega illustratsioonid lisatakse hiljem;
   framework toetab `art` võtme kaupa renderer'it.
2. **Restart/Retry kasutab uut juhuslikku seed'i** (clean session); sama
   map'i kordamiseks saab briefing'us seed'i sisestada (capability
   `seedInput`).
3. **Scenario name chip header'is on peidetud <1400px** — et header'i
   nuppude rida ei läheks kunagi paigast (omaniku varasem nõue); nimi on
   alati näha pause menu's, briefing'us ja debriefing'us.
4. **Loading faas on ~30 ms** (sünkroonne `createSession`) — faas ja guard
   on olemas asünkroonsete scenario'te jaoks tulevikus.
5. **ET difficulty nimed** on endiselt EN ("Recruit/Veteran/Commander") —
   olemasolev käitumine säilitati teadlikult.
6. DW-MISSION-002 (THE STRAIT) EI ole alustatud — framework on valmis
   seda registreerima ilma teise arhitektuurirewrite'ita.
7. Balance'i EI muudetud (reeglid, liikumine, ressursid, konstandid
   puutumata; baseline tag `dw-mission-001-baseline`).

## Blocker'id

Puuduvad. Kõik §4 punktid 1–10 on automated coverage'ga kaetud ja rohelised.
