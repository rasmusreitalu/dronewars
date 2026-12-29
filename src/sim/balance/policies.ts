import {
  FRONT_GAIN,
  MAX_AD_LEVEL,
  MAX_REPAIR_BOOSTS,
  MAX_RESEARCH_LEVEL,
  TUNING,
  type GameState,
  type ResearchBranch,
  type Target,
  buildAD,
  frontX,
  launchMission,
  maxFobs,
  nextRandom,
  placeFOB,
  relocateFOB,
  routeDistance,
  startResearch,
  toggleRepairBoost,
} from '../index'

// ---------------------------------------------------------------------------
// Testmängijate (policy'de) käitumismudelid balance-lab'i jaoks.
// Iga policy on deterministlik: sama seed + policy = sama kampaania.
// Eesmärk: mõõta, kas mängus on MITU elujõulist stiili või üks domineeriv.
// ---------------------------------------------------------------------------

export interface Policy {
  id: string
  label: string
  interval: number // mitme tick'i tagant policy tegutseb
  step(s: GameState): void
}

// --- Ühised abifunktsioonid ---------------------------------------------------

function busyTargets(s: GameState): Set<string> {
  return new Set(
    s.missions
      .filter((m) => m.side === 'player' && (m.status === 'enroute' || m.status === 'attacking'))
      .map((m) => m.targetId),
  )
}

function enemyFobs(s: GameState): Target[] {
  return s.targets.filter((t) => t.kind === 'fob' && !t.destroyed)
}

/** Parim ulatuses olev vahend sihtmärgi jaoks (suurim payload; lance reserv arvestatud). */
function bestAsset(s: GameState, dist: number, lanceReserve = 0) {
  return s.droneTypes
    .filter((dt) => (s.assets[dt.id] ?? 0) > (dt.id === 'lance' ? lanceReserve : 0) && dist <= dt.range)
    .sort((a, b) => b.payload - a.payload)[0]
}

/** Proovi FOB-i paigutada rinde ette; deep=true proovib kõigepealt sügavaimat kohta. */
function tryPlaceFOB(s: GameState, deep = false): boolean {
  const leash = TUNING.fobMaxDistFromFront
  const ys = [500, 800, 1000, 1200, 1500]
  const dxs = deep ? [leash - 10, 550, 400, 250, 150] : [250, 400, 550, 680, 300, 150]
  for (const y of ys) {
    const fx = frontX(s.map.front, y, s.frontShift)
    for (const dx of dxs) {
      const x = fx + Math.min(dx, leash - 10)
      if (placeFOB(s, x, y).ok) return true
    }
  }
  return false
}

function activePlayerFobs(s: GameState) {
  return s.fobs.filter((f) => !f.destroyed)
}

// --- 1. NOVICE: algaja inimene, kes saab põhitõdedest aru ---------------------
// Teab, et sihtmärk peab ulatuses olema, ehitab aeg-ajalt AD-d ja remondib,
// aga: reageerib aeglaselt, valib LÄHIMA (mitte väärtuslikuma) sihtmärgi,
// saadab täpse miinimumpaketi (attrition sööb selle teel ära), ei ehita FOB-e,
// ei uurista, unustab pooled korrad remontida. Esindab päris algajat, mitte
// juhuslikku müra.
const novice: Policy = {
  id: 'novice',
  label: 'Novice (understands basics, slow, no FOBs/research/overload)',
  interval: 60,
  step(s) {
    const r = () => nextRandom(s.botRng) // DW11: oma RNG, ei tarbi simulatsiooni RNG-d
    // Remont: ainult kriitiliselt pihta saanud linn ja pooled korrad "unustab"
    const hurt = s.cities
      .filter((c) => !c.destroyed && c.hp < c.maxHp * 0.4 && !c.repairBoost)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS && r() < 0.5) {
      toggleRepairBoost(s, hurt.id)
      return
    }
    // AD: ehitab aeg-ajalt (30% sammust) kõige ohustatumale linnale, mille
    // AD on alla taseme 2 (linnad alustavad juba tasemega 1 – varem otsis
    // policy taset 0, mida kunagi ei eksisteerinud)
    if (r() < 0.3) {
      const noAD = s.cities
        .filter((c) => !c.destroyed && c.adLevel < 2 && c.adBuilding === 0)
        .sort((a, b) => b.pos.x - a.pos.x)[0]
      if (noAD) {
        buildAD(s, noAD.id)
        return
      }
    }
    // Löök: LÄHIM kättesaadav sihtmärk (ükskõik millise vahendi ulatuses),
    // parim ulatuses olev vahend, täpne miinimumpakett (ilma ülekoormuseta)
    const busy = busyTargets(s)
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .map((t) => ({ t, d: routeDistance(s, t) }))
      .sort((a, b) => a.d - b.d)
    for (const { t, d } of cands) {
      const dt = bestAsset(s, d)
      if (!dt) continue // ükski vahend ei ulatu – proovi järgmist
      const need = Math.max(1, Math.ceil(t.hp / dt.payload))
      const count = Math.min(s.assets[dt.id] ?? 0, need)
      if (count >= 1 && launchMission(s, t.id, dt.id, count).ok) return
    }
  },
}

