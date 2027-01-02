import { useSyncExternalStore } from 'react'
import type { Difficulty } from '../../sim'
import type { Lang } from '../../i18n'
import {
  CreateSessionOptions,
  MissionHud,
  MissionResult,
  MissionSession,
  ScenarioDefinition,
} from '../types'

// ---------------------------------------------------------------------------
// SYNTHETIC TEST FIXTURE (DW-MISSION-001 §3/§4.6):
// kahjutu counter-objective'ga stsenaarium, mis tõestab framework'i
// laiendatavust ILMA campaign-spetsiifiliste muudatusteta.
// EI registreerita globaalsesse registry'sse – EI ole playable card.
// Testid registreerivad selle enda isoleeritud ScenarioRegistry instantsi.
// ---------------------------------------------------------------------------

const TARGET_COUNT = 3

class CounterStore {
  value = 0
  private listeners = new Set<() => void>()

  increment(): void {
    this.value += 1
    this.listeners.forEach((fn) => fn())
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = (): number => this.value

  dispose(): void {
    this.listeners.clear()
  }
}

function SyntheticScreen({ session }: { session: MissionSession }) {
  const store = (session as SyntheticSession).counterStore
  const value = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const done = value >= TARGET_COUNT
  return (
    <div data-testid="synthetic-screen">
      <span data-testid="synthetic-count">{value}</span>
      <button data-testid="synthetic-inc" onClick={() => store.increment()} disabled={done}>
        Advance
      </button>
    </div>
  )
}

class SyntheticSession implements MissionSession {
  readonly scenarioId = 'synthetic-counter'
  readonly startedAtMs: number
  readonly counterStore = new CounterStore()
  readonly Screen = SyntheticScreen
  private disposed = false
  private paused = false

  constructor(
    readonly difficulty: Difficulty,
    readonly seed: number,
  ) {
    this.startedAtMs = Date.now()
  }

  subscribe(listener: () => void): () => void {
    return this.counterStore.subscribe(listener)
  }

  getHud(lang: Lang): MissionHud {
    const v = this.counterStore.value
    return {
      objective: lang === 'et' ? `Loendur: ${v}/${TARGET_COUNT}` : `Counter: ${v}/${TARGET_COUNT}`,
      metrics: [
        {
          label: lang === 'et' ? 'Loenduri väärtus' : 'Counter value',
          value: `${v}`,
        },
      ],
    }
  }

  getResult(lang: Lang): MissionResult | null {
    if (this.counterStore.value < TARGET_COUNT) return null
    return {
      outcome: 'victory',
      reason: lang === 'et' ? 'Loendur jõudis sihtväärtuseni' : 'Counter reached target value',
      stats: [
        {
          label: lang === 'et' ? 'Lõppväärtus' : 'Final value',
          value: `${this.counterStore.value}`,
        },
      ],
      summary: lang === 'et' ? 'Sünteetiline test-missioon läbitud.' : 'Synthetic test mission complete.',
    }
  }

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
  }

  isPaused(): boolean {
    return this.paused
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.counterStore.dispose()
  }
}

/** Värske synthetic definitsioon (testid registreerivad selle ise). */
export function createSyntheticScenario(): ScenarioDefinition {
  return {
    id: 'synthetic-counter',
    card: {
      name: { en: 'Synthetic Counter', et: 'Sünteetiline loendur' },
      premise: { en: 'Test fixture – not a playable scenario.', et: 'Testfixture – ei ole mängitav.' },
      duration: { en: '1 min', et: '1 min' },
      art: 'synthetic',
    },
    briefing: {
      objective: {
        en: `Advance the counter to ${TARGET_COUNT}.`,
        et: `Viia loendur väärtuseni ${TARGET_COUNT}.`,
      },
      rules: [{ en: 'Press Advance.', et: 'Vajuta Advance.' }],
      defeatCondition: { en: 'None.', et: 'Puudub.' },
    },
    difficulties: ['recruit'],
    capabilities: {},
    createSession(opts: CreateSessionOptions): MissionSession {
      return new SyntheticSession(opts.difficulty, opts.seed)
    },
  }
}

/** Testi abi: session'i counterStore tüüp (Screen kasutab). */
export type SyntheticSessionType = SyntheticSession
