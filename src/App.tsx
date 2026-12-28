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
import { DIFFICULTY, FOB_BUILD_TICKS, SIM_TICK_MS, maxFobs } from './sim'
import type { Difficulty } from './sim'
import {
  AlertTriangle,
  Building2,
  Clock,
  Crosshair,
  Flag,
  FlaskConical,
  Info,
  Map as MapIcon,
  Move,
  Pause,
  Plane,
  Play,
  Plus,
  RotateCcw,
  Rocket,
  Send,
  ShieldAlert,
  Skull,
  Trophy,
  X,
} from 'lucide-react'
import { GameOverOverlay } from './ui/GameOverOverlay'
import { ObjectivesOverlay } from './ui/ObjectivesOverlay'
import { ObjectivesPanel } from './ui/ObjectivesPanel'
import { CitiesPanel } from './ui/CitiesPanel'

type Tab = 'map' | 'command' | 'rnd' | 'cities'

const SPEEDS = [1, 2, 4, 8]

export default function App() {
  const [store, setStore] = useState(() => new GameStore(Math.floor(Math.random() * 1e9)))
  const { state, alpha } = useGameSnapshot(store)
  useGameLoop(store)

  // Raskusaste + seed (enne kampaania algust muudetavad; seed kordab kaarti)
  const [difficulty, setDifficulty] = useState<Difficulty>('veteran')
  const [seedInput, setSeedInput] = useState('')

  const [tab, setTab] = useState<Tab>('map')
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null)
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null)
  const [attackMissionId, setAttackMissionId] = useState<string | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [fobMode, setFobMode] = useState(false)
  const [fobError, setFobError] = useState<string | null>(null)
  const [selectedFobId, setSelectedFobId] = useState<string | null>(null)
  const [relocatingFobId, setRelocatingFobId] = useState<string | null>(null)
  const [gameOverDismissed, setGameOverDismissed] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    try {
      return !localStorage.getItem('dw_tutorial_v2')
    } catch {
      return true
    }
  })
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
  // või missioonidega ära kulutatakse (App renderdub iga snapshot'i pealt uuesti).
  // Nav-ribas on ikoonid; hover-tooltip (title) ütleb, mis kategooria sees on.
  const shortList = state.droneTypes.filter((dt) => dt.kind !== 'rocket' && dt.range <= 1000)
  const longList = state.droneTypes.filter((dt) => dt.kind !== 'rocket' && dt.range > 1000)
  const rocketList = state.droneTypes.filter((dt) => dt.kind === 'rocket')
  const stockOf = (dt: { id: string }) => state.assets[dt.id] ?? 0
  const catCount = (list: typeof shortList) => list.reduce((a, dt) => a + stockOf(dt), 0)
  const catTitle = (label: string, list: typeof shortList) =>
    `${label}\n` +
    list.map((dt) => `${dt.name} · range ${dt.range} km · stock ${stockOf(dt)}`).join('\n')

  // About avab popupi ja paneb mängu pausile (kui juba pausis, jääb pausile)
  const openAbout = () => {
    if (state.started && !state.paused) store.togglePause()
    setAboutOpen(true)
  }

  // Uus stsenaarium: uus seed → uus kaart, linnad, sihtmärgid. Praegune progress
  // läheb kaotsi. Aeg on külmutatud, kuni mängija vajutab Start campaign.
  const newScenario = () => {
    const parsed = Number(seedInput)
    const seed =
      seedInput.trim() !== '' && Number.isFinite(parsed)
        ? Math.abs(Math.floor(parsed))
        : Math.floor(Math.random() * 1e9)
    setStore(new GameStore(seed, difficulty))
    setSelectedTargetId(null)
    setSelectedCityId(null)
    setAttackMissionId(null)
    setAboutOpen(false)
    setFobMode(false)
    setFobError(null)
    setSelectedFobId(null)
    setRelocatingFobId(null)
    setGameOverDismissed(false)
    shownMissionsRef.current.clear()
  }

  // FOB kaardil-klikk: relokatsioonirežiimis olemasoleva FOB-i liigutamine,
  // muidu uue FOB ehitamine. Vea korral jääb režiim aktiivseks.
  const placeFOB = (x: number, y: number) => {
    if (relocatingFobId) {
      const res = store.relocateFOB(relocatingFobId, x, y)
      if (res.ok) {
        setRelocatingFobId(null)
        setSelectedFobId(null)
        setFobError(null)
      } else {
        setFobError(res.error ?? 'Error')
      }
      return
    }
    const res = store.buildFOB(x, y)
    if (res.ok) {
      setFobMode(false)
      setFobError(null)
    } else {
      setFobError(res.error ?? 'Error')
    }
  }

  const selectedFob = selectedFobId
    ? (state.fobs.find((f) => f.id === selectedFobId) ?? null)
    : null
  const activeFobCount = state.fobs.filter((f) => !f.destroyed).length
  const fobLimit = maxFobs(state)
  const fobBuildSeconds = Math.round((FOB_BUILD_TICKS * SIM_TICK_MS) / 1000)
  const citiesHeld = state.cities.filter((c) => !c.destroyed).length

  // Tutorial briefing'u sulgemine (jäetakse meelde localStorage'sse)
  const dismissTutorial = () => {
    try {
      localStorage.setItem('dw_tutorial_v2', '1')
    } catch {
      /* ignore */
    }
    setTutorialOpen(false)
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
          if (tutorialOpen && !state.started) {
            dismissTutorial()
            break
          }
          if (aboutOpen) {
            setAboutOpen(false)
            break
          }
          if (state.gameOver && !gameOverDismissed) {
            setGameOverDismissed(true)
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
    [store, state.speed, state.gameOver, state.started, attackMissionId, aboutOpen, gameOverDismissed, tutorialOpen],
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
      }}
    >
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 16px',
          borderBottom: '1px solid var(--border)',
          gap: 12,
          flexWrap: 'wrap',
          background: 'var(--bg-panel)',
        }}
      >
        <h1 className="logo">
          <Crosshair size={22} strokeWidth={2.2} />
          DroneWars
          <span className="logo-version">v0.1</span>
        </h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label
            style={{ display: 'flex', alignItems: 'center', gap: 4 }}
            title={`Difficulty – enemy aggression. Recruit: grace period ${Math.round(DIFFICULTY.recruit.graceTicks / 10)}s, rarer attacks. Commander: relentless.`}
          >
            <span className="micro">Difficulty</span>
            <select
              data-focusable
              value={difficulty}
              disabled={state.started}
              onChange={(e) => {
                const d = e.target.value as Difficulty
                setDifficulty(d)
                store.setDifficulty(d)
              }}
              style={{ fontSize: 11, padding: '2px 4px' }}
            >
              <option value="recruit">Recruit</option>
              <option value="veteran">Veteran</option>
              <option value="commander">Commander</option>
            </select>
          </label>
          <input
            data-focusable
            type="text"
            inputMode="numeric"
            placeholder="Seed (optional)"
            title="Map seed – same seed = same map. Enter a number, then New scenario. Empty = random."
            value={seedInput}
            disabled={state.started}
            onChange={(e) => setSeedInput(e.target.value)}
            style={{ width: 110, fontSize: 11, padding: '3px 6px' }}
          />
          {!state.started && (
            <button
              data-focusable
              className="btn-primary"
              onClick={() => store.startCampaign()}
            >
              <Play size={14} /> Start campaign
            </button>
          )}
          <button data-focusable onClick={newScenario}>
            <RotateCcw size={14} /> New scenario
          </button>
          <button data-focusable onClick={openAbout}>
            <Info size={14} /> About
          </button>
          <SpeedControls state={state} onSpeed={(s) => store.setSpeed(s)} onTogglePause={() => store.togglePause()} />
        </div>
      </header>

      <nav
        style={{
          display: 'flex',
          gap: 4,
          padding: '6px 16px',
          borderBottom: '1px solid var(--border)',
          alignItems: 'center',
          flexWrap: 'wrap',
          background: 'var(--bg-panel)',
        }}
      >
        <button
          data-focusable
          className={`tab ${tab === 'map' ? 'active' : ''}`}
          onClick={() => setTab('map')}
        >
          <MapIcon size={15} /> Map
        </button>
        <button
          data-focusable
          className={`tab ${tab === 'command' ? 'active' : ''}`}
          onClick={() => setTab('command')}
        >
          <Crosshair size={15} /> Command Center
        </button>
        <button
          data-focusable
          className={`tab ${tab === 'rnd' ? 'active' : ''}`}
          onClick={() => setTab('rnd')}
        >
          <FlaskConical size={15} /> R&D
        </button>
        <button
          data-focusable
          className={`tab ${tab === 'cities' ? 'active' : ''}`}
          onClick={() => setTab('cities')}
        >
          <Building2 size={15} /> Cities
        </button>
        <span
          style={{
            marginLeft: 'auto',
            display: 'flex',
            gap: 18,
            alignItems: 'center',
          }}
        >
          <span
            className="micro"
            title="Front line position – destroy targets to push it east. WIN: destroy ALL enemy targets (every bridge, depot, HQ, airfield, SAM, radar, enemy FOB)"
            style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <Flag size={14} color="var(--amber)" />
            <span className="mono" style={{ fontSize: 13, color: 'var(--text)' }}>
              FRONT +{state.frontShift} km
            </span>
          </span>
          <span
            className="micro"
            title="LOSE: all 12 cities destroyed ends the campaign"
            style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <Building2 size={14} color={citiesHeld <= 3 ? 'var(--red)' : 'var(--blue)'} />
            <span
              className="mono"
              style={{ fontSize: 13, color: citiesHeld <= 3 ? 'var(--red)' : 'var(--text)' }}
            >
              CITIES {citiesHeld}/12
            </span>
          </span>
          <span
            title={catTitle('Short-range drones (≤1000 km)', shortList)}
            style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <Send size={15} color="var(--amber)" />
            <span className="mono" style={{ fontSize: 14, color: 'var(--text)' }}>
              {catCount(shortList)}
            </span>
          </span>
          <span
            title={catTitle('Long-range drones (>1000 km)', longList)}
            style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <Plane size={15} color="var(--amber)" />
            <span className="mono" style={{ fontSize: 14, color: 'var(--text)' }}>
              {catCount(longList)}
            </span>
          </span>
          <span
            title={catTitle('Rockets', rocketList)}
            style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <Rocket size={15} color="var(--amber)" />
            <span className="mono" style={{ fontSize: 14, color: 'var(--text)' }}>
              {catCount(rocketList)}
            </span>
          </span>
        </span>
      </nav>

      {!state.started && (
        <div className="banner banner-amber">
          <Clock size={15} />
          <span>
            Scenario ready – time is frozen. Explore the map and plan your first strikes, then
            press <strong>Start campaign</strong> in the header.
          </span>
        </div>
      )}

      <main className={tab === 'map' ? 'main-grid with-sidebar' : 'main-grid'}>
        <div style={{ overflow: 'auto' }}>
          {tab === 'map' ? (
            <MapView
              state={state}
              alpha={alpha}
              selectedTargetId={selectedTargetId}
              selectedCityId={selectedCityId}
              selectedFobId={selectedFobId}
              onSelectTarget={(id) => {
                setSelectedTargetId(id)
                setSelectedCityId(null)
                setSelectedFobId(null)
                setTab('command')
              }}
              onSelectCity={(id) => {
                setSelectedCityId(id)
                setSelectedTargetId(null)
                setSelectedFobId(null)
                setTab('command')
              }}
              onSelectFOB={(id) => {
                setSelectedFobId(id)
                setSelectedTargetId(null)
                setSelectedCityId(null)
              }}
              fobPlacementMode={fobMode || relocatingFobId !== null}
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
          ) : tab === 'rnd' ? (
            <ResearchPanel state={state} store={store} />
          ) : (
            <CitiesPanel
              state={state}
              onSelectCity={(id) => {
                setSelectedCityId(id)
                setSelectedTargetId(null)
                setSelectedFobId(null)
                setTab('command')
              }}
            />
          )}
        </div>
        {tab === 'map' && (
          <aside
          className="sidebar"
          style={{ display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}
        >
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 200 }}>
              <EventLog state={state} />
            </div>
            <ObjectivesPanel state={state} />
            <div style={{ maxHeight: 280, overflowY: 'auto' }}>
              {selectedFob && (
                <div className="panel" style={{ marginBottom: 6, padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ letterSpacing: '0.06em', textTransform: 'uppercase', fontSize: 13 }}>
                      {selectedFob.name}
                    </strong>
                    <button
                      data-focusable
                      onClick={() => setSelectedFobId(null)}
                      style={{ padding: '2px 6px' }}
                      title="Close"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div style={{ color: '#8fa3c8', fontSize: 12 }}>
                    {selectedFob.destroyed
                      ? 'DESTROYED'
                      : selectedFob.constructionTicks > 0
                        ? `Setting up… ${selectedFob.constructionTicks} ticks left`
                        : 'Operational'}{' '}
                    · HP {Math.round(selectedFob.hp)}/{selectedFob.maxHp}
                  </div>
                  {!selectedFob.destroyed && (
                    <button
                      data-focusable
                      onClick={() => {
                        setRelocatingFobId(selectedFob.id)
                        setFobMode(false)
                        setFobError(null)
                      }}
                      disabled={
                        selectedFob.constructionTicks > 0 || relocatingFobId === selectedFob.id
                      }
                      style={{ marginTop: 6, fontSize: 12 }}
                    >
                      <Move size={13} />
                      {relocatingFobId === selectedFob.id
                        ? 'Click map to place…'
                        : 'Relocate FOB'}
                    </button>
                  )}
                </div>
              )}
              <button
                data-focusable
                onClick={() => {
                  setFobMode((m) => !m)
                  setRelocatingFobId(null)
                  setFobError(null)
                }}
                disabled={!state.started || activeFobCount >= fobLimit}
                title={
                  !state.started
                    ? 'Start the campaign first'
                    : activeFobCount >= fobLimit
                      ? `FOB limit reached (${activeFobCount}/${fobLimit}) – destroy a FOB to free a slot`
                      : 'Place a new FOB on occupied territory'
                }
                style={{ marginBottom: 6, width: '100%', justifyContent: 'center' }}
              >
                {fobMode ? (
                  <>
                    <X size={14} /> Cancel FOB placement
                  </>
                ) : (
                  <>
                    <Plus size={14} /> Build FOB ({activeFobCount}/{fobLimit})
                  </>
                )}
              </button>
              {state.started &&
                !fobMode &&
                activeFobCount < fobLimit &&
                state.fobs.some((f) => f.destroyed) && (
                  <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 6 }}>
                    FOB lost – slot free ({activeFobCount}/{fobLimit}). Rebuild now to keep
                    short-range reach; the enemy prioritizes FOBs.
                  </div>
                )}
              {fobMode && (
                <div style={{ fontSize: 12, color: '#f0b429', marginBottom: 6 }}>
                  Click on the map in the green band east of the front line (within 400 km) to
                  place the FOB.
                </div>
              )}
              {relocatingFobId && (
                <div style={{ fontSize: 12, color: '#f0b429', marginBottom: 6 }}>
                  Click on the map in the green band to relocate {selectedFob?.name ?? 'FOB'} –
                  takes {fobBuildSeconds}s at 1x to set up there.
                </div>
              )}
              {fobError && (
                <div style={{ fontSize: 12, color: '#e05252', marginBottom: 6 }}>{fobError}</div>
              )}
              {state.retaliation && (
                <div style={{ color: 'var(--red)', fontWeight: 700, fontSize: 13, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldAlert size={15} /> RETALIATION IMMINENT – enemy wave forming against your launch area
                </div>
              )}
              {enemyInbound > 0 && (
                <div style={{ color: 'var(--red)', fontWeight: 700, fontSize: 13, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={15} /> {enemyInbound} enemy attack{enemyInbound > 1 ? 's' : ''} inbound
                </div>
              )}
              <h3 style={{ margin: '0 0 6px' }}>Active missions</h3>
              <OperationsPanel state={state} store={store} onShow3D={(id) => setAttackMissionId(id)} />
            </div>
          </aside>
        )}
      </main>

      {tutorialOpen && !state.started && !state.gameOver && (
        <ObjectivesOverlay
          onStart={() => {
            store.startCampaign()
            dismissTutorial()
          }}
          onExplore={dismissTutorial}
        />
      )}

      {aboutOpen && <AboutPopup onClose={() => setAboutOpen(false)} />}

      {state.gameOver && !gameOverDismissed && (
        <GameOverOverlay
          state={state}
          onNewScenario={newScenario}
          onClose={() => setGameOverDismissed(true)}
        />
      )}

      {state.gameOver && gameOverDismissed && (
        <div
          style={{
            position: 'fixed',
            top: 70,
            left: '50%',
            transform: 'translateX(-50%)',
            background: state.gameOver === 'victory' ? 'var(--amber)' : 'var(--red)',
            color: state.gameOver === 'victory' ? '#14100a' : '#fff',
            fontWeight: 'bold',
            padding: '6px 18px',
            zIndex: 40,
            pointerEvents: 'none',
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
          }}
        >
          {state.gameOver === 'victory' ? <Trophy size={15} /> : <Skull size={15} />}
          Campaign over – {state.gameOver === 'victory' ? 'victory' : 'defeat'} · New scenario to restart
        </div>
      )}

      {state.started && state.paused && (
        <div
          style={{
            position: 'fixed',
            top: 70,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--amber)',
            color: '#14100a',
            fontWeight: 'bold',
            padding: '6px 18px',
            borderRadius: 4,
            zIndex: 40,
            pointerEvents: 'none',
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
          }}
        >
          <Pause size={15} /> PAUSED – simulation frozen (P / Start to resume)
        </div>
      )}

      {attackMission && attackTarget && (
        <AttackScene mission={attackMission} target={attackTarget} onClose={() => setAttackMissionId(null)} />
      )}
    </div>
  )
}