// --- 2. AVERAGE: greedy ründed + elementaarne remont ---------------------------
// Ründab kõrgeima rindetoetusega sihtmärke parima vahendiga; remondib kriitilisi
// linnu. Ei ehita AD-d ega FOB-e, ei uurista. Esindab "saab aru, aga ei optimeeri".
const average: Policy = {
  id: 'average',
  label: 'Average (greedy strikes, occasional repair)',
  interval: 50,
  step(s) {
    const hurt = s.cities
      .filter((c) => !c.destroyed && c.hp < c.maxHp * 0.5 && !c.repairBoost)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS) {
      toggleRepairBoost(s, hurt.id)
      return
    }
    const busy = busyTargets(s)
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .map((t) => ({ t, d: routeDistance(s, t), gain: FRONT_GAIN[t.kind] ?? 0 }))
      .sort((a, b) => b.gain - a.gain || a.d - b.d)
    for (const { t, d } of cands) {
      const dt = bestAsset(s, d)
      if (!dt) continue
      const count = Math.min(s.assets[dt.id] ?? 0, 3)
      if (count >= 1 && launchMission(s, t.id, dt.id, count).ok) return
    }
  },
}

// --- 3. EXPERT: kasutaja kirjeldatud võidustrateegia ---------------------------
// Varajane AA upgrade idapoolsetes linnades, kiired FOB-id rinde ette (ja
// relokatsioon rindega kaasa), lance-reserv (≥2) vaenlase FOB-de kiireks
// mahavõtmiseks, sihtmärkide prioriteet airfield→command→depot→bridge→radar→sam,
// remont + R&D. See on strategy, mille leidmisel mäng muutub "liiga lihtsaks".
const EXPERT_PRIO: Record<string, number> = {
  airfield: 6,
  command: 5,
  depot: 4,
  bridge: 3,
  radar: 2,
  sam: 1,
  fob: 0,
}

