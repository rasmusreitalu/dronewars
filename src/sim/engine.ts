import { createRng, nextRandom, range } from './rng'
import {
  City,
  Difficulty,
  DroneType,
  FOB,
  GameState,
  Mission,
  ResearchBranch,
  SIM_TICK_MS,
  Target,
  Vec2,
  WORLD_H,
  WORLD_W,
  frontX,
} from './types'
import { DRONE_TYPES, ENEMY_TYPES, generateWorld } from './mapgen'
import {
  buildRouteFromPoints,
  cumLengths,
  dist,
  pointAtRoute,
} from './routeGeometry'

// Re-export pointAtRoute for backward compatibility (MapView imports from sim)
export { pointAtRoute } from './routeGeometry'

// ---------------------------------------------------------------------------
// Konstandid
// ---------------------------------------------------------------------------

/** Mängija maksimaalne assetikogus kokku (kõik tüübid). */
export const ASSET_CAP = 40

/** Luureandmete (intel) lagunemine tick'i kohta – sihtmärgi AA info vanuneb. */
export const INTEL_DECAY_PER_TICK = 0.0001

/** Satelliidi ülelendude vahemik tick'ides – värskendab luuret. */
export const SATELLITE_INTERVAL = 1500

/** Kui mitu tick'i kestab rünnak sihtmärgi kohal (terminal faas). */
export const ATTACK_DURATION_TICKS = 5

/** AA atritsioon: baas-tõenäosus tick'i kohta, et AA tabab ühe drooni. */
export const AA_ATTRITION_PER_TICK = 0.0004

/** Linna AD atritsioon vaenlase missioonidele mööda teekonda (kordaja). */
const CITY_AD_ATTRITION_MULT = 8

/** Esimene vaenlase rünnak tick (900 = 1.5 min 1x kiirusel). 2x sagedasemad rünnakud. */
export const FIRST_ENEMY_ATTACK_TICK = 900

/** Vaenlase rünnakute vahemik tick'ides (2x varasemast: 600–1200). */
export const ENEMY_ATTACK_INTERVAL_MIN = 600
export const ENEMY_ATTACK_INTERVAL_MAX = 1200

/** Kättemaksu viivitus tick'ides pärast mängija sihtmärgi hävitamist (300 = 30 s 1x). */
export const RETALIATION_DELAY_TICKS = 300

// --- Raskusastmed ------------------------------------------------------------
// Veteran = senine käitumine (ülal eksporditud konstandid on tema aliased,
// et olemasolevad testid ja live balanced püsiksid). Recruit on algajale
// (grace periood + harvemad/laiemad rünnakud), commander on karmim.

export interface DifficultyConfig {
  firstAttackTick: number // esimese vaenlase rünnaku tick
  intervalMin: number // rünnakute vahemik min
  intervalMax: number // rünnakute vahemik max
  waveChance: number // tõenäosus, et tavarünnak tuleb lainena (2 missiooni)
  retaliationDelay: number // kättemaksu viivitus tick'ides
  fobTargetChance: number // kui suur osa rünnakutest sihib mängija FOB-i
  graceTicks: number // enne seda tick'i pole laineid ega kättemaksu (algaja kaitse)
  fobAirfieldThreshold: number // vaenlane ehitab FOB-i, kui lennuvälju <= see arv
  fobRandomChance: number // juhusliku FOB-ehituse tõenäosus
  fobRandomMaxAirfields: number // juhuslik ehitus võimalik, kui lennuvälju <= see
}

export const DIFFICULTY: Record<Difficulty, DifficultyConfig> = {
  recruit: {
    firstAttackTick: 1350,
    intervalMin: 900,
    intervalMax: 1800,
    waveChance: 0.1,
    retaliationDelay: 600,
    fobTargetChance: 0.35,
    graceTicks: 3600, // 6 min 1x – rahulik algus
    fobAirfieldThreshold: 1,
    fobRandomChance: 0.1,
    fobRandomMaxAirfields: 2,
  },
  veteran: {
    firstAttackTick: FIRST_ENEMY_ATTACK_TICK,
    intervalMin: ENEMY_ATTACK_INTERVAL_MIN,
    intervalMax: ENEMY_ATTACK_INTERVAL_MAX,
    waveChance: 0.25,
    retaliationDelay: RETALIATION_DELAY_TICKS,
    fobTargetChance: 0.6,
    graceTicks: 0, // senine käitumine – ilma grace'ta
    fobAirfieldThreshold: 2,
    fobRandomChance: 0.25,
    fobRandomMaxAirfields: 4,
  },
  commander: {
    firstAttackTick: 600,
    intervalMin: 450,
    intervalMax: 900,
    waveChance: 0.4,
    retaliationDelay: 180,
    fobTargetChance: 0.75,
    graceTicks: 0,
    fobAirfieldThreshold: 3,
    fobRandomChance: 0.4,
    fobRandomMaxAirfields: 5,
  },
}

/** Aktiivse raskusastme config (fallback veteran). */
function diffCfg(state: GameState): DifficultyConfig {
  return DIFFICULTY[state.difficulty] ?? DIFFICULTY.veteran
}

// --- Vaenlase FOB-id ---------------------------------------------------------

export const MAX_ENEMY_FOBS = 3 // samaaegselt aktiivsete vaenlase FOB-ide lagi
export const ENEMY_FOB_BUILD_TICKS = 1800 // ehitusaeg (3 min 1x kiirusel) – piisav aken, et FOB-i saaks juba ehitamise ajal rünnata (lend võtab tavaliselt 2–4 min)
const ENEMY_FOB_EVAL_TICKS = 600 // kui tihti AI ehitust kaalub
const ENEMY_FOB_COOLDOWN = 1800 // kahe ehituse vaheline miinimumaeg
const ENEMY_FOB_HP = 150

/** Linna isetaastumine tick'i kohta (maxHp murdosana). */
export const CITY_REGEN_PER_TICK = 0.0002

/** Remondi kiirenduse kordaja (3x). */
export const REPAIR_BOOST_MULT = 3

/** Maksimaalne samaaegsete remondi kiirenduste arv. */
export const MAX_REPAIR_BOOSTS = 2

/** Vaenlase sihtmärgi HP isetaastumine tick'i kohta. */
export const TARGET_REGEN_PER_TICK = 0.0001

/** AD patarei maksimaalne tase. */
export const MAX_AD_LEVEL = 3

/** AD patarei ehitamise aeg tick'ides (600 = 60 s 1x kiirusel). */
export const AD_BUILD_TICKS = 600

/**
 * Balance-lab'i muudetavad parameetrid. Vaikimisi = senised konstandid,
 * seega produktsiooni käitumine ei muutu. Sweep'id muudavad neid ajutiselt
 * (ja taastavad pärast), et mõõta majanduse/ajastuse tundlikkust.
 */
