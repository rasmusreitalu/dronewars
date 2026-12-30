import { describe, expect, it } from 'vitest'
import {
  INTEL_CONFIDENCE_THRESHOLD,
  clearExposureCache,
  createInitialState,
  estimateEnRouteLosses,
  estimateTerminalRisk,
  planMission,
  presentEnRouteExposure,
} from './index'

// REVIEW-002C Issue 2: en-route exposure + intelligence uncertainty.
// Required regression coverage:
// - zero / partial / full route intelligence
// - identical known defence with different confidence
// - hidden actual strength positive→zero and zero→positive with unchanged
//   observed intelligence (no hidden info leakage)
// - unknown route conditions never presented as confirmed safe
// - approximate estimates never presented as guaranteed losses
// - exposure immediately below/above integer thresholds
// - different selected mission quantities
// - no stale estimates after cache invalidation
// - terminal interception remains separate from en-route exposure

const FULL = 1.0

describe('REVIEW-002C Issue 2: intelligence levels', () => {
  it('zero route intelligence: level unknown, never safe', () => {
    const r = presentEnRouteExposure(0, 4, 0)
    expect(r.level).toBe('unknown')
    // Even with zero measured exposure, unknown intel must not read as safe
    expect(r.level).not.toBe('low')
  })

  it('partial route intelligence below threshold: unknown', () => {
    const r = presentEnRouteExposure(0.2, 4, INTEL_CONFIDENCE_THRESHOLD - 0.01)
    expect(r.level).toBe('unknown')
  })

  it('partial route intelligence at threshold: level reflects exposure', () => {
    const r = presentEnRouteExposure(0.2, 4, INTEL_CONFIDENCE_THRESHOLD)
    expect(r.level).toBe('low')
  })

  it('full route intelligence: level reflects exposure precisely', () => {
    expect(presentEnRouteExposure(0.0, 4, FULL).level).toBe('low')
    expect(presentEnRouteExposure(0.49, 4, FULL).level).toBe('low')
    expect(presentEnRouteExposure(0.5, 4, FULL).level).toBe('moderate')
    expect(presentEnRouteExposure(1.49, 4, FULL).level).toBe('moderate')
    expect(presentEnRouteExposure(1.5, 4, FULL).level).toBe('high')
  })

  it('identical known defence with different confidence: same exposure estimate', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    for (const t of s.targets) t.intel.knownAirDefense = 0.6

    target.intel.confidence = 0.9
    clearExposureCache()
    const highConf = estimateEnRouteLosses(s, target, dt)

    // Confidence changes alone must NOT change the exposure estimate
    for (const t of s.targets) t.intel.confidence = 0.1
    clearExposureCache()
    const lowConf = estimateEnRouteLosses(s, target, dt)

    expect(lowConf).toBe(highConf)
    // But presentation level differs: low confidence → unknown
    expect(presentEnRouteExposure(lowConf, 4, 0.1).level).toBe('unknown')
    expect(presentEnRouteExposure(highConf, 4, 0.9).level).not.toBe('unknown')
  })
})

describe('REVIEW-002C Issue 2: hidden information leakage', () => {
  it('hidden actual strength positive→zero: estimate unchanged (cache cleared)', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)

    for (const t of s.targets) {
      t.zone.strength = 0
      t.airDefense = 0
    }
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBe(before)
  })

  it('hidden actual strength zero→positive: estimate unchanged (cache cleared)', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    for (const t of s.targets) {
      t.zone.strength = 0
      t.airDefense = 0
    }
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)

    for (const t of s.targets) {
      t.zone.strength = 0.95
      t.airDefense = 0.95
    }
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBe(before)
  })

  it('hidden change with warm cache: no stale or leaked value', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt) // warms cache
    for (const t of s.targets) t.zone.strength = 0.99
    // NO cache clear — key must not depend on hidden strength
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBe(before)
  })

  it('terminal estimate also independent of hidden actual defence', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 0.5
    target.intel.confidence = 0.8
    const before = estimateTerminalRisk(s, target)
    target.airDefense = 0.99
    target.zone.strength = 0.99
    expect(estimateTerminalRisk(s, target)).toBe(before)
    target.airDefense = 0
    target.zone.strength = 0
    expect(estimateTerminalRisk(s, target)).toBe(before)
  })
})