const expert: Policy = {
  id: 'expert',
  label: 'Expert (AA early + FOBs forward + lance reserve vs enemy FOBs)',
  interval: 50,
  step(s) {
    // 1. AA: idapoolseimad (ohustatumad) linnad esimeseks; 3 idapoolseimat → tase 3, teised → 2
    const cities = s.cities.filter((c) => !c.destroyed).sort((a, b) => b.pos.x - a.pos.x)
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i]
      const want = i < 3 ? MAX_AD_LEVEL : 2
      if (c.adLevel < want && c.adBuilding === 0) {
        buildAD(s, c.id)
      }
    }
    // 2. Remont: madalaima HP-ga linn alla 70% → kiirendus
    const hurt = cities
      .filter((c) => c.hp < c.maxHp * 0.7 && !c.repairBoost)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS) {
      toggleRepairBoost(s, hurt.id)
    }
    // 3. FOB-id: ehita kohe kui koht vaba; relokeeri, kui rinne on eest ära liikunud
    const fobs = activePlayerFobs(s)
    if (fobs.length < maxFobs(s)) {
      tryPlaceFOB(s)
    } else if (s.frontShift > 150) {
      const behind = fobs.find((f) => {
        const fx = frontX(s.map.front, f.pos.y, s.frontShift)
        return f.pos.x < fx - 50 // FOB jäi rindEST maha
      })
      if (behind) {
        const fx = frontX(s.map.front, behind.pos.y, s.frontShift)
        relocateFOB(s, behind.id, fx + Math.min(400, TUNING.fobMaxDistFromFront - 10), behind.pos.y)
      }
    }
    // 4. Vaenlase FOB snipe: TOP prioriteet (kasutaja doktriin: FOB-id esmalt,
    // ülejäänud sihtmärgid ootavad). Niipea kui FOB ilmub, võta kohe maha
    // MASSIIVSE paketiga – AA ei jõua ülekoormust alla tulistada. Eelista
    // kiireimat vahendit (lance: vähem aega AA tsoonis = vähem kaotusi).
    const efobs = enemyFobs(s).filter((t) => !busyTargets(s).has(t.id)) // DW01: ära ründa FOB-i, mille pihta on juba missioon teel
    if (efobs.length > 0) {
      const tgt = [...efobs].sort((a, b) => routeDistance(s, a) - routeDistance(s, b))[0]
      const d = routeDistance(s, tgt)
      const options = s.droneTypes
        .filter((dt) => d <= dt.range && (s.assets[dt.id] ?? 0) > 0)
        .sort((a, b) => b.speed - a.speed)
      const dt = options[0]
      if (dt) {
        const stock = s.assets[dt.id] ?? 0
        const need = Math.ceil(tgt.hp / dt.payload)
        const count = Math.min(stock, Math.max(need * 3, 6)) // massiivne ülekoormus
        if (count >= 1 && launchMission(s, tgt.id, dt.id, count).ok) return // snipe on prioriteet
      }
    }
    // 5. Alfa-löögi võimalus: kui mõne sihtmärgi vastu on kogunenud suur varu
    // (≥2x vajalik, miinimum 8 drooni), tühjenda KOGU varu ühe korraga.
    // (Kasutaja doktriin: "oota, kuni tekib piisavalt keskmaad ja rakette,
    // siis pommitada viimased objektid".) Kui sellist võimalust pole, jätkuvad
    // tavalised löögid allpool – ootamine üksi ei tohi mängu seiskada.
    const busyAlpha = busyTargets(s)
    const byPrio = [...s.targets]
      .filter((t) => !t.destroyed && !busyAlpha.has(t.id))
      .sort((a, b) => (EXPERT_PRIO[b.kind] ?? 0) - (EXPERT_PRIO[a.kind] ?? 0) || b.hp - a.hp)
    for (const t of byPrio) {
      const d = routeDistance(s, t)
      for (const dt of [...s.droneTypes].sort((a, b) => b.payload - a.payload)) {
        if (d > dt.range) continue
        const reserve = dt.id === 'lance' ? 2 : 0
        const available = (s.assets[dt.id] ?? 0) - reserve
        const need = Math.ceil(t.hp / dt.payload)
        if (available >= Math.max(need * 2, 8)) {
          launchMission(s, t.id, dt.id, available)
          return
        }
      }
    }
    // 6. Tavalised löögid prioriteedi järjekorras; lance-reserv (≥2) hoitakse
    // FOB-snipe jaoks. Pakett = massiivne ülekoormus (3x vajalik + miinimum 6),
    // mitte täpne miinimum – attrition sööb miinimumpaketi teel ära.
    const busy = busyTargets(s)
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .sort((a, b) => (EXPERT_PRIO[b.kind] ?? 0) - (EXPERT_PRIO[a.kind] ?? 0) || routeDistance(s, a) - routeDistance(s, b))
    for (const t of cands) {
      const d = routeDistance(s, t)
      const options = s.droneTypes
        .filter((dt) => d <= dt.range && (s.assets[dt.id] ?? 0) > (dt.id === 'lance' ? 2 : 0))
        .sort((a, b) => (s.assets[b.id] ?? 0) - (s.assets[a.id] ?? 0))
      const dt = options[0]
      if (!dt) continue
      const stock = s.assets[dt.id] ?? 0
      const reserve = dt.id === 'lance' ? 2 : 0
      const need = Math.ceil(t.hp / dt.payload)
      const count = Math.min(stock - reserve, Math.max(need * 3, 6))
      if (count >= 1 && launchMission(s, t.id, dt.id, count).ok) break
    }
    // 6. R&D: kui vaba, võta järgmine järjekorras
    if (!s.research.active) {
      for (const b of ['production', 'speed', 'payload', 'fob'] as ResearchBranch[]) {
        if (s.research.levels[b] < MAX_RESEARCH_LEVEL[b]) {
          startResearch(s, b)
          break
        }
      }
    }
  },
}