export const TUNING = {
  initialStockMult: 1, // algvarude kordaja (createInitialState)
  assetCap: ASSET_CAP, // lao lagi TÜÜBI kohta (tootmine peatub ainult täis tüübil)
  perTypeProductionCap: 1, // 1 = täis tüüp peatab ainult enda tootmise; 0 = vana kogulagi (A/B mõõtmiseks)
  cityRegenMult: 1, // linna isetaastumise kordaja
  enemyFobBuildTicks: ENEMY_FOB_BUILD_TICKS, // vaenlase FOB ehitusaeg
  adBuildTicks: AD_BUILD_TICKS, // AD patarei ehitusaeg
  frontShiftMax: 1000, // rinde nihke lagi idas (oli 600 – tõstetud, et FOB-id saaksid lõppmängus kaasa liikuda)
  fobMaxDistFromFront: 400, // FOB max kaugus rindest idas (700 proovitud A/B-ga – ei parandanud, sügavamad FOB-id tõmbavad rohkem vaenlase tuld)
  researchProductionEffect: 0.15, // R&D production efekt/tase (buildTime -15%)
  researchSpeedEffect: 0.15, // R&D speed efekt/tase (kang: 0.20 – A/B mõõtmisel)
  researchPayloadEffect: 0.2, // R&D payload efekt/tase (kang: 0.25 – A/B mõõtmisel)
  startingAdLevel: 1, // linnade stardi-AD tase (mapgen'is juba 1; kang: 2 – A/B mõõtmisel)
}

/** Rindejoone nihke piirid (km). DEPRECATED – kasuta TUNING.frontShiftMax (1000).
 *  See konstant on ajalooline ega vasta enam tegelikule käitumisele. */
export const FRONT_SHIFT_MAX = 1000
export const FRONT_SHIFT_MIN = -150

/** Rindejoone nihe, kui mängija kaotab linna (läände). */
export const FRONT_LOSS_ON_CITY_LOST = 60

/** Rindejoone nihe itta mitte-AA sihtmärgi hävitamise eest (km). */
export const FRONT_GAIN: Record<string, number> = {
  bridge: 20,
  depot: 25,
  command: 40,
  airfield: 50,
  sam: 0,
  radar: 0,
  fob: 30,
}

/** Algne laoseis. */
const INITIAL_STOCK: Record<string, number> = { shrike: 8, hammer: 3, lance: 4 }

// --- R&D -------------------------------------------------------------------

/** Maksimaalne tase haru kohta. */
export const MAX_RESEARCH_LEVEL: Record<ResearchBranch, number> = {
  production: 3,
  speed: 3,
  payload: 3,
  fob: 1,
}

/** Uurimuse maksumus tick'ides taseme saavutamiseks, haru kaupa. */
export const RESEARCH_COST_TICKS: Record<ResearchBranch, Record<number, number>> = {
  production: { 1: 600, 2: 1200, 3: 2400 },
  speed: { 1: 600, 2: 1200, 3: 2400 },
  payload: { 1: 600, 2: 1200, 3: 2400 },
  fob: { 1: 3600 }, // extra FOB slot – pikk arendusaeg (6 min 1x kiirusel)
}

/** Efekt taseme kohta (murdosa). fob haru efekti pole arvuline – avab lisakoha. */
export const RESEARCH_EFFECT: Record<ResearchBranch, number> = {
  production: 0.15, // buildTime -15%
  speed: 0.15, // speed +15%
  payload: 0.2, // payload +20%
  fob: 0,
}

// --- FOB -------------------------------------------------------------------

export const MAX_FOBS = 3 // baaslimiit; R&D 'fob' haru annab +1
export const FOB_BUILD_TICKS = 900
export const FOB_MAX_DIST_FROM_FRONT = 400 // km rindejoonest ida pool
export const FOB_MIN_SPACING = 150 // km teistest FOB-idest/linnadest
const FOB_HP = 50

/** Mitu FOB-i tohib korraga aktiivne olla (baas + R&D extra slot'id). */
export function maxFobs(state: GameState): number {
  return MAX_FOBS + state.research.levels.fob
}

// --- Vaenlase eskaleerumine -------------------------------------------------

export const ENEMY_TIER_TICKS = 3600 // iga 6 min mänguaega
export const ENEMY_TIER_MAX = 5

// --- Risk exposure cache (REVIEW-002 Phase A) ---------------------------------
// Declared early because createInitialState() calls clearExposureCache().
// The spatial integral is INDEPENDENT of drone type — computed once per
// route/zone-state, reused for all drone types and renders.
const exposureCache = new Map<string, number>()

/** Clear the exposure cache (campaign reset, new game). */
export function clearExposureCache(): void {
  exposureCache.clear()
}

// ---------------------------------------------------------------------------
// Oleku loomine
// ---------------------------------------------------------------------------

export function createInitialState(seed: number = 42, difficulty: Difficulty = 'veteran'): GameState {
  clearExposureCache() // REVIEW-002: campaign reset invalidates exposure cache
  const { map, cities, targets } = generateWorld(seed)
  for (const c of cities) c.adLevel = TUNING.startingAdLevel // stardi-AD (TUNING kaudu A/B-itav)
  const droneTypes = DRONE_TYPES.map((d) => ({ ...d }))
  return {
    tick: 0,
    rng: createRng(seed),
    botRng: createRng((seed ^ 0x9e3779b9) >>> 0), // DW11: bot'i oma RNG, sõltumatu sim RNG-st
    map,
    cities,
    targets,
    droneTypes,
    enemyTypes: ENEMY_TYPES.map((d) => ({ ...d })),
    assets: Object.fromEntries(
      Object.entries(INITIAL_STOCK).map(([k, v]) => [k, Math.round(v * TUNING.initialStockMult)]),
    ),
    production: Object.fromEntries(droneTypes.map((d) => [d.id, 0])),
    missions: [],
    events: [],
    speed: 1,
    paused: false,
    started: false,
    nextId: 1,
    nextEnemyAttackTick: DIFFICULTY[difficulty].firstAttackTick,
    frontShift: 0,
    research: { levels: { production: 0, speed: 0, payload: 0, fob: 0 }, active: null, progress: 0 },
    fobs: [],
    enemyTier: 0,
    retaliation: null,
    nextEnemyFobTick: 1200,
    gameOver: null,
    difficulty,
  }
}

// ---------------------------------------------------------------------------
// Abifunktsioonid
// ---------------------------------------------------------------------------

export function getAssetType(state: GameState, id: string): DroneType | undefined {
  return (
    state.droneTypes.find((d) => d.id === id) ?? state.enemyTypes.find((d) => d.id === id)
  )
}

/** Linna AD tsoon (raadius ja tugevus taseme järgi). Alati objekt (mitte null). */
export function cityADZone(city: City): { radius: number; strength: number } {
  if (city.destroyed || city.adLevel <= 0) return { radius: 0, strength: 0 }
  return {
    radius: 150 + 75 * (city.adLevel - 1),
    strength: 0.25 + 0.15 * city.adLevel,
  }
}

/** Linna terminali AA tabamise tõenäosus drooni kohta (0..1) – skaleerub HP-ga. */
export function cityTerminalAD(city: City): number {
  if (city.destroyed || city.adLevel <= 0) return 0
  return (0.2 + 0.1 * city.adLevel) * (city.hp / city.maxHp)
}

/** Kõik punktid, kust mängija missioone käivitada saab: linnad + operatiivsed FOB-id. */
function launchPoints(state: GameState): Vec2[] {
  const pts: Vec2[] = state.cities.filter((c) => !c.destroyed).map((c) => c.pos)
  for (const f of state.fobs) {
    if (!f.destroyed && f.constructionTicks === 0) pts.push(f.pos)
  }
  if (pts.length === 0) pts.push({ x: 100, y: WORLD_H / 2 }) // fallback
  return pts
}

/** Ehita teekond lähimast stardipunktist (linn/FOB) sihtmärgini (kerge kaarevus).
 *  Kasutab jagatud routeGeometry moodulit — sama geomeetria mida mapgen
 *  starter opportunity valideerimiseks kasutab (REVIEW-002B Issue 1). */
