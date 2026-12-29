import { describe, expect, it } from 'vitest'
import { soundsForEvent } from './eventSounds'

// Sündmus → heli kaardistuse testid (reaalsed engine'i teateformaadid).

describe('soundsForEvent', () => {
  const LAUNCH_VARIANTS = [
    '/audio/dlg-en-confirmed.mp3',
    '/audio/dlg-en-orders-received.mp3',
    '/audio/dlg-en-yes-commander.mp3',
    '/audio/dlg-en-understood.mp3',
    '/audio/dlg-en-attack-launched.mp3',
  ]
  const HIT_VARIANTS = [
    '/audio/dlg-en-impact-confirmed.mp3',
    '/audio/dlg-en-direct-hit.mp3',
    '/audio/dlg-en-target-hit.mp3',
  ]

  it("player launch → whoosh + random launch variant, DIALOOG ENNE whooshi", () => {
    const msg = 'LAUNCH: 3x Hammer → Airfield 17 (688 km, ETA 4590 ticks)'
    // deterministlik rng: 0 → esimene variant, 0.99 → viimane
    const first = soundsForEvent(msg, () => 0)
    expect(first?.sfx).toBe('/audio/sfx-launch.mp3')
    expect(first?.dialogue).toBe(LAUNCH_VARIANTS[0])
    expect(first?.order).toBe('dialogue-first') // kasutaja reegel: dialoog→whoosh
    const last = soundsForEvent(msg, () => 0.999)
    expect(last?.dialogue).toBe(LAUNCH_VARIANTS[LAUNCH_VARIANTS.length - 1])
    // kõik rng väärtused annavad ühe variantidest
    for (let i = 0; i < 50; i++) {
      const s = soundsForEvent(msg, () => i / 50)
      expect(LAUNCH_VARIANTS).toContain(s?.dialogue)
      expect(s?.sfx).toBe('/audio/sfx-launch.mp3')
      expect(s?.order).toBe('dialogue-first')
    }
  })

  it('target destroyed → explosion + random hit variant, SFX ENNE dialoogi', () => {
    const msg = 'TARGET DESTROYED: Radar K-7 (mission m-12)'
    const first = soundsForEvent(msg, () => 0)
    expect(first?.sfx).toBe('/audio/sfx-explosion.mp3')
    expect(first?.dialogue).toBe(HIT_VARIANTS[0])
    expect(first?.order).toBe('sfx-first')
    const last = soundsForEvent(msg, () => 0.999)
    expect(last?.dialogue).toBe(HIT_VARIANTS[HIT_VARIANTS.length - 1])
    for (let i = 0; i < 50; i++) {
      expect(HIT_VARIANTS).toContain(soundsForEvent(msg, () => i / 50)?.dialogue)
    }
  })

  it('R&D complete → random of upgrade/rnd complete', () => {
    const RND = ['/audio/dlg-en-upgrade-complete.mp3', '/audio/dlg-en-rnd-complete.mp3']
    for (const msg of ['R&D complete: payload level 2', 'R&D complete: extra FOB slot unlocked (max 4 FOBs)']) {
      const first = soundsForEvent(msg, () => 0)
      expect(first?.dialogue).toBe(RND[0])
      expect(soundsForEvent(msg, () => 0.999)?.dialogue).toBe(RND[1])
      for (let i = 0; i < 20; i++) {
        expect(RND).toContain(soundsForEvent(msg, () => i / 20)?.dialogue)
      }
    }
  })

  it('enemy attack wave → alarm + city-under-attack, SFX ENNE', () => {
    for (const msg of [
      'ENEMY ATTACK WAVE: 3 missions inbound to Port Veln',
      'ENEMY RETALIATION WAVE: 2 missions inbound to Ostrav',
      'ENEMY ATTACK: 1x Geran inbound to Kamenka',
      'ENEMY STRIKE INBOUND: m-9 reached Port Veln',
    ]) {
      const s = soundsForEvent(msg)
      expect(s?.sfx).toBe('/audio/sfx-alarm.mp3')
      expect(s?.dialogue).toBe('/audio/dlg-en-city-under-attack.mp3')
      expect(s?.order).toBe('sfx-first')
    }
  })

  it('enemy strike on city → explosion only', () => {
    const s = soundsForEvent('ENEMY STRIKE on Port Veln: 40 damage, 1 intercepted (city hp 60/100)')
    expect(s?.sfx).toBe('/audio/sfx-explosion.mp3')
    expect(s?.dialogue).toBeUndefined()
  })

  it('city lost → explosion + city-lost line, SFX ENNE', () => {
    const s = soundsForEvent('Front line pushed back west (-60 km) – Port Veln lost')
    expect(s?.sfx).toBe('/audio/sfx-explosion.mp3')
    expect(s?.dialogue).toBe('/audio/dlg-en-city-lost.mp3')
    expect(s?.order).toBe('sfx-first')
  })

  it('player FOB operational → line only', () => {
    const s = soundsForEvent('FOB Alpha operational – drones can launch from here')
    expect(s?.dialogue).toBe('/audio/dlg-en-fob-operational.mp3')
    expect(s?.sfx).toBeUndefined()
  })

  it('enemy FOB detected → alarm + line, SFX ENNE', () => {
    const s = soundsForEvent(
      'ENEMY FOB detected: Enemy FOB Able under construction near the front (~180s) – strike it before it becomes operational!',
    )
    expect(s?.sfx).toBe('/audio/sfx-alarm.mp3')
    expect(s?.dialogue).toBe('/audio/dlg-en-enemy-fob-detected.mp3')
    expect(s?.order).toBe('sfx-first')
  })

  it('victory and defeat lines', () => {
    expect(soundsForEvent('VICTORY: every enemy target destroyed – the adversary has been driven out')?.dialogue).toBe(
      '/audio/dlg-en-victory.mp3',
    )
    expect(soundsForEvent('CAMPAIGN FAILED: all cities lost – drone command has fallen')?.dialogue).toBe(
      '/audio/dlg-en-defeat.mp3',
    )
  })

  it('player FOB destroyed → explosion only', () => {
    const s = soundsForEvent('FOB DESTROYED: FOB Alpha (enemy mission m-31)')
    expect(s?.sfx).toBe('/audio/sfx-explosion.mp3')
    expect(s?.dialogue).toBeUndefined()
  })

  it('unrelated events → no sound', () => {
    for (const msg of [
      'SATELLITE PASS: intel refreshed',
      'Mission m-4: drone lost to AA (2/3 left)',
      'Port Veln: AD battery online (level 2)',
      'ABORTED: mission m-7 recalled',
      'ENEMY ESCALATION (tier 2): enemy assets are faster and hit harder',
      'Scenario ready',
    ]) {
      expect(soundsForEvent(msg)).toBeNull()
    }
  })

  it('enemy FOB operational is NOT the player FOB line', () => {
    // "X operational – enemy attacks now launch from there" ≠ player FOB ready
    expect(soundsForEvent('Enemy FOB Able operational – enemy attacks now launch from there')).toBeNull()
  })
})