// --- 4. TURTLE: maksimaalne kaitse, ründab ainult vaenlase FOB-e ---------------
// Alternatiivne stiil: kas kaitsev mängustiil on üldse elujõuline? (Võit nõuab
// KÕIKIDE objektide hävitamist, seega puhas turtle peaks ajapiiranguni jõudma.)
const turtle: Policy = {
  id: 'turtle',
  label: 'Turtle (max AD + repairs, strikes only enemy FOBs)',
  interval: 50,
  step(s) {
    const c = s.cities
      .filter((c2) => !c2.destroyed && c2.adLevel < MAX_AD_LEVEL && c2.adBuilding === 0)
      .sort((a, b) => b.pos.x - a.pos.x)[0]
    if (c) {
      buildAD(s, c.id)
      return
    }
    const hurt = s.cities.filter((c2) => !c2.destroyed && c2.hp < c2.maxHp && !c2.repairBoost)[0]
    if (hurt && s.cities.filter((c2) => c2.repairBoost).length < MAX_REPAIR_BOOSTS) {
      toggleRepairBoost(s, hurt.id)
      return
    }
    if (!s.research.active) {
      for (const b of ['production', 'fob', 'speed', 'payload'] as ResearchBranch[]) {
        if (s.research.levels[b] < MAX_RESEARCH_LEVEL[b]) {
          startResearch(s, b)
          break
        }
      }
    }
    const efobs = enemyFobs(s).filter((t) => !busyTargets(s).has(t.id)) // DW01: ära ründa FOB-i, mille pihta on juba missioon teel
    if (efobs.length > 0) {
      const tgt = [...efobs].sort((a, b) => routeDistance(s, a) - routeDistance(s, b))[0]
      const d = routeDistance(s, tgt)
      const dt = bestAsset(s, d)
      if (dt) launchMission(s, tgt.id, dt.id, Math.min(s.assets[dt.id] ?? 0, 3))
    }
  },
}

// --- 5. RUSH: all-in agressioon ------------------------------------------------
// Kulutab KÕIK varud kohe lähimate sihtmärkide pihta; null kaitset. Testib, kas
// kiire agressioon on viable või karistab mäng selle ära.
const rush: Policy = {
  id: 'rush',
  label: 'Rush (spend everything immediately, no defense)',
  interval: 30,
  step(s) {
    const busy = busyTargets(s)
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .map((t) => ({ t, d: routeDistance(s, t) }))
      .sort((a, b) => a.d - b.d)
    for (const { t, d } of cands) {
      const dt = bestAsset(s, d)
      if (!dt) continue
      launchMission(s, t.id, dt.id, s.assets[dt.id] ?? 0) // KÕIK korraga
      return
    }
  },
}

