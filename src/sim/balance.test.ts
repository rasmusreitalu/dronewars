import { describe, expect, it } from 'vitest'
import {
  DIFFICULTY,
  FRONT_GAIN,
  type Difficulty,
  type GameState,
  createInitialState,
  launchMission,
  routeDistance,
  tick,
} from './index'

// ---------------------------------------------------------------------------
// Balance-mõõtmine (Dot'i tagasiside prioriteet 4): fikseeritud seed'id ×
// raskusastmed, lihtne ahne bot-poliitika, mõõdame võiduprotsenti ja kestust.
// See on BAASLIIN – päris mängija on targem; kui bot võidab, on balanss liiga
// lihtne, kui bot kaotab alati, on mäng võib-olla liiga karm.
// ---------------------------------------------------------------------------

const SEEDS = [1, 7, 11, 21, 42, 55, 66, 77, 88, 99]
const TICK_CAP = 36000 // 60 min 1x kiirusel
const POLICY_INTERVAL = 50 // bot tegutseb iga 50 tick'i tagant (5 s)

interface BalanceResult {
  difficulty: Difficulty
  seed: number
  result: 'victory' | 'defeat' | 'timeout'
  ticks: number
  targetsDestroyed: number
  citiesHeld: number
}

/** Ahne poliitika: iga samm ründab ühe kõrgeima rindetoetusega sihtmärgi, *
 *  mille pihta on parajasti vaba laskemoon ulatuses. */
function policyStep(s: GameState): void {
  const busy = new Set(
    s.missions
      .filter((m) => m.side === 'player' && (m.status === 'enroute' || m.status === 'attacking'))
      .map((m) => m.targetId),
  )
  const candidates = s.targets
    .filter((t) => !t.destroyed && !busy.has(t.id))
    .map((t) => ({ t, d: routeDistance(s, t), gain: FRONT_GAIN[t.kind] ?? 0 }))
    .sort((a, b) => b.gain - a.gain || a.d - b.d)

  for (const { t, d } of candidates) {
    const opts = s.droneTypes.filter((dt) => (s.assets[dt.id] ?? 0) > 0 && d <= dt.range)
    if (opts.length === 0) continue
    // Eelista suurima payload'iga vahendit (kiireim võit)
    const dt = [...opts].sort((a, b) => b.payload - a.payload)[0]
    const count = Math.min(s.assets[dt.id] ?? 0, 3)
    const res = launchMission(s, t.id, dt.id, count)
    if (res.ok) return // üks missioon sammu kohta
  }
}

function runCampaign(seed: number, difficulty: Difficulty): BalanceResult {
  const s = createInitialState(seed, difficulty)
  s.started = true
  let nextPolicy = 0
  while (!s.gameOver && s.tick < TICK_CAP) {
    tick(s)
    if (s.tick >= nextPolicy) {
      policyStep(s)
      nextPolicy = s.tick + POLICY_INTERVAL
    }
  }
  return {
    difficulty,
    seed,
    result: s.gameOver ?? 'timeout',
    ticks: s.tick,
    targetsDestroyed: s.targets.filter((t) => t.destroyed).length,
    citiesHeld: s.cities.filter((c) => !c.destroyed).length,
  }
}

describe('balance: fixed seeds × difficulties', () => {
  it('runs full campaigns and reports win rates per difficulty', () => {
    const difficulties: Difficulty[] = ['recruit', 'veteran', 'commander']
    const results: BalanceResult[] = []
    for (const d of difficulties) {
      for (const seed of SEEDS) {
        results.push(runCampaign(seed, d))
      }
    }

    for (const d of difficulties) {
      const rs = results.filter((r) => r.difficulty === d)
      const wins = rs.filter((r) => r.result === 'victory').length
      const losses = rs.filter((r) => r.result === 'defeat').length
      const timeouts = rs.filter((r) => r.result === 'timeout').length
      const avgMin = (rs.reduce((a, r) => a + r.ticks, 0) / rs.length / 600).toFixed(1)
      const avgTargets = (rs.reduce((a, r) => a + r.targetsDestroyed, 0) / rs.length).toFixed(1)
      const avgCities = (rs.reduce((a, r) => a + r.citiesHeld, 0) / rs.length).toFixed(1)
      // eslint-disable-next-line no-console
      console.log(
        `[balance] ${d.padEnd(9)} win ${wins}/${rs.length} · loss ${losses} · timeout ${timeouts} · ` +
          `avg ${avgMin} min · avg targets destroyed ${avgTargets} · avg cities held ${avgCities}`,
      )
    }
    // Detailid seed'i kaupa (victory/defeat/timeout + kestus)
    for (const r of results) {
      // eslint-disable-next-line no-console
      console.log(
        `[balance]   ${r.difficulty.padEnd(9)} seed ${String(r.seed).padStart(3)} → ` +
          `${r.result.padEnd(7)} ${(r.ticks / 600).toFixed(1)} min, ` +
          `targets ${r.targetsDestroyed}, cities ${r.citiesHeld}/12`,
      )
    }

    expect(results.length).toBe(SEEDS.length * difficulties.length)
    // Sanity: config on olemas kõigile raskusastmetele
    for (const d of difficulties) {
      expect(DIFFICULTY[d].firstAttackTick).toBeGreaterThan(0)
    }
  }, 300000)
})
