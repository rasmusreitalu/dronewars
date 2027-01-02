import { ScenarioDefinition, validateScenarioDefinition } from './types'

// ---------------------------------------------------------------------------
// Scenario registry – explicitne register kõigist playable stsenaariumidest.
// Class + shared instance: testid saavad isoleeritud registry instantsi.
// ---------------------------------------------------------------------------

export class ScenarioRegistry {
  private defs = new Map<string, ScenarioDefinition>()

  register(def: ScenarioDefinition): void {
    validateScenarioDefinition(def)
    if (this.defs.has(def.id)) {
      throw new Error(`scenario '${def.id}' on juba registreeritud`)
    }
    this.defs.set(def.id, def)
  }

  get(id: string): ScenarioDefinition | undefined {
    return this.defs.get(id)
  }

  has(id: string): boolean {
    return this.defs.has(id)
  }

  /** Kõik playable stsenaariumid (selection screen'i card'id). */
  list(): ScenarioDefinition[] {
    return [...this.defs.values()]
  }

  clear(): void {
    this.defs.clear()
  }
}

/** Rakenduse ühine registry (shell kasutab seda). */
export const scenarioRegistry = new ScenarioRegistry()
