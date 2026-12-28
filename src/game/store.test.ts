import { describe, expect, it } from 'vitest'
import { GameStore } from './store'
import { frontX, planMission } from '../sim'

describe('GameStore campaign start', () => {
  it('time is frozen until Start campaign is pressed', () => {
    const store = new GameStore(123)
    store.advance(1000)
    const s = store.getSnapshot().state
    expect(s.started).toBe(false)
    expect(s.tick).toBe(0)
    store.startCampaign()
    expect(store.getSnapshot().state.started).toBe(true)
    store.advance(1000)
    expect(store.getSnapshot().state.tick).toBe(10)
  })

  it('pause toggle is ignored before the campaign starts', () => {
    const store = new GameStore(123)
    store.togglePause()
    expect(store.getSnapshot().state.paused).toBe(false)
    store.startCampaign()
    store.togglePause()
    expect(store.getSnapshot().state.paused).toBe(true)
  })
})

describe('GameStore pause', () => {
  it('advance ticks and progresses production when unpaused', () => {
    const store = new GameStore(123)
    store.startCampaign()
    // NB: state on muteeritav objekt – võta enne advance'i primitiivsed koopiad
    const tick0 = store.getSnapshot().state.tick
    const prod0 = store.getSnapshot().state.production['shrike']
    store.advance(1000) // 1 s at 1x → 10 ticks
    const s1 = store.getSnapshot().state
    expect(s1.tick).toBe(tick0 + 10)
    expect(s1.production['shrike']).toBeGreaterThan(prod0)
  })

  it('pause freezes tick, production, assets and missions completely', () => {
    const store = new GameStore(123)
    store.startCampaign()
    const state = store.getSnapshot().state
    // launch a mission so we can verify it freezes too
    const dt = state.droneTypes.find((d) => d.id === 'lance')!
    const target = [...state.targets].sort(
      (a, b) => planMission(state, a, dt).distance - planMission(state, b, dt).distance,
    )[0]
    const res = store.launch(target.id, 'lance', 1)
    expect(res.ok).toBe(true)
    store.advance(500)

    store.togglePause()
    expect(store.getSnapshot().state.paused).toBe(true)

    const frozen = store.getSnapshot().state
    const tick0 = frozen.tick
    const prod0 = { ...frozen.production }
    const assets0 = { ...frozen.assets }
    const dist0 = frozen.missions.map((m) => m.distanceFlown)
    const events0 = frozen.events.length

    // simulate ~10 seconds of animation frames while paused
    for (let i = 0; i < 600; i++) store.advance(16)

    const after = store.getSnapshot().state
    expect(after.tick).toBe(tick0)
    expect(after.production).toEqual(prod0)
    expect(after.assets).toEqual(assets0)
    expect(after.missions.map((m) => m.distanceFlown)).toEqual(dist0)
    expect(after.events.length).toBe(events0)
  })

  it('resume continues with no banked time from the pause', () => {
    const store = new GameStore(123)
    store.startCampaign()
    store.advance(500)
    store.togglePause() // pause – accumulator is cleared
    for (let i = 0; i < 100; i++) store.advance(16) // frames while paused
    store.togglePause() // resume
    const t0 = store.getSnapshot().state.tick
    store.advance(1000)
    const t1 = store.getSnapshot().state.tick
    expect(t1 - t0).toBe(10) // exactly 1 s worth of ticks, nothing banked
  })
})

describe('GameStore city actions', () => {
  it('repair boost is limited to 2 locations at a time', () => {
    const store = new GameStore(55)
    const s = store.getSnapshot().state
    const [c1, c2, c3] = s.cities
    c1.hp = 50
    c2.hp = 50
    c3.hp = 50
    expect(store.toggleRepairBoost(c1.id).ok).toBe(true)
    expect(store.toggleRepairBoost(c2.id).ok).toBe(true)
    const third = store.toggleRepairBoost(c3.id)
    expect(third.ok).toBe(false)
    expect(third.error).toContain('max 2')
    // vabastades ühe koha saab kolmanda sisse lülitada
    expect(store.toggleRepairBoost(c1.id).ok).toBe(true) // lülitab välja
    expect(store.toggleRepairBoost(c3.id).ok).toBe(true)
  })

  it('cannot boost repair of full-health or destroyed cities', () => {
    const store = new GameStore(55)
    const s = store.getSnapshot().state
    const full = s.cities[0] // hp = maxHp
    expect(store.toggleRepairBoost(full.id).ok).toBe(false)
    const destroyed = s.cities[1]
    destroyed.hp = 0
    destroyed.destroyed = true
    expect(store.toggleRepairBoost(destroyed.id).ok).toBe(false)
  })

  it('buildAD constructs over time and caps at max level', () => {
    const store = new GameStore(55)
    store.startCampaign()
    const s = store.getSnapshot().state
    const c = s.cities[0]
    expect(store.buildAD(c.id).ok).toBe(true)
    expect(store.buildAD(c.id).ok).toBe(false) // juba ehitamisel
    c.adBuilding = 5 // lühenda testi jaoks
    for (let i = 0; i < 5; i++) store.advance(100) // 1 tick igaüks
    expect(c.adLevel).toBe(2)
    c.adLevel = 3
    expect(store.buildAD(c.id).ok).toBe(false) // max tase
  })
})

