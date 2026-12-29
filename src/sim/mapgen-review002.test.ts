import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'fs'
import { generateWorld } from './mapgen'
import { createInitialState } from './index'

// REVIEW-002 Phase C: Map generator validation.
// C3: Regression tests for seed 81 (city pair 22.86km) and seed 371 (target pair 5.4km).
// C4: 10,000-map validation (seeds 1-10000).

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

  it('seed 371: starter opportunity exists (target within shrike range of a city)', () => {
    const s = createInitialState(371, 'veteran')
    const shrike = s.droneTypes.find((d) => d.id === 'shrike')!
    const hasStarter = s.targets.some((t) =>
      s.cities.some(
        (c) => Math.hypot(c.pos.x - t.pos.x, c.pos.y - t.pos.y) <= shrike.range,
      ),
    )
    expect(hasStarter).toBe(true)
  })
})

describe('REVIEW-002 C4: 10,000-map validation', () => {
  it('validates seeds 1-10000', () => {
    let minTargetDist = Infinity
    let minCityDist = Infinity
    let worstTargetSeed = 0
    let worstCitySeed = 0
    let targetViolations = 0
    let cityViolations = 0
    let missingStarter = 0
    const startTime = performance.now()

    for (let seed = 1; seed <= 10000; seed++) {
      const { cities, targets } = generateWorld(seed)

      // Target pairs
      for (let i = 0; i < targets.length; i++) {
        for (let j = i + 1; j < targets.length; j++) {
          const d = Math.hypot(
            targets[i].pos.x - targets[j].pos.x,
            targets[i].pos.y - targets[j].pos.y,
          )
          if (d < minTargetDist) {
            minTargetDist = d
            worstTargetSeed = seed
          }
          if (d < 175) targetViolations++
        }
      }

      // City pairs
      for (let i = 0; i < cities.length; i++) {
        for (let j = i + 1; j < cities.length; j++) {
          const d = Math.hypot(
            cities[i].pos.x - cities[j].pos.x,
            cities[i].pos.y - cities[j].pos.y,
          )
          if (d < minCityDist) {
            minCityDist = d
            worstCitySeed = seed
          }
          if (d < 225) cityViolations++
        }
      }

      // Starter opportunity: at least one target within shrike range (800km) of a city
      const hasStarter = targets.some((t) =>
        cities.some((c) => Math.hypot(c.pos.x - t.pos.x, c.pos.y - t.pos.y) <= 800),
      )
      if (!hasStarter) missingStarter++

      // Determinism check on a sample
      if (seed <= 100) {
        const again = generateWorld(seed)
        if (
          JSON.stringify(cities.map((c) => c.pos)) !==
          JSON.stringify(again.cities.map((c) => c.pos))
        ) {
          throw new Error(`Non-deterministic city placement on seed ${seed}`)
        }
      }
    }

    const elapsed = performance.now() - startTime
    const result = {
      mapsValidated: 10000,
      targetViolations,
      cityViolations,
      missingStarter,
      minTargetDistKm: minTargetDist,
      minCityDistKm: minCityDist,
      worstTargetSeed,
      worstCitySeed,
      elapsedMs: Math.round(elapsed),
      avgMsPerMap: (elapsed / 10000).toFixed(3),
    }

    writeFileSync(
      'C:\\DroneWars-review-work\\mapgen-validation-10k.json',
      JSON.stringify(result, null, 2),
    )
    console.error('10K validation:', JSON.stringify(result))

    expect(targetViolations).toBe(0)
    expect(cityViolations).toBe(0)
    expect(missingStarter).toBe(0)
  }, 300000) // 5 min timeout
})
