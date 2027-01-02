import type { ComponentType } from 'react'
import type { Difficulty } from '../sim'
import type { Lang } from '../i18n'

// ---------------------------------------------------------------------------
// DW-MISSION-001 – scenario framework'i tüübid.
// Scenario definition omab andmeid ja reegleid; shared runtime (shell) omab
// menu/briefing navigeerimist, session'i elutsüklit, clock'i ja debriefing'ut.
// Uus stsenaarium lisandub registreerides definitsiooni + adapterid –
// common menu't, clock'i ega debriefing'ut ei muudeta.
// ---------------------------------------------------------------------------

/** Lokaliseeritud tekst (EN + ET). */
export interface LocalizedText {
  en: string
  et: string
}

/** Shell'i eksplitsiitsed faasid (DW-MISSION-001 §3 lifecycle). */
export type ShellPhase = 'selection' | 'briefing' | 'loading' | 'running' | 'paused' | 'finished'

/** Lubatud faasisiirded – valideeritakse canTransition'iga. */
const TRANSITIONS: Record<ShellPhase, readonly ShellPhase[]> = {
  selection: ['briefing'],
  briefing: ['selection', 'loading'],
  loading: ['running', 'selection'],
  running: ['paused', 'finished', 'loading', 'selection'],
  paused: ['running', 'loading', 'selection'],
  finished: ['loading', 'selection'],
}

export function canTransition(from: ShellPhase, to: ShellPhase): boolean {
  return TRANSITIONS[from].includes(to)
}

/** Scenario card'i metainfo (selection screen). */
export interface ScenarioCardMeta {
  name: LocalizedText
  /** Lühike premise card'il. */
  premise: LocalizedText
  /** Hinnanguline kestus, nt "60–120 min". */
  duration: LocalizedText
  /** Card art'i võti – renderer joonistab lokaalse placeholder art'i. */
  art: string
}

/** Briefing screen'i sisu. */
export interface ScenarioBriefing {
  objective: LocalizedText
  rules: LocalizedText[]
  defeatCondition: LocalizedText
}

/** Jooksvad HUD andmed active session'ilt (in-mission shell kuvab). */
export interface MissionHud {
  objective: string
  metrics: { label: string; value: string }[]
}

/** Missiooni lõpptulemus (debriefing). */
export interface MissionResult {
  outcome: 'victory' | 'defeat'
  reason: string
  stats: { label: string; value: string }[]
  summary: string
}

/**
 * Ühe aktiivse missiooni session. Täpselt ÜKS session ja ÜKS clock korraga.
 * dispose() peab vabastama kõik session-scoped ressursid (loop, listenerid).
 */
export interface MissionSession {
  readonly scenarioId: string
  readonly difficulty: Difficulty
  readonly seed: number
  readonly startedAtMs: number
  /** Telli session'i uuendused (nt store emit'id); tagastab unsubscribe. */
  subscribe(listener: () => void): () => void
  /** Jooksvad HUD andmed antud keeles. */
  getHud(lang: Lang): MissionHud
  /** Lõpptulemus või null, kui missioon veel kestab. */
  getResult(lang: Lang): MissionResult | null
  /** Pausi sim (idempotentne) – pause menu capability. Vabatahtlik. */
  pause?(): void
  /** Resuumi sim (idempotentne). Vabatahtlik. */
  resume?(): void
  /** Kas sim on parasjagu pausis. Vabatahtlik. */
  isPaused?(): boolean
  /** Vabasta session-scoped ressursid (clock, listenerid, callback'id). */
  dispose(): void
  /** Scenario enda in-mission screen (common shell renderdab selle). */
  readonly Screen: ComponentType<{ session: MissionSession }>
}

/**
 * Session, mille tulemus avaldub alles siis, kui in-mission UI on selle
 * kuvamiseks valmis (nt city loss modal on kinnitatud). Shell pollen'b
 * getResult'i session'i listenerite kaudu.
 */
export interface FinishGatedSession extends MissionSession {
  openFinishGate(): void
}

export interface CreateSessionOptions {
  difficulty: Difficulty
  seed: number
}

/** Scenario definitsioon – registreeritakse registry'sse. */
export interface ScenarioDefinition {
  /** Stabiilne sisemine ID (nt 'border-war'). */
  readonly id: string
  readonly card: ScenarioCardMeta
  readonly briefing: ScenarioBriefing
  /** Toetatud raskusastmed (shared difficulty identifier'id). */
  readonly difficulties: readonly Difficulty[]
  /** Capability lipud – common komponendid EI tohi key'edida scenario ID järgi. */
  readonly capabilities: {
    /** Briefing näitab seed input'i (deterministlikud testid/owner). */
    seedInput?: boolean
  }
  createSession(opts: CreateSessionOptions): MissionSession
}

/** Valideeri definitsioon enne registreerimist; viska Error vigase korral. */
export function validateScenarioDefinition(def: ScenarioDefinition): void {
  if (!def || typeof def !== 'object') throw new Error('scenario definition puudub')
  if (typeof def.id !== 'string' || def.id.trim() === '') {
    throw new Error('scenario id peab olema mittühi string')
  }
  if (!def.card?.name?.en || !def.card?.name?.et) {
    throw new Error(`scenario '${def.id}': card.name peab olema EN+ET`)
  }
  if (!def.card?.premise?.en || !def.card?.premise?.et) {
    throw new Error(`scenario '${def.id}': card.premise peab olema EN+ET`)
  }
  if (!def.briefing?.objective?.en || !def.briefing?.objective?.et) {
    throw new Error(`scenario '${def.id}': briefing.objective peab olema EN+ET`)
  }
  if (!Array.isArray(def.difficulties) || def.difficulties.length === 0) {
    throw new Error(`scenario '${def.id}': difficulties peab olema mittühi massiiv`)
  }
  if (typeof def.createSession !== 'function') {
    throw new Error(`scenario '${def.id}': createSession peab olema funktsioon`)
  }
}
