# DroneWars – Disainidokument

Brauseripõhine strateegiamäng, kus mängija juhib imaginaarse riigi droonivägesid aktiivses konfliktis oluliselt suurema vastasega. Põhitegevus toimub planeerimisvaadetes (command center), lisaks kaardivaade reaalajas (ja kiirendatult) liikuvate droonidega ning 3D vaade rünnakust endast.

## 1. Tehnoloogia

| Kiht | Valik |
|---|---|
| Build | Vite + TypeScript |
| UI | React + react-three-fiber (3D) |
| Kaardivaade | Oma 2D canvas renderer (imaginaarne kaart, pole päris kaardiplaate) |
| 3D rünnakuvaade | Three.js (react-three-fiber kaudu), poolrealistlik stiil |
| Kontrollerid | Gamepad API (`navigator.getGamepads`), fookuspõhine navigatsioon |
| Testid | Vitest |
| Skoop | Single-player esmalt; sim disainitakse deterministlikuks (seed + fixed timestep), et multiplayer saaks hiljem lisada |

## 2. Arhitektuur

```
src/
  sim/        – puhas mänguloogika (missioonid, droonid, sihtmärgid, tick()), deterministlik
  render/
    map2d/    – kaardivaade (canvas, droonide reaalajas liikumine, klasterdus madalal zoom'il)
    scene3d/  – Three.js rünnakuvaade
  input/      – action-map: klaviatuur + hiir + gamepad → samad tegevused
  ui/         – command center, planeerimisvaated (React/DOM)
  game.ts     – loop: requestAnimationFrame → sim.tick(dt * speed) → render
```

Võtmeprintsiip: **sim on renderdusest täielikult lahus**. Kiirendus (pause/1x/2x/4x/8x) on lihtsalt `dt * speed` sim-i sisendis.

## 3. Mängutsükkel (core loop)

`Planeeri missioon (command center) → Käivita → Jälgi kaardil reaalajas/kiirendatult → Droon jõuab sihtmärgini → 3D rünnakuvaade → Tulemused/raport → Tagasi planeerimisse`

**Paralleelsus:** korraga saab joosta mitu (hiljem kümneid) missioone. Iga rünnak on eraldi "missioon" oma olekumasinaga:
`planeeritud → käivitatud → teel → ründab → lõpetatud / ebaõnnestunud / katkestatud`

**Püsikorraldused (standing orders):** automatiseeritud korduvad rünnakud – mall (sihtmärk + vahend + kogus + intervall) tingimustega ("ära käivita kui vahendeid pole", "lõpeta kui sihtmärk hävitatud", "max N korda"). Sim-is eraldi scheduler, mis loob neist uusi missioone.

**UI tagajärjed:**
- Operations overview paneel: kõik aktiivsed missioonid staatusega, filtrid, katkestamine/tagasikutsumine
- Sündmuste voog (event log): sim toodab event'e, UI kuvab teateid
- Globaalne ajakiirendus on kriitiline (pause/1x/2x/4x/8x)
- Kaardivaates klasterdus, et kümned droonid ei tekitaks visuaalset müra
- Ressursikonfliktid: mitu missiooni tõmbavad samast laost; automatika käsitleb puudujääki gracefully (skip/queue)

## 4. Sim-i mudel

- **Õhutõrje:** tõenäosuspõhine risk. Teekond läbib õhutõrje tsoone, iga tsoon lisab kaotusriski. Mängija näeb enne käivitamist hinnangulist riski % – mis sõltub luureandmete värskusest.
- **Fog of war:** sihtmärgi andmed (õhutõrje tugevus, staatus) on luurepõhised ja vananevad. Vana info = ebatäpne riskihinnang.
- **Droonid:** kõik ühekordsed (kamikaze). Lihtne ressursimudel: tootmine/laod, kaotus on lõplik.
- **Luure kolme vahendiga:**
  - Satelliidid: perioodilised ülelendud, hetkepilt kindlatest piirkondadest, pilt vananeb kiiresti
  - Agendid: aeglane paigutamine, täpne pidev info ühest sihtmärgist seestpoolt, risk vahelejäämiseks
  - Luuredroon (ühekordne): kiire, saadab andmed tagasi enne sihtmärki jõudmist, kallis
- **Andmemudel:** `Mission`, `StandingOrder`, `AssetPool` (droonid, raketid, luurevahendid), `Target`, `EventLog`

## 5. Kaart

Protseduuriline genereerimine seed'iga: maastik, linnad, baasid, rindejoon. Iga kampaania erinev. Sama seed = sama kampaania (determinism → testitavus, hiljem multiplayer).

## 6. 3D rünnakuvaade

Poolrealistlik stiil. Scope'itakse nutikalt: **üks taaskasutatav stseenimall**, mida parameetriseeritakse sihtmärgi tüübi (sild, ladu, radar, komandopunkt) ja maastiku järgi – mitte iga sihtmärgi jaoks eraldi graafikat. Hiljem plaan: võimalus rünnakut 3D vaates reaalajas veidi suunata.

## 7. Kontrolleri UX

Fookuspõhine navigatsioon (konsoolimängude standard):
- D-pad/vasak pulk liigutab fookust UI elementide vahel (nupud, nimekirjad, kaardi markerid)
- A = kinnita, B = tagasi
- Kaardil liigutab pulk kursorit/vaadet
- Kõik sisendid (klaviatuur, hiir, gamepad) mapitakse samadele abstraktsetele tegevustele (`input/` kiht)

## 8. Kampaania metakiht

- **Alguses:** minimaalne – laoseis (droonid, raketid, luurevahendid) + missioonid; tootmine toimub automaatselt ajaga
- **Koheselt lisaks:** R&D mehhaanika – mängija valib, milliseid uusi droone/rakette ajaga kättesaadavaks tehakse (uurimistöö puu)
- **Hiljem (tuleviku laiendus, arhitektuur ei tohi välistada):** diplomaatia – välispartnerid saadavad abi jne

## 9. Järgmised sammud

1. Scaffold: Vite + React + TS + three/@react-three/fiber + vitest kausta `C:\DroneWars-dev`
2. Sim-i tuum: deterministlik tick, missiooni olekumasin, kaardi genereerimine seed'ist
3. Kaardivaade (canvas) + droonide liikumine + ajakiirendus
4. Command center UI + input-abstraktsioon (klaviatuur/hiir/gamepad)
5. 3D rünnakuvaate mall
6. R&D puu, luuresüsteem, püsikorraldused
7. Autonoomsed ümbersuunavad vahendid (R&D hiljem): kui sihtmärk hävitatakse,
   valib asset ise järgmise lähedalasuva sihtmärgi – vajab eraldi R&D disaini
