import { describe, expect, it } from 'vitest'
import { ScenarioRegistry, scenarioRegistry } from './registry'
import { canTransition, ShellPhase, validateScenarioDefinition } from './types'
import { createSyntheticScenario } from './fixtures/syntheticScenario'

// DW-MISSION-001 §4: framework'i unit testid synthetic fixture'ga.

describe('scenario registry', () => {
  it('registreerib ja tagastab definitsiooni', () => {
    const reg = new ScenarioRegistry()
    const def = createSyntheticScenario()
    reg.register(def)
    expect(reg.get('synthetic-counter')).toBe(def)
    expect(reg.list().map((d) => d.id)).toEqual(['synthetic-counter'])
  })

  it('viskab vea duplikaat ID korral', () => {
    const reg = new ScenarioRegistry()
    reg.register(createSyntheticScenario())
    expect(() => reg.register(createSyntheticScenario())).toThrow(/juba registreeritud/)
  })

  it('viskab vea vigase definitsiooni korral', () => {
    const reg = new ScenarioRegistry()
    const base = createSyntheticScenario()
    expect(() => reg.register({ ...base, id: '' })).toThrow()
    expect(() =>
      reg.register({ ...base, id: 'x', difficulties: [] }),
    ).toThrow(/difficulties/)
    expect(() =>
      reg.register({ ...base, id: 'x', card: { ...base.card, name: { en: '', et: '' } } }),
    ).toThrow(/card\.name/)
    expect(() => reg.register({ ...base, id: 'x', createSession: undefined as never })).toThrow(
      /createSession/,
    )
  })

  it("tundmatu ID tagastab undefined (shell recover'ib menu'usse)", () => {
    const reg = new ScenarioRegistry()
    expect(reg.get('does-not-exist')).toBeUndefined()
    expect(reg.has('does-not-exist')).toBe(false)
  })

  it('shared registry on eraldi instantsidest isoleeritud', () => {
    const reg = new ScenarioRegistry()
    reg.register(createSyntheticScenario())
    expect(scenarioRegistry.has('synthetic-counter')).toBe(false)
  })
})

describe('shell phase transitions', () => {
  const cases: [ShellPhase, ShellPhase, boolean][] = [
    ['selection', 'briefing', true],
    ['selection', 'running', false],
    ['briefing', 'selection', true],
    ['briefing', 'loading', true],
    ['briefing', 'running', false],
    ['loading', 'running', true],
    ['loading', 'selection', true],
    ['running', 'paused', true],
    ['running', 'finished', true],
    ['running', 'loading', true],
    ['running', 'selection', true],
    ['running', 'briefing', false],
    ['paused', 'running', true],
    ['paused', 'loading', true],
    ['paused', 'selection', true],
    ['paused', 'finished', false],
    ['finished', 'loading', true],
    ['finished', 'selection', true],
    ['finished', 'running', false],
  ]
  it.each(cases)('%s -> %s = %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected)
  })
})

describe('synthetic scenario lifecycle (DW-MISSION-001 §4.6)', () => {
  it("session: hud metric uueneb, tulemus emit'ib ühe korra, dispose vabastab", () => {
    const def = createSyntheticScenario()
    const session = def.createSession({ difficulty: 'recruit', seed: 42 })

    expect(session.scenarioId).toBe('synthetic-counter')
    expect(session.difficulty).toBe('recruit')
    expect(session.seed).toBe(42)
    expect(session.getResult('en')).toBeNull()

    // HUD algväärtus
    expect(session.getHud('en').objective).toBe('Counter: 0/3')
    expect(session.getHud('et').objective).toBe('Loendur: 0/3')

    // Subscribe töötab ja unsubscribe eemaldab
    let notifications = 0
    const unsub = session.subscribe(() => notifications++)
    const store = (session as unknown as { counterStore: { increment(): void } }).counterStore
    store.increment()
    expect(notifications).toBe(1)
    expect(session.getHud('en').metrics[0].value).toBe('1')
    unsub()
    store.increment()
    expect(notifications).toBe(1)

    // Terminal result alles sihtväärtusel (praegu 2/3)
    expect(session.getResult('en')).toBeNull()
    store.increment()
    const result = session.getResult('en')
    expect(result).not.toBeNull()
    expect(result!.outcome).toBe('victory')
    expect(result!.stats[0].value).toBe('3')
    expect(session.getResult('et')!.reason).toBe('Loendur jõudis sihtväärtuseni')

    // dispose on idempotentne
    session.dispose()
    session.dispose()
  })

  it("kaks session'i on üksteisest isoleeritud (ei pärida stale state'i)", () => {
    const def = createSyntheticScenario()
    const a = def.createSession({ difficulty: 'recruit', seed: 1 })
    const b = def.createSession({ difficulty: 'recruit', seed: 2 })
    const storeA = (a as unknown as { counterStore: { increment(): void } }).counterStore
    storeA.increment()
    expect(a.getHud('en').metrics[0].value).toBe('1')
    expect(b.getHud('en').metrics[0].value).toBe('0')
    expect(b.getResult('en')).toBeNull()
    a.dispose()
    b.dispose()
  })
})

describe('validateScenarioDefinition', () => {
  it('aktsepteerib korrektse definitsiooni', () => {
    expect(() => validateScenarioDefinition(createSyntheticScenario())).not.toThrow()
  })
})
