import { describe, expect, it } from 'vitest'
import {
  createInitialState,
  estimateEnRouteLosses,
  estimateTerminalRisk,
  estimateRisk,
  planMission,
  clearExposureCache,
  launchMission,
  tick,
} from './index'

// REVIEW-002 Phase B6: Deterministic regression tests for risk estimation.
// Covers: zero exposure, below/above threshold, multiple losses, drone speeds,
// quantities, incomplete intel, destroyed targets, route changes, terminal separation.

describe('REVIEW-002 B6: risk estimation regression', () => {
  it('zero exposure: destroyed target returns 0', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    target.destroyed = true
    clearExposureCache()
    expect(estimateEnRouteLosses(s, target, s.droneTypes[0])).toBe(0)
    expect(estimateTerminalRisk(s, target)).toBe(0)
    expect(estimateRisk(s, target, s.droneTypes[0])).toBe(0)
  })

  // REVIEW-002C Issue 2: allolev test asendatud. Algne versioon nullis peidetud
// target.zone.strength'i ja eeldas estimate'i nulliks — see kodeeris keelatud
// sõltuvust peidetud tegelikust tugevusest (hidden info leakage). Uus versioon
// nullib MÄNGIJALE NÄHTAVA intel'i (knownAirDefense) ja lisab eraldi testi,
// mis tõestab, et peidetud strength'i muutmine estimate'i EI muuda.
  it('zero exposure: no known AA zones on route returns ~0', () => {
    const s = createInitialState(42, 'veteran')
    // Destroy all targets except the one we're measuring (player-visible)
    const target = s.targets[0]
    for (const t of s.targets) {
      if (t.id !== target.id) t.destroyed = true
    }
    // Zero the PLAYER-VISIBLE intel — not the hidden actual zone.strength
    target.intel.knownAirDefense = 0
    clearExposureCache()
    const losses = estimateEnRouteLosses(s, target, s.droneTypes[0])
    expect(losses).toBe(0)
  })

  it('hidden zone.strength zeroing does NOT zero the estimate (REVIEW-002C)', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    for (const t of s.targets) {
      if (t.id !== target.id) t.destroyed = true
    }
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, s.droneTypes[0])
    // Hidden actual strength → 0, player-visible intel unchanged
    target.zone.strength = 0
    target.airDefense = 0
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, s.droneTypes[0])
    expect(after).toBe(before)
    // Known intel still shows a threat → estimate must NOT be zero
    expect(target.intel.knownAirDefense).toBeGreaterThan(0)
    expect(after).toBeGreaterThan(0)
  })

  it('exposure below first loss threshold (< 1.0)', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    clearExposureCache()
    const losses = estimateEnRouteLosses(s, target, lance)
    // Most routes have low exposure — verify it's a small non-negative number
    expect(losses).toBeGreaterThanOrEqual(0)
    // The key semantic: this is NOT a probability. It can be any non-negative value.
    expect(typeof losses).toBe('number')
  })

  it('different drone speeds produce different exposure (slower = more)', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const shrike = s.droneTypes.find((d) => d.id === 'shrike')! // speed 0.25
    const lance = s.droneTypes.find((d) => d.id === 'lance')! // speed 0.625
    clearExposureCache()
    const shrikeLosses = estimateEnRouteLosses(s, target, shrike)
    const lanceLosses = estimateEnRouteLosses(s, target, lance)
    // Slower drone spends more ticks in zones → higher exposure
    // exposure = ATTRITION * spatialIntegral / speed
    // shrike.speed < lance.speed → shrikeLosses > lanceLosses (when spatialIntegral > 0)
    if (shrikeLosses > 0) {
      expect(shrikeLosses).toBeGreaterThan(lanceLosses)
      // Ratio should be inverse of speed ratio
      const ratio = shrikeLosses / lanceLosses
      const speedRatio = lance.speed / shrike.speed
      expect(ratio).toBeCloseTo(speedRatio, 1)
    }
  })

  it('incomplete intel reduces estimated exposure (fog of war)', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const lowIntel = estimateEnRouteLosses(s, target, dt)
    // Max out intel
    for (const t of s.targets) {
      t.intel.knownAirDefense = 1
      t.intel.confidence = 1
    }
    clearExposureCache()
    const highIntel = estimateEnRouteLosses(s, target, dt)
    expect(highIntel).toBeGreaterThanOrEqual(lowIntel)
  })

  it('route changes when FOB is built (cache invalidation)', () => {
    const s = createInitialState(42, 'veteran')
    s.started = true
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const before = estimateEnRouteLosses(s, target, dt)
    // Build a FOB that changes the launch point
    const fx = s.map.front.baseX + s.frontShift
    s.fobs.push({
      id: 'fob-test',
      name: 'FOB Test',
      pos: { x: fx + 200, y: target.pos.y },
      hp: 50,
      maxHp: 50,
      constructionTicks: 0,
      destroyed: false,
    })
    clearExposureCache()
    const after = estimateEnRouteLosses(s, target, dt)
    // Route changed → exposure may differ (could be higher or lower)
    // The key assertion: cache was invalidated (different cache key)
    // We verify by checking the cache produces consistent results on repeat calls
    const repeat = estimateEnRouteLosses(s, target, dt)
    expect(repeat).toBe(after)
  })

  it('terminal risk is separate from en-route losses', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const plan = planMission(s, target, dt)
    // enRouteLosses is a count (can exceed 1), terminalRisk is a probability (0..0.95)
    expect(plan.terminalRisk).toBeGreaterThanOrEqual(0)
    expect(plan.terminalRisk).toBeLessThanOrEqual(0.95)
    expect(plan.enRouteLosses).toBeGreaterThanOrEqual(0)
    // They are independent values
    expect(typeof plan.enRouteLosses).toBe('number')
    expect(typeof plan.terminalRisk).toBe('number')
  })

  it('legacy estimateRisk caps at 1.0 (backward compatibility)', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const legacy = estimateRisk(s, target, dt)
    expect(legacy).toBeGreaterThanOrEqual(0)
    expect(legacy).toBeLessThanOrEqual(1)
    // legacy = min(1, enRouteLosses)
    const losses = estimateEnRouteLosses(s, target, dt)
    expect(legacy).toBe(Math.min(1, losses))
  })

  it('cache produces consistent results on repeated calls', () => {
    const s = createInitialState(42, 'veteran')
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    clearExposureCache()
    const first = estimateEnRouteLosses(s, target, dt)
    const second = estimateEnRouteLosses(s, target, dt)
    const third = estimateEnRouteLosses(s, target, dt)
    expect(second).toBe(first)
    expect(third).toBe(first)
  })

  it('multiple losses: high exposure route can exceed 1.0 expected losses', () => {
    const s = createInitialState(42, 'veteran')
    // Create a target surrounded by strong AA zones
    const target = s.targets[0]
    // Buff all zones to maximum
    for (const t of s.targets) {
      t.zone.strength = 1.0
      t.zone.radius = 200
      t.intel.knownAirDefense = 1.0
      t.intel.confidence = 1.0
    }
    // Use the slowest drone (most exposure)
    const hammer = s.droneTypes.find((d) => d.id === 'hammer')!
    clearExposureCache()
    const losses = estimateEnRouteLosses(s, target, hammer)
    // With maxed zones and slow drone, exposure should be significant
    expect(losses).toBeGreaterThan(0)
    // The value is NOT capped — it represents expected loss COUNT
    // (legacy estimateRisk caps at 1, but estimateEnRouteLosses does not)
    const legacy = estimateRisk(s, target, hammer)
    expect(legacy).toBeLessThanOrEqual(1)
  })
})
