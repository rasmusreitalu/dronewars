import { describe, expect, it } from 'vitest'
import { createRng, nextRandom } from './rng'
import { generateWorld } from './mapgen'
import {
  ENEMY_ATTACK_INTERVAL_MAX,
  ENEMY_ATTACK_INTERVAL_MIN,
  FIRST_ENEMY_ATTACK_TICK,
  FOB_BUILD_TICKS,
  RETALIATION_DELAY_TICKS,
  TUNING,
  abortMission,
  createInitialState,
  estimateRisk,
  launchMission,
  maxFobs,
  planMission,
  placeFOB,
  relocateFOB,
  routeDistance,
  tick,
} from './engine'
import { GameState, WORLD_H, borderX, frontX } from './types'

// Nearest target for a given asset type (guaranteed within range)
function nearestTarget(s: GameState, droneTypeId = 'shrike') {
  const dt = s.droneTypes.find((d) => d.id === droneTypeId)!
  return [...s.targets].sort(
    (a, b) => planMission(s, a, dt).distance - planMission(s, b, dt).distance,
  )[0]
}

describe('rng', () => {
  it('is deterministic: same seed gives the same sequence', () => {
    const a = createRng(42)
    const b = createRng(42)
    for (let i = 0; i < 100; i++) expect(nextRandom(a)).toBe(nextRandom(b))
  })

  it('different seeds give different sequences', () => {
    const a = createRng(1)
    const b = createRng(2)
    expect(nextRandom(a)).not.toBe(nextRandom(b))
  })
})

describe('map generation', () => {
  it('same seed → identical world', () => {
    expect(JSON.stringify(generateWorld(123))).toBe(JSON.stringify(generateWorld(123)))
  })

  it('different seed → different world', () => {
    expect(JSON.stringify(generateWorld(123))).not.toBe(JSON.stringify(generateWorld(456)))
  })

  it('targets are on the enemy side (east of the front line)', () => {
    const { map, targets } = generateWorld(7)
    for (const t of targets) {
      expect(t.pos.x).toBeGreaterThan(frontX(map.front, t.pos.y))
    }
  })

  it('player cities are on the defender side', () => {
    const { map, cities } = generateWorld(7)
    for (const c of cities) {
      expect(c.pos.x).toBeLessThan(frontX(map.front, c.pos.y))
    }
  })

  it('international border is always east of the front line', () => {
    const { map } = generateWorld(7)
    for (let y = 0; y <= WORLD_H; y += 100) {
      expect(borderX(map, y)).toBeGreaterThan(frontX(map.front, y))
    }
  })

  it('strategic scale: 40 targets, 12 cities, deep enemy rear (>2000 km)', () => {
    const s = createInitialState(7)
    expect(s.targets).toHaveLength(40)
    expect(s.cities).toHaveLength(12)
    const dt = s.droneTypes[0]
    const maxDist = Math.max(...s.targets.map((t) => planMission(s, t, dt).distance))
    expect(maxDist).toBeGreaterThan(2000)
  })

  it('deep targets exist and the longest-range asset can reach some of them', () => {
    const s = createInitialState(7)
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const deep = s.targets.filter((t) => planMission(s, t, lance).distance > 2000)
    expect(deep.length).toBeGreaterThan(0)
    expect(deep.some((t) => planMission(s, t, lance).distance <= lance.range)).toBe(true)
  })

  it('has SAM sites for path-clearing gameplay', () => {
    const s = createInitialState(7)
    const sams = s.targets.filter((t) => t.kind === 'sam')
    expect(sams.length).toBeGreaterThan(0)
    // SAM zones are strong
    expect(sams.some((t) => t.zone.strength >= 0.5)).toBe(true)
  })

  it('always at least one target within the shortest-range asset (many seeds)', () => {
    for (const seed of [1, 7, 11, 21, 42, 99, 123, 777]) {
      const s = createInitialState(seed)
      const dt = s.droneTypes[0] // Shrike
      const minDist = Math.min(...s.targets.map((t) => planMission(s, t, dt).distance))
      expect(minDist).toBeLessThanOrEqual(dt.range)
    }
  })
})

