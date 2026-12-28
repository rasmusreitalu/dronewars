import { useSyncExternalStore } from 'react'
import {
  AD_BUILD_TICKS,
  DIFFICULTY,
  Difficulty,
  GameState,
  MAX_REPAIR_BOOSTS,
  MAX_RESEARCH_LEVEL,
  ResearchBranch,
  SIM_TICK_MS,
  abortMission,
  addEvent,
  createInitialState,
  launchMission,
  placeFOB,
  relocateFOB as relocateFOBEngine,
  tick,
} from '../sim'

/** Auto-paus: kui kasutaja pole selle aja jooksul sisendit andnud, läheb mäng pausile. */
export const AUTO_PAUSE_MS = 60000

export interface GameSnapshot {
  state: GameState
  // 0..1 – kui kaugel on järgmine tick; renderdus interpoleerib sellega
  // droonide asukohta, et liikumine oleks 60 fps sujuv, mitte tick'i kaupa hüppav.
  alpha: number
}

// Hoiab mänguseisundit väljaspool React'i; React tellib snapshot'e.
// Sim mutateerib state'i kohapeal, aga iga emit'i järel luuakse uus snapshot-objekt,
// et useSyncExternalStore tuvastuks muudatuse.
export class GameStore {
  private state: GameState
  private snapshot: GameSnapshot
  private listeners = new Set<() => void>()
  private acc = 0
  private alpha = 0
  private rafId: number | null = null
  private lastFrameTime = 0
  private lastInteraction = 0 // performance.now() – auto-pausi taimer

  constructor(seed: number, difficulty: Difficulty = 'veteran') {
    this.state = createInitialState(seed, difficulty)
    this.snapshot = { state: this.state, alpha: 0 }
    this.lastInteraction = performance.now()
  }

  // Raskusastme vahetamine ENNE kampaania algust – uuendab ka esimese
  // rünnaku ajastust. Kampaania keskel muudatus rakendub järgmistele
  // rünnakutele (config'i loetakse iga kord värskelt).
  setDifficulty(d: Difficulty): void {
    if (this.state.started) return
    this.state.difficulty = d
    this.state.nextEnemyAttackTick = DIFFICULTY[d].firstAttackTick
    this.emit()
  }

  getSnapshot = (): GameSnapshot => this.snapshot

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private emit(): void {
    this.snapshot = { state: this.state, alpha: this.alpha }
    this.listeners.forEach((fn) => fn())
  }

  // Kutsutakse igast animation frame'ist; akumuleerib aega ja teeb fixed-step tikke.
  // Kiirendus = dt * speed. Paus = tick'e EI tehta – ka tootmine, luure ja
  // missioonid seisavad, sest need kõik käivad tick'i sees.
  advance(dtMs: number): void {
    if (this.state.gameOver) {
      // Kampaania on lõppenud – sim on külmunud, pangas aega ei kogune
      this.acc = 0
      this.alpha = 0
      this.emit()
      return
    }
    if (this.state.started && !this.state.paused) {
      // Auto-paus: kasutaja pole AUTO_PAUSE_MS jooksul ühtegi sisendit andnud
      if (performance.now() - this.lastInteraction > AUTO_PAUSE_MS) {
        this.state.paused = true
        this.acc = 0
        this.alpha = 0
        addEvent(this.state, 'AUTO-PAUSE: no user input for 60 s – simulation frozen')
        this.emit()
        return
      }
      this.acc += dtMs * this.state.speed
      let guard = 0
      while (!this.state.paused && this.acc >= SIM_TICK_MS && guard < 2000) {
        tick(this.state)
        this.acc -= SIM_TICK_MS
        guard++
      }
      this.alpha = this.acc / SIM_TICK_MS
    }
    this.emit()
  }

  setSpeed(speed: number): void {
    this.state.speed = speed
    this.emit()
  }

  // Iga kasutaja sisend (klahv, hiir, gamepad) lähtestab auto-pausi taimeri
  notifyInteraction(): void {
    this.lastInteraction = performance.now()
  }

