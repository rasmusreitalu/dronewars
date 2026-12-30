import { describe, expect, it } from 'vitest'
import { generateWorld } from './mapgen'
import { createInitialState, launchMission } from './index'
import { rangeViolations, validateSeedRange } from './mapgenValidation'
import { writeTestOutput } from './testOutput'

// REVIEW-002 Phase C + REVIEW-002B Issue 1 + REVIEW-002C Issue 3A/3B:
// Map generator validation.
// C3: Regression tests for seed 81 (city pair) and seed 371 (target pair).
// REVIEW-002B: starter opportunity validated using ACTUAL route length
// (curved geometry) and real launchMission() API — not straight-line distance.
// REVIEW-002C 3A: worstStarterRoute metric fixed (max of per-map minimum valid
// route + seed + finite/positive/≤800 assertions) — vt mapgenValidation.ts.
// REVIEW-002C 3B: portable output directory (DW_OUTPUT_DIR / .test-output).
// REVIEW-002C: expensive bulk validation (50K+ seeds) moved to
// mapgen-bulk.test.ts, runnable via `npm run validate:maps` — routine
// `npm test` stays fast (smoke range only).

describe('REVIEW-002 C3: mapgen regression tests', () => {
  it('seed 81: all city pairs >= 225 km', () => {
    const { cities } = generateWorld(81)
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        const d = Math.hypot(
          cities[i].pos.x - cities[j].pos.x,
          cities[i].pos.y - cities[j].pos.y,
        )
        expect(d).toBeGreaterThanOrEqual(225)
      }
    }
  })

  it('seed 371: all target pairs >= 175 km', () => {
    const { targets } = generateWorld(371)
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const d = Math.hypot(
          targets[i].pos.x - targets[j].pos.x,
          targets[i].pos.y - targets[j].pos.y,
        )
        expect(d).toBeGreaterThanOrEqual(175)
      }
    }
  })

  it('seed 81: deterministic — same result when generated twice', () => {
    const a = generateWorld(81)
    const b = generateWorld(81)
    expect(JSON.stringify(a.cities.map((c) => c.pos))).toBe(
      JSON.stringify(b.cities.map((c) => c.pos)),
    )
    expect(JSON.stringify(a.targets.map((t) => t.pos))).toBe(
      JSON.stringify(b.targets.map((t) => t.pos)),
    )
  })

  it('seed 371: starter opportunity via real launchMission API', () => {
    const s = createInitialState(371, 'veteran')
    s.started = true
    let launched = false
    for (const target of s.targets) {
      if (target.destroyed) continue
      const res = launchMission(s, target.id, 'shrike', 1)
      if (res.ok) {
        launched = true
        break
      }
    }
    expect(launched).toBe(true)
  })
})

describe('REVIEW-002C: routine smoke validation (fast, in default npm test)', () => {
  it('validates seeds 1-1000 with real launch API', () => {
    const result = validateSeedRange(1, 1000)
    const outPath = writeTestOutput('mapgen-validation-smoke.json', result)
    console.error(`Smoke validation (${outPath}):`, JSON.stringify({ ...result, failedSeeds: result.failedSeeds.slice(0, 20) }))
    expect(rangeViolations(result)).toEqual([])
  }, 120000)
})