function buildRoute(state: GameState, target: Target): { route: Vec2[]; cum: number[]; length: number } {
  return buildRouteFromPoints(launchPoints(state), target.pos)
}

// --- Risk estimation (REVIEW-002 Phase A+B) -----------------------------------

/**
 * Lightweight hash of all state affecting route exposure.
 * Covers: launch points (cities+FOBs), target position, all zone states, all intel.
 * GameState is mutated in place, so object identity cannot be used for caching.
 */
function exposureCacheKey(state: GameState, target: Target): string {
  let h = 0
  const mix = (v: number) => {
    h = (h * 31 + Math.round(v * 1000)) | 0
  }
  mix(state.map.seed)
  for (const c of state.cities) {
    mix(c.destroyed ? 1 : 0)
    mix(c.pos.x)
    mix(c.pos.y)
  }
  for (const f of state.fobs) {
    mix(f.destroyed ? 1 : 0)
    mix(f.constructionTicks > 0 ? 1 : 0)
    mix(f.pos.x)
    mix(f.pos.y)
  }
  mix(target.pos.x)
  mix(target.pos.y)
  for (const t of state.targets) {
    mix(t.destroyed ? 1 : 0)
    mix(t.zone.x)
    mix(t.zone.y)
    mix(t.zone.radius)
    // REVIEW-002C Issue 2: cache key katab TÄPSELT computeSpatialExposure
    // sisendid. Peidetud t.zone.strength ja intel.confidence EI ole enam
    // sisendid (hinnang kasutab ainult knownAirDefense'i) — nende key'sse
    // jätmine põhjustaks asjatuid cache miss'e (confidence decay'ib iga tick).
    mix(t.intel.knownAirDefense)
  }
  return `${target.id}:${h}`
}

/**
 * Compute the spatial exposure integral along the route:
 *   ∫ sum_over_zones knownStrength * (1 - d/radius) ds
 * INDEPENDENT of drone type. Sampled at fixed 10 km spatial intervals
 * (decoupled from drone speed — the key REVIEW-002 Phase A optimization).
 * Uses only player-known intel (fog of war preserved). Cached.
 *
 * REVIEW-002C Issue 2:
 * - EI loeta peidetud t.zone.strength'i — tsoon jäetakse vahele ainult
 *   mängijale NÄHTAVA info põhjal (destroyed või knownAirDefense <= 0).
 *   Nii ei saa peidetud tegelik tugevus mõjutada mängijale kuvatavat hinnangut.
 * - knownStrength = knownAirDefense ILMA confidence korrutuseta —
 *   confidence väljendab hinnangu usaldusväärsust, mitte ohu taset.
 *   Unknown (madal confidence) EI tohi näida ohutu.
 */
function computeSpatialExposure(state: GameState, target: Target): number {
  const key = exposureCacheKey(state, target)
  const cached = exposureCache.get(key)
  if (cached !== undefined) return cached

  const { route, cum, length } = buildRoute(state, target)
  const SAMPLE_STEP = 10 // km — fixed spatial sampling
  const steps = Math.max(1, Math.ceil(length / SAMPLE_STEP))
  const actualStep = length / steps
  let integral = 0

  for (let i = 0; i <= steps; i++) {
    const d = Math.min(i * actualStep, length)
    const pos = pointAtRoute(route, cum, d)
    let zoneSum = 0
    for (const t of state.targets) {
      if (t.destroyed) continue // destroyed on mängijale nähtav
      const known = t.intel.knownAirDefense
      if (known <= 0) continue // mängija teadaoleva info järgi ohtu pole
      const dx = pos.x - t.zone.x
      const dy = pos.y - t.zone.y
      const d2 = Math.sqrt(dx * dx + dy * dy)
      if (d2 < t.zone.radius) {
        zoneSum += known * (1 - d2 / t.zone.radius)
      }
    }
    integral += zoneSum * actualStep
  }

  // Bound cache size to prevent unbounded growth across long sessions
  if (exposureCache.size > 500) exposureCache.clear()
  exposureCache.set(key, integral)
  return integral
}

/**
 * En-route exposure HINNANG ühe missiooni kohta (REVIEW-002 Phase B semantics,
 * REVIEW-002C Issue 2 täpsustus).
 * Tagastab kogutud exposure counter'i HINNANGULISE väärtuse kogu missiooni
 * kohta (kõik droonid jagavad ühte counter'it — engine eemaldab drooni iga
 * kord kui counter ületab täisarvu). See EI ole garantii ega statistiline
 * tõenäosus: hinnang põhineb mängija teadaoleval luurel (knownAirDefense)
 * ja ruumilisel sampling'ul. Confidence'i EI korrutata sisse — usaldusväärsus
 * kommunikeeritakse UI-s eraldi (vt presentEnRouteExposure).
 */
export function estimateEnRouteLosses(
  state: GameState,
  target: Target,
  droneType: DroneType,
): number {
  if (target.destroyed) return 0
  const spatialIntegral = computeSpatialExposure(state, target)
  // accum = ATTRITION * spatialIntegral / speed
  // (slower drones spend more ticks in each zone → more exposure)
  return (AA_ATTRITION_PER_TICK * spatialIntegral) / droneType.speed
}

/**
 * Terminal interception estimate per drone (REVIEW-002B Issue 2A).
 * Returns the player-known air defence estimate capped at the engine's 0.95 max.
 * NOT multiplied by intel confidence — confidence expresses reliability of the
 * estimate, not the danger level. Unknown (low confidence) must NOT appear safe.
 * The UI reads target.intel.confidence separately to communicate uncertainty.
 * At full accurate intel this matches the engine's actual interception roll
 * (Math.min(0.95, target.airDefense)) when knownAirDefense == airDefense.
 */
export function estimateTerminalRisk(state: GameState, target: Target): number {
  if (target.destroyed) return 0
  return Math.min(0.95, target.intel.knownAirDefense)
}

/**
 * Intel confidence for a target (0..1). Used by UI to communicate estimate
 * reliability separately from the danger estimate itself.
 */
export function getIntelConfidence(target: Target): number {
  return target.intel.confidence
}

/**
 * Legacy estimateRisk — backward-compatible wrapper.
 * Returns min(1, expected en-route losses) as a 0..1 exposure index.
 * @deprecated UI should use estimateEnRouteLosses + estimateTerminalRisk.
 */
export function estimateRisk(state: GameState, target: Target, droneType: DroneType): number {
  return Math.min(1, estimateEnRouteLosses(state, target, droneType))
}

/**
 * Aus en-route exposure esitus (REVIEW-002C Issue 2).
 *
 * Exposure counter on deterministlik MEHHANISM (droon eemaldatakse iga kord
 * kui counter ületab täisarvu), AGA mängijale kuvatav väärtus on HINNANG,
 * mis põhineb mittetäielikul luurel (knownAirDefense ± viga) ja ruumilisel
 * sampling'ul. Seetõttu EI tohi seda esitada kui "kindlaid kaotusi".
 *
 * Esitus eraldab kolm asja:
 * - level: ohu taseme hinnang (low/moderate/high) VÕI 'unknown' kui luure
 *   on ebapiisav — unknown EI TOHI kunagi näida ohutu ("negligible").
 * - estimatedLosses: hinnangulised terved kaotused (floor, cap count'ini) —
 *   alati "≈" raamides, mitte garantiina.
 * - confidence: luure usaldusväärsus eraldi (ei korruta ohu hinda).
 */
export type EnRouteThreatLevel = 'unknown' | 'low' | 'moderate' | 'high'

