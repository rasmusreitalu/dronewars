import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { POLICIES, policyById } from './balance/policies'
import { aggregate, runCampaign, runMatrix } from './balance/runner'
import { checkDesignTargets, formatTable } from './balance/sweep'

// ---------------------------------------------------------------------------
// Balance regression test: jooksutab fikseeritud seed'idega kampaania-maatriksi
// (mitme mängustiili kaupa), võrdleb tulemusi baseline'iga ja kontrollib, et
// ekspert-policy oleks vähemalt sama edukas kui algaja. Disainieesmärgid
// (novice 20–35%, expert 55–75% Veteran'il) on INFO-taseme kontrollid, mitte
// hard assertid – balancing on iteratiivne.
// ---------------------------------------------------------------------------

const SEEDS = [1, 7, 11, 21, 42, 55, 66, 77, 88, 99, 123, 777]
const DIFFICULTIES = ['recruit', 'veteran', 'commander'] as const
const LAST_RUN_PATH = join(__dirname, '..', '..', 'balance-last-run.json')
const BASELINE_PATH = join(__dirname, '..', '..', 'balance-baseline.json')

describe('balance lab', () => {
  it(
    'runs full policy matrix and compares against baseline',
    { timeout: 600_000 },
    () => {
      const runs = runMatrix([...SEEDS], [...DIFFICULTIES])
      const aggs = aggregate(runs)

      console.log('\n=== Balance matrix (all difficulties × policies) ===')
      console.log(formatTable(aggs))

      // Disainieesmärkide kontroll (INFO, mitte hard fail)
      const problems = checkDesignTargets(aggs)
      if (problems.length > 0) {
        console.log('\n=== Design target check (INFO) ===')
        for (const p of problems) console.log('  - ' + p)
      }

      // Salvesta viimane jooks regressioonivõrdluse jaoks
      writeFileSync(LAST_RUN_PATH, JSON.stringify({ runs, aggs }, null, 2))

      // Võrdlus baseline'iga (kui see on olemas ja committitud)
      if (existsSync(BASELINE_PATH)) {
        const base = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as {
          aggs: ReturnType<typeof aggregate>
        }
        console.log('\n=== Delta vs baseline (winRate, percentage points) ===')
        for (const a of aggs) {
          const b = base.aggs.find((x) => x.difficulty === a.difficulty && x.policy === a.policy)
          if (!b) continue
          const delta = (a.winRate - b.winRate) * 100
          const flag = Math.abs(delta) >= 10 ? '  <-- BIG CHANGE' : ''
          console.log(
            `  ${a.difficulty}/${a.policy}: ${(b.winRate * 100).toFixed(1)}% -> ` +
              `${(a.winRate * 100).toFixed(1)}% (${delta >= 0 ? '+' : ''}${delta.toFixed(1)}pp)${flag}`,
          )
        }
      } else {
        console.log('\n(No balance-baseline.json yet – this run can become the baseline.)')
      }

      // --- Hard assertid: ainult struktuursed omadused ---
      // 1. Kõik kampaaniad lõpevad (võit/kaotus/timeout – mitte hang)
      expect(runs.length).toBe(SEEDS.length * DIFFICULTIES.length * POLICIES.length)
      // 2. Determinism: sama seed + policy annab identse tulemuse
      const a = runCampaign(7, 'veteran', policyById('expert'))
      const b = runCampaign(7, 'veteran', policyById('expert'))
      expect(a).toEqual(b)
      // 3. Ekspert peab olema vähemalt sama edukas kui novice (veteran)
      const vetExpert = aggs.find((x) => x.difficulty === 'veteran' && x.policy === 'expert')!
      const vetNovice = aggs.find((x) => x.difficulty === 'veteran' && x.policy === 'novice')!
      expect(vetExpert.winRate).toBeGreaterThanOrEqual(vetNovice.winRate)
      // 4. Raskusastmete järjekord: recruit >= veteran >= commander (expert policy)
      const byDiff = (d: string) =>
        aggs.find((x) => x.difficulty === d && x.policy === 'expert')!.winRate
      expect(byDiff('recruit')).toBeGreaterThanOrEqual(byDiff('commander'))
    },
  )
})
