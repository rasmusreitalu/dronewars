import { describe, expect, it } from 'vitest'
import { generateWorld, validateWorldMap } from './mapgen'
import { createInitialState, launchMission, routeLengthFromPoints } from './index'

// REVIEW-002C Issue 1: starter opportunity regression tests.
// Seed 22896 (found by independent Codex verification in range 20001-23000):
// final fallback search found no valid position and the generator silently
// returned an invalid map (shortest actual route 998.70 km > 800 km Shrike
// range, zero successful opening launches). Plus the six REVIEW-002B seeds.
// The fix: validateWorldMap checks ALL invariants before returning and
// generateWorld performs bounded deterministic regeneration on failure.

const AFFECTED_SEEDS = [22896, 764, 2201, 3612, 4442, 5804, 9467]

describe('REVIEW-002C Issue 1: starter opportunity (final fallback guarantee)', () => {
  for (const seed of AFFECTED_SEEDS) {
    it(`seed ${seed}: valid map + at least one Shrike launch via real API`, () => {
      // 1) All invariants validated by the generator itself
      const { map, cities, targets } = generateWorld(seed)
      const validation = validateWorldMap(map, cities, targets)
      expect(validation.violations).toEqual([])
      expect(validation.valid).toBe(true)

      // 2) Real launchMission API — the final acceptance authority
      const s = createInitialState(seed, 'veteran')
      s.started = true
      const shrike = s.droneTypes.find((d) => d.id === 'shrike')!
      expect(shrike.range).toBe(800)

      let successCount = 0
      let bestRouteLen = Infinity
      const cityPositions = s.cities.filter((c) => !c.destroyed).map((c) => c.pos)
      for (const target of s.targets) {
        if (target.destroyed) continue
        const routeLen = routeLengthFromPoints(cityPositions, target.pos)
        if (routeLen < bestRouteLen) bestRouteLen = routeLen
        const res = launchMission(s, target.id, 'shrike', 1)
        if (res.ok) successCount++
      }
      expect(successCount).toBeGreaterThan(0)
      expect(bestRouteLen).toBeLessThanOrEqual(800)
    })
  }

  it('seed 22896: deterministic — same result when generated twice', () => {
    const a = generateWorld(22896)
    const b = generateWorld(22896)
    expect(JSON.stringify(a.cities.map((c) => c.pos))).toBe(JSON.stringify(b.cities.map((c) => c.pos)))
    expect(JSON.stringify(a.targets.map((t) => t.pos))).toBe(JSON.stringify(b.targets.map((t) => t.pos)))
    expect(JSON.stringify(a.map.heightmap)).toBe(JSON.stringify(b.map.heightmap))
  })

  it('validateWorldMap detects deliberate invariant violations', () => {
    const { map, cities, targets } = generateWorld(123)

    // Broken city spacing
    const brokenCities = cities.map((c) => ({ ...c, pos: { ...c.pos } }))
    brokenCities[1].pos = { ...brokenCities[0].pos }
    const v1 = validateWorldMap(map, brokenCities, targets)
    expect(v1.valid).toBe(false)
    expect(v1.violations.some((x) => x.includes('city pair'))).toBe(true)

    // Broken target spacing
    const brokenTargets = targets.map((t) => ({ ...t, pos: { ...t.pos }, zone: { ...t.zone } }))
    brokenTargets[1].pos = { ...brokenTargets[0].pos }
    brokenTargets[1].zone.x = brokenTargets[1].pos.x
    brokenTargets[1].zone.y = brokenTargets[1].pos.y
    const v2 = validateWorldMap(map, cities, brokenTargets)
    expect(v2.valid).toBe(false)
    expect(v2.violations.some((x) => x.includes('target pair'))).toBe(true)

    // Broken side-of-front: target moved west of the front
    const westTargets = targets.map((t) => ({ ...t, pos: { ...t.pos }, zone: { ...t.zone } }))
    westTargets[0].pos = { x: 200, y: 500 }
    westTargets[0].zone.x = 200
    westTargets[0].zone.y = 500
    const v3 = validateWorldMap(map, cities, westTargets)
    expect(v3.valid).toBe(false)
    expect(v3.violations.some((x) => x.includes('east of front'))).toBe(true)

    // Broken zone coords
    const zoneTargets = targets.map((t) => ({ ...t, zone: { ...t.zone } }))
    zoneTargets[0].zone.x = zoneTargets[0].pos.x + 50
    const v4 = validateWorldMap(map, cities, zoneTargets)
    expect(v4.valid).toBe(false)
    expect(v4.violations.some((x) => x.includes('zone coords'))).toBe(true)

    // Broken starter: all targets far beyond Shrike range
    const farTargets = targets.map((t) => ({
      ...t,
      pos: { x: 2900, y: t.pos.y },
      zone: { ...t.zone, x: 2900 },
    }))
    const v5 = validateWorldMap(map, cities, farTargets)
    expect(v5.valid).toBe(false)
    expect(v5.violations.some((x) => x.includes('Shrike'))).toBe(true)

    // Wrong counts
    const v6 = validateWorldMap(map, cities.slice(0, 11), targets)
    expect(v6.valid).toBe(false)
    expect(v6.violations.some((x) => x.includes('city count'))).toBe(true)
  })
})
