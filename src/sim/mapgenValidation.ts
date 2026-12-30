import { generateWorld } from './mapgen'
import { createInitialState, launchMission, routeLengthFromPoints } from './index'

// REVIEW-002C: jagatud map valideerimisloogika — kasutavad nii rutiinne
// smoke test (mapgen-review002.test.ts) kui bulk valideerimine
// (mapgen-bulk.test.ts, `npm run validate:maps`).
// Starter check kasutab TEGELIKKU route pikkust ja päris launchMission() API-t.

export interface SeedRangeValidation {
  mapsValidated: number
  targetViolations: number
  cityViolations: number
  missingStarter: number
  launchFailures: number
  minTargetDistKm: number
  minCityDistKm: number
  worstTargetSeed: number
  worstCitySeed: number
  /** Maximum over seeds of each map's minimum valid starter route (km). */
  worstStarterRouteKm: number
  worstStarterSeed: number
  elapsedMs: number
  avgMsPerMap: string
  failedSeeds: number[]
}

export function validateSeedRange(startSeed: number, endSeed: number): SeedRangeValidation {
  const seeds: number[] = []
  for (let s = startSeed; s <= endSeed; s++) seeds.push(s)
  return validateSeeds(seeds)
}

/** Valideerib suvalise seed'i hulga (ka mitte-kontiguous, nt holdout sample). */
export function validateSeeds(seeds: number[]): SeedRangeValidation {
  let minTargetDist = Infinity
  let minCityDist = Infinity
  let worstTargetSeed = 0
  let worstCitySeed = 0
  // REVIEW-002C 3A: initialized to 0 (was Infinity with incomplete update logic).
  // Tracks the MAXIMUM of each map's MINIMUM valid route length.
  let worstStarterRoute = 0
  let worstStarterSeed = 0
  let targetViolations = 0
  let cityViolations = 0
  let missingStarter = 0
  let launchFailures = 0
  const failedSeeds: number[] = []
  const startTime = performance.now()
  const count = seeds.length

  for (let idx = 0; idx < seeds.length; idx++) {
    const seed = seeds[idx]
    const s = createInitialState(seed, 'veteran')
    s.started = true
    const { cities, targets } = s

    // Target pairs (straight-line spacing — this is a placement constraint)
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const d = Math.hypot(
          targets[i].pos.x - targets[j].pos.x,
          targets[i].pos.y - targets[j].pos.y,
        )
        if (d < minTargetDist) { minTargetDist = d; worstTargetSeed = seed }
        if (d < 175) targetViolations++
      }
    }

    // City pairs (straight-line spacing — placement constraint)
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        const d = Math.hypot(
          cities[i].pos.x - cities[j].pos.x,
          cities[i].pos.y - cities[j].pos.y,
        )
        if (d < minCityDist) { minCityDist = d; worstCitySeed = seed }
        if (d < 225) cityViolations++
      }
    }

    const cityPositions = cities.filter((c) => !c.destroyed).map((c) => c.pos)

    // REVIEW-002C 3A: this map's minimum valid route over all targets,
    // then keep the MAXIMUM across seeds (the hardest map) + its seed.
    let seedMinRoute = Infinity
    for (const t of targets) {
      const rl = routeLengthFromPoints(cityPositions, t.pos)
      if (rl < seedMinRoute) seedMinRoute = rl
    }
    if (seedMinRoute > worstStarterRoute) {
      worstStarterRoute = seedMinRoute
      worstStarterSeed = seed
    }

    // Real launchMission API test — try every target
    let anyLaunchOk = false
    for (const target of s.targets) {
      if (target.destroyed) continue
      const res = launchMission(s, target.id, 'shrike', 1)
      if (res.ok) {
        anyLaunchOk = true
        break
      }
    }
    if (!anyLaunchOk) {
      launchFailures++
      failedSeeds.push(seed)
    }

    // Route-length-based starter check (should agree with launchMission)
    const hasStarterByRoute = targets.some(
      (t) => routeLengthFromPoints(cityPositions, t.pos) <= 800,
    )
    if (!hasStarterByRoute) missingStarter++

    // Determinism check on a sample (first 100 seeds of the given list)
    if (idx < 100) {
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
  return {
    mapsValidated: count,
    targetViolations,
    cityViolations,
    missingStarter,
    launchFailures,
    minTargetDistKm: minTargetDist,
    minCityDistKm: minCityDist,
    worstTargetSeed,
    worstCitySeed,
    worstStarterRouteKm: worstStarterRoute,
    worstStarterSeed,
    elapsedMs: Math.round(elapsed),
    avgMsPerMap: (elapsed / count).toFixed(3),
    failedSeeds,
  }
}

/**
 * Tagastab valideerimise ebaõnnestumised kirjeldavate stringidena
 * (tühi massiiv = kõik korras). Testid assert'ivad `toEqual([])`.
 * REVIEW-002C 3A: worst-case starter route metric peab olema finite,
 * positiivne ja lubatud vahemikus (Shrike range 800 km — iga kaart peab
 * omama vähemalt üht käivitatavat starter'it, seega max-of-mins ≤ 800).
 */
export function rangeViolations(result: SeedRangeValidation): string[] {
  const out: string[] = []
  if (result.targetViolations !== 0) out.push(`targetViolations=${result.targetViolations}`)
  if (result.cityViolations !== 0) out.push(`cityViolations=${result.cityViolations}`)
  if (result.missingStarter !== 0) out.push(`missingStarter=${result.missingStarter}`)
  if (result.launchFailures !== 0) out.push(`launchFailures=${result.launchFailures}`)
  if (result.failedSeeds.length !== 0) out.push(`failedSeeds=${result.failedSeeds.slice(0, 20).join(',')}`)
  if (!Number.isFinite(result.worstStarterRouteKm)) out.push('worstStarterRouteKm not finite')
  if (!(result.worstStarterRouteKm > 0)) out.push(`worstStarterRouteKm=${result.worstStarterRouteKm} not positive`)
  if (result.worstStarterRouteKm > 800) out.push(`worstStarterRouteKm=${result.worstStarterRouteKm} > 800`)
  if (result.worstStarterSeed < 1) out.push(`worstStarterSeed=${result.worstStarterSeed} invalid`)
  return out
}
