import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { POLICIES } from '../src/sim/balance/policies'
import { runMatrix } from '../src/sim/balance/runner'
import { aggregate } from '../src/sim/balance/runner'
import { formatTable, resetTuning, runSweep } from '../src/sim/balance/sweep'
import { TUNING } from '../src/sim'

// ---------------------------------------------------------------------------
// Ühekordne/mahakäivitatav parameetrite sweep (EI kuulu tavalisse testijooksu).
// Käivitamine: npm run balance:sweep
// Tulemused kirjutatakse balance-sweep-results.json faili.
// ---------------------------------------------------------------------------

const SEEDS = [1, 7, 11, 21, 42, 55]
const DIFFICULTIES = ['veteran'] as const

describe('balance parameter sweep', () => {
  it(
    'sweeps key tuning parameters on veteran',
    { timeout: 3_600_000 },
    () => {
      const { baseline, results } = runSweep(
        [...SEEDS],
        [...DIFFICULTIES],
        [
          { key: 'initialStockMult', values: [0.75, 1, 1.25, 1.5] },
          { key: 'enemyFobBuildTicks', values: [900, 1800, 2700] },
          { key: 'cityRegenMult', values: [0.5, 1, 2] },
          { key: 'adBuildTicks', values: [300, 600, 900] },
        ],
      )

      console.log('\n=== BASELINE (veteran) ===')
      console.log(formatTable(baseline))

      const out: string[] = []
      for (const r of results) {
        const line = `\n=== ${r.param} = ${r.value} ===`
        console.log(line)
        const table = formatTable(r.aggregates)
        console.log(table)
        out.push(line, table)
      }

      resetTuning()
      writeFileSync(
        join(__dirname, 'balance-sweep-results.json'),
        JSON.stringify({ baseline, results, tuning: { ...TUNING } }, null, 2),
      )
      console.log('\nSweep results written to balance/balance-sweep-results.json')
    },
  )
})
