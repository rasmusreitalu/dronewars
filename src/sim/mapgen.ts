import { createRng, nextRandom, range, RngState } from './rng'
import { routeLengthFromPoints } from './routeGeometry'
import {
  City,
  DroneType,
  FrontLine,
  GameMap,
  Target,
  TargetKind,
  Vec2,
  WORLD_H,
  WORLD_W,
  frontX,
} from './types'

const CITY_NAMES = [
  'Port Veln',
  'Ostrav',
  'Kamenka',
  'Belaya',
  'Rudny',
  'Volnsk',
  'Zarechye',
  'Miropol',
  'Dubrova',
  'Krasny Bor',
  'Vysokoe',
  'Zalivnoe',
]

const TARGET_NAMES: Record<TargetKind, string[]> = {
  sam: [
    'SAM Battery Alpha',
    'SAM Site K-2',
    'Air Defense Battery 7',
    'SAM Battery Delta',
    'S-300 Site 12',
    'Air Defense Site Echo',
    'SAM Battery 3',
    'Missile Defense Post 9',
    'SAM Site Bravo',
    'Air Defense Battery 21',
    'SAM Site K-9',
    'SAM Battery 12',
    'Air Defense Post 4',
    'SAM Site 17',
  ],
  bridge: [
    'Bridge 7',
    'Rail Bridge 44',
    'Veln River Crossing',
    'Bridge 12',
    'Highway Bridge 3',
    'Rail Bridge 9',
    'Ostrav Bridge',
    'Bridge 21',
    'Rail Bridge 88',
    'Kamenka Crossing',
    'Bridge 15',
    'Dubrova Rail Bridge',
    'Zarechye Crossing',
    'Bridge 88',
  ],
  depot: [
    'Depot Sever',
    'Depot 5',
    'Fuel Depot 2',
    'Ammo Dump 9',
    'Depot 17',
    'Fuel Depot 31',
    'Ammo Dump 4',
    'Depot Zapad',
    'Munitions Depot 7',
    'Fuel Storage 12',
    'Ammo Depot 23',
    'Supply Depot 8',
    'Depot 31',
    'Fuel Depot 44',
  ],
  radar: [
    'Radar K-9',
    'Radar Station Alpha',
    'Radar K-4',
    'Early Warning Radar 2',
    'Radar K-11',
    'Radar Station Beta',
    'EWR Site 5',
    'Radar K-7',
    'Air Surveillance Radar 3',
    'Early Warning Radar 7',
    'Radar Station Gamma',
    'Radar K-2',
    'EWR Site 11',
    'Radar K-15',
  ],
  command: [
    'Command Post Delta',
    'HQ Vostok',
    'Command Post 2',
    'Brigade HQ 5',
    'Command Post 9',
    'HQ Sever',
    'Division HQ 3',
    'Command Post 14',
    'Brigade HQ 12',
    'Command Post Alpha',
    'Division HQ 7',
    'HQ Zapad',
    'Command Post 21',
    'Brigade HQ 9',
  ],
  airfield: [
    'Airfield Beta',
    'Airfield 17',
    'Airfield Gamma',
    'Air Base 4',
    'Airfield 23',
    'Air Base 11',
    'Airfield Delta',
    'Air Base 8',
    'Military Airfield 31',
    'Air Base 15',
    'Airfield 7',
    'Air Base 21',
    'Airfield Echo',
    'Air Base 3',
  ],
  fob: ['Enemy FOB Alpha', 'Enemy FOB Bravo', 'Enemy FOB Charlie', 'Enemy FOB Delta', 'Enemy FOB Echo'],
}

const TARGET_HP: Record<TargetKind, number> = {
  bridge: 120,
  depot: 200,
  radar: 90,
  command: 240,
  airfield: 300,
  sam: 80,
  fob: 150,
}

