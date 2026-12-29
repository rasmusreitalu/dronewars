import { describe, it } from 'vitest'
import { writeFileSync } from 'fs'
import { runCampaign, aggregate } from './balance/runner'
import { POLICIES } from './balance/policies'
import type { Difficulty } from '../index'

// REVIEW-001 Phase G: New balance measurement after all fixes.
// 8 policies × 3 difficulties × 86 seeds (12 base + 24 extra + 50 new), at 60 AND 120 min.
describe('REVIEW-001 balance measurement', () => {
  it('runs full matrix at 60 and 120 min caps', () => {
    const BASE_SEEDS = [1, 7, 11, 21, 42, 55, 66, 77, 88, 99, 123, 777]
    const EXTRA_SEEDS = Array.from({ length: 24 }, (_, i) => 1001 + i)
    const NEW_SEEDS = Array.from({ length: 50 }, (_, i) => 2001 + i)
    const ALL_SEEDS = [...BASE_SEEDS, ...EXTRA_SEEDS, ...NEW_SEEDS]
    const DIFFICULTIES: Difficulty[] = ['recruit', 'veteran', 'commander']

    const output: any = { at60: {}, at120: {}, componentAnalysis: {} }

    for (const [key, cap] of [['at60', 36000], ['at120', 72000]] as const) {
      console.error(`\n=== Running ${key} (cap=${cap} ticks) ===`)
      const allRuns: any[] = []
      for (const diff of DIFFICULTIES) {
        for (const policy of POLICIES) {
          const runs = ALL_SEEDS.map((seed) => runCampaign(seed, diff, policy, cap))
          allRuns.push(...runs)
          const wins = runs.filter((r) => r.result === 'victory').length
          const losses = runs.filter((r) => r.result === 'defeat').length
          const timeouts = runs.filter((r) => r.result === 'timeout').length
          console.error(
            `  ${diff}/${policy.id}: W=${wins} L=${losses} T=${timeouts} (${runs.length} runs)`,
          )
        }
      }
      output[key] = {
        aggregates: aggregate(allRuns),
        raw: allRuns.map((r) => ({
          policy: r.policy,
          difficulty: r.difficulty,
          seed: r.seed,
          result: r.result,
          ticks: r.ticks,
          minutes: r.minutes,
          targetsDestroyed: r.targetsDestroyed,
          targetsTotal: r.targetsTotal,
          citiesHeld: r.citiesHeld,
          assetsLeft: r.assetsLeft,
          playerMissions: r.playerMissions,
        })),
      }
    }

    writeFileSync(
      'C:\\DroneWars-review-work\\balance-after-review.json',
      JSON.stringify(output, null, 2),
    )
    console.error('\nResults written to C:\\DroneWars-review-work\\balance-after-review.json')
  }, 3600000) // 60 min timeout
})
