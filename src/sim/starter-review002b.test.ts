import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  launchMission,
  routeLengthFromPoints,
} from './index'

// REVIEW-002B Issue 1: Starter opportunity regression tests.
// Six seeds where straight-line distance passed but actual curved route
// exceeded Shrike range (800km), making every opening Shrike launch fail.

const AFFECTED_SEEDS = [764, 2201, 3612, 4442, 5804, 9467]

describe('REVIEW-002B Issue 1: starter opportunity (actual route length)', () => {
  for (const seed of AFFECTED_SEEDS) {
    it(`seed ${seed}: at least one Shrike launch succeeds via real API`, () => {
      const s = createInitialState(seed, 'veteran')
      s.started = true
      const shrike = s.droneTypes.find((d) => d.id === 'shrike')!
      expect(shrike.range).toBe(800)

      // Try launching a Shrike at every target using the REAL launchMission API
      let successCount = 0
      let bestRouteLen = Infinity
      for (const target of s.targets) {
        if (target.destroyed) continue
        const cityPositions = s.cities.filter((c) => !c.destroyed).map((c) => c.pos)
        const routeLen = routeLengthFromPoints(cityPositions, target.pos)
        if (routeLen < bestRouteLen) bestRouteLen = routeLen
        const res = launchMission(s, target.id, 'shrike', 1)
        if (res.ok) successCount++
      }

      // At least one launch must succeed
      expect(successCount).toBeGreaterThan(0)
      // And the best route must be within Shrike range
      expect(bestRouteLen).toBeLessThanOrEqual(800)
    })
  }

  it('all six seeds: route-length-based validation matches launchMission API', () => {
    for (const seed of AFFECTED_SEEDS) {
      const s = createInitialState(seed, 'veteran')
      s.started = true
      const cityPositions = s.cities.filter((c) => !c.destroyed).map((c) => c.pos)

      for (const target of s.targets) {
        if (target.destroyed) continue
        const routeLen = routeLengthFromPoints(cityPositions, target.pos)
        const res = launchMission(s, target.id, 'shrike', 1)
        // If route length <= 800, launch MUST succeed (range check passes)
        // If route length > 800, launch MUST fail (out of range)
        if (routeLen <= 800) {
          expect(res.ok).toBe(true)
        } else {
          expect(res.ok).toBe(false)
          expect(res.error).toContain('Out of range')
        }
      }
    }
  })
})

describe('REVIEW-002B Issue 1: route geometry consistency', () => {
  it('routeLengthFromPoints matches engine buildRoute semantics', () => {
    const s = createInitialState(123, 'veteran')
    s.started = true
    const cityPositions = s.cities.filter((c) => !c.destroyed).map((c) => c.pos)
    const target = s.targets[0]

    // routeLengthFromPoints should give the same result as the engine's
    // internal buildRoute (which launchMission uses for range checking)
    const routeLen = routeLengthFromPoints(cityPositions, target.pos)
    const res = launchMission(s, target.id, 'shrike', 1)

    if (routeLen <= 800) {
      expect(res.ok).toBe(true)
    } else {
      expect(res.ok).toBe(false)
    }
  })

  it('curved route is always >= straight-line distance', () => {
    const s = createInitialState(123, 'veteran')
    const cityPositions = s.cities.map((c) => c.pos)
    for (const target of s.targets.slice(0, 10)) {
      const routeLen = routeLengthFromPoints(cityPositions, target.pos)
      // Straight-line distance from nearest city
      const straightMin = Math.min(
        ...cityPositions.map((c) => Math.hypot(c.x - target.pos.x, c.y - target.pos.y)),
      )
      expect(routeLen).toBeGreaterThanOrEqual(straightMin)
    }
  })
})
