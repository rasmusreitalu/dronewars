import { useCallback, useEffect, useRef, useState } from 'react'
import { GameStore, useGameSnapshot } from './game/store'
import { useGameLoop } from './game/useGameLoop'
import { useGameInput } from './input/useGameInput'
import { confirmFocus, moveFocus } from './input/FocusManager'
import { GameAction } from './input/actions'
import { MapView } from './render/map2d/MapView'
import { AttackScene } from './render/scene3d/AttackScene'
import { CommandCenter } from './ui/CommandCenter'
import { EventLog } from './ui/EventLog'
import { OperationsPanel } from './ui/OperationsPanel'
import { SpeedControls } from './ui/SpeedControls'
import { AboutPopup } from './ui/AboutPopup'
import { ResearchPanel } from './ui/ResearchPanel'

type Tab = 'map' | 'command' | 'rnd'

const SPEEDS = [1, 2, 4, 8]

export default function App() {
  const [store, setStore] = useState(() => new GameStore(Math.floor(Math.random() * 1e9)))
  const { state, alpha } = useGameSnapshot(store)
  useGameLoop(store)

  const [tab, setTab] = useState<Tab>('map')
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null)
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null)
  const [attackMissionId, setAttackMissionId] = useState<string | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [fobMode, setFobMode] = useState(false)
  const [fobError, setFobError] = useState<string | null>(null)
  const shownMissionsRef = useRef<Set<string>>(new Set())

  // Ava 3D vaade automaatselt, kui missioon jõuab rünnakufaasi
  // (või lõpetati äsja – kõrge kiiruse puhul võib 'attacking' faas frame'de vahele jääda)
  useEffect(() => {
    for (const m of state.missions) {
      if (m.side !== 'player') continue // 3D vaade ainult mängija missioonidele
      if (shownMissionsRef.current.has(m.id)) continue
      const justResolved =
        (m.status === 'completed' || m.status === 'failed') &&
        m.resolvedTick !== null &&
        state.tick - m.resolvedTick < 30
      if (m.status === 'attacking' || justResolved) {
        shownMissionsRef.current.add(m.id)
        setAttackMissionId(m.id)
        break
      }
    }
  }, [state])

  const attackMission = attackMissionId
    ? (state.missions.find((m) => m.id === attackMissionId) ?? null)
    : null
  const attackTarget = attackMission
    ? (state.targets.find((t) => t.id === attackMission.targetId) ?? null)
    : null

  const enemyInbound = state.missions.filter(
    (m) => m.side === 'enemy' && (m.status === 'enroute' || m.status === 'attacking'),
  ).length

  // Reaalajas assetite seis kategooriate kaupa – uueneb, kui toodetakse juurde
  // või missioonidega ära kulutatakse (App renderdub iga snapshot'i pealt uuesti)
  const assetCats = { short: 0, long: 0, rocket: 0 }
  for (const dt of state.droneTypes) {
    const n = state.assets[dt.id] ?? 0
    if (dt.kind === 'rocket') assetCats.rocket += n
    else if (dt.range <= 1000) assetCats.short += n
    else assetCats.long += n
  }

  // About avab popupi ja paneb mängu pausile (kui juba pausis, jääb pausile)
  const openAbout = () => {
    if (state.started && !state.paused) store.togglePause()
    setAboutOpen(true)
  }

  // Uus stsenaarium: uus seed → uus kaart, linnad, sihtmärgid. Praegune progress
  // läheb kaotsi. Aeg on külmutatud, kuni mängija vajutab Start campaign.
  const newScenario = () => {
    setStore(new GameStore(Math.floor(Math.random() * 1e9)))
    setSelectedTargetId(null)
    setSelectedCityId(null)
    setAttackMissionId(null)
    setAboutOpen(false)
    setFobMode(false)
    setFobError(null)
    shownMissionsRef.current.clear()
  }

  // FOB placement: kaardil klikk → store.buildFOB; vea korral jääb režiim aktiivseks
  const placeFOB = (x: number, y: number) => {
    const res = store.buildFOB(x, y)
    if (res.ok) {
      setFobMode(false)
      setFobError(null)
    } else {
      setFobError(res.error ?? 'Error')
    }
  }

  const onAction = useCallback(
    (action: GameAction) => {
      store.notifyInteraction() // iga klahv/gamepad tegevus lähtestab auto-pausi taimeri
      switch (action) {
        case 'nav-up':
          moveFocus('up')
          break
        case 'nav-down':
          moveFocus('down')
          break
        case 'nav-left':
          moveFocus('left')
          break
        case 'nav-right':
          moveFocus('right')
          break
        case 'confirm':
          confirmFocus()
          break
        case 'cancel':
          if (aboutOpen) {
            setAboutOpen(false)
            break
          }
          if (attackMissionId) setAttackMissionId(null)
          break
        case 'toggle-pause':
          store.togglePause()
          break
        case 'speed-up': {
          const i = SPEEDS.indexOf(state.speed)
          store.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, i + 1)])
          break
        }
        case 'speed-down': {
          const i = SPEEDS.indexOf(state.speed)
          store.setSpeed(SPEEDS[Math.max(0, i - 1)])
          break
        }
      }
    },
    [store, state.speed, attackMissionId, aboutOpen],
  )

  useGameInput({ onAction })

  // Sisendid, mis ei lähe action'ite kaudu (kaardil klikid, wheel-zoom, vormiväljade
  // tippimine jms) – ka need lähtestavad auto-pausi taimeri
  useEffect(() => {
    const notify = () => store.notifyInteraction()
    window.addEventListener('keydown', notify)
    window.addEventListener('pointerdown', notify)
    window.addEventListener('wheel', notify, { passive: true })
    return () => {
      window.removeEventListener('keydown', notify)
      window.removeEventListener('pointerdown', notify)
      window.removeEventListener('wheel', notify)
    }
  }, [store])

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: '#0b1020',
        color: '#dfe6f5',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 16px',
          borderBottom: '1px solid #2a3350',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 18, margin: 0 }}>🛩️ DroneWars v0.1</h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {!state.started && (
            <button
              data-focusable
              onClick={() => store.startCampaign()}
              style={{
                background: '#2e7d32',
                color: '#fff',
                fontWeight: 'bold',
                border: '1px solid #4caf50',
              }}
            >
              ▶ Start campaign
            </button>
          )}
          <button data-focusable onClick={newScenario}>
            New scenario
          </button>
          <button data-focusable onClick={openAbout}>
            About
          </button>
          <SpeedControls state={state} onSpeed={(s) => store.setSpeed(s)} onTogglePause={() => store.togglePause()} />
        </div>
      </header>

      <nav
        style={{
          display: 'flex',
          gap: 8,
          padding: '8px 16px',
          borderBottom: '1px solid #2a3350',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <button data-focusable onClick={() => setTab('map')} style={{ fontWeight: tab === 'map' ? 'bold' : 'normal' }}>
          Map
        </button>
        <button
          data-focusable
          onClick={() => setTab('command')}
          style={{ fontWeight: tab === 'command' ? 'bold' : 'normal' }}
        >
          Command Center
        </button>
        <button
          data-focusable
          onClick={() => setTab('rnd')}
          style={{ fontWeight: tab === 'rnd' ? 'bold' : 'normal' }}
        >
          R&D
        </button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#8fa3c8' }}>
          Assets in stock · short-range drones:{' '}
          <strong style={{ color: '#dfe6f5' }}>{assetCats.short}</strong> · long-range drones:{' '}
          <strong style={{ color: '#dfe6f5' }}>{assetCats.long}</strong> · rockets:{' '}
          <strong style={{ color: '#dfe6f5' }}>{assetCats.rocket}</strong>
        </span>
      </nav>

      {!state.started && (
        <div
          style={{
            background: 'rgba(240, 180, 41, 0.12)',
            borderBottom: '1px solid #f0b429',
            padding: '6px 16px',
            color: '#f0b429',
            fontSize: 13,
          }}
        >
          ⏳ Scenario ready – time is frozen. Explore the map and plan your first strikes, then
          press <strong>▶ Start campaign</strong> in the header.
        </div>
      )}

      <main
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: tab === 'map' ? '1fr 340px' : '1fr',
          gap: 12,
          padding: 12,
          overflow: 'hidden',
        }}
      >
        <div style={{ overflow: 'auto' }}>
          {tab === 'map' ? (
            <MapView
              state={state}
              alpha={alpha}
              selectedTargetId={selectedTargetId}
              selectedCityId={selectedCityId}
              onSelectTarget={(id) => {
                setSelectedTargetId(id)
                setSelectedCityId(null)
                setTab('command')
              }}
              onSelectCity={(id) => {
                setSelectedCityId(id)
                setSelectedTargetId(null)
                setTab('command')
              }}
              fobPlacementMode={fobMode}
              onPlaceFOB={placeFOB}
            />
          ) : tab === 'command' ? (
            <CommandCenter
              state={state}
              store={store}
              selectedTargetId={selectedTargetId}
              selectedCityId={selectedCityId}
              onSelectTarget={(id) => {
                setSelectedTargetId(id)
                setSelectedCityId(null)
              }}
              onShow3D={(id) => setAttackMissionId(id)}
            />
          ) : (
            <ResearchPanel state={state} store={store} />
          )}
        </div>
        {tab === 'map' && (
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 200 }}>
              <EventLog state={state} />
            </div>
            <div style={{ maxHeight: 280, overflowY: 'auto' }}>
              <button
                data-focusable
                onClick={() => {
                  setFobMode((m) => !m)
                  setFobError(null)
                }}
                style={{ marginBottom: 6, width: '100%', fontSize: 13 }}
              >
                {fobMode ? '✖ Cancel FOB placement' : '➕ Build FOB (max 3)'}
              </button>
              {fobMode && (
                <div style={{ fontSize: 12, color: '#f0b429', marginBottom: 6 }}>
                  Click on the map in the green band east of the front line (within 400 km) to
                  place the FOB.
                </div>
              )}
              {fobError && (
                <div style={{ fontSize: 12, color: '#e05252', marginBottom: 6 }}>{fobError}</div>
              )}
              {enemyInbound > 0 && (
                <div style={{ color: '#ff5252', fontWeight: 'bold', fontSize: 13, marginBottom: 6 }}>
                  ⚠ {enemyInbound} enemy attack{enemyInbound > 1 ? 's' : ''} inbound
                </div>
              )}
              <h3 style={{ margin: '0 0 6px' }}>Active missions</h3>
              <OperationsPanel state={state} store={store} onShow3D={(id) => setAttackMissionId(id)} />
            </div>
          </aside>
        )}
      </main>

      {aboutOpen && <AboutPopup onClose={() => setAboutOpen(false)} />}

      {state.started && state.paused && (
        <div
          style={{
            position: 'fixed',
            top: 70,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(240, 180, 41, 0.95)',
            color: '#1a1a1a',
            fontWeight: 'bold',
            padding: '6px 18px',
            borderRadius: 4,
            zIndex: 40,
            pointerEvents: 'none',
            fontSize: 14,
          }}
        >
          ⏸ PAUSED – simulation frozen (P / Start to resume)
        </div>
      )}

      {attackMission && attackTarget && (
        <AttackScene mission={attackMission} target={attackTarget} onClose={() => setAttackMissionId(null)} />
      )}
    </div>
  )
}
