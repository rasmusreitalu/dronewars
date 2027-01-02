import { GameStore } from '../game/store'
import { CampaignScreen } from '../screens/CampaignScreen'
import { gameTimeString } from '../sim'
import type { Difficulty } from '../sim'
import { signedKm, translate } from '../i18n'
import type { Lang } from '../i18n'
import type {
  CreateSessionOptions,
  FinishGatedSession,
  LocalizedText,
  MissionHud,
  MissionResult,
  MissionSession,
  ScenarioDefinition,
} from './types'

// ---------------------------------------------------------------------------
// BORDER WAR (ID: border-war) – olemasolev kampaania scenario adapteri taga.
// DW-MISSION-001: mängureeglid, liikumine, ressursid ja balance EI muutu –
// adapter ainult pakendab olemasoleva GameStore'i MissionSession'i kujule.
// Kuvanimed: EN "Border War" / ET "Piirisõda" (omaniku valik).
// ---------------------------------------------------------------------------

const tx = (key: string): LocalizedText => ({
  en: translate('en', key),
  et: translate('et', key),
})

const rule = (n: number): LocalizedText => ({
  en: `${translate('en', `briefing.step${n}.title`)} ${translate('en', `briefing.step${n}.text`)}`,
  et: `${translate('et', `briefing.step${n}.title`)} ${translate('et', `briefing.step${n}.text`)}`,
})

function BorderWarScreen({ session }: { session: MissionSession }) {
  const s = session as BorderWarSession
  return <CampaignScreen store={s.store} session={session} />
}

class BorderWarSession implements FinishGatedSession {
  readonly scenarioId = 'border-war'
  readonly startedAtMs: number = Date.now()
  readonly store: GameStore
  readonly Screen = BorderWarScreen
  private gateOpen = false
  private listeners = new Set<() => void>()
  private unsubStore: () => void

  constructor(
    readonly difficulty: Difficulty,
    readonly seed: number,
  ) {
    this.store = new GameStore(seed, difficulty)
    this.unsubStore = this.store.subscribe(() => this.emit())
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn())
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** In-mission UI avab gate'i, kui tulemus on kuvamiseks valmis
   *  (city loss modal(id) kinnitatud). Idempotentne. */
  openFinishGate(): void {
    if (this.gateOpen) return
    this.gateOpen = true
    this.emit()
  }

  getHud(lang: Lang): MissionHud {
    const s = this.store.getSnapshot().state
    const destroyed = s.targets.filter((t) => t.destroyed).length
    const held = s.cities.filter((c) => !c.destroyed).length
    return {
      objective: translate(lang, 'briefing.winLose'),
      metrics: [
        {
          label: translate(lang, 'over.stat.targetsDestroyed'),
          value: `${destroyed}/${s.targets.length}`,
        },
        { label: translate(lang, 'over.stat.citiesHeld'), value: `${held}/${s.cities.length}` },
        { label: translate(lang, 'over.stat.gameTime'), value: gameTimeString(s) },
      ],
    }
  }

  getResult(lang: Lang): MissionResult | null {
    const s = this.store.getSnapshot().state
    if (!s.gameOver || !this.gateOpen) return null
    const victory = s.gameOver === 'victory'
    const destroyed = s.targets.filter((t) => t.destroyed).length
    const held = s.cities.filter((c) => !c.destroyed).length
    const launched = s.missions.filter((m) => m.side === 'player').length
    const enemy = s.missions.filter((m) => m.side === 'enemy').length
    return {
      outcome: victory ? 'victory' : 'defeat',
      reason: translate(lang, victory ? 'over.victory' : 'over.defeat'),
      stats: [
        { label: translate(lang, 'over.stat.gameTime'), value: gameTimeString(s) },
        {
          label: translate(lang, 'over.stat.targetsDestroyed'),
          value: `${destroyed}/${s.targets.length}`,
        },
        { label: translate(lang, 'over.stat.citiesHeld'), value: `${held}/${s.cities.length}` },
        { label: translate(lang, 'over.stat.frontAdvance'), value: `${signedKm(s.frontShift)} km` },
        { label: translate(lang, 'over.stat.missionsLaunched'), value: `${launched}` },
        { label: translate(lang, 'over.stat.enemyAttacks'), value: `${enemy}` },
      ],
      summary: translate(lang, victory ? 'over.victoryText' : 'over.defeatText'),
    }
  }

  pause(): void {
    const s = this.store.getSnapshot().state
    if (s.started && !s.paused && !s.gameOver) this.store.togglePause()
  }

  resume(): void {
    const s = this.store.getSnapshot().state
    if (s.started && s.paused && !s.gameOver) this.store.togglePause()
  }

  isPaused(): boolean {
    return this.store.getSnapshot().state.paused
  }

  dispose(): void {
    this.unsubStore()
    this.store.stopLoop()
    this.listeners.clear()
  }
}

export const borderWarScenario: ScenarioDefinition = {
  id: 'border-war',
  card: {
    name: { en: 'Border War', et: 'Piirisõda' },
    premise: tx('briefing.intro'),
    duration: { en: '60–120 min', et: '60–120 min' },
    art: 'border-war',
  },
  briefing: {
    objective: tx('briefing.winLose'),
    rules: [rule(1), rule(2), rule(3)],
    defeatCondition: tx('over.defeatText'),
  },
  difficulties: ['recruit', 'veteran', 'commander'],
  capabilities: { seedInput: true },
  createSession(opts: CreateSessionOptions): MissionSession {
    return new BorderWarSession(opts.difficulty, opts.seed)
  },
}