// Simple value noise: gridN x gridN random values, bilinear interpolation
function valueNoise(rng: RngState, cellsX: number, cellsY: number, gridN: number): number[] {
  const grid: number[] = []
  for (let i = 0; i < (gridN + 1) * (gridN + 1); i++) grid.push(nextRandom(rng))
  const out = new Array<number>(cellsX * cellsY)
  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      const gx = (x / cellsX) * gridN
      const gy = (y / cellsY) * gridN
      const x0 = Math.floor(gx)
      const y0 = Math.floor(gy)
      const fx = gx - x0
      const fy = gy - y0
      const v00 = grid[y0 * (gridN + 1) + x0]
      const v10 = grid[y0 * (gridN + 1) + x0 + 1]
      const v01 = grid[(y0 + 1) * (gridN + 1) + x0]
      const v11 = grid[(y0 + 1) * (gridN + 1) + x0 + 1]
      const top = v00 + (v10 - v00) * fx
      const bottom = v01 + (v11 - v01) * fx
      out[y * cellsX + x] = top + (bottom - top) * fy
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Starter opportunity helper (REVIEW-002B Issue 1)
// Kasutab TEGELIKKU route pikkust (kumerat geomeetriat), mitte sirget
// Math.hypot kaugust — sama semantika mida launchMission() kasutab.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Fallback loendurid (REVIEW-002C Issue 1): valideerimise aruandluse jaoks.
// Puhtalt diagnostilised — ei mõjuta determinismi ega generation'i tulemust.
// ---------------------------------------------------------------------------
export const mapgenStats = {
  cityGridFallbacks: 0,
  targetGridFallbacks: 0,
  starterPairGridFallbacks: 0,
  finalTargetRelocations: 0,
  regenerationAttempts: 0,
}

export function resetMapgenStats(): void {
  mapgenStats.cityGridFallbacks = 0
  mapgenStats.targetGridFallbacks = 0
  mapgenStats.starterPairGridFallbacks = 0
  mapgenStats.finalTargetRelocations = 0
  mapgenStats.regenerationAttempts = 0
}

/** Minimaalne tegelik route pikkus ükskõik millisest linnast sihtmärgini. */
function minRouteLengthToAnyCity(cityPositions: Vec2[], targetPos: Vec2): number {
  if (cityPositions.length === 0) return Infinity
  return routeLengthFromPoints(cityPositions, targetPos)
}

/** Kas eksisteerib vähemalt üks sihtmärk, millele Shrike tegelikult ulatub? */
function hasLaunchableShrike(cityPositions: Vec2[], targets: Target[], shrikeRange: number): boolean {
  return targets.some((t) => minRouteLengthToAnyCity(cityPositions, t.pos) <= shrikeRange)
}

// ---------------------------------------------------------------------------
// generateWorldAttempt: ÜKS generation katse antud RNG voost.
// REVIEW-002C Issue 1: wrapper generateWorld() valideerib tulemuse ja teeb
// vajadusel deterministliku piiratud uuestigeneration'i — vt lõppu.
// ---------------------------------------------------------------------------
function generateWorldAttempt(rng: RngState): { map: GameMap; cities: City[]; targets: Target[] } {
  const cellsX = 192
  const cellsY = 128

  // Terrain: 3 octaves of value noise
  const n1 = valueNoise(rng, cellsX, cellsY, 8)
  const n2 = valueNoise(rng, cellsX, cellsY, 16)
  const n3 = valueNoise(rng, cellsX, cellsY, 32)
  const heightmap: number[] = []
  for (let i = 0; i < cellsX * cellsY; i++) {
    heightmap.push(Math.min(1, Math.max(0, n1[i] * 0.55 + n2[i] * 0.3 + n3[i] * 0.15)))
  }

  // Front line: defender holds the west (~20-25%), the larger adversary the east.
  // frontX stays within [800, 1400] so cities (x <= 600) are always west of it.
  const front: FrontLine = {
    baseX: 1100 + range(rng, -100, 100),
    amplitude: range(rng, 75, 200),
    frequency: range(rng, 0.0016, 0.0036),
    phase: range(rng, 0, Math.PI * 2),
  }

  // International border: east of the front line (the front has advanced
  // west into defender territory). Offset always positive → border always east.
  const borderOffset = {
    base: range(rng, 225, 375),
    amp: range(rng, 50, 125),
    freq: range(rng, 0.0016, 0.0036),
    phase: range(rng, 0, Math.PI * 2),
  }

  // Player cities (west of the front line, x capped at 600)
  // REVIEW-002 C1/C2: kui juhuslikud katsed ebaõnnestuvad, EI aktsepteerita
  // viimast valet kandidaati vaikselt — deterministlik piiratud grid-search
  // fallback leiab koha, mis MAKSIMEERIB minimaalset kaugust olemasolevatele.
  const cities: City[] = []
  for (let i = 0; i < 12; i++) {
    let pos: Vec2 = { x: 0, y: 0 }
    let found = false
    for (let attempt = 0; attempt < 80; attempt++) {
      const y = range(rng, 100, WORLD_H - 100)
      const maxX = Math.min(frontX(front, y) - 200, 600)
      const x = range(rng, 100, Math.max(150, maxX))
      pos = { x, y }
      if (cities.every((c) => Math.hypot(c.pos.x - x, c.pos.y - y) > 225)) {
        found = true
        break
      }
    }
    if (!found) {
      // Deterministlik bounded fallback: grid-search üle kehtiva ala,
      // vali kandidaat, mille minimaalne kaugus olemasolevatesse linnadesse
      // on suurim. RNG-d ei tarbita — deterministlik sama seed'i jaoks.
      mapgenStats.cityGridFallbacks++
      let bestPos: Vec2 = { x: 150, y: 100 }
      let bestMinDist = -1
      for (let gy = 100; gy <= WORLD_H - 100; gy += 40) {
        const maxX = Math.min(frontX(front, gy) - 200, 600)
        const limitX = Math.max(150, maxX)
        for (let gx = 100; gx <= limitX; gx += 40) {
          const minDist =
            cities.length === 0
              ? Infinity
              : Math.min(...cities.map((c) => Math.hypot(c.pos.x - gx, c.pos.y - gy)))
          if (minDist > bestMinDist) {
            bestMinDist = minDist
            bestPos = { x: gx, y: gy }
          }
        }
      }
      pos = bestPos
    }
    cities.push({
      id: `city-${i}`,
      name: CITY_NAMES[i % CITY_NAMES.length],
      pos,
      hp: 100,
      maxHp: 100,
      adLevel: 1,
      adBuilding: 0,
      repairBoost: false,
      destroyed: false,
    })
  }

  // Enemy targets deep behind the lines (east of the front line)
  const kinds: TargetKind[] = ['sam', 'bridge', 'depot', 'radar', 'command', 'airfield']
  const targets: Target[] = []
  const usedNames = new Set<string>()
  for (let i = 0; i < 40; i++) {
    const kind = kinds[i % kinds.length]
    let pos: Vec2 = { x: 0, y: 0 }
    let found = false
    for (let attempt = 0; attempt < 100; attempt++) {
      const y = range(rng, 100, WORLD_H - 100)
      const minX = frontX(front, y) + 150
      const x = range(rng, Math.min(minX, WORLD_W - 150), WORLD_W - 100)
      pos = { x, y }
      if (targets.every((t) => Math.hypot(t.pos.x - x, t.pos.y - y) > 175)) {
        found = true
        break
      }
    }
    if (!found) {
      // REVIEW-002 C2: deterministlik bounded fallback — grid-search ida alas,
      // maksimeerib minimaalse kauguse olemasolevatesse sihtmärkidesse.
      mapgenStats.targetGridFallbacks++
      let bestPos: Vec2 = { x: WORLD_W - 200, y: 100 }
      let bestMinDist = -1
      for (let gy = 100; gy <= WORLD_H - 100; gy += 40) {
        const minX = frontX(front, gy) + 150
        const startX = Math.min(minX, WORLD_W - 150)
        for (let gx = startX; gx <= WORLD_W - 100; gx += 40) {
          const minDist =
            targets.length === 0
              ? Infinity
              : Math.min(...targets.map((t) => Math.hypot(t.pos.x - gx, t.pos.y - gy)))
          if (minDist > bestMinDist) {
            bestMinDist = minDist
            bestPos = { x: gx, y: gy }
          }
        }
      }
      pos = bestPos
    }
    // SAM sites are the path-clearing targets: strong, wide AD zones
    const airDefense = kind === 'sam' ? range(rng, 0.5, 0.95) : range(rng, 0.15, 0.85)
    const names = TARGET_NAMES[kind]
    let name = names[i % names.length]
    if (usedNames.has(name)) name = `${name} (${i + 1})`
    usedNames.add(name)
    const confidence = range(rng, 0.3, 0.8)
    targets.push({
      id: `target-${i}`,
      name,
      kind,
      pos,
      hp: TARGET_HP[kind],
      maxHp: TARGET_HP[kind],
      airDefense,
      zone: {
        x: pos.x,
        y: pos.y,
        radius: kind === 'sam' ? range(rng, 100, 200) : range(rng, 75, 175),
        strength: airDefense,
      },
      destroyed: false,
      buildTicks: 0,
      intel: {
        confidence,
        lastUpdatedTick: 0,
        knownAirDefense: Math.min(
          1,
          Math.max(0, airDefense + range(rng, -0.25, 0.25) * (1 - confidence)),
        ),
      },
    })
  }

  // map.seed täidetakse wrapper'is (generateWorld) algse seed'iga —
  // attempt'i RNG võib tulla derived seed'ist (regeneratsioon).
  const map: GameMap = { seed: 0, cellsX, cellsY, heightmap, front, borderOffset }

  // Garanteeritud rindelähedane paar (~450 km, Shrike'i ulatuses): alati
  // vähemalt üks sihtmärk, millele ulatub ka lühima ulatusega vahend.
  // DW14: uus asukoht peab läbima spacing kontrolli teiste sihtmärkide/linnade suhtes –
  // proovi erinevaid y0 väärtusi, kuni leiab konfliktivaba koha.
  let starterPlaced = false
  for (let attempt = 0; attempt < 300 && !starterPlaced; attempt++) {
    const y0 = range(rng, 250, WORLD_H - 250)
    const fx0 = frontX(front, y0)
    const newCityPos = { x: fx0 - 250, y: y0 }
    const newTargetPos = { x: fx0 + 200, y: y0 }

    // Sihtmärk peab olema ≥175 km teistest sihtmärkidest
    const targetOk = targets
      .slice(1)
      .every((t) => Math.hypot(t.pos.x - newTargetPos.x, t.pos.y - newTargetPos.y) >= 175)
    // Linn peab olema ≥225 km teistest linnadest
    const cityOk = cities
      .slice(1)
      .every((c) => Math.hypot(c.pos.x - newCityPos.x, c.pos.y - newCityPos.y) >= 225)

    if (targetOk && cityOk) {
      cities[0].pos = newCityPos
      targets[0].pos = newTargetPos
      targets[0].zone.x = newTargetPos.x
      targets[0].zone.y = newTargetPos.y
      starterPlaced = true
    }
  }

  // REVIEW-002 C2: deterministlik bounded fallback kui juhuslikud katsed ebaõnnestusid.
  if (!starterPlaced) {
    mapgenStats.starterPairGridFallbacks++
    // Samm 1: grid-search y0 üle kogu kaardi — leia koht, kus MÕLEMAD
    // spacing piirangud on täidetud. Kui sellist kohta pole, vali vähima
    // rikkumisega koht.
    let bestY0 = -1
    let bestScore = -Infinity
    for (let gy = 250; gy <= WORLD_H - 250; gy += 20) {
      const fx0 = frontX(front, gy)
      const newCityPos = { x: fx0 - 250, y: gy }
      const newTargetPos = { x: fx0 + 200, y: gy }
      const cityMinDist =
        cities.length <= 1
          ? Infinity
          : Math.min(
              ...cities.slice(1).map((c) => Math.hypot(c.pos.x - newCityPos.x, c.pos.y - newCityPos.y)),
            )
      const targetMinDist =
        targets.length <= 1
          ? Infinity
          : Math.min(
              ...targets.slice(1).map((t) => Math.hypot(t.pos.x - newTargetPos.x, t.pos.y - newTargetPos.y)),
            )
      const cityOk = cityMinDist >= 225
      const targetOk = targetMinDist >= 175
      let score: number
      if (cityOk && targetOk) {
        score = 1_000_000 + Math.min(cityMinDist, targetMinDist)
      } else {
        const violation =
          Math.max(0, 225 - cityMinDist) + Math.max(0, 175 - targetMinDist)
        score = -violation
      }
      if (score > bestScore) {
        bestScore = score
        bestY0 = gy
      }
    }
    if (bestY0 >= 0 && bestScore > 0) {
      // Leiti täiesti kehtiv koht
      const fx0 = frontX(front, bestY0)
      cities[0].pos = { x: fx0 - 250, y: bestY0 }
      targets[0].pos = { x: fx0 + 200, y: bestY0 }
      targets[0].zone.x = targets[0].pos.x
      targets[0].zone.y = targets[0].pos.y
      starterPlaced = true
    }
  }

  // Samm 2 (final fallback): kui ikka veel starter pair'i pole paigaldatud,
  // kontrolli kas MÕNI sihtmärk on juba Shrike'i ulatuses (800km) MÕnest linnast.
  // REVIEW-002B Issue 1: kasutab TEGELIKKU route pikkust (kumerat geomeetriat),
  // mitte sirget Math.hypot kaugust — sama semantika mida launchMission() kasutab.
  // Kui mitte, liiguta targets[0] MÕNE linna lähedale kehtivasse kohta.
  if (!starterPlaced) {
    mapgenStats.finalTargetRelocations++
    const SHRIKE_RANGE = 800
    const cityPositions = cities.map((c) => c.pos)
    const hasStarter = hasLaunchableShrike(cityPositions, targets, SHRIKE_RANGE)
    if (!hasStarter) {
      // Grid-search: proovi KÕIKI linnu, lõdvem rinne buffer (+50).
      // REVIEW-002B: kandidaatide hindamine kasutab TEGELIKKU route pikkust
      // (mitte sirget kaugust) — nii range kontroll kui "parima" valik.
      let bestPos: Vec2 | null = null
      let bestRouteLen = Infinity
      for (const city of cities) {
        for (let angle = 0; angle < 360; angle += 5) {
          for (let dist = 200; dist <= 780; dist += 20) {
            const rad = (angle * Math.PI) / 180
            const tx = city.pos.x + Math.cos(rad) * dist
            const ty = city.pos.y + Math.sin(rad) * dist
            // Peab olema rindest ida pool (lõdvem buffer +50 starter'i jaoks)
            if (tx <= frontX(front, ty) + 50) continue
            if (tx > WORLD_W - 100 || ty < 100 || ty > WORLD_H - 100) continue
            const ok = targets
              .slice(1)
              .every((t) => Math.hypot(t.pos.x - tx, t.pos.y - ty) >= 175)
            if (!ok) continue
            // Tegelik route pikkus lähimast linnast kandidaadini
            const routeLen = routeLengthFromPoints(cityPositions, { x: tx, y: ty })
            if (routeLen > SHRIKE_RANGE) continue
            if (routeLen < bestRouteLen) {
              bestRouteLen = routeLen
              bestPos = { x: tx, y: ty }
            }
          }
        }
      }
      if (bestPos) {
        targets[0].pos = bestPos
        targets[0].zone.x = bestPos.x
        targets[0].zone.y = bestPos.y
        starterPlaced = true
      }
    } else {
      starterPlaced = true // starter opportunity juba olemas
    }
  }

  return { map, cities, targets }
}

// ---------------------------------------------------------------------------
// REVIEW-002C Issue 1: kohustuslik invariantide valideerimine + deterministlik
// piiratud final recovery. MITTE KUNAGI ei aktsepteerita vaikselt kaarti,
// mis rikub nõutud invarianti.
// ---------------------------------------------------------------------------

export interface WorldValidation {
  valid: boolean
  violations: string[]
}

/**
 * Valideerib KÕIK nõutud kaardi invariandid enne kaardi tagastamist:
 * - linnade (12) ja sihtmärkide (40) arvud
 * - minimaalsed vahekaugused: linnad ≥225 km, sihtmärgid ≥175 km
 * - õige rindepoolne paigutus (linnad läänes, sihtmärgid idas) ja piirid
 * - tsooni koordinaadid = sihtmärgi koordinaadid
 * - kaardi dimensioonid
 * - vähemalt üks tegelikult käivitatav Shrike'i starter missioon
 *   (TEGELIK kumer route geomeetria, sama mis launchMission kasutab)
 */
export function validateWorldMap(
  map: GameMap,
  cities: City[],
  targets: Target[],
  shrikeRange = 800,
): WorldValidation {
  const violations: string[] = []
  const EPS = 1e-6

  if (cities.length !== 12) violations.push(`city count ${cities.length} != 12`)
  if (targets.length !== 40) violations.push(`target count ${targets.length} != 40`)
  if (map.heightmap.length !== map.cellsX * map.cellsY) {
    violations.push(`heightmap length ${map.heightmap.length} != ${map.cellsX * map.cellsY}`)
  }

  // Linnade vahekaugused ≥ 225 km
  for (let i = 0; i < cities.length; i++) {
    for (let j = i + 1; j < cities.length; j++) {
      const d = Math.hypot(cities[i].pos.x - cities[j].pos.x, cities[i].pos.y - cities[j].pos.y)
      if (d < 225 - EPS) {
        violations.push(`city pair ${cities[i].id}/${cities[j].id} dist ${d.toFixed(2)} < 225`)
      }
    }
  }

  // Sihtmärkide vahekaugused ≥ 175 km
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const d = Math.hypot(targets[i].pos.x - targets[j].pos.x, targets[i].pos.y - targets[j].pos.y)
      if (d < 175 - EPS) {
        violations.push(`target pair ${targets[i].id}/${targets[j].id} dist ${d.toFixed(2)} < 175`)
      }
    }
  }

  // Linnad: lääne pool rinnet, kehtivates piirides
  for (const c of cities) {
    if (c.pos.y < 100 - EPS || c.pos.y > WORLD_H - 100 + EPS) {
      violations.push(`city ${c.id} y ${c.pos.y.toFixed(1)} out of bounds`)
    }
    if (c.pos.x < 100 - EPS) {
      violations.push(`city ${c.id} x ${c.pos.x.toFixed(1)} < 100`)
    }
    if (c.pos.x >= frontX(map.front, c.pos.y)) {
      violations.push(`city ${c.id} not west of front (x=${c.pos.x.toFixed(1)})`)
    }
  }

  // Sihtmärgid: ida pool rinnet, kehtivates piirides, tsoon = positsioon
  for (const t of targets) {
    if (t.pos.y < 100 - EPS || t.pos.y > WORLD_H - 100 + EPS) {
      violations.push(`target ${t.id} y ${t.pos.y.toFixed(1)} out of bounds`)
    }
    if (t.pos.x > WORLD_W - 100 + EPS) {
      violations.push(`target ${t.id} x ${t.pos.x.toFixed(1)} > ${WORLD_W - 100}`)
    }
    if (t.pos.x <= frontX(map.front, t.pos.y)) {
      violations.push(`target ${t.id} not east of front (x=${t.pos.x.toFixed(1)})`)
    }
    if (t.zone.x !== t.pos.x || t.zone.y !== t.pos.y) {
      violations.push(`target ${t.id} zone coords != pos`)
    }
  }

  // Starter opportunity: vähemalt üks Shrike'i launch tegeliku route geomeetriaga
  const cityPositions = cities.map((c) => c.pos)
  if (!hasLaunchableShrike(cityPositions, targets, shrikeRange)) {
    violations.push(`no launchable Shrike starter (range ${shrikeRange} km, actual route geometry)`)
  }

  return { valid: violations.length === 0, violations }
}