// --- 6. TECH-LANCE: R&D-raketi strateegia (kasutaja idee #1) -------------------
// Alguses investeerib peaaegu KÕIK R&D-sse: payload max, siis speed max.
// Tradeoff: selle ~14 min jooksul on ründevõime nõrk JA vaenlane eskaleerub
// iga 6 min (speed ×1.15, payload ×1.2). Pärast R&D-d võtab iga objekti maha
// 1-3 lance'iga (payload 121: SAM/radar/bridge = 1 rakett, depot/command = 2,
// airfield = 3). FOB-e pole vaja – lance ulatub linnadest üle kogu kaardi.
// Lance-reserv 2 hoitakse vaenlase FOB-snipe jaoks.
const techLance: Policy = {
  id: 'tech-lance',
  label: 'Tech-lance (payload+speed R&D first, then 1-3 rockets per target)',
  interval: 50,
  step(s) {
    // 1. Vaenlase FOB snipe: need-based pakett (payload 0 juures on vaja 3,
    //    max payload juures 2) – reservi EI hoita, snipe on reservi mõte
    const efobs = enemyFobs(s).filter((t) => !busyTargets(s).has(t.id)) // DW01: ära ründa FOB-i, mille pihta on juba missioon teel
    if (efobs.length > 0) {
      const tgt = [...efobs].sort((a, b) => routeDistance(s, a) - routeDistance(s, b))[0]
      const lance = s.droneTypes.find((dt) => dt.id === 'lance')
      if (lance && routeDistance(s, tgt) <= lance.range) {
        const stock = s.assets['lance'] ?? 0
        const need = Math.max(2, Math.ceil(tgt.hp / lance.payload))
        const count = Math.min(stock, need)
        if (count >= 1 && launchMission(s, tgt.id, 'lance', count).ok) return
      }
    }
    // 2. R&D: payload max → speed max
    if (!s.research.active) {
      for (const b of ['payload', 'speed'] as ResearchBranch[]) {
        if (s.research.levels[b] < MAX_RESEARCH_LEVEL[b]) {
          startResearch(s, b)
          break
        }
      }
    }
    // 3. Kaitse: R&D akna ajal ehita AD KÕIKIDEle linnadele (tase 1) ja
    //    idapoolseimatele tase 2 – investeerimisfaas peab linnad elus hoidma.
    //    Pärast R&D-d upgrade'i idapoolseimad tasemele 3.
    const cities = s.cities.filter((c) => !c.destroyed).sort((a, b) => b.pos.x - a.pos.x)
    const window = s.research.levels.payload < 2
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i]
      const want = window ? (i < 3 ? 2 : 1) : i < 3 ? 3 : 2
      if (c.adLevel < want && c.adBuilding === 0) buildAD(s, c.id)
    }
    const hurt = cities.filter((c) => c.hp < c.maxHp * (window ? 0.7 : 0.5) && !c.repairBoost)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS) {
      toggleRepairBoost(s, hurt.id)
    }
    // 4. Rünnak
    const busy = busyTargets(s)
    const lance = s.droneTypes.find((dt) => dt.id === 'lance')!
    if (s.research.levels.payload >= 2) {
      // R&D faas läbi: 1-2 raketi doktriin – ründa AINULT sihtmärki, mille
      // saab praeguse varuga maha võtta (need <= stock), nõrgemad enne.
      // (Varem ründas kõrgeima HP-ga objekte 1 raketi kaupa – ei tapnud
      // kunagi midagi, regen taastas kahju.)
      const stock0 = s.assets['lance'] ?? 0
      const cands = s.targets
        .filter((t) => !t.destroyed && !busy.has(t.id))
        .map((t) => ({ t, d: routeDistance(s, t), need: Math.max(1, Math.ceil(t.hp / lance.payload)) }))
        .filter((x) => x.d <= lance.range && x.need <= stock0)
        .sort((a, b) => a.t.hp - b.t.hp)
      for (const { t, need } of cands) {
        const stock = s.assets['lance'] ?? 0
        const count = Math.min(stock, need)
        if (count >= 1 && launchMission(s, t.id, 'lance', count).ok) break
      }
    } else {
      // Ellujäämisrežiim R&D akna ajal: näpi lähimaid objekte shrike'idega,
      // aga alles siis, kui väike pakett (>=4) on kogunenud
      const shrike = s.droneTypes.find((dt) => dt.id === 'shrike')!
      const cands = s.targets
        .filter((t) => !t.destroyed && !busy.has(t.id))
        .map((t) => ({ t, d: routeDistance(s, t) }))
        .sort((a, b) => a.d - b.d)
      for (const { t, d } of cands) {
        if (d > shrike.range) continue
        const stock = s.assets['shrike'] ?? 0
        const need = Math.max(1, Math.ceil(t.hp / shrike.payload))
        if (stock < Math.max(need, 4)) continue // kogu enne väike pakett
        const count = Math.min(stock, need)
        if (count >= 1 && launchMission(s, t.id, 'shrike', count).ok) break
      }
    }
  },
}

