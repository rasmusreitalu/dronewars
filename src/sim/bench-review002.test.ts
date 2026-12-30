import { describe, it } from 'vitest'
import { createInitialState, planMission, estimateRisk, clearExposureCache } from './index'
import { writeTestOutput } from './testOutput'

// REVIEW-002 Phase A: Reproducible performance benchmark.
// Seed 123, Veteran, SAM Battery Alpha / Air Base 11 / Air Base 8, all 3 drone types.
// Measures COLD (cache cleared) and CACHED (warm) costs separately.
// Warm-up + 30 measured iterations, median and p95.

function median(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}
function p95(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.floor(s.length * 0.95)]
}

describe('REVIEW-002 performance benchmark', () => {
  it('measures planMission cost (cold + cached)', () => {
    const s = createInitialState(123, 'veteran')
    s.started = true

    const targetNames = ['SAM Battery Alpha', 'Air Base 11', 'Air Base 8']
    const targets = targetNames
      .map((n) => s.targets.find((t) => t.name === n || t.name.startsWith(n)))
      .filter(Boolean)
    const testTargets = (targets.length >= 3 ? targets : s.targets.slice(0, 3)).filter(
      (t): t is NonNullable<typeof t> => t !== undefined,
    )

    const results: any = { targets: [] }

    for (const target of testTargets) {
      const targetResult: any = { name: target.name, droneTypes: [] }
      for (const dt of s.droneTypes) {
        // --- COLD: clear cache before each measurement ---
        const coldTimes: number[] = []
        for (let i = 0; i < 30; i++) {
          clearExposureCache()
          const start = performance.now()
          planMission(s, target, dt)
          coldTimes.push(performance.now() - start)
        }
        // --- CACHED: warm cache, then measure ---
        planMission(s, target, dt) // warm
        const cachedTimes: number[] = []
        for (let i = 0; i < 30; i++) {
          const start = performance.now()
          planMission(s, target, dt)
          cachedTimes.push(performance.now() - start)
        }
        targetResult.droneTypes.push({
          id: dt.id,
          coldMedianMs: median(coldTimes),
          coldP95Ms: p95(coldTimes),
          cachedMedianMs: median(cachedTimes),
          cachedP95Ms: p95(cachedTimes),
        })
      }
      results.targets.push(targetResult)
    }

    // REVIEW-002C Issue 3B: portable output (DW_OUTPUT_DIR või <repo>/.test-output/)
    const outPath = writeTestOutput('bench-baseline.json', results)
    console.error(`Benchmark written to ${outPath}`)
    for (const t of results.targets) {
      for (const d of t.droneTypes) {
        console.error(
          `  ${t.name} / ${d.id}: cold=${d.coldMedianMs.toFixed(3)}ms cached=${d.cachedMedianMs.toFixed(4)}ms`,
        )
      }
    }
  }, 120000)
})
