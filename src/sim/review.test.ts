// Place this file under src/sim. Expected to fail on 57dae46.
// Each case probes one behavior. The diagnostic script covers longer campaign runs.
import { describe, expect, it } from 'vitest'
import {
  abortMission, createInitialState, frontX, launchMission, placeFOB,
  relocateFOB, tick, toggleRepairBoost,
} from './index'
import { policyById } from './balance/policies'
import { runCampaign } from './balance/runner'

function start(seed: number) {
  const s = createInitialState(seed, 'veteran')
  s.started = true
  return s
}

describe('DroneWars review — simulation and controls', () => {
  it.each([1.1, NaN])('DW03 — reject count %s without changing state', count => {
    const s = start(25)
    const before = JSON.stringify(s)
    const order = launchMission(s, s.targets[0].id, 'lance', count)
    expect(order.ok).toBe(false)
    expect(JSON.stringify(s) === before).toBe(true)
  })

  it('DW04 — losing a city releases its repair crew', () => {
    const s = start(1)
    s.nextEnemyAttackTick = 1
    tick(s)
    const m = s.missions.find(x => x.side === 'enemy')!
    const c = s.cities.find(x => x.id === m.targetId)!
    const [other, next] = s.cities.filter(x => x.id !== c.id)
    c.hp = 1
    c.adLevel = 0 // isolate resource release from the terminal roll
    other.hp = next.hp = 50
    expect(toggleRepairBoost(s, c.id).ok).toBe(true)
    expect(toggleRepairBoost(s, other.id).ok).toBe(true)
    m.status = 'attacking'
    m.attackTicksLeft = 1
    tick(s)
    expect(c.destroyed).toBe(true)
    expect(c.repairBoost).toBe(false)
    expect(toggleRepairBoost(s, next.id).ok).toBe(true)
  })

  it('DW05 — a hit requires the current FOB position to match the mission endpoint', () => {
    const s = start(1)
    const x = (y:number) => frontX(s.map.front, y, s.frontShift) + 200
    expect(placeFOB(s, x(200), 200).ok).toBe(true)
    const f = s.fobs[0]
    for (let i=0; i<6000 && !s.missions.some(m => m.targetId === f.id); i++) tick(s)
    const m = s.missions.find(m => m.targetId === f.id)!
    expect(m).toBeDefined()
    s.nextEnemyAttackTick = Infinity
    const relocation = relocateFOB(s, f.id, x(1800), 1800)
    if (!relocation.ok) {
      expect(f.pos.y).toBe(200) // also allows an explicit relocation lock
      return
    }
    for (let i=0; i<10000 && !m.resolvedTick && !s.gameOver; i++) tick(s)
    expect(['aborted','failed','completed']).toContain(m.status)
    if (m.damageDealt > 0) expect(m.route[m.route.length-1]).toEqual(f.pos)
  })

  it('DW15 — after defeat even abort cannot mutate the final result', () => {
    const s = start(42)
    const order = launchMission(s, s.targets[0].id, 'lance', 1)
    expect(order.ok).toBe(true)
    for (const c of s.cities) { c.hp = 0; c.destroyed = true }
    tick(s)
    expect(s.gameOver).toBe('defeat')
    const before = JSON.stringify(s)
    expect(abortMission(s, order.missionId!)).toBe(false)
    expect(JSON.stringify(s) === before).toBe(true)
  })
})

describe('DroneWars review — measurement', () => {
  it('DW01 — expert does not immediately duplicate a full order against the same FOB', () => {
    const s = start(1)
    const t = s.targets[0]
    t.kind = 'fob'
    t.buildTicks = 1800
    t.maxHp = t.hp = 150
    s.assets.lance = 20
    const policy = policyById('expert')
    policy.step(s)
    for (let i=0; i<policy.interval; i++) tick(s)
    expect(s.missions.some(m => m.targetId === t.id && m.status === 'enroute')).toBe(true)
    policy.step(s)
    expect(s.missions.filter(m => m.targetId === t.id)).toHaveLength(1)
  })

  it('DW10 — newly built enemy bases count toward the total', () => {
    const startCount = start(1).targets.length
    const report = runCampaign(1, 'veteran', {
      id:'test', label:'test', interval:1,
      step(s) {
        s.targets.push({...structuredClone(s.targets[0]), kind:'fob', id:'extra-1', buildTicks:100})
      },
    }, 1)
    expect(report.targetsTotal).toBe(startCount + 1)
  })

  it('DW10 — endgame is measured by live targets, on the actual tick', () => {
    const r = runCampaign(1, 'veteran', {
      id:'test', label:'test', interval:1,
      step(s) {
        if (s.tick === 0) {
          for (const t of s.targets.slice(3)) { t.hp = 0; t.destroyed = true }
          s.targets.push({...structuredClone(s.targets[0]), kind:'fob', id:'extra-1', buildTicks:100})
        } else {
          s.targets[0].hp = 0
          s.targets[0].destroyed = true
        }
      },
    }, 2)
    expect(r.endgameTick).toBe(2)
  })

  it('DW11 — novice decisions do not consume the simulation RNG', () => {
    const s = start(1)
    const before = s.rng.s
    policyById('novice').step(s)
    expect(s.rng.s).toBe(before)
  })

  it('DW12 — speed-raider sends a package capable of the stated one-shot goal', () => {
    const s = start(1)
    policyById('speed-raider').step(s)
    const m = s.missions.find(m => m.side === 'player')
    if (!m) return // waiting for sufficient stock is also a valid decision
    const dt = s.droneTypes.find(d => d.id === m.droneTypeId)!
    const target = s.targets.find(t => t.id === m.targetId)!
    expect(dt.payload * m.totalDrones).toBeGreaterThanOrEqual(target.hp)
  })

  it('DW14 — the starter pair does not overlap another target on seed 371', () => {
    const s = start(371)
    const pt = s.targets[0].pos
    const distance = Math.min(...s.targets.slice(1).map(t => Math.hypot(pt.x - t.pos.x, pt.y - t.pos.y)))
    expect(distance).toBeGreaterThanOrEqual(175)
  })
})