describe('mission lifecycle', () => {
  it('launching deducts stock and creates a mission', () => {
    const s = createInitialState(99)
    const target = nearestTarget(s, 'shrike')
    const before = s.assets['shrike']
    const res = launchMission(s, target.id, 'shrike', 2)
    expect(res.ok).toBe(true)
    expect(s.assets['shrike']).toBe(before - 2)
    expect(s.missions).toHaveLength(1)
    expect(s.missions[0].status).toBe('enroute')
    expect(s.missions[0].side).toBe('player')
  })

  it('refuses to launch when stock is insufficient', () => {
    const s = createInitialState(99)
    const res = launchMission(s, s.targets[0].id, 'hammer', 99)
    expect(res.ok).toBe(false)
    expect(res.error).toBeTruthy()
  })

  it('refuses to launch at a destroyed target', () => {
    const s = createInitialState(99)
    s.targets[0].destroyed = true
    const res = launchMission(s, s.targets[0].id, 'lance', 1)
    expect(res.ok).toBe(false)
  })

  it('refuses to launch out of range', () => {
    const s = createInitialState(99)
    s.droneTypes[0].range = 10 // km – absurdly short
    const target = nearestTarget(s, 'shrike')
    const res = launchMission(s, target.id, 'shrike', 1)
    expect(res.ok).toBe(false)
    expect(res.error).toContain('range')
  })

  it('mission runs to completion: target takes damage OR all assets are lost', () => {
    const s = createInitialState(5)
    const dt = s.droneTypes.find((d) => d.id === 'lance')!
    const inRange = s.targets.filter((t) => planMission(s, t, dt).distance <= dt.range)
    const target = [...inRange].sort((a, b) => a.airDefense - b.airDefense)[0]
    const res = launchMission(s, target.id, 'lance', 3)
    expect(res.ok).toBe(true)
    const hpBefore = target.hp
    let guard = 0
    while (s.missions[0].status === 'enroute' || s.missions[0].status === 'attacking') {
      tick(s)
      if (++guard > 20000) throw new Error('mission never finishes')
    }
    const m = s.missions[0]
    expect(['completed', 'failed']).toContain(m.status)
    expect(m.resolvedTick).not.toBeNull()
    expect(m.dronesAtTarget).toBeGreaterThanOrEqual(0)
    expect(m.damageDealt).toBeGreaterThanOrEqual(0)
    expect(target.hp < hpBefore || m.dronesAlive === 0).toBe(true)
    expect(s.events.length).toBeGreaterThan(1)
  })

  it('aborting works (player missions only)', () => {
    const s = createInitialState(11)
    const target = nearestTarget(s, 'shrike')
    const res = launchMission(s, target.id, 'shrike', 1)
    expect(res.ok).toBe(true)
    abortMission(s, s.missions[0].id)
    expect(s.missions[0].status).toBe('aborted')
  })

  it('same seed + same actions → identical result (determinism)', () => {
    const run = () => {
      const s = createInitialState(777)
      const target = nearestTarget(s, 'lance')
      launchMission(s, target.id, 'lance', 2)
      for (let i = 0; i < 500; i++) tick(s)
      return JSON.stringify(s)
    }
    expect(run()).toBe(run())
  })

  it('parallel missions run independently', () => {
    const s = createInitialState(21)
    const r1 = launchMission(s, nearestTarget(s, 'shrike').id, 'shrike', 1)
    const r2 = launchMission(s, nearestTarget(s, 'lance').id, 'lance', 1)
    expect(r1.ok).toBe(true)
    expect(r2.ok).toBe(true)
    expect(s.missions).toHaveLength(2)
    for (let i = 0; i < 50; i++) tick(s)
    expect(s.missions).toHaveLength(2)
    expect(s.missions.some((m) => m.distanceFlown > 0)).toBe(true)
  })

  it('slow assets take visibly longer than fast ones (real-time visibility)', () => {
    const s = createInitialState(43)
    const target = nearestTarget(s, 'hammer')
    const slow = planMission(s, target, s.droneTypes[1]) // Hammer
    const fast = planMission(s, target, s.droneTypes[2]) // Lance
    expect(slow.etaTicks).toBeGreaterThan(fast.etaTicks * 2)
    expect(slow.etaTicks * 0.1).toBeGreaterThan(10)
  })

  it('destroying AD targets on the route lowers the risk estimate (path clearing)', () => {
    const s = createInitialState(43)
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    // pick a deep target whose route crosses several zones
    const target = [...s.targets].sort(
      (a, b) => planMission(s, b, lance).distance - planMission(s, a, lance).distance,
    )[0]
    const before = estimateRisk(s, target, lance)
    // "bomb the path clear": destroy every non-destroyed target
    for (const t of s.targets) t.destroyed = true
    const after = estimateRisk(s, target, lance)
    expect(after).toBeLessThan(before)
    expect(after).toBe(0)
  })
})

describe('risk estimate (fog of war)', () => {
  it('is within 0..1', () => {
    const s = createInitialState(31)
    const r = estimateRisk(s, s.targets[0], s.droneTypes[0])
    expect(r).toBeGreaterThanOrEqual(0)
    expect(r).toBeLessThanOrEqual(1)
  })

  it('grows when intel is more accurate (knownAirDefense up)', () => {
    const s = createInitialState(31)
    const target = s.targets[0]
    const dt = s.droneTypes[0]
    const before = estimateRisk(s, target, dt)
    for (const t of s.targets) {
      t.intel.knownAirDefense = 1
      t.intel.confidence = 1
    }
    const after = estimateRisk(s, target, dt)
    expect(after).toBeGreaterThanOrEqual(before)
  })
})

describe('planMission (planning view)', () => {
  it('returns distance, flight time and risk', () => {
    const s = createInitialState(43)
    const plan = planMission(s, s.targets[0], s.droneTypes[0])
    expect(plan.distance).toBeGreaterThan(0)
    expect(plan.etaTicks).toBeGreaterThan(0)
    expect(plan.risk).toBeGreaterThanOrEqual(0)
    expect(plan.risk).toBeLessThanOrEqual(1)
  })

  it('faster asset gives shorter flight time over the same route', () => {
    const s = createInitialState(43)
    const slow = planMission(s, s.targets[0], s.droneTypes[1])
    const fast = planMission(s, s.targets[0], s.droneTypes[2])
    expect(fast.etaTicks).toBeLessThan(slow.etaTicks)
    expect(fast.distance).toBe(slow.distance)
  })
})