export interface EnRoutePresentation {
  level: EnRouteThreatLevel
  estimatedLosses: number
  progressToNext: number
  allLostEstimated: boolean
  confidence: number
}

/** Luure usaldusväärsuse lävi, millest allpool on andmed ebapiisavad. */
export const INTEL_CONFIDENCE_THRESHOLD = 0.3

export function presentEnRouteExposure(
  exposure: number,
  count: number,
  confidence: number,
): EnRoutePresentation {
  const capped = Math.min(Math.max(exposure, 0), Math.max(count, 0))
  const estimatedLosses = Math.floor(capped)
  const allLostEstimated = count > 0 && exposure >= count
  const progressToNext = allLostEstimated ? 1 : capped - estimatedLosses

  let level: EnRouteThreatLevel
  if (confidence < INTEL_CONFIDENCE_THRESHOLD) {
    level = 'unknown' // ebapiisav luure — EI tohi esitada ohutuna
  } else if (exposure < 0.5) {
    level = 'low'
  } else if (exposure < 1.5) {
    level = 'moderate'
  } else {
    level = 'high'
  }

  return { level, estimatedLosses, progressToNext, allLostEstimated, confidence }
}

/** Planeeri missioon: kaugus, ETA, en-route kaotused ja terminali risk. */
export function planMission(
  state: GameState,
  target: Target,
  droneType: DroneType,
): {
  distance: number
  etaTicks: number
  risk: number
  enRouteLosses: number
  terminalRisk: number
} {
  const { length } = buildRoute(state, target)
  const etaTicks = Math.ceil(length / droneType.speed)
  const enRouteLosses = estimateEnRouteLosses(state, target, droneType)
  const terminalRisk = estimateTerminalRisk(state, target)
  return {
    distance: length,
    etaTicks,
    risk: Math.min(1, enRouteLosses), // legacy 0..1 exposure index
    enRouteLosses,
    terminalRisk,
  }
}

/** Kergekaaluline teekonna pikkus (ilma riskianalüüsita) – nimekirjade sorteerimiseks. */
export function routeDistance(state: GameState, target: Target): number {
  return buildRoute(state, target).length
}

// ---------------------------------------------------------------------------
// Missioonid
// ---------------------------------------------------------------------------

export function launchMission(
  state: GameState,
  targetId: string,
  droneTypeId: string,
  count: number,
): { ok: boolean; error?: string; missionId?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  // DW03: valideeri count ENNE igasugust mutatsiooni – peab olema positiivne täisarv
  if (!Number.isSafeInteger(count) || count <= 0) {
    return { ok: false, error: 'Count must be a positive integer' }
  }
  const target = state.targets.find((t) => t.id === targetId)
  if (!target) return { ok: false, error: 'Target not found' }
  if (target.destroyed) return { ok: false, error: 'Target already destroyed' }
  const dt = state.droneTypes.find((d) => d.id === droneTypeId)
  if (!dt) return { ok: false, error: 'Unknown asset type' }
  const available = state.assets[droneTypeId] ?? 0
  if (count <= 0) return { ok: false, error: 'Count must be positive' }
  if (count > available) return { ok: false, error: `Only ${available} in stock` }

  const { route, cum, length } = buildRoute(state, target)
  if (length > dt.range) {
    return { ok: false, error: `Out of range (${Math.round(length)} km > ${dt.range} km)` }
  }

  state.assets[droneTypeId] = available - count
  const mission: Mission = {
    id: `m-${state.nextId++}`,
    side: 'player',
    targetId,
    droneTypeId,
    totalDrones: count,
    dronesAlive: count,
    status: 'enroute',
    route,
    cumLengths: cum,
    routeLength: length,
    distanceFlown: 0,
    launchedTick: state.tick,
    resolvedTick: null,
    attackTicksLeft: ATTACK_DURATION_TICKS,
    lossChanceAccum: 0,
    dronesAtTarget: 0,
    damageDealt: 0,
  }
  state.missions.push(mission)
  addEvent(
    state,
    `LAUNCH: ${count}x ${dt.name} → ${target.name} (${Math.round(length)} km, ETA ${Math.ceil(length / dt.speed)} ticks)`,
  )
  return { ok: true, missionId: mission.id }
}

export function abortMission(state: GameState, missionId: string): boolean {
  if (state.gameOver) return false // DW15: pärast kampaania lõppu ei tohi olekut muuta
  const m = state.missions.find((x) => x.id === missionId)
  if (!m || m.status !== 'enroute' || m.side !== 'player') return false
  m.status = 'aborted'
  m.resolvedTick = state.tick
  addEvent(state, `ABORTED: mission ${m.id} recalled`)
  return true
}

// --- Mängija tegevused (varem store'is; nüüd engine'is, et headless policy'd
// saaksid neid kasutada). Veateated peavad jääma täpselt samaks (UI tõlgib neid). ---

/** Kiirendatud remont: max MAX_REPAIR_BOOSTS asukohta korraga. */
export function toggleRepairBoost(state: GameState, cityId: string): { ok: boolean; error?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  const city = state.cities.find((c) => c.id === cityId)
  if (!city) return { ok: false, error: 'City not found' }
  if (city.destroyed) return { ok: false, error: 'Destroyed cities cannot be repaired' }
  if (!city.repairBoost) {
    if (city.hp >= city.maxHp) return { ok: false, error: 'City is already at full health' }
    const active = state.cities.filter((c) => !c.destroyed && c.repairBoost).length
    if (active >= MAX_REPAIR_BOOSTS) {
      return { ok: false, error: `Repair crews busy (max ${MAX_REPAIR_BOOSTS} locations)` }
    }
  }
  city.repairBoost = !city.repairBoost
  return { ok: true }
}

/** AD patarei ehitamine linna (võtab aega, max tase). */
export function buildAD(state: GameState, cityId: string): { ok: boolean; error?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  const city = state.cities.find((c) => c.id === cityId)
  if (!city) return { ok: false, error: 'City not found' }
  if (city.destroyed) return { ok: false, error: 'Destroyed cities cannot build AD' }
  if (city.adLevel >= MAX_AD_LEVEL) return { ok: false, error: 'AD already at max level' }
  if (city.adBuilding > 0) return { ok: false, error: 'AD construction already in progress' }
  city.adBuilding = TUNING.adBuildTicks
  return { ok: true }
}

/** R&D: käivita uurimus (korraga üks, max tase). */
export function startResearch(state: GameState, branch: ResearchBranch): { ok: boolean; error?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  const r = state.research
  if (r.active) return { ok: false, error: 'Research already in progress' }
  if (r.levels[branch] >= MAX_RESEARCH_LEVEL[branch]) return { ok: false, error: 'Already at max level' }
  r.active = branch
  r.progress = 0
  return { ok: true }
}

function buildEnemyRoute(state: GameState, from: Vec2, to: Vec2): { route: Vec2[]; cum: number[]; length: number } {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  const offset = 120 * Math.sin(from.x * 0.003 + to.y * 0.004)
  const route = [from, { x: mid.x, y: mid.y + offset }, to]
  const cum = cumLengths(route)
  return { route, cum, length: cum[cum.length - 1] }
}

