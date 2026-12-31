// ---------------------------------------------------------------------------
// Audio manager – taustamuusika (Silent Front lood), heliefektid ja dialoog.
// Olulised omadused:
//  - EI käivitu kunagi page load'il – ainult kasutaja žesti peale (brauseri
//    autoplay policy + kasutaja soov: valik intro popup'is)
//  - Esimene lugu on alati Silent Front V5; edasi random, aga mitte kunagi
//    sama lugu kaks korda järjest
//  - Kolm volume bus'i: music / sfx / dialogue (eraldi sliders)
//  - Seaded püsivad localStorage's ('dw_audio_v1')
// ---------------------------------------------------------------------------

export type AudioBus = 'music' | 'sfx' | 'dialogue'

export interface AudioSettings {
  musicOn: boolean
  sfxOn: boolean
  musicVolume: number // 0..1
  sfxVolume: number
  dialogueVolume: number
}

export const AUDIO_STORAGE_KEY = 'dw_audio_v1'

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  musicOn: true, // vaikimisi SEES (kasutaja soov)
  sfxOn: true, // vaikimisi SEES
  musicVolume: 0.5,
  sfxVolume: 0.8,
  dialogueVolume: 0.9,
}

export interface Track {
  id: string
  name: string
  src: string
}

export const TRACKS: Track[] = [
  { id: 'v4', name: 'Silent Front V4', src: '/audio/silent-front-v4.mp3' },
  { id: 'v2', name: 'Silent Front V2', src: '/audio/silent-front-v2.mp3' },
  { id: 'v5', name: 'Silent Front V5', src: '/audio/silent-front-v5.mp3' },
]

export const FIRST_TRACK_ID = 'v5'

/**
 * Puhas playlist-loogika (ilma Audio API-ta – ühikutestitav):
 * null → esimene lugu (V5); muidu random TEISTE lugude seast
 * (sama lugu ei kordu kunagi kaks korda järjest).
 */
export function nextTrackId(currentId: string | null, rng: () => number): string {
  if (currentId === null) return FIRST_TRACK_ID
  const others = TRACKS.filter((t) => t.id !== currentId)
  if (others.length === 0) return currentId
  return others[Math.floor(rng() * others.length) % others.length].id
}

export function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY)
    if (raw) return { ...DEFAULT_AUDIO_SETTINGS, ...JSON.parse(raw) }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_AUDIO_SETTINGS }
}