describe('enemy attacks', () => {
  it('first enemy attack comes after the initial delay, not immediately', () => {
    const s = createInitialState(77)
    for (let i = 0; i < FIRST_ENEMY_ATTACK_TICK - 1; i++) tick(s)
    expect(s.missions.filter((m) => m.side === 'enemy')).toHaveLength(0)
    tick(s) // tick FIRST_ENEMY_ATTACK_TICK → esimene rünnak käivitub
    expect(s.missions.some((m) => m.side === 'enemy')).toBe(true)
    expect(s.events.some((e) => e.message.includes('ENEMY ATTACK'))).toBe(true)
  })

  it('vaenlase rünnakud on 2x sagedasemad (esimene 900, interval 600–1200)', () => {
    expect(FIRST_ENEMY_ATTACK_TICK).toBe(900)
    expect(ENEMY_ATTACK_INTERVAL_MIN).toBe(600)
    expect(ENEMY_ATTACK_INTERVAL_MAX).toBe(1200)
  })

  it('enemy strike damages a player city', () => {
    const s = createInitialState(77)
    let guard = 0
    while (!s.missions.some((m) => m.side === 'enemy') && guard < 5000) {
      tick(s)
      guard++
    }
    const enemyMission = s.missions.find((m) => m.side === 'enemy')!
    const city = s.cities.find((c) => c.id === enemyMission.targetId)!
    const hp0 = city.hp
    guard = 0
    while (
      (enemyMission.status === 'enroute' || enemyMission.status === 'attacking') &&
      guard < 20000
    ) {
      tick(s)
      guard++
    }
    expect(['completed', 'failed']).toContain(enemyMission.status)
    expect(city.hp < hp0 || enemyMission.dronesAlive === 0).toBe(true)
    expect(s.events.some((e) => e.message.includes('ENEMY STRIKE'))).toBe(true)
  })

  it('airfieldide hävitamine ei lõpeta sõda – vaenlane ehitab FOB-e ja ründab neilt', () => {
    const s = createInitialState(77)
    s.started = true
    for (const t of s.targets) {
      if (t.kind === 'airfield') t.destroyed = true
    }
    s.nextEnemyFobTick = 0 // FOB-ehitus lubatud kohe
    for (let i = 0; i < 2600; i++) tick(s) // FOB valmib ~tick 2400 (ehitusaeg 1800)
    const fob = s.targets.find((t) => t.kind === 'fob')
    expect(fob).toBeTruthy()
    expect(fob!.buildTicks).toBe(0) // operatiivne
    const fx = frontX(s.map.front, fob!.pos.y, s.frontShift)
    expect(fob!.pos.x).toBeGreaterThan(fx) // rindest ida pool
    expect(fob!.pos.x - fx).toBeLessThanOrEqual(450) // rinde lähedal (tark paigutus)
    expect(s.events.some((e) => e.message.includes('ENEMY FOB'))).toBe(true)
    expect(s.missions.some((m) => m.side === 'enemy')).toBe(true) // rünnakud jätkuvad FOB-ist
  })

  it('mängija saab vaenlase FOB-i hävitada (rinne liigub edasi)', () => {
    const s = createInitialState(77)
    s.started = true
    for (const t of s.targets) {
      if (t.kind === 'airfield') t.destroyed = true
    }
    s.nextEnemyFobTick = 0
    for (let i = 0; i < 700; i++) tick(s) // FOB ehitatud (tick 600), veel ehitamisel
    const fob = s.targets.find((t) => t.kind === 'fob')!
    expect(fob).toBeTruthy()
    expect(fob.buildTicks).toBeGreaterThan(0)
    // lava mängija rünnak FOB-i pihta
    fob.hp = 1
    fob.airDefense = 0
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const res = launchMission(s, fob.id, 'lance', 3)
    expect(res.ok).toBe(true)
    const m = s.missions[s.missions.length - 1]
    const shift0 = s.frontShift
    m.distanceFlown = m.routeLength
    m.status = 'attacking'
    m.attackTicksLeft = 1
    m.dronesAlive = 3
    tick(s)
    expect(fob.destroyed).toBe(true)
    expect(s.frontShift).toBeGreaterThan(shift0) // FRONT_GAIN.fob = +30 km
  })

  it('enemy missions cannot be aborted by the player', () => {
    const s = createInitialState(77)
    let guard = 0
    while (!s.missions.some((m) => m.side === 'enemy') && guard < 5000) {
      tick(s)
      guard++
    }
    const enemyMission = s.missions.find((m) => m.side === 'enemy')!
    abortMission(s, enemyMission.id)
    expect(enemyMission.status).toBe('enroute')
  })
})

