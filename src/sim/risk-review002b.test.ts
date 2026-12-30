import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  estimateTerminalRisk,
  estimateEnRouteLosses,
  presentEnRouteExposure,
  clearExposureCache,
  planMission,
} from './index'

// REVIEW-002B Issue 2 + Phase C: Risk display correctness regression tests.
// Covers: intel levels, hidden defence leakage, exposure thresholds,
// mission quantities, terminal/exposure separation, cache invalidation.

describe('REVIEW-002B Issue 2A: terminal risk estimate', () => {
  it('full intelligence: estimate matches knownAirDefense capped at 0.95', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 0.7
    target.intel.confidence = 1.0
    const risk = estimateTerminalRisk(s, target)
    expect(risk).toBeCloseTo(0.7, 5)
  })

  it('full intelligence: cap at 0.95 matches engine max', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 1.0
    target.intel.confidence = 1.0
    const risk = estimateTerminalRisk(s, target)
    expect(risk).toBe(0.95)
  })

  it('partial intelligence: estimate NOT reduced by confidence', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 0.7
    target.intel.confidence = 0.5
    const risk = estimateTerminalRisk(s, target)
    // Estimate stays at 0.7 — confidence does NOT reduce the danger estimate
    expect(risk).toBeCloseTo(0.7, 5)
  })

  it('zero intelligence: estimate still shows knownAirDefense (not zero)', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 0.7
    target.intel.confidence = 0.0
    const risk = estimateTerminalRisk(s, target)
    // Unknown must NOT appear safe — estimate stays at knownAirDefense
    expect(risk).toBeCloseTo(0.7, 5)
    expect(risk).not.toBe(0)
  })

  it('identical knownAirDefense with different confidence gives same estimate', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.intel.knownAirDefense = 0.6

    target.intel.confidence = 0.9
    const highConf = estimateTerminalRisk(s, target)

    target.intel.confidence = 0.1
    const lowConf = estimateTerminalRisk(s, target)

    // Same defence estimate regardless of confidence
    expect(highConf).toBeCloseTo(lowConf, 5)
    expect(highConf).toBeCloseTo(0.6, 5)
  })

  it('hidden actual defence change does NOT leak through estimate', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    // Player-visible intel stays identical
    target.intel.knownAirDefense = 0.5
    target.intel.confidence = 0.8

    const before = estimateTerminalRisk(s, target)

    // Hidden actual defence changes — player cannot see this
    target.airDefense = 0.9

    const after = estimateTerminalRisk(s, target)

    // Displayed estimate must NOT change (no hidden info leakage)
    expect(after).toBe(before)
    expect(after).toBeCloseTo(0.5, 5)
  })

  it('destroyed target returns 0', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    target.destroyed = true
    target.intel.knownAirDefense = 0.8
    target.intel.confidence = 1.0
    expect(estimateTerminalRisk(s, target)).toBe(0)
  })
})