// --- 7. SHRIKE-RUSH: kiire lühimaa + FOB hüppamine (kasutaja idee #2) ----------
// R&D: production max (kiiremad shrike'd), siis fob (4. FOB koht). Ehitab FOB-id
// kohe KÕIGE sügavamale lubatud kohale ja hüppab neid edasi iga kord, kui rinne
// on FOB-st >150 km mööda liikunud. Ründab massiivsete shrike-pakettidega
// (2x vajalik, min 6) lähimaid objekte. AD-sse ei investeeri (all-in rünnak).
const shrikeRush: Policy = {
  id: 'shrike-rush',
  label: 'Shrike-rush (production R&D, massed shrikes, FOB leapfrog)',
  interval: 40,
  step(s) {
    // 1. R&D: production max → fob slot
    if (!s.research.active) {
      for (const b of ['production', 'fob'] as ResearchBranch[]) {
        if (s.research.levels[b] < MAX_RESEARCH_LEVEL[b]) {
          startResearch(s, b)
          break
        }
      }
    }
    // 2. FOB hüppamine: ehita max kogus sügavaimale kohale; relokeeri ette,
    //    kui rinne on FOB-st >150 km mööda liikunud
    const fobs = activePlayerFobs(s)
    if (fobs.length < maxFobs(s)) {
      tryPlaceFOB(s, true)
    } else {
      for (const f of fobs) {
        const fx = frontX(s.map.front, f.pos.y, s.frontShift)
        if (f.pos.x < fx - 150) {
          relocateFOB(s, f.id, fx + Math.min(300, TUNING.fobMaxDistFromFront - 10), f.pos.y)
          break
        }
      }
    }
    // 3. Vaenlase FOB snipe massiivse shrike-paketiga (kui ulatuses) –
    //    alles siis, kui päris pakett on kogunenud (mitte 1-2 drooni kaupa)
    const efobs = enemyFobs(s).filter((t) => !busyTargets(s).has(t.id)) // DW01: ära ründa FOB-i, mille pihta on juba missioon teel
    if (efobs.length > 0) {
      const shrike = s.droneTypes.find((dt) => dt.id === 'shrike')!
      const tgt = [...efobs].sort((a, b) => routeDistance(s, a) - routeDistance(s, b))[0]
      const d = routeDistance(s, tgt)
      if (d <= shrike.range) {
        const stock = s.assets['shrike'] ?? 0
        const need = Math.ceil(tgt.hp / shrike.payload)
        const pkg = Math.max(need * 2, 6)
        if (stock >= pkg && launchMission(s, tgt.id, 'shrike', Math.min(stock, pkg)).ok) return
      }
    }
    // 4. Massiivsed shrike-löögid lähimate objektide pihta – kogumisfaas:
    //    ründab alles siis, kui stock >= paketi suurus
    const busy = busyTargets(s)
    const shrike = s.droneTypes.find((dt) => dt.id === 'shrike')!
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .map((t) => ({ t, d: routeDistance(s, t) }))
      .sort((a, b) => a.d - b.d)
    for (const { t, d } of cands) {
      if (d > shrike.range) continue
      const stock = s.assets['shrike'] ?? 0
      const need = Math.ceil(t.hp / shrike.payload)
      const pkg = Math.max(need * 2, 6)
      if (stock >= pkg && launchMission(s, t.id, 'shrike', Math.min(stock, pkg)).ok) return
    }
  },
}