describe('front line movement', () => {
  // Lava missioon, mis kohe resolveerub ja hävitab antud tüüpi sihtmärgi
  function forceStrike(s: GameState, kind: string) {
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const target = s.targets
      .filter((t) => t.kind === kind && !t.destroyed)
      .sort((a, b) => planMission(s, a, lance).distance - planMission(s, b, lance).distance)[0]
    target.hp = 1
    target.airDefense = 0
    const res = launchMission(s, target.id, 'lance', 3)
    expect(res.ok).toBe(true)
    const m = s.missions[s.missions.length - 1]
    m.distanceFlown = m.routeLength
    m.status = 'attacking'
    m.attackTicksLeft = 1
    m.dronesAlive = 3
    tick(s) // resolveerib rünnaku
    return target
  }

  it('destroying a non-AA target advances the front line east', () => {
    const s = createInitialState(66)
    const shift0 = s.frontShift
    const target = forceStrike(s, 'bridge')
    expect(target.destroyed).toBe(true)
    expect(s.frontShift).toBeGreaterThan(shift0)
    expect(s.events.some((e) => e.message.includes('Front line advanced'))).toBe(true)
  })

  it('destroying an AA target (SAM) does NOT move the front line', () => {
    const s = createInitialState(66)
    const shift0 = s.frontShift
    const target = forceStrike(s, 'sam')
    expect(target.destroyed).toBe(true)
    expect(s.frontShift).toBe(shift0)
    expect(s.events.some((e) => e.message.includes('Front line advanced'))).toBe(false)
  })

  it('front shift is capped', () => {
    const s = createInitialState(66)
    s.frontShift = TUNING.frontShiftMax - 5
    forceStrike(s, 'airfield') // +50 km
    expect(s.frontShift).toBeLessThanOrEqual(TUNING.frontShiftMax)
  })

  // Lava vaenlase missioon, mis kohe hävitab linna
  function forceEnemyStrike(s: GameState) {
    let guard = 0
    while (!s.missions.some((m) => m.side === 'enemy') && guard < 5000) {
      tick(s)
      guard++
    }
    const m = s.missions.find((m) => m.side === 'enemy')!
    const city = s.cities.find((c) => c.id === m.targetId)!
    city.hp = 1 // terminal AD skaleerub HP-ga → intercept tõenäosus ~0
    m.distanceFlown = m.routeLength
    m.status = 'attacking'
    m.attackTicksLeft = 1
    m.dronesAlive = 5
    tick(s)
    return city
  }

  it('losing a city pushes the front line back west', () => {
    const s = createInitialState(66)
    s.frontShift = 100 // mängija on varem edasi liikunud
    const city = forceEnemyStrike(s)
    expect(city.destroyed).toBe(true)
    expect(s.frontShift).toBeLessThan(100)
    expect(s.events.some((e) => e.message.includes('Front line pushed back'))).toBe(true)
  })

  it('westward front shift is capped', () => {
    const s = createInitialState(66)
    s.frontShift = -140
    forceEnemyStrike(s) // -60 → clamp -150
    expect(s.frontShift).toBeGreaterThanOrEqual(-150)
  })
})

describe('city air defense & repair', () => {
  it('damaged cities regenerate hp slowly; destroyed cities do not', () => {
    const s = createInitialState(55)
    const c = s.cities[0]
    c.hp = 50
    const destroyed = s.cities[1]
    destroyed.hp = 0
    destroyed.destroyed = true
    for (let i = 0; i < 1000; i++) tick(s)
    expect(c.hp).toBeGreaterThan(50)
    expect(destroyed.hp).toBe(0)
  })

  it('repair boost regens faster than normal repair', () => {
    const s = createInitialState(55)
    const [c1, c2, c3] = s.cities
    c1.hp = 50
    c2.hp = 50
    c3.hp = 50
    c1.repairBoost = true
    c2.repairBoost = true
    const hp1 = c1.hp
    const hp3 = c3.hp
    for (let i = 0; i < 500; i++) tick(s)
    expect(c1.hp - hp1).toBeGreaterThan(c3.hp - hp3)
  })

  it('enemy target hp regenerates slowly when damaged (not when destroyed)', () => {
    const s = createInitialState(55)
    const t = s.targets[0]
    t.hp = t.maxHp / 2
    const d = s.targets[1]
    d.hp = 0
    d.destroyed = true
    const hp0 = t.hp
    for (let i = 0; i < 1000; i++) tick(s)
    expect(t.hp).toBeGreaterThan(hp0)
    expect(d.hp).toBe(0)
  })

  it('AD construction raises city AD level after build time', () => {
    const s = createInitialState(55)
    const c = s.cities[0]
    expect(c.adLevel).toBe(1)
    c.adBuilding = 10 // lühenda testi jaoks
    for (let i = 0; i < 10; i++) tick(s)
    expect(c.adLevel).toBe(2)
    expect(s.events.some((e) => e.message.includes('AD battery online'))).toBe(true)
  })

  it('city AD zones intercept enemy assets en route (seeded)', () => {
    const s = createInitialState(77)
    for (const c of s.cities) c.adLevel = 3 // tugev AD kõikjal
    let guard = 0
    while (guard < 30000) {
      tick(s)
      guard++
      if (
        s.events.some(
          (e) =>
            e.message.includes('intercepted by city AD') ||
            e.message.includes('destroyed by air defenses'),
        )
      ) {
        break
      }
    }
    expect(
      s.events.some(
        (e) =>
          e.message.includes('intercepted by city AD') ||
          e.message.includes('destroyed by air defenses'),
      ),
    ).toBe(true)
  })
})

