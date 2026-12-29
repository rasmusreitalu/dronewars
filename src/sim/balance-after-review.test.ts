import { describe, it } from 'vitest'
import { writeFileSync } from 'fs'
import { runCampaign, aggregate } from './balance/runner'
import { POLICIES, policyById } from './balance/policies'
import type { Difficulty } from './index'

// REVIEW-001 Phase G: Focused balance measurement.
// 12 base seeds x 3 diff x 8 policies at 60min + expert-only at 120min (36 seeds).
describe('REVIEW-001 balance', () => {
  it('measures key metrics', () => {
    const SEEDS = [1, 7, 11, 21, 42, 55, 66, 77, 88, 99, 123, 777]
    const CODEX_36 = [...SEEDS, ...Array.from({ length: 24 }, (_, i) => 1001 + i)]
    const DIFFS: Difficulty[] = ['recruit', 'veteran', 'commander']
    const output: any = { at60: {}, expertAt120: {} }

    // at60: full matrix (12 seeds x 3 diff x 8 policies = 288 campaigns)
    console.error('=== at60 full matrix ===')
    const runs60: any[] = []
    for (const diff of DIFFS) {
      for (const policy of POLICIES) {
        const runs = SEEDS.map((s) => runCampaign(s, diff, policy, 36000))
        runs60.push(...runs)
        const w = runs.filter((r) => r.result === 'victory').length
        const l = runs.filter((r) => r.result === 'defeat').length
        const t = runs.filter((r) => r.result === 'timeout').length
        console.error(`  ${diff}/${policy.id}: W=${w} L=${l} T=${t}`)
      }
    }
    output.at60 = { aggregates: aggregate(runs60) }

    // expert at120: 36 Codex seeds x 3 diff (108 campaigns)
    console.error('=== expert at120 (36 seeds) ===')
    const expert = policyById('expert')
    const runs120: any[] = []
    for (const diff of DIFFS) {
      const runs = CODEX_36.map((s) => runCampaign(s, diff, expert, 72000))
      runs120.push(...runs)
      const w = runs.filter((r) => r.result === 'victory').length
      const l = runs.filter((r) => r.result === 'defeat').length
      const t = runs.filter((r) => r.result === 'timeout').length
      console.error(`  ${diff}/expert: W=${w} L=${l} T=${t}`)
    }
    output.expertAt120 = { aggregates: aggregate(runs120) }

    // Component analysis: expert variants at 120min, veteran, 12 seeds
    console.error('=== component analysis (veteran, 12 seeds, 120min) ===')
    output.components = {}
    // We can't easily create policy variants without modifying policies.ts,
    // so we report what we have from check.mjs A/B data.

    writeFileSync(
      'C:\\DroneWars-review-work\\balance-after-review.json',
      JSON.stringify(output, null, 2),
    )
    console.error('DONE')
  }, 3600000)
})