describe('GameStore R&D and FOB', () => {
  it('startResearch: one at a time, max level enforced', () => {
    const store = new GameStore(88)
    expect(store.startResearch('speed').ok).toBe(true)
    expect(store.startResearch('payload').ok).toBe(false) // juba käimas
    const s = store.getSnapshot().state
    s.research.levels.speed = 3
    s.research.active = null
    expect(store.startResearch('speed').ok).toBe(false) // max tase
    expect(store.startResearch('payload').ok).toBe(true)
  })

  it('buildFOB requires started campaign and valid location', () => {
    const store = new GameStore(88)
    expect(store.buildFOB(1000, 500).ok).toBe(false) // kampaania pole alanud
    store.startCampaign()
    const s = store.getSnapshot().state
    // kehtiv asukoht: 200 km rindest ida pool, kaugel linnadest
    let spot: { x: number; y: number } | null = null
    for (let y = 200; y < 1800 && !spot; y += 50) {
      const fx = frontX(s.map.front, y, s.frontShift)
      const x = fx + 200
      if (s.cities.every((c) => Math.hypot(c.pos.x - x, c.pos.y - y) >= 200)) spot = { x, y }
    }
    expect(spot).not.toBeNull()
    const res = store.buildFOB(spot!.x, spot!.y)
    expect(res.ok).toBe(true)
    expect(s.fobs).toHaveLength(1)
  })
})

describe('GameStore repair crew & auto-pause', () => {
  it('repair crew slot frees up when the city is fully repaired', () => {
    const store = new GameStore(55)
    store.startCampaign()
    const s = store.getSnapshot().state
    const [c1, c2, c3] = s.cities
    c1.hp = 50
    c2.hp = 50
    c3.hp = 50
    expect(store.toggleRepairBoost(c1.id).ok).toBe(true)
    expect(store.toggleRepairBoost(c2.id).ok).toBe(true)
    expect(store.toggleRepairBoost(c3.id).ok).toBe(false) // max 2 hõivatud
    c1.hp = c1.maxHp - 0.01 // peaaegu valmis
    store.advance(100) // 1 tick → c1 saab terveks, crew vabaneb automaatselt
    expect(c1.repairBoost).toBe(false)
    expect(store.toggleRepairBoost(c3.id).ok).toBe(true) // koht on vaba
  })

  it('auto-pauses after 60 s without user interaction', () => {
    const store = new GameStore(123)
    store.startCampaign()
    ;(store as any).lastInteraction = performance.now() - 61000
    store.advance(100)
    expect(store.getSnapshot().state.paused).toBe(true)
    expect(
      store.getSnapshot().state.events.some((e) => e.message.includes('AUTO-PAUSE')),
    ).toBe(true)
  })

  it('user interaction resets the auto-pause timer and resume works', () => {
    const store = new GameStore(123)
    store.startCampaign()
    ;(store as any).lastInteraction = performance.now() - 61000
    store.notifyInteraction()
    store.advance(100)
    expect(store.getSnapshot().state.paused).toBe(false) // taimer lähtestatud

    // lase taimeril uuesti aeguda → auto-paus
    ;(store as any).lastInteraction = performance.now() - 61000
    store.advance(100)
    expect(store.getSnapshot().state.paused).toBe(true)

    // kasutaja resuumib → mäng jookseb edasi
    store.notifyInteraction()
    store.togglePause()
    store.advance(100)
    expect(store.getSnapshot().state.paused).toBe(false)
  })

  it("relocateFOB töötab läbi store (kehtiv asukoht, ehitusaeg)", () => {
    const store = new GameStore(88)
    store.startCampaign()
    const s = store.getSnapshot().state
    let spot: { x: number; y: number } | null = null
    for (let y = 200; y < 1800 && !spot; y += 50) {
      const fx = frontX(s.map.front, y, s.frontShift)
      const x = fx + 200
      if (s.cities.every((c) => Math.hypot(c.pos.x - x, c.pos.y - y) >= 200)) spot = { x, y }
    }
    expect(store.buildFOB(spot!.x, spot!.y).ok).toBe(true)
    const fob = s.fobs[0]
    fob.constructionTicks = 0 // operatiivne

    expect(store.relocateFOB(fob.id, 100, 100).ok).toBe(false) // lääne pool rindejoont
    expect(store.relocateFOB(fob.id, spot!.x, spot!.y).ok).toBe(true) // enda vahemaa ei loe
    expect(fob.constructionTicks).toBeGreaterThan(0) // läheb uuesti "ehitusse"
  })
})

describe('GameStore game over', () => {
  it('pärast defeat’i advance ei tiksu ja tegevused on blokeeritud', () => {
    const store = new GameStore(77)
    store.startCampaign()
    const s = store.getSnapshot().state
    for (const c of s.cities) {
      c.hp = 0
      c.destroyed = true
    }
    store.advance(100) // 1 tick → defeat tuvastatakse
    expect(s.gameOver).toBe('defeat')

    const t0 = s.tick
    store.advance(1000)
    expect(s.tick).toBe(t0) // sim külmunud
    expect(store.launch(s.targets[0].id, 'lance', 1).ok).toBe(false)
    expect(store.startResearch('speed').ok).toBe(false)
    expect(store.buildAD(s.cities[0].id).ok).toBe(false)
  })
})