describe('sihtmärgi hävimisel tühistatakse pooleliolevad rünnakud', () => {
  it('mängija teised missioonid sama sihtmärgi pihta tühistatakse', () => {
    const s = createInitialState(66)
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const target = [...s.targets].sort(
      (a, b) => planMission(s, a, lance).distance - planMission(s, b, lance).distance,
    )[0]
    target.hp = 1
    target.airDefense = 0
    const r1 = launchMission(s, target.id, 'lance', 1)
    const r2 = launchMission(s, target.id, 'lance', 1)
    expect(r1.ok).toBe(true)
    expect(r2.ok).toBe(true)
    const m1 = s.missions[0]
    const m2 = s.missions[1]
    // m1 jõuab kohale ja hävitab sihtmärgi
    m1.distanceFlown = m1.routeLength
    m1.status = 'attacking'
    m1.attackTicksLeft = 1
    tick(s)
    expect(target.destroyed).toBe(true)
    expect(m1.status).toBe('completed')
    expect(m2.status).toBe('aborted')
    expect(s.events.some((e) => e.message.includes(`Mission ${m2.id} cancelled`))).toBe(true)
  })

  it('linna hävimisel tühistatakse ka teised vaenlase rünnakud selle linna pihta', () => {
    const s = createInitialState(77)
    let guard = 0
    while (!s.missions.some((m) => m.side === 'enemy') && guard < 5000) {
      tick(s)
      guard++
    }
    const e1 = s.missions.find((m) => m.side === 'enemy')!
    // klooni teine vaenlase missioon sama linna pihta
    const e2 = { ...e1, id: 'e-test' }
    s.missions.push(e2)
    const city = s.cities.find((c) => c.id === e1.targetId)!
    city.hp = 1
    e1.distanceFlown = e1.routeLength
    e1.status = 'attacking'
    e1.attackTicksLeft = 1
    e1.dronesAlive = 5
    tick(s)
    expect(city.destroyed).toBe(true)
    expect(e2.status).toBe('aborted')
    expect(s.events.some((e) => e.message.includes('ENEMY mission e-test cancelled'))).toBe(true)
  })
})

describe('R&D', () => {
  it('production research reduces build time after cost ticks', () => {
    const s = createInitialState(88)
    const bt0 = s.droneTypes[0].buildTime
    s.research.active = 'production'
    for (let i = 0; i < 600; i++) tick(s)
    expect(s.research.levels.production).toBe(1)
    expect(s.droneTypes[0].buildTime).toBeLessThan(bt0)
    expect(s.research.active).toBeNull()
    expect(s.events.some((e) => e.message.includes('R&D complete'))).toBe(true)
  })

  it('speed research increases asset speed', () => {
    const s = createInitialState(88)
    const sp0 = s.droneTypes[0].speed
    s.research.active = 'speed'
    for (let i = 0; i < 600; i++) tick(s)
    expect(s.research.levels.speed).toBe(1)
    expect(s.droneTypes[0].speed).toBeGreaterThan(sp0)
  })

  it('payload research increases damage', () => {
    const s = createInitialState(88)
    const p0 = s.droneTypes[0].payload
    s.research.active = 'payload'
    for (let i = 0; i < 600; i++) tick(s)
    expect(s.research.levels.payload).toBe(1)
    expect(s.droneTypes[0].payload).toBeGreaterThan(p0)
  })
})

describe('enemy escalation', () => {
  it('enemy assets get faster and stronger over time', () => {
    const s = createInitialState(88)
    const sp0 = s.enemyTypes[0].speed
    const p0 = s.enemyTypes[0].payload
    for (let i = 0; i < 3600; i++) tick(s)
    expect(s.enemyTier).toBe(1)
    expect(s.enemyTypes[0].speed).toBeGreaterThan(sp0)
    expect(s.enemyTypes[0].payload).toBeGreaterThan(p0)
    expect(s.events.some((e) => e.message.includes('ENEMY ESCALATION'))).toBe(true)
  })
})

