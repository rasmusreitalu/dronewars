import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { SIM_TICK_MS, createInitialState, tick as engineTick } from '../index'
import { policyById } from './policies'

// REVIEW-002C Issue 3D: individual campaign records artifact.
// Ajalooline andmekogumine AINULT — ei tee balancing'ut ega parameetrite
// optimiseerimist. Käivitamine: `npm run collect:baseline`
// (DW_SOURCE_COMMIT=<commit> npm run collect:baseline)
//
// Salvestab iga 36 Expert/Veteran kampaania kohta eraldi kirje:
// seed, difficulty, policy, outcome @60min, outcome @120min, tegelik
// kestus, allesjäänud linnad, hävitatud/kokku sihtmärgid, missioonide
// arvud, aborted missioonid, source commit, mapgen versioon.

const BASE12 = [1, 7, 11, 21, 42, 55, 66, 77, 88, 99, 123, 777]
const EXTRA24 = Array.from({ length: 24 }, (_, i) => 1001 + i)
const SEEDS36 = [...BASE12, ...EXTRA24]

const TICK_60 = 36000
const TICK_120 = 72000
const MAPGEN_VERSION = 'REVIEW-002C (validated invariants + bounded deterministic regeneration)'

interface CampaignRecord {
  seed: number
  difficulty: string
  policy: string
  outcomeAt60: string
  outcomeAt120: string
  durationTicks: number
  durationMinutes: number
  citiesHeld: number
  citiesTotal: number
  targetsDestroyed: number
  targetsTotal: number
  playerMissions: number
  enemyMissions: number
  abortedMissions: number
  sourceCommit: string
  mapgenVersion: string
}

function runOne(seed: number, sourceCommit: string): CampaignRecord {
  const policy = policyById('expert')
  const s = createInitialState(seed, 'veteran')
  s.started = true
  const citiesTotal = s.cities.length
  const seenPlayer = new Set<string>()
  const seenEnemy = new Set<string>()
  let playerMissions = 0
  let enemyMissions = 0
  // outcomeAt60 fikseeritakse TÄPSELT hetkel, mil s.tick jõuab 36000-ni
  // (võrdub tickCap=36000 jooksuga). Kui kampaania lõpeb enne seda,
  // kasutatakse lõpptulemust. Kui pärast — jääb @60 'timeout'.
  let outcomeAt60: string | null = null

  for (let tick = 0; tick < TICK_120 && !s.gameOver; tick++) {
    if (tick % policy.interval === 0) policy.step(s)
    engineTick(s)

    for (const m of s.missions) {
      if (m.side === 'player' && !seenPlayer.has(m.id)) {
        seenPlayer.add(m.id)
        playerMissions++
      } else if (m.side === 'enemy' && !seenEnemy.has(m.id)) {
        seenEnemy.add(m.id)
        enemyMissions++
      }
    }

    if (outcomeAt60 === null && s.tick >= TICK_60) {
      outcomeAt60 = s.gameOver ?? 'timeout'
    }
  }
  if (outcomeAt60 === null) {
    // Kampaania lõppes enne 60. simuleeritud minutit
    outcomeAt60 = s.gameOver ?? 'timeout'
  }

  const outcomeAt120 = s.gameOver ?? 'timeout'
  const abortedMissions = s.missions.filter((m) => m.status === 'aborted').length

  return {
    seed,
    difficulty: 'veteran',
    policy: 'expert',
    outcomeAt60,
    outcomeAt120,
    durationTicks: s.tick,
    durationMinutes: Math.round((s.tick * SIM_TICK_MS) / 60000),
    citiesHeld: s.cities.filter((c) => !c.destroyed).length,
    citiesTotal,
    targetsDestroyed: s.targets.filter((t) => t.destroyed).length,
    targetsTotal: s.targets.length,
    playerMissions,
    enemyMissions,
    abortedMissions,
    sourceCommit,
    mapgenVersion: MAPGEN_VERSION,
  }
}

describe('REVIEW-002C 3D: individual campaign artifact (36 Expert/Veteran)', () => {
  it('collects per-campaign records and writes the artifact', () => {
    const sourceCommit = process.env.DW_SOURCE_COMMIT || 'unknown'
    const records: CampaignRecord[] = []
    for (const seed of SEEDS36) {
      records.push(runOne(seed, sourceCommit))
      console.error(`seed ${seed}: @60=${records[records.length - 1].outcomeAt60} @120=${records[records.length - 1].outcomeAt120}`)
    }

    const at60 = {
      victories: records.filter((r) => r.outcomeAt60 === 'victory').length,
      defeats: records.filter((r) => r.outcomeAt60 === 'defeat').length,
      timeouts: records.filter((r) => r.outcomeAt60 === 'timeout').length,
    }
    const at120 = {
      victories: records.filter((r) => r.outcomeAt120 === 'victory').length,
      defeats: records.filter((r) => r.outcomeAt120 === 'defeat').length,
      timeouts: records.filter((r) => r.outcomeAt120 === 'timeout').length,
    }
    console.error('Aggregate @60:', JSON.stringify(at60), '@120:', JSON.stringify(at120))

    const artifact = {
      description: 'Individual campaign records for the 36 Expert/Veteran baseline campaigns (REVIEW-002C Issue 3D). Historical data collection only.',
      sourceCommit,
      mapgenVersion: MAPGEN_VERSION,
      difficulty: 'veteran',
      policy: 'expert',
      seeds: SEEDS36,
      timeLimits: { at60: TICK_60, at120: TICK_120 },
      aggregate: { at60, at120 },
      campaigns: records,
    }

    // Artifact committimiseks repo juurikausta + koopia .test-output'i
    const repoPath = join(process.cwd(), 'balance-campaigns-expert36.json')
    writeFileSync(repoPath, JSON.stringify(artifact, null, 2))
    console.error(`Artifact written to ${repoPath}`)

    // Aggregate peab kattuma pre-balancing-001 baseline'iga
    // (22/1/13 @60, 33/3/0 @120). Ükski 36 seed'ist ei kuulunud muudetud
    // layout'iga seedide hulka (12220, 22896, 25095, 28069, 28805, 35736)
    // ja bot'id ei kasuta riski-hinnanguid, seega on identne tulemus
    // oodatav. Erinevus = uuritav regressioon, mitte parameetrite timmimine.
    expect(records.length).toBe(36)
    expect(at60.victories + at60.defeats + at60.timeouts).toBe(36)
    expect(at120.victories + at120.defeats + at120.timeouts).toBe(36)
    expect(at60).toEqual({ victories: 22, defeats: 1, timeouts: 13 })
    expect(at120).toEqual({ victories: 33, defeats: 3, timeouts: 0 })
  }, 900000)
})
