import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AUDIO_SETTINGS,
  FIRST_TRACK_ID,
  TRACKS,
  loadSettings,
  nextTrackId,
  saveSettings,
} from './audio'

// Audio playlist-loogika testid (puhas funktsioon – ilma Audio API-ta).
// Node keskkonnas localStorage puudub – loadSettings peab tagastama default'id
// ja saveSettings ei tohi visata.

describe('audio playlist', () => {
  it('first track is always Silent Front V5', () => {
    expect(nextTrackId(null, () => 0.99)).toBe(FIRST_TRACK_ID)
    expect(FIRST_TRACK_ID).toBe('v5')
  })

  it('never repeats the same track twice in a row', () => {
    // Kõikvõimalikud rng väärtused iga praeguse loo pealt
    for (const t of TRACKS) {
      for (let i = 0; i < 100; i++) {
        const next = nextTrackId(t.id, () => i / 100)
        expect(next).not.toBe(t.id)
        expect(TRACKS.some((x) => x.id === next)).toBe(true)
      }
    }
  })

  it('random pick covers all other tracks', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      seen.add(nextTrackId('v5', () => (i * 0.37) % 1))
    }
    expect(seen.has('v2')).toBe(true)
    expect(seen.has('v4')).toBe(true)
    expect(seen.has('v5')).toBe(false)
  })

  it('all track src point to /audio/ mp3 files', () => {
    for (const t of TRACKS) {
      expect(t.src).toMatch(/^\/audio\/.+\.mp3$/)
    }
  })
})

describe('audio settings', () => {
  it('defaults: music and sfx ON (kasutaja soov)', () => {
    expect(DEFAULT_AUDIO_SETTINGS.musicOn).toBe(true)
    expect(DEFAULT_AUDIO_SETTINGS.sfxOn).toBe(true)
  })

  it('loadSettings returns defaults when localStorage is unavailable (node)', () => {
    const s = loadSettings()
    expect(s).toEqual(DEFAULT_AUDIO_SETTINGS)
  })

  it('saveSettings does not throw without localStorage', () => {
    expect(() => saveSettings(DEFAULT_AUDIO_SETTINGS)).not.toThrow()
  })

  it('three volume buses exist with sane defaults', () => {
    expect(DEFAULT_AUDIO_SETTINGS.musicVolume).toBeGreaterThan(0)
    expect(DEFAULT_AUDIO_SETTINGS.musicVolume).toBeLessThanOrEqual(1)
    expect(DEFAULT_AUDIO_SETTINGS.sfxVolume).toBeGreaterThan(0)
    expect(DEFAULT_AUDIO_SETTINGS.dialogueVolume).toBeGreaterThan(0)
  })
})