describe('FOB', () => {
  // Leia kehtiv FOB asukoht: 200 km rindest ida pool, kaugel linnadest
  function findSpot(s: GameState): { x: number; y: number } {
    for (let y = 200; y < WORLD_H - 200; y += 50) {
      const fx = frontX(s.map.front, y, s.frontShift)
      const x = fx + 200
      const clear = s.cities.every(
        (c) => c.destroyed || Math.hypot(c.pos.x - x, c.pos.y - y) >= 200,
      )
      if (clear) return { x, y }
    }
    throw new Error('no valid FOB spot found')
  }

  it('FOB can only be placed east of the front within the band', () => {
    const s = createInitialState(88)
    s.started = true
    const spot = findSpot(s)
    const fx = frontX(s.map.front, spot.y, s.frontShift)
    expect(placeFOB(s, fx - 100, spot.y).ok).toBe(false) // lääne pool rindejoont
    expect(placeFOB(s, fx + 500, spot.y).ok).toBe(false) // liiga kaugel rindest
    const res = placeFOB(s, spot.x, spot.y)
    expect(res.ok).toBe(true)
    expect(s.fobs).toHaveLength(1)
    expect(s.fobs[0].constructionTicks).toBeGreaterThan(0)
  })

  it('FOB becomes operational after build time and shortens routes', () => {
    const s = createInitialState(88)
    s.started = true
    const shrike = s.droneTypes.find((d) => d.id === 'shrike')!
    const target = s.targets[0] // garanteeritud rindelähedane paar
    const before = planMission(s, target, shrike).distance
    const fx = frontX(s.map.front, target.pos.y, s.frontShift)
    const res = placeFOB(s, fx + 100, target.pos.y)
    expect(res.ok).toBe(true)
    const fob = s.fobs[0]
    for (let i = 0; i < 900; i++) tick(s)
    expect(fob.constructionTicks).toBe(0)
    expect(s.events.some((e) => e.message.includes('operational'))).toBe(true)
    const after = planMission(s, target, shrike).distance
    expect(after).toBeLessThan(before)
  })

  it('max 3 FOBs', () => {
    const s = createInitialState(88)
    s.started = true
    for (const c of s.cities) c.pos = { x: 100, y: 100 } // linnad nurka: vahemaa ei sega JA defeat'i ei teki
    const place = (yy: number) => placeFOB(s, frontX(s.map.front, yy, s.frontShift) + 100, yy)
    expect(place(500).ok).toBe(true)
    expect(place(700).ok).toBe(true)
    expect(place(900).ok).toBe(true)
    expect(place(1100).ok).toBe(false)
  })

  it('enemy can destroy a FOB easily (no AA)', () => {
    const s = createInitialState(88)
    s.started = true
    const spot = findSpot(s)
    expect(placeFOB(s, spot.x, spot.y).ok).toBe(true)
    const fob = s.fobs[0]
    fob.constructionTicks = 0 // operatiivne
    const geran = s.enemyTypes[0]
    const from = { x: fob.pos.x + 500, y: fob.pos.y }
    s.missions.push({
      id: 'e-fob',
      side: 'enemy',
      targetId: fob.id,
      droneTypeId: geran.id,
      totalDrones: 2,
      dronesAlive: 2,
      status: 'attacking',
      route: [from, fob.pos],
      cumLengths: [0, 500],
      routeLength: 500,
      distanceFlown: 500,
      launchedTick: s.tick,
      resolvedTick: null,
      attackTicksLeft: 1,
      lossChanceAccum: 0,
      dronesAtTarget: 2,
      damageDealt: 0,
    })
    tick(s)
    expect(fob.hp).toBeLessThan(fob.maxHp)
    expect(fob.destroyed).toBe(true) // 2x40 = 80 kahju vs 50 hp
    expect(s.events.some((e) => e.message.includes('FOB DESTROYED'))).toBe(true)
  })
})

describe('repair crew vabaneb automaatselt', () => {
  it('repair boost lülitub välja, kui linn saab täis HP', () => {
    const s = createInitialState(55)
    const c = s.cities[0]
    c.hp = c.maxHp - 0.01 // peaaegu terve
    c.repairBoost = true
    tick(s)
    expect(c.hp).toBe(c.maxHp)
    expect(c.repairBoost).toBe(false)
    expect(s.events.some((e) => e.message.includes('repair crew freed'))).toBe(true)
  })

  it('pooleli remont hoiab crewi kinni', () => {
    const s = createInitialState(55)
    const c = s.cities[0]
    c.hp = 50
    c.repairBoost = true
    for (let i = 0; i < 100; i++) tick(s)
    expect(c.repairBoost).toBe(true) // veel pole täis → crew on veel hõivatud
  })
})

describe('FOB relokatsioon', () => {
  it('FOB-i saab ümber paigutada – sama ehitusaeg ja valideerimine', () => {
    const s = createInitialState(88)
    s.started = true
    // esimene FOB
    let spot: { x: number; y: number } | null = null
    for (let y = 200; y < WORLD_H - 200 && !spot; y += 50) {
      const fx = frontX(s.map.front, y, s.frontShift)
      const x = fx + 200
      if (s.cities.every((c) => c.destroyed || Math.hypot(c.pos.x - x, c.pos.y - y) >= 200)) {
        spot = { x, y }
      }
    }
    expect(placeFOB(s, spot!.x, spot!.y).ok).toBe(true)
    const fob = s.fobs[0]
    fob.constructionTicks = 0 // operatiivne

    // vale asukoht: lääne pool rindejoont
    const fx = frontX(s.map.front, spot!.y, s.frontShift)
    expect(relocateFOB(s, fob.id, fx - 100, spot!.y).ok).toBe(false)

    // kehtiv uus asukoht (teisel y-l, kaugel linnadest)
    let spot2: { x: number; y: number } | null = null
    for (let y = 200; y < WORLD_H - 200 && !spot2; y += 50) {
      if (Math.abs(y - spot!.y) < 300) continue
      const fx2 = frontX(s.map.front, y, s.frontShift)
      const x = fx2 + 200
      if (s.cities.every((c) => c.destroyed || Math.hypot(c.pos.x - x, c.pos.y - y) >= 200)) {
        spot2 = { x, y }
      }
    }
    expect(spot2).not.toBeNull()
    const res = relocateFOB(s, fob.id, spot2!.x, spot2!.y)
    expect(res.ok).toBe(true)
    expect(fob.pos.x).toBe(spot2!.x)
    expect(fob.pos.y).toBe(spot2!.y)
    expect(fob.constructionTicks).toBe(FOB_BUILD_TICKS) // sama aeg nagu ehitades
    expect(s.events.some((e) => e.message.includes('relocating'))).toBe(true)

    // ehitamise ajal ei saa uuesti relokeerida
    expect(relocateFOB(s, fob.id, spot2!.x, spot2!.y).ok).toBe(false)

    // hävitatud FOB-i ei saa relokeerida
    fob.destroyed = true
    fob.constructionTicks = 0
    expect(relocateFOB(s, fob.id, spot2!.x, spot2!.y).ok).toBe(false)
  })
})

