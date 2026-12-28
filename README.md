# DroneWars

Brauseripõhine strateegiamäng, kus mängija juhib imaginaarse riigi droonivägesid konfliktis suurema vastasega. Disain ja otsused: [DESIGN.md](DESIGN.md).

## Tehnoloogia

- Vite + TypeScript + React
- Three.js / react-three-fiber (3D rünnakuvaade)
- Oma 2D canvas-kaart (protseduuriliselt genereeritud, seed'põhine)
- Gamepad API (fookuspõhine navigatsioon) + klaviatuur + hiir
- Vitest (sim-i testid)

## Käivitamine

Eeldus: Node.js 22+ (selle masina jaoks on portable Node kaustas `C:\Users\rasmus\Tools\nodejs` ja see on lisatud kasutaja PATH'i – ava uus terminal).

```bash
npm install      # esmakordsel
npm run dev      # arendusserver (http://localhost:5173)
pm run test      # sim-i testid
npm run build    # tüübikontroll + produktsioonibuild
```

## Juhised

- **Kaart**: hiirega drag = liiguta, ratas = zoom, klikk sihtmärgil = vali ja ava Command Center
- **Command Center**: vali sihtmärk → vali vahend ja kogus → "Käivita missioon"
- **Ajakirjandus**: paus / 1x / 2x / 4x / 8x (nupud või `P`, `+`/`-`)
- **3D vaade**: avaneb automaatselt, kui missioon jõuab sihtmärgini; hiljutisi missioone saab uuesti vaadata "3D" nupust
- **Kontroller**: d-pad/vasak pulk = fookuse liigutamine, A = kinnita, B = tagasi, Start = paus, LB/RB = kiirus

## Struktuur

```
src/
  sim/        – puhas deterministlik mänguloogika (tick, missioonid, kaart, risk)
  game/       – store + põhitsükkel (fixed timestep, kiirendus)
  input/      – tegevuste abstraktsioon: klaviatuur + gamepad → samad tegevused
  render/
    map2d/    – canvas-kaart
    scene3d/  – react-three-fiber rünnakuvaade (üks parameetriseeritav mall)
  ui/         – Command Center, operatsioonide paneel, sündmuste voog
```

## Hetkeseis (scaffold)

Töötav prototüüp: protseduuriline kaart, missioonide käivitamine ja paralleelne kulgemine,
tõenäosuspõhine õhutõrje, fog of war (luure kindlus vananeb, satelliidi ülelendud värskendavad),
passiivne tootmine, ajakiirendus, 3D rünnakuvaate mall, gamepad'i tugi.

Järgmised sammud (vt DESIGN.md §9): püsikorraldused (standing orders), R&D puu, agendid ja
luuredroonid, klasterdus kaardil, 3D vaates rünnaku suunamine.

## Kataloogi mahukvoot (kokkulepe kasutajaga)

`C:\DroneWars-dev` kogumaht (koos `node_modules`-iga) ei tohi ületada **50 GB**.
Hoiatus alates 90% (45 GB) – siis **peatume ja arutame kasutajaga**, mida kustutada või piirata.

- Kontrollskript: `powershell -File scripts/check-size.ps1` (väljundikood 1 = hoiatus/ületus)
- Agent kontrollib mahtu arenduse käigus perioodiliselt (ajastatud kontroll)
