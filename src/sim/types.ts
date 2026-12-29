export interface Vec2 {
  x: number
  y: number
}

// Maailm on 3000 x 2000 km – suur strateegiline skaala (kaitsja läänes, suurem vastane idas).
// Kaugemad sihtmärgid on ~2500 km kaugusel.
export const WORLD_W = 3000
export const WORLD_H = 2000
export const SIM_TICK_MS = 100 // 10 sim-tikki sekundis 1x kiirusel

export type TargetKind = 'bridge' | 'depot' | 'radar' | 'command' | 'airfield' | 'sam' | 'fob'
export type MissionStatus = 'enroute' | 'attacking' | 'completed' | 'failed' | 'aborted'

export interface FrontLine {
  baseX: number
  amplitude: number
  frequency: number
  phase: number
}

export function frontX(front: FrontLine, y: number, shift = 0): number {
  return front.baseX + shift + front.amplitude * Math.sin(y * front.frequency + front.phase)
}

export interface AirDefenseZone {
  x: number
  y: number
  radius: number
  strength: number // 0..1
}

export interface IntelInfo {
  confidence: number // 0..1, decays over time
  lastUpdatedTick: number
  knownAirDefense: number // estimated AD strength 0..1 (may be inaccurate)
}

export interface Target {
  id: string
  name: string
  kind: TargetKind
  pos: Vec2
  hp: number
  maxHp: number
  airDefense: number // true terminal defense 0..1 (player only sees an estimate)
  zone: AirDefenseZone
  destroyed: boolean
  buildTicks: number // >0 = vaenlase FOB alles ehitamisel (ei saa veel rünnakuid käivitada)
  intel: IntelInfo
}

export interface City {
  id: string
  name: string
  pos: Vec2
  hp: number
  maxHp: number
  adLevel: number // 1..MAX_AD_LEVEL – õhutõrje tase (tsoon + terminal intercept)
  adBuilding: number // AD ehituse edenemine tick'ides (0 = ei ehita)
  repairBoost: boolean // kiirendatud remont (max MAX_REPAIR_BOOSTS linna korraga)
  destroyed: boolean
}

export interface BorderOffset {
  base: number
  amp: number
  freq: number
  phase: number
}

export interface GameMap {
  seed: number
  cellsX: number // heightmap resolution
  cellsY: number
  heightmap: number[] // cellsX*cellsY, values 0..1
  front: FrontLine
  borderOffset: BorderOffset // international border = front line + offset (always east)
}

// International border: always east of the front line (front has moved west
// into defender territory, like an invasion). Offset is always positive.
export function borderX(map: GameMap, y: number, shift = 0): number {
  const o = map.borderOffset
  return frontX(map.front, y, shift) + o.base + o.amp * Math.sin(y * o.freq + o.phase)
}

export interface DroneType {
  id: string
  name: string
  kind: 'drone' | 'rocket'
  speed: number // km per tick
  payload: number // damage per asset
  range: number // max route length, km
  buildTime: number // ticks to produce one
}

export interface Mission {
  id: string
  side: 'player' | 'enemy'
  targetId: string
  droneTypeId: string
  totalDrones: number
  dronesAlive: number
  status: MissionStatus
  route: Vec2[]
  cumLengths: number[]
  routeLength: number
  distanceFlown: number
  launchedTick: number
  resolvedTick: number | null
  attackTicksLeft: number
  lossChanceAccum: number
  dronesAtTarget: number // how many assets reached the target
  damageDealt: number // total damage to the target
}

export interface GameEvent {
  tick: number
  message: string
}

export type ResearchBranch = 'production' | 'speed' | 'payload' | 'fob'

export type GameOverStatus = 'victory' | 'defeat'

export type Difficulty = 'recruit' | 'veteran' | 'commander'

export interface ResearchState {
  levels: Record<ResearchBranch, number> // 0..MAX_RESEARCH_LEVEL
  active: ResearchBranch | null // korraga üks uurimus
  progress: number // tick'id
}

export interface FOB {
  id: string
  name: string
  pos: Vec2
  hp: number
  maxHp: number
  constructionTicks: number // >0 = ehitamisel, 0 = operatiivne
  destroyed: boolean
}

export interface GameState {
  tick: number
  rng: { s: number }
  /** Testmängijate (policy'de) oma RNG – eraldi simulatsiooni RNG-st (DW11).
   *  Et bot'i otsused ei muudaks vaenlase juhuslikkust. */
  botRng: { s: number }
  map: GameMap
  cities: City[]
  targets: Target[]
  droneTypes: DroneType[]
  enemyTypes: DroneType[]
  assets: Record<string, number>
  production: Record<string, number>
  missions: Mission[]
  events: GameEvent[]
  speed: number
  paused: boolean
  started: boolean // false kuni mängija vajutab Start campaign – aeg on külmutatud
  nextId: number
  nextEnemyAttackTick: number
  frontShift: number // km – rindejoon liigub itta, kui mängija hävitab mitte-AA sihtmärki
  research: ResearchState
  fobs: FOB[]
  enemyTier: number // vaenlase eskaleerumise tase (ajas kasvab)
  retaliation: { tick: number; originPos: Vec2 } | null // kättemaksu laine: ajastus + rünnaku lähtekoht
  nextEnemyFobTick: number // millal vaenlase AI järgmine kord FOB-ehitust kaalub
  gameOver: GameOverStatus | null // 'victory' (rinne +600 km) / 'defeat' (kõik linnad kaotatud)
  difficulty: Difficulty // raskusaste – määrab vaenlase AI agressiivsuse (DIFFICULTY config)
}

export const TARGET_KIND_LABEL: Record<TargetKind, string> = {
  bridge: 'Bridge',
  depot: 'Depot',
  radar: 'Radar',
  command: 'Command Post',
  airfield: 'Airfield',
  sam: 'SAM Site',
  fob: 'Enemy FOB',
}