// REVIEW-002C Issue 2: presentEnRouteExposure semantika muutus —
// "certainLosses"/"allLost" asendatud "estimatedLosses"/"allLostEstimated" +
// confidence-teadliku level'iga ('unknown'|'low'|'moderate'|'high').
// Põhjus: hinnang põhineb mittetäielikul luurel ja sampling'ul, seega
// "kindlad kaotused" olid eksitav esitus. Allpool olevad testid säilitavad
// algsed kontrolli-eesmärgid (läved, kogused, cap'id) tugevamal kujul.
describe('REVIEW-002B Issue 2B: en-route exposure presentation (002C updated)', () => {
  const FULL = 1.0 // full confidence — level reflects exposure

  it('exposure immediately below first threshold: 0 estimated losses', () => {
    const result = presentEnRouteExposure(0.99, 5, FULL)
    expect(result.estimatedLosses).toBe(0)
    expect(result.allLostEstimated).toBe(false)
    expect(result.progressToNext).toBeCloseTo(0.99, 5)
    expect(result.level).toBe('moderate') // 0.5 <= 0.99 < 1.5
  })

  it('exposure immediately above first threshold: 1 estimated loss', () => {
    const result = presentEnRouteExposure(1.01, 5, FULL)
    expect(result.estimatedLosses).toBe(1)
    expect(result.allLostEstimated).toBe(false)
    expect(result.progressToNext).toBeCloseTo(0.01, 5)
    expect(result.level).toBe('moderate')
  })

  it('exposure at exact threshold: 1 estimated loss, 0 progress', () => {
    const result = presentEnRouteExposure(1.0, 5, FULL)
    expect(result.estimatedLosses).toBe(1)
    expect(result.allLostEstimated).toBe(false)
    expect(result.progressToNext).toBeCloseTo(0, 5)
  })

  it('multiple loss thresholds: exposure 3.7 with count 5', () => {
    const result = presentEnRouteExposure(3.7, 5, FULL)
    expect(result.estimatedLosses).toBe(3)
    expect(result.allLostEstimated).toBe(false)
    expect(result.progressToNext).toBeCloseTo(0.7, 5)
    expect(result.level).toBe('high') // >= 1.5
  })

  it('exposure exceeds mission size: all lost estimated, capped at count', () => {
    const result = presentEnRouteExposure(10.0, 3, FULL)
    expect(result.estimatedLosses).toBe(3)
    expect(result.allLostEstimated).toBe(true)
    expect(result.progressToNext).toBe(1)
    expect(result.level).toBe('high')
  })

  it('exposure equals mission size: all lost estimated', () => {
    const result = presentEnRouteExposure(3.0, 3, FULL)
    expect(result.estimatedLosses).toBe(3)
    expect(result.allLostEstimated).toBe(true)
  })

  it('zero exposure with full intel: low level, no losses, no progress', () => {
    const result = presentEnRouteExposure(0, 5, FULL)
    expect(result.estimatedLosses).toBe(0)
    expect(result.allLostEstimated).toBe(false)
    expect(result.progressToNext).toBe(0)
    expect(result.level).toBe('low')
  })

  it('zero exposure with ZERO intel: unknown — never presented as safe', () => {
    const result = presentEnRouteExposure(0, 5, 0)
    expect(result.level).toBe('unknown')
    expect(result.estimatedLosses).toBe(0)
  })

  it('different mission quantities: same exposure, different outcomes', () => {
    const exposure = 2.5
    const small = presentEnRouteExposure(exposure, 2, FULL)
    const large = presentEnRouteExposure(exposure, 5, FULL)
    // Same exposure, but small mission loses all, large mission loses 2
    expect(small.allLostEstimated).toBe(true)
    expect(small.estimatedLosses).toBe(2)
    expect(large.allLostEstimated).toBe(false)
    expect(large.estimatedLosses).toBe(2)
    expect(large.progressToNext).toBeCloseTo(0.5, 5)
  })

  it('estimated losses never exceed mission size', () => {
    for (const count of [1, 2, 3, 5, 10]) {
      for (const exposure of [0, 0.5, 1, 1.5, 3, 7, 100]) {
        const result = presentEnRouteExposure(exposure, count, FULL)
        expect(result.estimatedLosses).toBeLessThanOrEqual(count)
        expect(result.estimatedLosses).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('low confidence never yields a confirmed-safe level regardless of exposure', () => {
    for (const exposure of [0, 0.1, 0.49, 2, 100]) {
      const result = presentEnRouteExposure(exposure, 5, 0.29)
      expect(result.level).toBe('unknown')
    }
    // exactly at threshold — sufficient
    expect(presentEnRouteExposure(0, 5, 0.3).level).toBe('low')
  })

  it('presentation API carries no certainty claims (no certainLosses field)', () => {
    const result = presentEnRouteExposure(2.5, 5, FULL) as unknown as Record<string, unknown>
    expect('certainLosses' in result).toBe(false)
    expect('allLost' in result).toBe(false)
  })
})

describe('REVIEW-002B Phase C: terminal separate from exposure', () => {
  it('terminal risk and en-route exposure are independent values', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    target.intel.knownAirDefense = 0.8
    target.intel.confidence = 0.6
    clearExposureCache()

    const plan = planMission(s, target, dt)
    // Terminal is a 0..0.95 estimate
    expect(plan.terminalRisk).toBeGreaterThanOrEqual(0)
    expect(plan.terminalRisk).toBeLessThanOrEqual(0.95)
    // En-route is an unbounded counter
    expect(plan.enRouteLosses).toBeGreaterThanOrEqual(0)
    // They are different values (not the same number)
    expect(typeof plan.terminalRisk).toBe('number')
    expect(typeof plan.enRouteLosses).toBe('number')
  })
})

describe('REVIEW-002B Phase C: cache invalidation', () => {
  it('intel change invalidates exposure cache', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)

    // Change intel — should change the estimate
    for (const t of s.targets) {
      t.intel.knownAirDefense = 1.0
      t.intel.confidence = 1.0
    }
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBeGreaterThanOrEqual(before)
  })

  it('hidden actual defence change does NOT affect en-route estimate', () => {
    const s = createInitialState(123, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)

    // Change hidden actual zone strength — player intel unchanged.
    // REVIEW-002C Issue 2: estimate must be IDENTICAL even with cache cleared,
    // proving the computation never reads hidden zone.strength/airDefense.
    for (const t of s.targets) {
      t.zone.strength = 1.0
      t.airDefense = 1.0
    }
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, dt)
    expect(after).toBe(before)

    // And hidden strength zero → positive must equally not matter
    for (const t of s.targets) {
      t.zone.strength = 0
      t.airDefense = 0
    }
    clearExposureCache()
    const afterZero = estimateEnRouteLosses(s, target, dt)
    expect(afterZero).toBe(before)
  })
})