/** Maksimum generation katset ühe seed'i kohta (deterministlik, piiratud). */
const MAX_GENERATION_ATTEMPTS = 24

/**
 * Deterministlik derived seed regeneratsiooni katseks.
 * Sama (seed, attempt) → alati sama derived seed. Erineb algsest seed'ist.
 */
function deriveAttemptSeed(seed: number, attempt: number): number {
  let h = (seed ^ Math.imul(attempt + 1, 0x9e3779b9)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  if (h === seed >>> 0) h = (h + 0x9e3779b9) >>> 0
  return h
}

/**
 * Generation'i peakorraldaja (REVIEW-002C Issue 1).
 *
 * 1. Esimene katse kasutab TÄPSELT sama RNG voogu kui varem (createRng(seed)) —
 *    kõik varem kehtivad kaardid säilivad baidi-pealt identsetena.
 * 2. Tulemus valideeritakse KÕIKIDE invariantide suhtes (validateWorldMap).
 * 3. Kui invariant on rikutud, tehakse deterministlik piiratud
 *    regeneratsioon derived seed'idega (max MAX_GENERATION_ATTEMPTS katset).
 * 4. Kui ÜKSKI katse ei anna kehtivat kaarti, VISKAB funktsioon vea —
 *    vigast kaarti ei aktsepteerita kunagi vaikselt.
 *
 * map.seed jääb alati ALGSEKS seed'iks (väline identiteet, UI, cache key,
 * baseline'id), kuigi ebaõnnestunud esmakatse korral pärineb terrain
 * derived RNG voost.
 */
export function generateWorld(seed: number): { map: GameMap; cities: City[]; targets: Target[] } {
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
    const attemptSeed = attempt === 0 ? seed : deriveAttemptSeed(seed, attempt)
    const result = generateWorldAttempt(createRng(attemptSeed))
    result.map.seed = seed
    const validation = validateWorldMap(result.map, result.cities, result.targets)
    if (validation.valid) {
      if (attempt > 0) mapgenStats.regenerationAttempts += attempt
      return result
    }
  }
  throw new Error(
    `generateWorld(seed=${seed}): no valid map after ${MAX_GENERATION_ATTEMPTS} bounded attempts`,
  )
}