describe('extra FOB R&D', () => {
  it('fob haru uurimus avab neljanda FOB koha (pika arendusajaga)', () => {
    const s = createInitialState(88)
    s.started = true
    for (const c of s.cities) c.pos = { x: 100, y: 100 } // linnad nurka: vahemaa ei sega JA defeat'i ei teki
    const place = (yy: number) => placeFOB(s, frontX(s.map.front, yy, s.frontShift) + 100, yy)
    expect(maxFobs(s)).toBe(3)
    expect(place(500).ok).toBe(true)
    expect(place(700).ok).toBe(true)
    expect(place(900).ok).toBe(true)
    expect(place(1100).ok).toBe(false) // max 3 täis

    // uurimus: extra FOB slot (3600 tick'i = 6 min 1x kiirusel)
    s.research.active = 'fob'
    for (let i = 0; i < 3600; i++) tick(s)
    expect(s.research.levels.fob).toBe(1)
    expect(maxFobs(s)).toBe(4)
    expect(s.events.some((e) => e.message.includes('extra FOB slot'))).toBe(true)
    expect(place(1100).ok).toBe(true) // nüüd mahub neljas
  })
})

describe('vaenlase nutikam AI: FOB prioriteet, lained, kättemaks', () => {
  // abi: ehita operatiivne FOB (kehtiv asukoht, constructionTicks = 0)
  function makeOperationalFOB(s: GameState) {
    s.started = true
    let spot: { x: number; y: number } | null = null
    for (let y = 200; y < WORLD_H - 200 && !spot; y += 50) {
      const fx = frontX(s.map.front, y, s.frontShift)
      const x = fx + 200
      if (s.cities.every((c) => c.destroyed || Math.hypot(c.pos.x - x, c.pos.y - y) >= 200)) {
        spot = { x, y }
      }
    }
    expect(placeFOB(s, spot!.x, spot!.y).ok).toBe(true)
    s.fobs[0].constructionTicks = 0
    return s.fobs[0]
  }

  it('kui linnu pole, ründab vaenlane FOB-i', () => {
    const s = createInitialState(88)
    const fob = makeOperationalFOB(s)
    for (const c of s.cities) c.destroyed = true
    s.nextEnemyAttackTick = s.tick
    tick(s)
    const em = s.missions.filter((m) => m.side === 'enemy')
    expect(em.length).toBeGreaterThan(0)
    expect(em.every((m) => m.targetId === fob.id)).toBe(true)
  })

  it('FOB-id saavad prioriteedi ja rünnakud tulevad vahel lainetena', () => {
    const s = createInitialState(88)
    const fob = makeOperationalFOB(s)
    for (let i = 0; i < 40; i++) {
      s.nextEnemyAttackTick = s.tick
      tick(s)
    }
    const em = s.missions.filter((m) => m.side === 'enemy')
    expect(em.length).toBeGreaterThanOrEqual(40) // iga iteratsioon vähemalt 1 missioon
    expect(em.filter((m) => m.targetId === fob.id).length).toBeGreaterThan(0) // FOB prioriteet
    expect(s.events.some((e) => e.message.includes('ENEMY ATTACK WAVE'))).toBe(true) // lained
  })

  it('kättemaks: sihtmärgi hävitamine toob laine rünnaku lähtekoha pihta', () => {
    const s = createInitialState(66)
    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const target = [...s.targets].sort(
      (a, b) => planMission(s, a, lance).distance - planMission(s, b, lance).distance,
    )[0]
    target.hp = 1
    target.airDefense = 0
    const res = launchMission(s, target.id, 'lance', 3)
    expect(res.ok).toBe(true)
    const m = s.missions[s.missions.length - 1]
    const origin = m.route[0]
    m.distanceFlown = m.routeLength
    m.status = 'attacking'
    m.attackTicksLeft = 1
    m.dronesAlive = 3
    tick(s)
    expect(target.destroyed).toBe(true)
    expect(s.retaliation).not.toBeNull()
    expect(s.events.some((e) => e.message.includes('ENEMY RETALIATION IMMINENT'))).toBe(true)

    for (let i = 0; i < RETALIATION_DELAY_TICKS; i++) tick(s)
    expect(s.retaliation).toBeNull()
    const em = s.missions.filter((m2) => m2.side === 'enemy')
    expect(em.length).toBeGreaterThanOrEqual(2) // laine, mitte üksik rünnak
    expect(s.events.some((e) => e.message.includes('ENEMY RETALIATION WAVE'))).toBe(true)
    // laine sihib lähtekoha lähedale (stardilinna)
    const tgtCity = s.cities.find((c) => c.id === em[0].targetId)
    expect(tgtCity).toBeTruthy()
    expect(Math.hypot(tgtCity!.pos.x - origin.x, tgtCity!.pos.y - origin.y)).toBeLessThan(300)
  })
})