export function saveSettings(s: AudioSettings): void {
  try {
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

type Listener = () => void

class AudioManager {
  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS
  private listeners = new Set<Listener>()
  private musicEl: HTMLAudioElement | null = null
  private sfxPool: HTMLAudioElement[] = []
  private dialogueEl: HTMLAudioElement | null = null
  private currentTrackId: string | null = null
  private started = false

  init(): void {
    this.settings = loadSettings()
  }

  getSettings(): AudioSettings {
    return this.settings
  }

  getCurrentTrackId(): string | null {
    return this.currentTrackId
  }

  getCurrentTrackName(): string {
    const t = TRACKS.find((x) => x.id === this.currentTrackId)
    return t ? t.name : '–'
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit(): void {
    for (const fn of this.listeners) fn()
  }

  updateSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch }
    saveSettings(this.settings)
    this.applyVolumes()
    if (patch.musicOn === false) this.pauseMusic()
    if (patch.musicOn === true && this.started) this.playCurrent()
    this.emit()
  }

  private applyVolumes(): void {
    if (this.musicEl) this.musicEl.volume = this.settings.musicOn ? this.settings.musicVolume : 0
    for (const el of this.sfxPool) el.volume = this.settings.sfxVolume
    if (this.dialogueEl) this.dialogueEl.volume = this.settings.dialogueVolume
  }

  private ensureMusicEl(): HTMLAudioElement {
    if (!this.musicEl) {
      this.musicEl = new Audio()
      this.musicEl.loop = false
      this.musicEl.addEventListener('ended', () => this.next())
      this.applyVolumes()
    }
    return this.musicEl
  }

  /** Kasutaja žesti peale käivitamine (intro popup'i nupp jne). */
  start(): void {
    this.started = true
    if (this.settings.musicOn) this.playCurrent()
  }

  private playCurrent(): void {
    if (!this.settings.musicOn) return
    const el = this.ensureMusicEl()
    const id = this.currentTrackId ?? nextTrackId(null, Math.random)
    this.playTrack(id)
    void el
  }

  playTrack(id: string): void {
    const track = TRACKS.find((t) => t.id === id)
    if (!track) return
    const el = this.ensureMusicEl()
    this.currentTrackId = id
    if (el.src !== location.origin + track.src && !el.src.endsWith(track.src)) {
      el.src = track.src
    }
    el.volume = this.settings.musicOn ? this.settings.musicVolume : 0
    if (this.settings.musicOn) {
      el.play().catch(() => {
        /* autoplay blokeering – kasutaja žest on juba olnud, ignoreeri */
      })
    }
    this.emit()
  }

  /** Järgmine lugu: random, aga mitte sama lugu kaks korda järjest. */
  next(): void {
    const id = nextTrackId(this.currentTrackId, Math.random)
    this.playTrack(id)
  }

  pauseMusic(): void {
    this.musicEl?.pause()
    this.emit()
  }

  isMusicPlaying(): boolean {
    return !!this.musicEl && !this.musicEl.paused && this.settings.musicOn
  }

  /** Heliefekt (tulevased ElevenLabs'i genereeritud failid). */
  playSfx(src: string): void {
    if (!this.settings.sfxOn) return
    const el = new Audio(src)
    el.volume = this.settings.sfxVolume
    this.sfxPool.push(el)
    el.play().catch(() => {})
    el.addEventListener('ended', () => {
      this.sfxPool = this.sfxPool.filter((x) => x !== el)
    })
  }

  /** Dialoogi rida (tulevased ElevenLabs'i hääled). */
  playDialogue(src: string): void {
    if (!this.settings.sfxOn) return
    if (!this.dialogueEl) this.dialogueEl = new Audio()
    this.dialogueEl.src = src
    this.dialogueEl.volume = this.settings.dialogueVolume
    this.dialogueEl.play().catch(() => {})
  }

  /** Dialoog ENNE ja sfx PÄRAST dialoogi lõppu (launch: „Confirmed" → whoosh).
   *  Turvataimer mängib sfx'i hiljemalt 5 s pärast, kui 'ended' ei tule. */
  playDialogueThenSfx(dialogueSrc: string, sfxSrc: string): void {
    if (!this.settings.sfxOn) return
    if (!this.dialogueEl) this.dialogueEl = new Audio()
    const el = this.dialogueEl
    let done = false
    const playSfxOnce = () => {
      if (done) return
      done = true
      this.playSfx(sfxSrc)
    }
    el.src = dialogueSrc
    el.volume = this.settings.dialogueVolume
    el.addEventListener('ended', playSfxOnce, { once: true })
    el.play()
      .then(() => setTimeout(playSfxOnce, 5000))
      .catch(() => playSfxOnce())
  }

  /** Sfx ENNE ja dialoog PÄRAST sfx'i lõppu (tabamus: plahvatus → „Direct hit"). */
  playSfxThenDialogue(sfxSrc: string, dialogueSrc: string): void {
    if (!this.settings.sfxOn) return
    const el = new Audio(sfxSrc)
    el.volume = this.settings.sfxVolume
    this.sfxPool.push(el)
    let done = false
    const playDialogueOnce = () => {
      if (done) return
      done = true
      this.sfxPool = this.sfxPool.filter((x) => x !== el)
      this.playDialogue(dialogueSrc)
    }
    el.addEventListener('ended', playDialogueOnce, { once: true })
    el.play()
      .then(() => setTimeout(playDialogueOnce, 4000))
      .catch(() => playDialogueOnce())
  }
}

export const audio = new AudioManager()
