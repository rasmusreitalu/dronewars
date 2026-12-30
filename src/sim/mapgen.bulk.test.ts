import { describe, expect, it } from 'vitest'
import { mapgenStats, resetMapgenStats } from './mapgen'
import { rangeViolations, validateSeedRange, validateSeeds } from './mapgenValidation'
import { writeTestOutput } from './testOutput'

// REVIEW-002C Issue 1 VALIDATION — expensive bulk map validation.
// EI kuulu tavalisse `npm test` jooksu (välja arvatud *.bulk.test.ts mustriga).
// Käivitamine: `npm run validate:maps`
//
// Katvus:
// - 50 000 seed'i: 1–50000 (hõlmab kõiki varem testitud vahemikke:
//   1–10000, 10001–12000 holdout, 20001–23000 Codexi laiendus, seed 22896)
// - eraldi deterministlik juhuslik holdout sample: 5 000 seed'i
//   vahemikust 100 000 – 10 000 000 (oluliselt laiem kui põhirange)
// Starter valideerimine kasutab päris launchMission() API-t (final authority).

/** Deterministlik "juhuslik" holdout sample — sama sample iga käivitus. */
function holdoutSeeds(count: number): number[] {
  let state = 0x2545f491
  const seeds = new Set<number>()
  while (seeds.size < count) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    seeds.add(100000 + (state % 9900000)) // 100 000 .. 9 999 999
  }
  return [...seeds].sort((a, b) => a - b)
}

describe('REVIEW-002C bulk map validation (npm run validate:maps)', () => {
  it('validates 50,000 maps (seeds 1-50000) with real launch API', () => {
    resetMapgenStats()
    const result = validateSeedRange(1, 50000)
    const stats = { ...mapgenStats }
    const outPath = writeTestOutput('mapgen-validation-50k.json', { result, fallbackStats: stats })
    console.error(`50K validation (${outPath}):`, JSON.stringify({
      ...result,
      failedSeeds: result.failedSeeds.slice(0, 20),
      fallbackStats: stats,
    }))
    expect(rangeViolations(result)).toEqual([])
  }, 900000)

  it('validates 5,000-seed deterministic holdout sample (wide range) with real launch API', () => {
    resetMapgenStats()
    const seeds = holdoutSeeds(5000)
    const result = validateSeeds(seeds)
    const stats = { ...mapgenStats }
    const outPath = writeTestOutput('mapgen-validation-holdout-5k.json', {
      result,
      fallbackStats: stats,
      sampleInfo: { count: seeds.length, min: seeds[0], max: seeds[seeds.length - 1] },
    })
    console.error(`Holdout 5K validation (${outPath}):`, JSON.stringify({
      ...result,
      failedSeeds: result.failedSeeds.slice(0, 20),
      fallbackStats: stats,
      sampleMin: seeds[0],
      sampleMax: seeds[seeds.length - 1],
    }))
    expect(rangeViolations(result)).toEqual([])
  }, 900000)
})