// Player assets available at start (R&D tree adds more later).
// 1x is deliberately slow: a ~500 km mission takes ~200 s (Shrike) – enough
// real time to queue many attacks before the first assets arrive, and to keep
// the picture manageable once enemy attacks are added. Speeds were halved
// again at user request. Rendering interpolates between ticks for 60 fps.
export const DRONE_TYPES: DroneType[] = [
  { id: 'shrike', name: "Kamikaze 'Shrike'", kind: 'drone', speed: 0.25, payload: 40, range: 800, buildTime: 200 },
  { id: 'hammer', name: "Kamikaze 'Hammer'", kind: 'drone', speed: 0.15, payload: 120, range: 1600, buildTime: 480 },
  { id: 'lance', name: "Rocket 'Lance'", kind: 'rocket', speed: 0.625, payload: 70, range: 3500, buildTime: 320 },
]

// Enemy assets (used by the enemy attack scheduler). The adversary is the
// larger power: their missiles are faster than anything the player has.
export const ENEMY_TYPES: DroneType[] = [
  { id: 'geran', name: "Enemy 'Geran'", kind: 'drone', speed: 0.6, payload: 40, range: 3500, buildTime: 0 },
  { id: 'khinzal', name: "Enemy 'Khinzal' missile", kind: 'rocket', speed: 1.5, payload: 60, range: 3500, buildTime: 0 },
]