/** Leia vaenlase FOB-ile tark asukoht: rinde lähedal (ida pool), nõrkade linnade lähedal, piisava vahemaa ga. */
function findSmartEnemyFobSpot(state: GameState): Vec2 | null {
  const cities = state.cities.filter((c) => !c.destroyed)
  if (cities.length === 0) return null
  // nõrgimad linnad: madal AD tase + damaged HP
  const weakest = [...cities]
    .map((c) => ({ c, weak: (MAX_AD_LEVEL - c.adLevel) + (1 - c.hp / c.maxHp) }))
    .sort((a, b) => b.weak - a.weak)
    .slice(0, 3)
    .map((w) => w.c)
  let best: Vec2 | null = null
  let bestScore = -Infinity
  for (let i = 0; i < 24; i++) {
    const y = range(state.rng, 100, WORLD_H - 100)
    const fx = frontX(state.map.front, y, state.frontShift)
    const x = fx + range(state.rng, 150, 450) // 150–450 km rindest ida pool
    if (x > WORLD_W - 100) continue
    const pos = { x, y }
    // piisav vahemaa teistest vaenlase baaside ja mängija FOB-idest
    let ok = true
    for (const t of state.targets) {
      if (t.destroyed) continue
      if ((t.kind === 'fob' || t.kind === 'airfield') && dist(t.pos, pos) < 250) {
        ok = false
        break
      }
    }
    if (ok) {
      for (const f of state.fobs) {
        if (!f.destroyed && dist(f.pos, pos) < 250) {
          ok = false
          break
        }
      }
    }
    if (!ok) continue
    // skoor: nõrkade linnade lähedus + rinde lähedus
    let score = 0
    for (const c of weakest) {
      const d = dist(c.pos, pos)
      score += (Math.max(0, 800 - d) / 800) * (1 + (MAX_AD_LEVEL - c.adLevel))
    }
    score += Math.max(0, 450 - (x - fx)) / 450
    if (score > bestScore) {
      bestScore = score
      best = pos
    }
  }
  return best
}

/** Vaenlase AI ehitab FOB-e, kui lennuvälju jääb väheks – asukoht valitakse targalt. */
function tryBuildEnemyFOB(state: GameState): void {
  if (!state.started) return
  // Kui kõik mitte-FOB objektid on hävitatud, pole vaenlasel enam baasi, millelt
  // uusi FOB-e ehitada – allesjäänud FOB-id jäävad mängija hävitada (võidutingimus:
  // kõik objektid maas). Ilma selle kaitseta ehitaks vaenlane FOB-e lõputult.
  if (!state.targets.some((t) => t.kind !== 'fob' && !t.destroyed)) return
  if (state.tick < state.nextEnemyFobTick) return
  const airfieldsLeft = state.targets.filter((t) => t.kind === 'airfield' && !t.destroyed).length
  const enemyFobs = state.targets.filter((t) => t.kind === 'fob' && !t.destroyed)
  if (enemyFobs.length >= MAX_ENEMY_FOBS) return
  const cfg = diffCfg(state)
  const shouldBuild =
    airfieldsLeft <= cfg.fobAirfieldThreshold ||
    (airfieldsLeft <= cfg.fobRandomMaxAirfields && nextRandom(state.rng) < cfg.fobRandomChance)
  if (!shouldBuild) return
  const pos = findSmartEnemyFobSpot(state)
  if (!pos) return
  // NATO foneetiline tähestik FOB-ide nimedeks
  const FOB_CALLSIGNS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']
  const n = state.targets.filter((t) => t.kind === 'fob').length
  const ad = 0.3 + nextRandom(state.rng) * 0.2
  const target: Target = {
    id: `efob-${state.nextId++}`,
    name: `Enemy FOB ${FOB_CALLSIGNS[n % FOB_CALLSIGNS.length]}`,
    kind: 'fob',
    pos,
    hp: ENEMY_FOB_HP,
    maxHp: ENEMY_FOB_HP,
    airDefense: ad,
    zone: { x: pos.x, y: pos.y, radius: 100, strength: ad },
    destroyed: false,
    buildTicks: TUNING.enemyFobBuildTicks,
    intel: {
      confidence: 0.3,
      lastUpdatedTick: state.tick,
      knownAirDefense: Math.round(ad * 0.5 * 100) / 100,
    },
  }
  state.targets.push(target)
  state.nextEnemyFobTick = state.tick + ENEMY_FOB_COOLDOWN
  addEvent(
    state,
    `ENEMY FOB detected: ${target.name} under construction near the front (~${Math.round((ENEMY_FOB_BUILD_TICKS * SIM_TICK_MS) / 1000)}s) – strike it before it becomes operational!`,
  )
}

interface EnemyAttackOpts {
  originPos?: Vec2 // kättemaks: sihi rünnaku lähtekoha lähedale ja saada laine
}

/**
 * Vaenlane käivitab rünnaku(d):
 * - FOB-id on prioriteetsed sihtmärgid (pole AA-d) – FOB_TARGET_CHANCE
 * - osa rünnakuid tuleb lainetena (mitu missiooni sama sihtmärgi pihta)
 * - kättemaks (originPos): laine, mis sihib mängija rünnaku lähtekohta
 */
function launchEnemyAttack(state: GameState, opts?: EnemyAttackOpts): void {
  const cfg = diffCfg(state)
  const airfields = state.targets.filter((t) => t.kind === 'airfield' && !t.destroyed)
  const enemyFobOrigins = state.targets.filter(
    (t) => t.kind === 'fob' && !t.destroyed && t.buildTicks === 0,
  )
  const origins = [...airfields, ...enemyFobOrigins]
  if (origins.length === 0) return // pole ühtegi stardibaasi – rünnakud peatuvad ajutiselt
  const cities = state.cities.filter((c) => !c.destroyed)
  const fobs = state.fobs.filter((f) => !f.destroyed && f.constructionTicks === 0)
  const allTargets = [
    ...cities.map((c) => ({ id: c.id, name: c.name, pos: c.pos })),
    ...fobs.map((f) => ({ id: f.id, name: f.name, pos: f.pos })),
  ]
  if (allTargets.length === 0) return

  // --- Sihtmärgi valik ---
  let tgt: { id: string; name: string; pos: Vec2 }
  if (opts?.originPos) {
    // Kättemaks: lähim linn/FOB rünnaku lähtekohale (kui startis FOB → seesama FOB)
    let best = allTargets[0]
    let bestD = Infinity
    for (const t of allTargets) {
      const d = dist(t.pos, opts.originPos)
      if (d < bestD) {
        bestD = d
        best = t
      }
    }
    tgt = best
  } else {
    const wantFob =
      fobs.length > 0 && (cities.length === 0 || nextRandom(state.rng) < cfg.fobTargetChance)
    if (wantFob) {
      const f = fobs[Math.floor(nextRandom(state.rng) * fobs.length)]
      tgt = { id: f.id, name: f.name, pos: f.pos }
    } else {
      const c = cities[Math.floor(nextRandom(state.rng) * cities.length)]
      tgt = { id: c.id, name: c.name, pos: c.pos }
    }
  }

  // --- Laine suurus ---
  // Grace perioodil (algaja kaitse) tavarünnakud.laineid ei tule; RNG järjekord
  // jääb samaks, et veteran'i determinism ei muutuks.
  const isRetaliation = opts?.originPos !== undefined
  const waveSize = isRetaliation
    ? 2 + Math.floor(nextRandom(state.rng) * 2) // kättemaks: 2–3 missiooni
    : nextRandom(state.rng) < cfg.waveChance && state.tick >= cfg.graceTicks
      ? 2
      : 1

  // --- Missioonid ---
  let lastKind = state.enemyTypes[0]
  let lastCount = 1
  for (let i = 0; i < waveSize; i++) {
    const from = origins[Math.floor(nextRandom(state.rng) * origins.length)].pos
    const kind = nextRandom(state.rng) < 0.7 ? state.enemyTypes[0] : state.enemyTypes[1]
    const count = 1 + Math.floor(nextRandom(state.rng) * 2) // 1-2 assetti
    lastKind = kind
    lastCount = count
    const { route, cum, length } = buildEnemyRoute(state, from, tgt.pos)
    const mission: Mission = {
      id: `e-${state.nextId++}`,
      side: 'enemy',
      targetId: tgt.id,
      droneTypeId: kind.id,
      totalDrones: count,
      dronesAlive: count,
      status: 'enroute',
      route,
      cumLengths: cum,
      routeLength: length,
      distanceFlown: 0,
      launchedTick: state.tick,
      resolvedTick: null,
      attackTicksLeft: ATTACK_DURATION_TICKS,
      lossChanceAccum: 0,
      dronesAtTarget: 0,
      damageDealt: 0,
    }
    state.missions.push(mission)
  }

  if (isRetaliation) {
    addEvent(state, `ENEMY RETALIATION WAVE: ${waveSize} missions inbound to ${tgt.name}`)
  } else if (waveSize > 1) {
    addEvent(state, `ENEMY ATTACK WAVE: ${waveSize} missions inbound to ${tgt.name}`)
  } else {
    addEvent(state, `ENEMY ATTACK: ${lastCount}x ${lastKind.name} inbound to ${tgt.name}`)
  }

  // Kättemaks ei muuda tavalist ajakava – see jookseb edasi oma graafikus
  if (!isRetaliation) {
    state.nextEnemyAttackTick =
      state.tick +
      cfg.intervalMin +
      Math.floor(nextRandom(state.rng) * (cfg.intervalMax - cfg.intervalMin))
  }
}