describe('REVIEW-002C Issue 2: exposure thresholds and quantities', () => {
  it('immediately below integer threshold', () => {
    const r = presentEnRouteExposure(0.999999, 5, FULL)
    expect(r.estimatedLosses).toBe(0)
    expect(r.progressToNext).toBeCloseTo(0.999999, 5)
  })

  it('immediately above integer threshold', () => {
    const r = presentEnRouteExposure(1.000001, 5, FULL)
    expect(r.estimatedLosses).toBe(1)
    expect(r.progressToNext).toBeCloseTo(0.000001, 5)
  })

  it('multiple integer thresholds', () => {
    const r = presentEnRouteExposure(3.0, 5, FULL)
    expect(r.estimatedLosses).toBe(3)
    expect(r.progressToNext).toBeCloseTo(0, 5)
    expect(r.allLostEstimated).toBe(false)
  })

  it('different selected mission quantities scale the cap correctly', () => {
    for (const count of [1, 2, 4, 8]) {
      const r = presentEnRouteExposure(100, count, FULL)
      expect(r.estimatedLosses).toBe(count)
      expect(r.allLostEstimated).toBe(true)
    }
    const none = presentEnRouteExposure(100, 0, FULL)
    expect(none.estimatedLosses).toBe(0)
    expect(none.allLostEstimated).toBe(false)
  })

  it('negative exposure is clamped to zero', () => {
    const r = presentEnRouteExposure(-5, 4, FULL)
    expect(r.estimatedLosses).toBe(0)
    expect(r.progressToNext).toBe(0)
    expect(r.level).toBe('low')
  })
})

describe('REVIEW-002C Issue 2: cache invalidation correctness', () => {
  it('knownAirDefense change invalidates cache WITHOUT manual clear', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)

    // Change player-visible intel — no manual clearExposureCache() call
    for (const t of s.targets) t.intel.knownAirDefense = 1.0
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBeGreaterThan(before)
  })

  it('confidence-only change does not produce stale estimates', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)
    // Confidence decays every tick in the real engine; estimate must stay
    // correct (identical, since it does not depend on confidence) without
    // requiring cache clears.
    for (const t of s.targets) t.intel.confidence = Math.max(0, t.intel.confidence - 0.5)
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBe(before)
  })

  it('route change (city moved) invalidates cache WITHOUT manual clear', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    estimateEnRouteLosses(s, target, dt) // warm cache with old route
    s.cities[0].pos = { x: s.cities[0].pos.x + 500, y: s.cities[0].pos.y + 300 }
    const after = estimateEnRouteLosses(s, target, dt) // must not be stale
    clearExposureCache()
    const expected = estimateEnRouteLosses(s, target, dt) // fresh computation
    expect(after).toBe(expected)
    expect(Number.isFinite(after)).toBe(true)
    expect(after).toBeGreaterThanOrEqual(0)
  })
})

describe('REVIEW-002C Issue 2: terminal remains separate from en-route', () => {
  it('planMission keeps terminal and en-route as distinct values', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    target.intel.knownAirDefense = 0.8
    target.intel.confidence = 0.05 // very low confidence
    clearExposureCache()
    const plan = planMission(s, target, dt)
    // Terminal estimate still shows the defence estimate (not zeroed by confidence)
    expect(plan.terminalRisk).toBeCloseTo(0.8, 5)
    // En-route exposure estimate does not depend on confidence either
    expect(plan.enRouteLosses).toBeGreaterThanOrEqual(0)
    // Presentation marks en-route as unknown due to low confidence,
    // while terminal estimate remains visible with its own confidence row.
    const pres = presentEnRouteExposure(plan.enRouteLosses, 4, target.intel.confidence)
    expect(pres.level).toBe('unknown')
  })

  it('unknown route conditions never presented as confirmed safe at any exposure', () => {
    for (const exposure of [0, 0.001, 0.3, 0.9, 5, 50]) {
      for (const count of [1, 3, 10]) {
        const r = presentEnRouteExposure(exposure, count, 0)
        expect(r.level).toBe('unknown')
      }
    }
  })
})
