import { TUNING, type Difficulty } from '../index'
import { POLICIES } from './policies'
import { aggregate, runMatrix, type Aggregate, type CampaignMetrics } from './runner'

// ---------------------------------------------------------------------------
// Parameetrite süstemaatiline otsing (sweep): muudab TUNING väärtusi, jooksutab
// kampaania-maatriksi uuesti ja võrdleb tulemusi disainieesmärkidega.
// TUNING on engine'is tahtlikult muteeritav objekt – iga kombinatsiooni järel
// taastatakse algväärtused, et testid ei lekiks üksteisesse.
// ---------------------------------------------------------------------------

export interface SweepParam {
  key: keyof typeof TUNING
  values: number[]
}

export interface SweepResult {
  param: string
  value: number
  aggregates: Aggregate[]
}

export interface DesignTargets {
  difficulty: Difficulty
  policy: string
  minWinRate: number
  maxWinRate: number
}

/** Vaikimisi disainieesmärgid (kasutaja poolt kokku lepitud, esialgsed). */
export const DESIGN_TARGETS: DesignTargets[] = [
  { difficulty: 'veteran', policy: 'novice', minWinRate: 0.2, maxWinRate: 0.35 },
  { difficulty: 'veteran', policy: 'expert', minWinRate: 0.55, maxWinRate: 0.75 },
]

const ORIGINAL_TUNING: Record<string, number> = { ...TUNING }

export function resetTuning(): void {
  for (const [k, v] of Object.entries(ORIGINAL_TUNING)) {
    ;(TUNING as Record<string, number>)[k] = v
  }
}

/**
 * Jooksutab maatriksi iga parameetri iga väärtusega. Baasjooks (ilma muudatusteta)
 * tehakse alati esimesena, et oleks võrdlusalus.
 */
export function runSweep(
  seeds: number[],
  difficulties: Difficulty[],
  params: SweepParam[],
  tickCap?: number,
): { baseline: Aggregate[]; results: SweepResult[] } {
  resetTuning()
  try {
    const baselineRuns = runMatrix(seeds, difficulties, POLICIES, tickCap)
    const baseline = aggregate(baselineRuns)
    const results: SweepResult[] = []

    for (const p of params) {
      for (const value of p.values) {
        resetTuning()
        ;(TUNING as Record<string, number>)[p.key] = value
        const runs = runMatrix(seeds, difficulties, POLICIES, tickCap)
        results.push({ param: p.key, value, aggregates: aggregate(runs) })
      }
    }
    return { baseline, results }
  } finally {
    // DW-PhaseE: taasta TUNING ka siis, kui runMatrix viskab erandi
    resetTuning()
  }
}

/** Kontrollib aggregat'de vastavust disainieesmärkidele; tagastab rikkumiste nimekirja. */
export function checkDesignTargets(aggs: Aggregate[], targets: DesignTargets[] = DESIGN_TARGETS): string[] {
  const problems: string[] = []
  for (const t of targets) {
    const a = aggs.find((x) => x.difficulty === t.difficulty && x.policy === t.policy)
    if (!a) {
      problems.push(`Missing aggregate for ${t.difficulty}/${t.policy}`)
      continue
    }
    if (a.winRate < t.minWinRate || a.winRate > t.maxWinRate) {
      problems.push(
        `${t.difficulty}/${t.policy}: winRate ${(a.winRate * 100).toFixed(1)}% outside target ` +
          `${(t.minWinRate * 100).toFixed(0)}–${(t.maxWinRate * 100).toFixed(0)}%`,
      )
    }
  }
  return problems
}

/** Formaadib aggregat'd kompaktse tabelina (konsooli/logi jaoks). */
export function formatTable(aggs: Aggregate[]): string {
  const header =
    'difficulty  policy   runs  win%   avgMin  avgTgt  avgCities  avgAssets  timeouts'
  const rows = aggs.map(
    (a) =>
      `${a.difficulty.padEnd(11)} ${a.policy.padEnd(8)} ${String(a.runs).padStart(4)}  ` +
      `${(a.winRate * 100).toFixed(1).padStart(5)}  ${a.avgMinutes.toFixed(1).padStart(6)}  ` +
      `${a.avgTargetsDestroyed.toFixed(1).padStart(6)}  ${a.avgCitiesHeld.toFixed(1).padStart(9)}  ` +
      `${a.avgAssetsLeft.toFixed(1).padStart(9)}  ${String(a.timeouts).padStart(8)}`,
  )
  return [header, ...rows].join('\n')
}

export type { CampaignMetrics }