/** Tühista kõik pooleliolevad missioonid, mille sihtmärk on hävitatud. */
export function cancelMissionsToTarget(
  state: GameState,
  targetId: string,
  exceptMissionId: string | null,
  targetName: string,
): void {
  for (const m of state.missions) {
    if (m.targetId !== targetId) continue
    if (m.status !== 'enroute' && m.status !== 'attacking') continue
    if (exceptMissionId && m.id === exceptMissionId) continue
    m.status = 'aborted'
    m.resolvedTick = state.tick
    if (m.side === 'player') {
      addEvent(state, `Mission ${m.id} cancelled – target ${targetName} destroyed`)
    } else {
      addEvent(state, `ENEMY mission ${m.id} cancelled – ${targetName} destroyed`)
    }
  }
}

export function addEvent(state: GameState, message: string): void {
  state.events.push({ tick: state.tick, message })
  if (state.events.length > 200) state.events.splice(0, state.events.length - 200)
}

// ---------------------------------------------------------------------------
// FOB ehitamine
// ---------------------------------------------------------------------------

/** Kontrolli, kas (x,y) on kehtiv FOB asukoht. excludeFobId – enda FOB-i vahemaa ei loe (relokatsioon). */
function validateFOBSpot(
  state: GameState,
  x: number,
  y: number,
  excludeFobId: string | null,
): { ok: boolean; error?: string } {
  const fx = frontX(state.map.front, y, state.frontShift)
  if (x <= fx) return { ok: false, error: 'FOB must be east of the front line (occupied territory)' }
  if (x - fx > TUNING.fobMaxDistFromFront)
    return { ok: false, error: `Too far forward (max ${TUNING.fobMaxDistFromFront} km east of the front)` }
  const pos = { x, y }
  for (const f of state.fobs) {
    if (f.id === excludeFobId || f.destroyed) continue
    if (dist(f.pos, pos) < FOB_MIN_SPACING) return { ok: false, error: 'Too close to another FOB' }
  }
  for (const c of state.cities) {
    if (!c.destroyed && dist(c.pos, pos) < FOB_MIN_SPACING)
      return { ok: false, error: 'Too close to a city' }
  }
  return { ok: true }
}

/**
 * Ehita FOB okupeeritud alale: peab olema rindejoonest ida pool,
 * max FOB_MAX_DIST_FROM_FRONT km rindest, min FOB_MIN_SPACING teistest
 * FOB-idest/linnadest, max maxFobs(state) tükki. FOB-il pole AA-võimekust.
 */
export function placeFOB(state: GameState, x: number, y: number): { ok: boolean; error?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  if (!state.started) return { ok: false, error: 'Start the campaign first' }
  const active = state.fobs.filter((f) => !f.destroyed)
  if (active.length >= maxFobs(state))
    return { ok: false, error: `Max ${maxFobs(state)} FOBs active` }
  const spot = validateFOBSpot(state, x, y, null)
  if (!spot.ok) return spot
  const fob: FOB = {
    id: `fob-${state.nextId++}`,
    name: `FOB ${state.fobs.length + 1}`,
    pos: { x, y },
    hp: FOB_HP,
    maxHp: FOB_HP,
    constructionTicks: FOB_BUILD_TICKS,
    destroyed: false,
  }
  state.fobs.push(fob)
  addEvent(state, `${fob.name} under construction (${Math.round((FOB_BUILD_TICKS * SIM_TICK_MS) / 1000)}s at 1x)`)
  return { ok: true }
}

/**
 * Relokeeri olemasolev FOB uude asukohta (sama valideerimine kui ehitamisel,
 * enda vahemaa ei loe). Võtab sama aja kui ehitamine – seni pole stardipunkt.
 */