  togglePause(): void {
    if (!this.state.started) return // enne Start campaign'i pausil pole mõtet
    this.state.paused = !this.state.paused
    this.lastInteraction = performance.now() // paus/resume on ise kasutaja tegevus
    // Puhas peatus: pooleli tick'i pangas aega ei tohi resuumil käivituda
    if (this.state.paused) {
      this.acc = 0
      this.alpha = 0
    }
    this.emit()
  }

  startCampaign(): void {
    this.state.started = true
    this.state.paused = false
    this.lastInteraction = performance.now()
    this.emit()
  }

  launch(targetId: string, droneTypeId: string, count: number): { ok: boolean; error?: string } {
    const res = launchMission(this.state, targetId, droneTypeId, count)
    this.emit()
    return res
  }

  abort(missionId: string): void {
    abortMission(this.state, missionId)
    this.emit()
  }

  // Kiirendatud remont: max MAX_REPAIR_BOOSTS asukohta korraga
  toggleRepairBoost(cityId: string): { ok: boolean; error?: string } {
    if (this.state.gameOver) return { ok: false, error: 'Campaign is over' }
    const city = this.state.cities.find((c) => c.id === cityId)
    if (!city) return { ok: false, error: 'City not found' }
    if (city.destroyed) return { ok: false, error: 'Destroyed cities cannot be repaired' }
    if (!city.repairBoost) {
      if (city.hp >= city.maxHp) return { ok: false, error: 'City is already at full health' }
      const active = this.state.cities.filter((c) => c.repairBoost).length
      if (active >= MAX_REPAIR_BOOSTS) {
        return { ok: false, error: `Repair crews busy (max ${MAX_REPAIR_BOOSTS} locations)` }
      }
    }
    city.repairBoost = !city.repairBoost
    this.emit()
    return { ok: true }
  }

  // AD patarei ehitamine linna (võtab aega, max tase)
  buildAD(cityId: string): { ok: boolean; error?: string } {
    if (this.state.gameOver) return { ok: false, error: 'Campaign is over' }
    const city = this.state.cities.find((c) => c.id === cityId)
    if (!city) return { ok: false, error: 'City not found' }
    if (city.destroyed) return { ok: false, error: 'Destroyed cities cannot build AD' }
    if (city.adLevel >= 3) return { ok: false, error: 'AD already at max level' }
    if (city.adBuilding > 0) return { ok: false, error: 'AD construction already in progress' }
    city.adBuilding = AD_BUILD_TICKS
    this.emit()
    return { ok: true }
  }

  // R&D: käivita uurimus (korraga üks, max tase)
  startResearch(branch: ResearchBranch): { ok: boolean; error?: string } {
    if (this.state.gameOver) return { ok: false, error: 'Campaign is over' }
    const r = this.state.research
    if (r.active) return { ok: false, error: 'Research already in progress' }
    if (r.levels[branch] >= MAX_RESEARCH_LEVEL[branch]) return { ok: false, error: 'Already at max level' }
    r.active = branch
    r.progress = 0
    this.emit()
    return { ok: true }
  }

  // FOB ehitamine okupeeritud alale (valideerimine engine'is)
  buildFOB(x: number, y: number): { ok: boolean; error?: string } {
    const res = placeFOB(this.state, x, y)
    this.emit()
    return res
  }

  // Olemasoleva FOB ümberpaigutamine (võtab sama aja kui ehitamine)
  relocateFOB(fobId: string, x: number, y: number): { ok: boolean; error?: string } {
    const res = relocateFOBEngine(this.state, fobId, x, y)
    this.emit()
    return res
  }

  // ÜHE loop'i garantii: startLoop peatab enne iga eelmise loop'i.
  // Kaitseb StrictMode'i topeltmount'i ja HMR-i käigus tekkivate
  // topelt-loop'ide eest (mis paneksid sim'i topeltkiirusel tiksuma).
  startLoop(): void {
    this.stopLoop()
    this.lastFrameTime = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(250, now - this.lastFrameTime) // väldi suuri hüppeid
      this.lastFrameTime = now
      this.advance(dt)
      this.rafId = requestAnimationFrame(loop)
    }
    this.rafId = requestAnimationFrame(loop)
  }

  stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }
}

export function useGameSnapshot(store: GameStore): GameSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}