describe('kampaania lõpp (game over)', () => {
  it('kõik linnad kaotatud → defeat, sim külmub, missioone ei saa käivitada', () => {
    const s = createInitialState(77)
    s.started = true
    for (const c of s.cities) {
      c.hp = 0
      c.destroyed = true
    }
    tick(s)
    expect(s.gameOver).toBe('defeat')
    expect(s.events.some((e) => e.message.includes('CAMPAIGN FAILED'))).toBe(true)

    const t0 = s.tick
    for (let i = 0; i < 100; i++) tick(s)
    expect(s.tick).toBe(t0) // sim on täielikult külmunud

    const target = s.targets.find((t) => !t.destroyed)!
    expect(launchMission(s, target.id, 'lance', 1).ok).toBe(false) // kampaania on läbi
    expect(placeFOB(s, 1500, 500).ok).toBe(false)
  })

  it('rinne 600 km üksi veel võitu ei anna (võit = kõik objektid maas)', () => {
    const s = createInitialState(66)
    s.started = true
    s.frontShift = 600
    tick(s)
    expect(s.gameOver).toBeNull()
  })

  it('kõik vaenlase objektid hävitatud → victory', () => {
    const s = createInitialState(66)
    s.started = true
    for (const t of s.targets) {
      t.hp = 0
      t.destroyed = true
    }
    tick(s)
    expect(s.gameOver).toBe('victory')
    expect(s.events.some((e) => e.message.includes('VICTORY'))).toBe(true)
  })

  it('vaenlane ei ehita uusi FOB-e, kui ainult FOB-id on alles', () => {
    const s = createInitialState(66)
    s.started = true
    // Üks olemasolev sihtmärk muudetakse ehitamisel FOB-iks (mitte-operatiivne,
    // seega pole rünnaku lähtekoht); kõik teised objektid hävitatakse.
    const fobT = s.targets[0]
    fobT.kind = 'fob'
    fobT.buildTicks = 600
    for (const t of s.targets) {
      if (t !== fobT) {
        t.hp = 0
        t.destroyed = true
      }
    }
    s.nextEnemyFobTick = 0
    const before = s.targets.length
    for (let i = 0; i < 700; i++) tick(s) // vähemalt üks FOB-eval (600 tick'i)
    expect(s.targets.length).toBe(before) // uusi FOB-e ei lisatud
    expect(s.gameOver).toBeNull() // FOB veel elus → võitu pole
  })

  it('enne kampaania algust game over’i ei teki', () => {
    const s = createInitialState(77)
    for (const c of s.cities) {
      c.hp = 0
      c.destroyed = true
    }
    tick(s) // started = false → kontroll ei käivitu
    expect(s.gameOver).toBeNull()
  })

  it('ehitamisel vaenlase FOB-i saab rünnata ja hävitada (enne operatiivseks saamist)', () => {
    const s = createInitialState(21)
    s.started = true
    // Sama struktuur, mille tryBuildEnemyFOB loob – FOB ehitamisel (buildTicks > 0)
    const pos = { x: 1400, y: 800 }
    const fobTarget = {
      id: 'efob-test',
      name: 'Enemy FOB Test',
      kind: 'fob' as const,
      pos,
      hp: 1, // üks tabamus hävitab
      maxHp: 150,
      airDefense: 0,
      zone: { x: pos.x, y: pos.y, radius: 100, strength: 0 },
      destroyed: false,
      buildTicks: 600, // veel ehitamisel
      intel: { confidence: 0.3, lastUpdatedTick: 0, knownAirDefense: 0 },
    }
    s.targets.push(fobTarget)

    const lance = s.droneTypes.find((d) => d.id === 'lance')!
    const dist = routeDistance(s, fobTarget)
    expect(dist).toBeLessThanOrEqual(lance.range)

    const res = launchMission(s, fobTarget.id, 'lance', 3)
    expect(res.ok).toBe(true)

    const m = s.missions[s.missions.length - 1]
    m.distanceFlown = m.routeLength
    m.status = 'attacking'
    m.attackTicksLeft = 1
    m.dronesAlive = 3
    tick(s)

    expect(fobTarget.destroyed).toBe(true)
    expect(s.events.some((e) => e.message.includes('TARGET DESTROYED'))).toBe(true)
  })
})