export function relocateFOB(
  state: GameState,
  fobId: string,
  x: number,
  y: number,
): { ok: boolean; error?: string } {
  if (state.gameOver) return { ok: false, error: 'Campaign is over' }
  if (!state.started) return { ok: false, error: 'Start the campaign first' }
  const fob = state.fobs.find((f) => f.id === fobId)
  if (!fob) return { ok: false, error: 'FOB not found' }
  if (fob.destroyed) return { ok: false, error: 'Destroyed FOB cannot be relocated' }
  if (fob.constructionTicks > 0)
    return { ok: false, error: 'FOB is still being set up – wait until operational' }
  const spot = validateFOBSpot(state, x, y, fob.id)
  if (!spot.ok) return spot
  fob.pos = { x, y }
  fob.constructionTicks = FOB_BUILD_TICKS
  addEvent(
    state,
    `${fob.name} relocating – operational in ${Math.round((FOB_BUILD_TICKS * SIM_TICK_MS) / 1000)}s at 1x`,
  )
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Põhitsükkel
// ---------------------------------------------------------------------------

export function tick(state: GameState): void {
  if (state.gameOver) return // kampaania on lõppenud – sim külmub täielikult
  state.tick++

  // --- Passiivne tootmine -------------------------------------------------
  // Lagi on tüübipõhine: täis tüüp peatab AINULT enda tootmise, teised jätkavad.
  // (Varem peatas ühine kogulagi KÕIKIDE tüüpide tootmise – deadlock, kus nt
  // 40 shrike'i blokeeris hammerite/lance'ide ehitamise üldse.)
  for (const dt of state.droneTypes) {
    if (TUNING.perTypeProductionCap) {
      if ((state.assets[dt.id] ?? 0) >= TUNING.assetCap) continue
    } else {
      const totalStock = Object.values(state.assets).reduce((a, b) => a + b, 0)
      if (totalStock >= TUNING.assetCap) break
    }
    state.production[dt.id] = (state.production[dt.id] ?? 0) + 1
    if (state.production[dt.id] >= dt.buildTime) {
      state.production[dt.id] = 0
      state.assets[dt.id] = (state.assets[dt.id] ?? 0) + 1
    }
  }

  // --- Luureandmete lagunemine + sihtmärgi HP isetaastumine + FOB ehitus -----
  for (const t of state.targets) {
    if (t.destroyed) continue
    if (t.buildTicks > 0) {
      t.buildTicks--
      if (t.buildTicks === 0) {
        addEvent(state, `${t.name} operational – enemy attacks now launch from there`)
      }
    }
    t.intel.confidence = Math.max(0, t.intel.confidence - INTEL_DECAY_PER_TICK)
    if (t.hp < t.maxHp) {
      t.hp = Math.min(t.maxHp, t.hp + t.maxHp * TARGET_REGEN_PER_TICK)
    }
  }

  // --- Linnade remont ja AD ehitus -----------------------------------------
  for (const c of state.cities) {
    if (c.destroyed) continue
    if (c.hp < c.maxHp) {
      const mult = c.repairBoost ? REPAIR_BOOST_MULT : 1
      c.hp = Math.min(c.maxHp, c.hp + c.maxHp * CITY_REGEN_PER_TICK * mult * TUNING.cityRegenMult)
    }
    // Remondi meeskond vabaneb automaatselt, kui linn saab terveks
    if (c.repairBoost && c.hp >= c.maxHp) {
      c.repairBoost = false
      addEvent(state, `${c.name}: repairs complete – repair crew freed`)
    }
    if (c.adBuilding > 0) {
      c.adBuilding--
      if (c.adBuilding === 0) {
        c.adLevel = Math.min(MAX_AD_LEVEL, c.adLevel + 1)
        addEvent(state, `${c.name}: AD battery online (level ${c.adLevel})`)
      }
    }
  }

  // --- R&D edenemine (korraga üks uurimus) ----------------------------------
  if (state.research.active) {
    state.research.progress++
    const branch = state.research.active
    const nextLevel = state.research.levels[branch] + 1
    const cost = RESEARCH_COST_TICKS[branch][nextLevel] ?? Number.POSITIVE_INFINITY
    if (state.research.progress >= cost) {
      state.research.levels[branch] = nextLevel
      if (branch === 'fob') {
        // Extra FOB slot – maxFobs() kasvab automaatselt levels.fob järgi
        addEvent(state, `R&D complete: extra FOB slot unlocked (max ${maxFobs(state)} FOBs)`)
      } else {
        for (const dt of state.droneTypes) {
          if (branch === 'production') {
            dt.buildTime = Math.max(20, Math.round(dt.buildTime * (1 - TUNING.researchProductionEffect)))
          } else if (branch === 'speed') {
            dt.speed = dt.speed * (1 + TUNING.researchSpeedEffect)
          } else {
            dt.payload = Math.round(dt.payload * (1 + TUNING.researchPayloadEffect))
          }
        }
        addEvent(state, `R&D complete: ${branch} level ${nextLevel}`)
      }
      state.research.active = null
      state.research.progress = 0
    }
  }

  // --- FOB ehitus -----------------------------------------------------------
  for (const f of state.fobs) {
    if (f.destroyed || f.constructionTicks <= 0) continue
    f.constructionTicks--
    if (f.constructionTicks === 0) {
      addEvent(state, `${f.name} operational – drones can launch from here`)
    }
  }

  // --- Vaenlase eskaleerumine (assetid muutuvad ajas paremaks) --------------
  const tier = Math.min(ENEMY_TIER_MAX, Math.floor(state.tick / ENEMY_TIER_TICKS))
  if (tier > state.enemyTier) {
    state.enemyTier = tier
    for (const dt of state.enemyTypes) {
      dt.speed = dt.speed * 1.15
      dt.payload = Math.round(dt.payload * 1.2)
    }
    addEvent(state, `ENEMY ESCALATION (tier ${tier}): enemy assets are faster and hit harder`)
  }

  // --- Satelliidi ülelend: värskenda luuret ----------------------------------
  if (state.tick % SATELLITE_INTERVAL === 0) {
    for (const t of state.targets) {
      if (t.destroyed) continue
      t.intel.knownAirDefense = t.airDefense
      t.intel.confidence = Math.min(1, t.intel.confidence + 0.5)
      t.intel.lastUpdatedTick = state.tick
    }
    addEvent(state, 'SATELLITE PASS: intel refreshed')
  }

  // --- Vaenlase FOB-ehitus (AI kaalub perioodiliselt uue baasi rajamist) ------
  if (state.tick % ENEMY_FOB_EVAL_TICKS === 0) {
    tryBuildEnemyFOB(state)
  }

  // --- Vaenlase rünnakute ajakava -------------------------------------------
  if (state.retaliation && state.tick >= state.retaliation.tick) {
    const originPos = state.retaliation.originPos
    state.retaliation = null
    launchEnemyAttack(state, { originPos })
  } else if (state.tick >= state.nextEnemyAttackTick) {
    launchEnemyAttack(state)
  }

  // --- Missioonid -------------------------------------------------------------
  for (const m of state.missions) {
    if (m.status !== 'enroute' && m.status !== 'attacking') continue
    const dt = getAssetType(state, m.droneTypeId) ?? state.droneTypes[0]

    if (m.status === 'enroute') {
      m.distanceFlown += dt.speed // km per tick

      if (m.side === 'player') {
        // Vaenlase AA atritsioon mööda teekonda (tõelised tsoonid)
        const pos = pointAtRoute(m.route, m.cumLengths, m.distanceFlown)
        for (const t of state.targets) {
          if (t.destroyed || t.zone.strength <= 0) continue
          const d = dist(pos, { x: t.zone.x, y: t.zone.y })
          if (d < t.zone.radius) {
            m.lossChanceAccum += t.zone.strength * (1 - d / t.zone.radius) * AA_ATTRITION_PER_TICK
          }
        }
        while (m.lossChanceAccum >= 1 && m.dronesAlive > 0) {
          m.lossChanceAccum -= 1
          m.dronesAlive--
          addEvent(state, `Mission ${m.id}: drone lost to AA (${m.dronesAlive}/${m.totalDrones} left)`)
        }
        if (m.dronesAlive <= 0) {
          m.status = 'failed'
          m.resolvedTick = state.tick
          addEvent(state, `MISSION ${m.id} FAILED: all drones lost en route`)
          continue
        }
      } else {
        // Vaenlase missioon: mängija linna AD tsoonid püüavad kinni
        const pos = pointAtRoute(m.route, m.cumLengths, m.distanceFlown)
        for (const c of state.cities) {
          if (c.destroyed) continue
          const zone = cityADZone(c)
          if (zone.radius <= 0) continue
          const d = dist(pos, c.pos)
          if (d < zone.radius) {
            m.lossChanceAccum +=
              zone.strength * (1 - d / zone.radius) * AA_ATTRITION_PER_TICK * CITY_AD_ATTRITION_MULT
          }
        }
        while (m.lossChanceAccum >= 1 && m.dronesAlive > 0) {
          m.lossChanceAccum -= 1
          m.dronesAlive--
          addEvent(
            state,
            `Enemy drone intercepted by city AD (${m.dronesAlive}/${m.totalDrones} left)`,
          )
        }
        if (m.dronesAlive <= 0) {
          m.status = 'failed'
          m.resolvedTick = state.tick
          addEvent(state, `ENEMY mission ${m.id} destroyed by air defenses`)
          continue
        }
      }

      if (m.distanceFlown >= m.routeLength) {
        m.status = 'attacking'
        m.attackTicksLeft = ATTACK_DURATION_TICKS
        m.dronesAtTarget = m.dronesAlive
        if (m.side === 'player') {
          const target = state.targets.find((t) => t.id === m.targetId)
          addEvent(state, `Mission ${m.id}: ${m.dronesAlive} drones over ${target?.name ?? '?'} – attacking`)
        } else {
          const city = state.cities.find((c) => c.id === m.targetId)
          const fob = state.fobs.find((f) => f.id === m.targetId)
          addEvent(state, `ENEMY STRIKE INBOUND: ${m.id} reached ${city?.name ?? fob?.name ?? '?'}`)
        }
      }
    } else if (m.status === 'attacking') {
      m.attackTicksLeft--
      if (m.attackTicksLeft > 0) continue

      // Terminal: arvuta kahju
      if (m.side === 'player') {
        const target = state.targets.find((t) => t.id === m.targetId)
        if (!target || target.destroyed) {
          m.status = 'aborted'
          m.resolvedTick = state.tick
          continue
        }
        const adChance = Math.min(0.95, target.airDefense)
        let damage = 0
        let lost = 0
        for (let i = 0; i < m.dronesAlive; i++) {
          if (nextRandom(state.rng) < adChance) {
            lost++
            continue
          }
          damage += dt.payload
        }
        m.dronesAlive -= lost
        m.damageDealt = damage
        target.hp = Math.max(0, target.hp - damage)
        if (target.hp <= 0 && !target.destroyed) {
          target.destroyed = true
          addEvent(state, `TARGET DESTROYED: ${target.name} (mission ${m.id})`)
          // Kättemaks: vaenlane jälitab rünnaku lähtekohta ja saadab laine
          // (grace perioodil – algaja kaitse – kättemaksu ei planeerita)
          const cfg = diffCfg(state)
          if (
            state.tick >= cfg.graceTicks &&
            (!state.retaliation || state.tick + cfg.retaliationDelay < state.retaliation.tick)
          ) {
            state.retaliation = { tick: state.tick + cfg.retaliationDelay, originPos: m.route[0] }
            addEvent(
              state,
              `ENEMY RETALIATION IMMINENT: wave forming against your launch area (~${Math.round((cfg.retaliationDelay * SIM_TICK_MS) / 1000)}s)`,
            )
          }
          // Mitte-AA sihtmärgi hävitamine liigutab rindejoont itta
          const gain = FRONT_GAIN[target.kind] ?? 0
          if (gain > 0) {
            state.frontShift = Math.min(TUNING.frontShiftMax, state.frontShift + gain)
            addEvent(state, `Front line advanced east (+${gain} km) – ${target.name} destroyed`)
          }
          cancelMissionsToTarget(state, target.id, m.id, target.name)
        }
        m.status = damage > 0 ? 'completed' : 'failed'
        m.resolvedTick = state.tick
        addEvent(
          state,
          `Mission ${m.id} resolved on ${target.name}: ${damage} damage, ${lost} drones lost to terminal AA (target hp ${Math.round(target.hp)}/${target.maxHp})`,
        )
      } else {
        const city = state.cities.find((c) => c.id === m.targetId)
        const fob = state.fobs.find((f) => f.id === m.targetId)
        if (city) {
          if (city.destroyed) {
            m.status = 'aborted'
            m.resolvedTick = state.tick
            continue
          }
          const adChance = cityTerminalAD(city)
          let damage = 0
          let lost = 0
          for (let i = 0; i < m.dronesAlive; i++) {
            if (nextRandom(state.rng) < adChance) {
              lost++
              continue
            }
            damage += dt.payload
          }
          m.dronesAlive -= lost
          m.damageDealt = damage
          city.hp = Math.max(0, city.hp - damage)
          if (city.hp <= 0 && !city.destroyed) {
            city.destroyed = true
            // DW04: vabasta remondimeeskond ja peata pooleliolev AD ehitus
            city.repairBoost = false
            city.adBuilding = 0
            state.frontShift = Math.max(FRONT_SHIFT_MIN, state.frontShift - FRONT_LOSS_ON_CITY_LOST)
            addEvent(state, `Front line pushed back west (-${FRONT_LOSS_ON_CITY_LOST} km) – ${city.name} lost`)
            cancelMissionsToTarget(state, city.id, m.id, city.name)
          }
          m.status = damage > 0 ? 'completed' : 'failed'
          m.resolvedTick = state.tick
          addEvent(
            state,
            `ENEMY STRIKE on ${city.name}: ${damage} damage, ${lost} intercepted (city hp ${Math.round(city.hp)}/${city.maxHp})`,
          )
          if (m.dronesAlive <= 0) {
            addEvent(state, `ENEMY mission ${m.id} destroyed by air defenses`)
          }
        } else if (fob) {
          if (fob.destroyed) {
            m.status = 'aborted'
            m.resolvedTick = state.tick
            continue
          }
          // DW05: kui FOB on vahepeal relokeeritud, tabab rakett tühja kohta
          const endpoint = m.route[m.route.length - 1]
          const fobMoved = Math.hypot(endpoint.x - fob.pos.x, endpoint.y - fob.pos.y) > 1
          if (fobMoved) {
            m.damageDealt = 0
            m.status = 'failed'
            m.resolvedTick = state.tick
            addEvent(state, `ENEMY mission ${m.id} hit empty ground – ${fob.name} had relocated`)
            continue
          }
          // FOB-il pole AA-võimekust – lihtne maha võtta
          const damage = m.dronesAlive * dt.payload
          m.damageDealt = damage
          m.dronesAlive = 0
          fob.hp = Math.max(0, fob.hp - damage)
          if (fob.hp <= 0 && !fob.destroyed) {
            fob.destroyed = true
            addEvent(state, `FOB DESTROYED: ${fob.name} (enemy mission ${m.id})`)
            cancelMissionsToTarget(state, fob.id, m.id, fob.name)
          }
          m.status = damage > 0 ? 'completed' : 'failed'
          m.resolvedTick = state.tick
          addEvent(
            state,
            `ENEMY STRIKE on ${fob.name}: ${damage} damage, no AA resistance (fob hp ${Math.round(fob.hp)}/${fob.maxHp})`,
          )
        } else {
          m.status = 'aborted'
          m.resolvedTick = state.tick
        }
      }
    }
  }

  // --- Kampaania lõpp -------------------------------------------------------
  if (state.started && !state.gameOver) {
    if (state.cities.every((c) => c.destroyed)) {
      state.gameOver = 'defeat'
      addEvent(state, 'CAMPAIGN FAILED: all cities lost – drone command has fallen')
    } else if (state.targets.every((t) => t.destroyed)) {
      // Võit = KÕIK vaenlase objektid maas (sillad, depood, staabid, lennuväljad,
      // SAM-id, radarid, vaenlase FOB-id). Rindejoone 600 km on ainult lagi, mitte võit.
      state.gameOver = 'victory'
      addEvent(state, 'VICTORY: every enemy target destroyed – the adversary has been driven out')
    }
  }
}

/** Formaadi tick'id inimloetavaks mänguajaks (HH:MM:SS). */
export function formatGameTime(tick: number): string {
  const totalSec = Math.floor((tick * SIM_TICK_MS) / 1000)
  const h = Math.floor(totalSec / 3600)
    .toString()
    .padStart(2, '0')
  const m = Math.floor((totalSec % 3600) / 60)
    .toString()
    .padStart(2, '0')
  const s = (totalSec % 60).toString().padStart(2, '0')
  return `${h}:${m}:${s}`
}

export function gameTimeString(state: GameState): string {
  return formatGameTime(state.tick)
}
