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

/** Proovi FOB-i paigutada rinde ette; mida lõdvem ahel, seda sügavamale proovib. */
function tryPlaceFOB(s: GameState): boolean {
  const leash = TUNING.fobMaxDistFromFront
  const ys = [500, 800, 1000, 1200, 1500]
  for (const y of ys) {
    const fx = frontX(s.map.front, y, s.frontShift)
    for (const dx of [250, 400, 550, 680, 300, 150]) {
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
    const r = () => nextRandom(s.rng)
    // Remont: ainult kriitiliselt pihta saanud linn ja pooled korrad "unustab"
    const hurt = s.cities
      .filter((c) => !c.destroyed && c.hp < c.maxHp * 0.4 && !c.repairBoost)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    if (hurt && s.cities.filter((c) => c.repairBoost).length < MAX_REPAIR_BOOSTS && r() < 0.5) {
      toggleRepairBoost(s, hurt.id)
      return
    }
    // AD: ehitab aeg-ajalt (30% sammust) kõige ohustatumale AD-ta linnale
    if (r() < 0.3) {
      const noAD = s.cities
        .filter((c) => !c.destroyed && c.adLevel === 0 && c.adBuilding === 0)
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
    const efobs = enemyFobs(s)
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
    const efobs = enemyFobs(s)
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

export const POLICIES: Policy[] = [novice, average, expert, turtle, rush]
export const policyById = (id: string): Policy => POLICIES.find((p) => p.id === id)!
