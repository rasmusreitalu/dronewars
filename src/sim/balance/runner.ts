import { SIM_TICK_MS, createInitialState, tick as engineTick, type Difficulty, type GameState } from '../index'
import { POLICIES, type Policy } from './policies'

// ---------------------------------------------------------------------------
// Headless kampaania-jooksutaja: engine töötab ilma brauseri/UI-ta, fikseeritud
// seed + policy = deterministlik kampaania. Mõõdab balancing'u põhimõõdikud.
// ---------------------------------------------------------------------------

export interface CampaignMetrics {
  policy: string
  difficulty: Difficulty
  seed: number
  result: 'victory' | 'defeat' | 'timeout'
  ticks: number
  minutes: number
  targetsDestroyed: number
  targetsTotal: number
  citiesHeld: number
  citiesTotal: number
  frontShift: number
  assetsLeft: number
  playerMissions: number
  enemyMissions: number
  /** Esimene tick, mil linnu oli alles ≤3 ("danger zone" algus). */
  dangerTick: number | null
  /** Esimene tick, mil hävitatud ≥ total-3 ("endgame" algus). */
  endgameTick: number | null
  /** Esimene tick, mil mäng oli sisuliselt otsustatud (vt decideTick). */
  decidedTick: number | null
}

export const DEFAULT_TICK_CAP = 36000 // 60 min simuleeritud mänguaega

function countAssets(s: GameState): number {
  return Object.values(s.assets).reduce((a, b) => a + b, 0)
}

/**
 * Jooksutab ühe täispika kampaania. Policy tegutseb iga `policy.interval` tick'i
 * tagant; engine tickib iga kord. Lõpeb võidu/kaotuse/ajalimiidi korral.
 */
export function runCampaign(
  seed: number,
  difficulty: Difficulty,
  policy: Policy,
  tickCap = DEFAULT_TICK_CAP,
): CampaignMetrics {
  const s = createInitialState(seed, difficulty)
  s.started = true // UI teeb seda "Start campaign" nupust; headless runner peab sama tegema
  const initialTargets = s.targets.length // DW10: algne sihtmärkide arv (ilma dünaamiliselt lisatud FOB-ideta)
  const citiesTotal = s.cities.length
  let dangerTick: number | null = null
  let endgameTick: number | null = null
  let decidedTick: number | null = null
  let playerMissions = 0
  let enemyMissions = 0
  const seenPlayer = new Set<string>()
  const seenEnemy = new Set<string>()

  for (let tick = 0; tick < tickCap && !s.gameOver; tick++) {
    if (tick % policy.interval === 0) policy.step(s)
    engineTick(s)

    for (const m of s.missions) {
      if (m.side === 'player' && !seenPlayer.has(m.id)) {
        seenPlayer.add(m.id)
        playerMissions++
      } else if (m.side === 'enemy' && !seenEnemy.has(m.id)) {
        seenEnemy.add(m.id)
        enemyMissions++
      }
    }

    // DW10: kasuta s.tick'i (mitte loop'i muutujat) ja LIVE sihtmärkide arvu
    const held = s.cities.filter((c) => !c.destroyed).length
    const destroyed = s.targets.filter((t) => t.destroyed).length
    const liveTotal = s.targets.length // dünaamiliselt lisatud vaenlase FOB-id kaasa arvatud
    if (dangerTick === null && held <= 3) dangerTick = s.tick
    if (endgameTick === null && destroyed >= liveTotal - 3) endgameTick = s.tick
    // "Point of no return": kas pool on sisuliselt otsustatud?
    if (decidedTick === null) {
      const losing = held <= 2 && s.missions.some((m) => m.side === 'enemy' && m.status === 'enroute')
      const winning = destroyed >= liveTotal - 5 && countAssets(s) > 0
      if (losing || winning) decidedTick = s.tick
    }
  }

  const result: CampaignMetrics['result'] = s.gameOver ?? 'timeout'

  return {
    policy: policy.id,
    difficulty,
    seed,
    result,
    ticks: s.tick,
    minutes: Math.round((s.tick * SIM_TICK_MS) / 60000),
    targetsDestroyed: s.targets.filter((t) => t.destroyed).length,
    targetsTotal: s.targets.length, // DW10: lõplik arv koos dünaamiliselt lisatud sihtmärkidega
    citiesHeld: s.cities.filter((c) => !c.destroyed).length,
    citiesTotal,
    frontShift: s.frontShift,
    assetsLeft: countAssets(s),
    playerMissions,
    enemyMissions,
    dangerTick,
    endgameTick,
    decidedTick,
  }
}

export interface Aggregate {
  difficulty: Difficulty
  policy: string
  runs: number
  wins: number
  winRate: number
  avgMinutes: number
  avgTargetsDestroyed: number
  avgCitiesHeld: number
  avgAssetsLeft: number
  avgDangerTick: number | null
  avgDecidedTick: number | null
  timeouts: number
}

/** Grueerib kampaania mõõdikud difficulty+policy kaupa kokku. */
export function aggregate(runs: CampaignMetrics[]): Aggregate[] {
  const groups = new Map<string, CampaignMetrics[]>()
  for (const r of runs) {
    const key = `${r.difficulty}|${r.policy}`
    const arr = groups.get(key) ?? []
    arr.push(r)
    groups.set(key, arr)
  }
  const out: Aggregate[] = []
  for (const [key, rs] of groups) {
    const [difficulty, policy] = key.split('|') as [Difficulty, string]
    const wins = rs.filter((r) => r.result === 'victory').length
    const avg = (f: (r: CampaignMetrics) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length
    const dangerTicks = rs.map((r) => r.dangerTick).filter((t): t is number => t !== null)
    const decidedTicks = rs.map((r) => r.decidedTick).filter((t): t is number => t !== null)
    out.push({
      difficulty,
      policy,
      runs: rs.length,
      wins,
      winRate: wins / rs.length,
      avgMinutes: avg((r) => r.minutes),
      avgTargetsDestroyed: avg((r) => r.targetsDestroyed),
      avgCitiesHeld: avg((r) => r.citiesHeld),
      avgAssetsLeft: avg((r) => r.assetsLeft),
      avgDangerTick: dangerTicks.length ? dangerTicks.reduce((a, b) => a + b, 0) / dangerTicks.length : null,
      avgDecidedTick: decidedTicks.length ? decidedTicks.reduce((a, b) => a + b, 0) / decidedTicks.length : null,
      timeouts: rs.filter((r) => r.result === 'timeout').length,
    })
  }
  return out.sort((a, b) => a.difficulty.localeCompare(b.difficulty) || a.policy.localeCompare(b.policy))
}

/** Mugavusfunktsioon: terve maatriks (seeds × difficulties × policies). */
export function runMatrix(
  seeds: number[],
  difficulties: Difficulty[],
  policies: Policy[] = POLICIES,
  tickCap = DEFAULT_TICK_CAP,
  onProgress?: (done: number, total: number) => void,
): CampaignMetrics[] {
  const total = seeds.length * difficulties.length * policies.length
  let done = 0
  const runs: CampaignMetrics[] = []
  for (const difficulty of difficulties) {
    for (const policy of policies) {
      for (const seed of seeds) {
        runs.push(runCampaign(seed, difficulty, policy, tickCap))
        done++
        onProgress?.(done, total)
      }
    }
  }
  return runs
}
