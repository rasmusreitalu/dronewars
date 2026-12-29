import { useSyncExternalStore } from 'react'
import {
  DIFFICULTY,
  Difficulty,
  GameState,
  ResearchBranch,
  SIM_TICK_MS,
  abortMission,
  addEvent,
  buildAD as buildADEngine,
  createInitialState,
  launchMission,
  placeFOB,
  relocateFOB as relocateFOBEngine,
  startResearch as startResearchEngine,
  tick,
  toggleRepairBoost as toggleRepairBoostEngine,
} from '../sim'

/** Auto-paus: kui kasutaja pole selle aja jooksul sisendit andnud, läheb mäng pausile. */
export const AUTO_PAUSE_MS = 60000

export interface GameSnapshot {
  state: GameState
  // 0..1 – kui kaugel on järgmine tick; renderdus interpoleerib sellega
  // droonide asukohta, et liikumine oleks 60 fps sujuv, mitte tick'i kaupa hüppav.
  alpha: number
  // DW06: monotonically kasvav versiooninumber – suureneb iga emit'i korral.
  // Kuna state'i viide ei muutu (muteeritakse kohapeal), peavad React effect'id
  // saama usaldusväärse signaali, et midagi muutus (nt pausil kaardi redraw).
  version: number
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
  private version = 0 // DW06: emit'i versiooniloendur
  private rafId: number | null = null
  private lastFrameTime = 0
  private lastInteraction = 0 // performance.now() – auto-pausi taimer

  constructor(seed: number, difficulty: Difficulty = 'veteran') {
    this.state = createInitialState(seed, difficulty)
    this.snapshot = { state: this.state, alpha: 0, version: 0 }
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
    this.snapshot = { state: this.state, alpha: this.alpha, version: ++this.version }
    this.listeners.forEach((fn) => fn())
  }

  // Kutsutakse igast animation frame'ist; akumuleerib aega ja teeb fixed-step tikke.
  // Kiirendus = dt * speed. Paus = tick'e EI tehta.
  // REVIEW-002 A3: EI emiteeri iga frame'i järel, kui midagi ei muutu
  // (paus, game over, pre-game). Kasutaja tegevused emiteerivad otse
  // store meetodite kaudu (abort, launch, togglePause jne).
  advance(dtMs: number): void {
    if (this.state.gameOver) {
      // Kampaania lõppenud — sim külmunud. Game over'i üleminek emiteeriti
      // juba tick'i poolt, mis selle põhjustas. Ära emiteeri iga frame'i järel.
      return
    }
    if (!this.state.started) {
      // Enne Start campaign'i: sim ei jookse, alpha ei muutu.
      // Kasutaja tegevused (valikud, FOB jne) emiteerivad otse.
      return
    }
    if (this.state.paused) {
      // Paus: tick'e ei tehta, alpha püsib 0. Kasutaja tegevused
      // (abort, launch, selection) emiteerivad otse oma meetodite kaudu,
      // seega pausil käsud värskendavad kaarti koheselt (DW06 säilib).
      return
    }
    // Aktiivne mäng: auto-paus kontroll + tick'id + interpolatsioon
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

  // Kiirendatud remont: max MAX_REPAIR_BOOSTS asukohta korraga (loogika engine'is)
  toggleRepairBoost(cityId: string): { ok: boolean; error?: string } {
    const res = toggleRepairBoostEngine(this.state, cityId)
    this.emit()
    return res
  }

  // AD patarei ehitamine linna (loogika engine'is)
  buildAD(cityId: string): { ok: boolean; error?: string } {
    const res = buildADEngine(this.state, cityId)
    this.emit()
    return res
  }

  // R&D: käivita uurimus (loogika engine'is)
  startResearch(branch: ResearchBranch): { ok: boolean; error?: string } {
    const res = startResearchEngine(this.state, branch)
    this.emit()
    return res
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
