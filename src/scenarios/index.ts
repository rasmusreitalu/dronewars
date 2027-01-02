import { scenarioRegistry } from './registry'
import { borderWarScenario } from './borderWar'

// ---------------------------------------------------------------------------
// Rakenduse playable stsenaariumide registreerimine – ÜKS koht.
// Uue missiooni lisamiseks: registreeri siin oma ScenarioDefinition.
// Synthetic test-fixture EI ole siin (ei ole playable card).
// ---------------------------------------------------------------------------

if (!scenarioRegistry.has(borderWarScenario.id)) {
  scenarioRegistry.register(borderWarScenario)
}

export { scenarioRegistry }
