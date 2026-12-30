import { Vec2, WORLD_H } from './types'

// ---------------------------------------------------------------------------
// Jagatud puhas route geomeetria (REVIEW-002B Issue 1).
// Nii engine kui mapgen kasutavad TÄPSELT sama teekonna geomeetriat,
// et starter opportunity valideerimine vastaks tegelikule launchMission()'le.
// EI tohi importida engine'i ega mapgen'i — circular dependency vältimiseks.
// ---------------------------------------------------------------------------

/** Kaugus kahe punkti vahel. */
export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Kumulatiivsed segmentide pikkused mööda route'i. */
export function cumLengths(route: Vec2[]): number[] {
  const cum = [0]
  for (let i = 1; i < route.length; i++) {
    cum.push(cum[i - 1] + dist(route[i - 1], route[i]))
  }
  return cum
}

/** Punkti asukoht mööda route'i läbitud kauguse järgi. */
export function pointAtRoute(route: Vec2[], cum: number[], d: number): Vec2 {
  if (route.length === 0) return { x: 0, y: 0 }
  if (d <= 0) return route[0]
  const total = cum[cum.length - 1]
  if (d >= total) return route[route.length - 1]
  let i = 0
  while (i < cum.length - 1 && cum[i + 1] < d) i++
  const segLen = cum[i + 1] - cum[i]
  const t = segLen > 0 ? (d - cum[i]) / segLen : 0
  return {
    x: route[i].x + (route[i + 1].x - route[i].x) * t,
    y: route[i].y + (route[i + 1].y - route[i].y) * t,
  }
}

/**
 * Leia lähim stardipunkt sihtmärgi jaoks (sirge kauguse järgi).
 * Puhas funktsioon — ei sõltu GameState'st.
 */
export function nearestLaunchPoint(launchPts: Vec2[], targetPos: Vec2): Vec2 {
  if (launchPts.length === 0) return { x: 100, y: WORLD_H / 2 }
  let best = launchPts[0]
  let bestD = Infinity
  for (const p of launchPts) {
    const d = dist(p, targetPos)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best
}

/**
 * Ehita teekond lähimast stardipunktist sihtmärgini (kerge kaarevus).
 * TÄPSELT sama geomeetria mida engine'i buildRoute kasutab:
 *   mid = (launch + target) / 2
 *   offset = 150 * sin(target.x * 0.004 + target.y * 0.005)
 *   route = [launch, {mid.x, mid.y + offset}, target]
 * Puhas funktsioon — ei sõltu GameState'st. Nii engine kui mapgen
 * saavad seda kasutada identsete tulemuste saamiseks.
 */
export function buildRouteFromPoints(
  launchPts: Vec2[],
  targetPos: Vec2,
): { route: Vec2[]; cum: number[]; length: number } {
  const best = nearestLaunchPoint(launchPts, targetPos)
  const mid = { x: (best.x + targetPos.x) / 2, y: (best.y + targetPos.y) / 2 }
  const offset = 150 * Math.sin(targetPos.x * 0.004 + targetPos.y * 0.005)
  const route = [best, { x: mid.x, y: mid.y + offset }, targetPos]
  const cum = cumLengths(route)
  return { route, cum, length: cum[cum.length - 1] }
}

/**
 * Tegelik teekonna pikkus lähimast stardipunktist sihtmärgini.
 * Kasutab sama kumerat geomeetriat mida launchMission() kasutab.
 * Mapgen kasutab seda starter opportunity valideerimiseks
 * (mitte sirget Math.hypot kaugust).
 */
export function routeLengthFromPoints(launchPts: Vec2[], targetPos: Vec2): number {
  return buildRouteFromPoints(launchPts, targetPos).length
}