// --- 8. SPEED-RAIDER: kiiruse R&D + väikesed kiired paketid ("midagi veel") -----
// Speed max esmalt (lance 0.625→0.95 km/tick – pool aega AA tsoonides = pool
// attrition'i), siis payload. Väikesed 2-3 lance paketid kõrge väärtusega
// objektide pihta (hit-and-run), mõõdukas AD + remont, 1 FOB ulatuse jaoks.
// Erinev tradeoff tech-lance'ist: kiirus vähendab kaotusi TEEL, payload
// vähendab vajalikku paketti SIHTMÄRGI all.
const speedRaider: Policy = {
  id: 'speed-raider',
  label: 'Speed-raider (speed R&D first, small fast lance packages)',
  interval: 50,
  step(s) {
    // 1. Vaenlase FOB snipe: need-based pakett (mitte fikseeritud 2 –
    //    payload 0 juures 2 lance'i ei tapa 150 HP FOB-i)
    const efobs = enemyFobs(s).filter((t) => !busyTargets(s).has(t.id)) // DW01: ära ründa FOB-i, mille pihta on juba missioon teel
    if (efobs.length > 0) {
      const tgt = [...efobs].sort((a, b) => routeDistance(s, a) - routeDistance(s, b))[0]
      const lance = s.droneTypes.find((dt) => dt.id === 'lance')
      if (lance && routeDistance(s, tgt) <= lance.range) {
        const stock = s.assets['lance'] ?? 0
        const need = Math.max(2, Math.ceil(tgt.hp / lance.payload))
        const count = Math.min(stock, need)
        if (count >= 1 && launchMission(s, tgt.id, 'lance', count).ok) return
      }
    }
    // 2. R&D: speed max → payload max
    if (!s.research.active) {
      for (const b of ['speed', 'payload'] as ResearchBranch[]) {
        if (s.research.levels[b] < MAX_RESEARCH_LEVEL[b]) {
          startResearch(s, b)
          break
        }
      }
    }
    // 3. Kaitse: AD kõikidele linnadele (tase 1) + idapoolseimatele 2, remont <60%
    const cities = s.cities.filter((c) => !c.destroyed).sort((a, b) => b.pos.x - a.pos.x)
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i]
      const want = i < 3 ? 2 : 1
      if (c.adLevel < want && c.adBuilding === 0) buildAD(s, c.id)
    }
    const hurt = cities.filter((c) => c.hp < c.maxHp * 0.6 && !c.repairBoost)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS) {
      toggleRepairBoost(s, hurt.id)
    }
    // 4. Üks FOB ulatuse pikendamiseks (mitte hüppamine)
    if (activePlayerFobs(s).length < 1) tryPlaceFOB(s)
    // 5. Hit-and-run: ründa sihtmärki, mille SAAB praeguse varuga maha võtta
    //    (need <= stock), kõrge prioriteediga enne – 3 lance'i payload 0 juures
    //    (210 kahju) ei tapa 300 HP airfield'i, seega valik peab olema realistlik
    const busy = busyTargets(s)
    const lance = s.droneTypes.find((dt) => dt.id === 'lance')!
    const stock0 = s.assets['lance'] ?? 0
    const cands = s.targets
      .filter((t) => !t.destroyed && !busy.has(t.id))
      .map((t) => ({
        t,
        d: routeDistance(s, t),
        need: Math.max(1, Math.ceil(t.hp / lance.payload)),
      }))
      .filter((x) => x.d <= lance.range && x.need <= Math.min(stock0, 3) && stock0 >= 2) // DW12: filter arvestab launch cap'iga (3)
      .sort((a, b) => (EXPERT_PRIO[b.t.kind] ?? 0) - (EXPERT_PRIO[a.t.kind] ?? 0) || a.t.hp - b.t.hp)
    for (const { t, need } of cands) {
      const stock = s.assets['lance'] ?? 0
      const count = Math.min(stock, Math.max(need, 2), 3)
      if (launchMission(s, t.id, 'lance', count).ok) break
    }
  },
}

export const POLICIES: Policy[] = [novice, average, expert, turtle, rush, techLance, shrikeRush, speedRaider]
export const policyById = (id: string): Policy => POLICIES.find((p) => p.id === id)!
