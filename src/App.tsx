import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { GameStore, useGameSnapshot } from './game/store'
import { useGameLoop } from './game/useGameLoop'
import { useGameInput } from './input/useGameInput'
import { confirmFocus, moveFocus } from './input/FocusManager'
import { GameAction } from './input/actions'
import { MapView } from './render/map2d/MapView'
import { AttackScene } from './render/scene3d/AttackScene'
import { DestructionScene } from './render/scene3d/DestructionScene'
import { preloadCinematics } from './render/scene3d/cinematics'
import { setAnimationsEnabled, useAnimationsEnabled } from './render/scene3d/animationSettings'
import { TargetListPanel } from './ui/TargetListPanel'
import { MissionPanel } from './ui/MissionPanel'
import { OverlayPanel } from './ui/OverlayPanel'
import { EventLog } from './ui/EventLog'
import { OperationsPanel } from './ui/OperationsPanel'
import { SpeedControls } from './ui/SpeedControls'
import { AboutPopup } from './ui/AboutPopup'
import { ResearchPanel } from './ui/ResearchPanel'
import { CityPanel } from './ui/CityPanel'
import { FOB_BUILD_TICKS, SIM_TICK_MS, maxFobs } from './sim'
import type { Difficulty } from './sim'
import {
  AlertTriangle,
  Building2,
  Crosshair,
  Flag,
  FlaskConical,
  Info,
  Move,
  Pause,
  Plane,
  Play,
  Plus,
  RotateCcw,
  Rocket,
  Send,
  Settings,
  ShieldAlert,
  Skull,
  Target as TargetIcon,
  Trophy,
  X,
} from 'lucide-react'
import { GameOverOverlay } from './ui/GameOverOverlay'
import { NewScenarioPopup } from './ui/NewScenarioPopup'
import { ObjectivesOverlay } from './ui/ObjectivesOverlay'
import { ObjectivesPanel } from './ui/ObjectivesPanel'
import { CitiesPanel } from './ui/CitiesPanel'
import { AudioSettingsOverlay } from './ui/AudioSettingsOverlay'
import { audio } from './audio/audio'
import { soundsForEvent } from './audio/eventSounds'
import { translateError, useI18n } from './i18n'

const SPEEDS = [1, 2, 4, 8]

export default function App() {
  const { t, lang, setLang } = useI18n()
  const [store, setStore] = useState(() => new GameStore(Math.floor(Math.random() * 1e9)))
  const { state, alpha, version } = useGameSnapshot(store)
  useGameLoop(store)

  // E2E/browser regression test hook (REVIEW-002B): exposes store for Playwright.
  // Vite dev HMR timestamps create separate module instances, so prototype
  // patching from tests is unreliable. Dev-only, harmless in production build.
  useEffect(() => {
    if (import.meta.env.DEV) {
      ;(window as any).__dwStore = store
      ;(window as any).__dwState = () => store.getSnapshot().state
    }
  }, [store])

  // Raskusaste (uus stsenaarium valib popup'is koos seed'iga)
  const [difficulty, setDifficulty] = useState<Difficulty>('veteran')

  // Map-first: kaart on ALATI mounted ja võtab kogu vasaku/keskmise pinna.
  // Kõik abipaneelid (Targets, Objectives, Cities, R&D) avanevad overlay'na;
  // paremal on detailid + FOB + missioonid + event log.
  const [rightOpen, setRightOpen] = useState(true)
  const [overlay, setOverlay] = useState<'targets' | 'objectives' | 'cities' | 'rnd' | null>(null)
  const [scenarioPopupOpen, setScenarioPopupOpen] = useState(false)
  const [langMenuOpen, setLangMenuOpen] = useState(false)

  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null)
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null)
  const [attackMissionId, setAttackMissionId] = useState<string | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [fobMode, setFobMode] = useState(false)
  const [fobError, setFobError] = useState<string | null>(null)
  const [selectedFobId, setSelectedFobId] = useState<string | null>(null)
  const [relocatingFobId, setRelocatingFobId] = useState<string | null>(null)
  const [gameOverDismissed, setGameOverDismissed] = useState(false)
  // Intro briefing kuvatakse ALATI page load'il (playtesti kriitiline parandus:
  // varem peitis localStorage 'dw_tutorial_v2' selle pärast esimest korda ära –
  // nüüd saab helivalikud alati enne mängu algust teha). Heli EI käivitu
  // page load'il – alles kasutaja nupuvajutuse peale (audio.start()).
  const [tutorialOpen, setTutorialOpen] = useState(true)
  const [audioOpen, setAudioOpen] = useState(false)
  const shownMissionsRef = useRef<Set<string>>(new Set())

  // 3D RÜNNAKUVAADE AJUTISELT VÄLJAS (owner'i soov):
  // "korista praegu ajutiselt ära 3d rünnakute näitamine kui assetid sihtmärgini
  //  jõuavad. toome need hiljem tagasi parendatud kujul ainult nende sündmuste
  //  jaoks kui rünnakuga mingi objekt maha tõmmatakse."
  // Auto-open effect on kommenteeritud välja — AttackScene kood jääb alles
  // hilisemaks taastamiseks (ainult TARGET DESTROYED sündmuste jaoks).
  // TODO(re-enable): taasta ainult target.destroyed ülemineku tuvastamisel,
  // mitte iga 'attacking'/'completed' missiooni pealt.
  /*
  useEffect(() => {
    for (const m of state.missions) {
      if (m.side !== 'player') continue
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
  })
  */

  // 3D DESTRUKTSIANIMATSIOON (owner'i soov): kuvatakse AINULT siis, kui
  // vaenlase objekt hävitatakse (state.targets destroyed üleminek — need on
  // kõik mängija põhjustatud). Järjekord mitme samaaegse hävituse jaoks.
  // Välja lülitatav akna paremast ülanurgast VÕI seadete popup'ist.
  const animationsEnabled = useAnimationsEnabled()
  const [destructionQueue, setDestructionQueue] = useState<{ type: 'target' | 'city'; id: string }[]>([])
  const seenDestroyedRef = useRef<Set<string>>(new Set())
  const seenCitiesRef = useRef<Set<string>>(new Set())
  const lastSeedRef = useRef<number | null>(null)
  // Owner'i soov: mäng pannakse animatsiooni ajaks PAUSILE ja jätkatakse
  // pärast akna sulgemist (OK/ack) — AINULT kui mäng enne jooksis (kui
  // kasutaja oli juba ise pausinud, jääb pausile). See kõrvaldab ka
  // jõnksutamise peamise põhjuse: pausil store EI emiteeri → React ei
  // renderda modali taga iga frame → animatsioon mängib sujuvalt.
  const resumeAfterDestructionRef = useRef(false)
  const prevQueueLenRef = useRef(0)

  useEffect(() => {
    // Uus kampaania (uus seed või tick nullitud) → nullime jälgimise
    if (lastSeedRef.current !== state.map.seed || state.tick === 0) {
      lastSeedRef.current = state.map.seed
      seenDestroyedRef.current = new Set(state.targets.filter((tt) => tt.destroyed).map((tt) => tt.id))
      seenCitiesRef.current = new Set(state.cities.filter((c) => c.destroyed).map((c) => c.id))
      setDestructionQueue([])
      resumeAfterDestructionRef.current = false
      prevQueueLenRef.current = 0
      return
    }
    // Vaenlase objektid (mida MÄNGIJA hävitab) — ainult enne mängu lõppu
    const newTargets: { type: 'target'; id: string }[] = []
    for (const tt of state.targets) {
      if (tt.destroyed && !seenDestroyedRef.current.has(tt.id)) {
        seenDestroyedRef.current.add(tt.id)
        if (animationsEnabled && !state.gameOver && state.started) newTargets.push({ type: 'target', id: tt.id })
      }
    }
    // Oma linnad (mida VAENLANE hävitab) — ka game over'i hetkel, et
    // viimase linna kaotuse modal näidataks ENNE game over ekraani
    const newCities: { type: 'city'; id: string }[] = []
    for (const c of state.cities) {
      if (c.destroyed && !seenCitiesRef.current.has(c.id)) {
        seenCitiesRef.current.add(c.id)
        if (animationsEnabled && state.started) newCities.push({ type: 'city', id: c.id })
      }
    }
    const newly = [...newTargets, ...newCities]
    if (newly.length > 0) {
      // Esimese akna avanemisel pausi mäng (kui see jooksis ja pole veel läbi)
      if (destructionQueue.length === 0 && !state.gameOver) {
        if (!state.paused) {
          resumeAfterDestructionRef.current = true
          store.togglePause()
        } else {
          resumeAfterDestructionRef.current = false // kasutaja pausis ise enne
        }
      }
      // max 8 akent järjekorras — ülejäänud jäävad event log'i
      setDestructionQueue((q) => [...q, ...newly].slice(-8))
    }
    // Mängu lõpp → target-kirjed kustutatakse; city-kirjed JÄÄVAD,
    // et kaotuse modal saaks enne game over ekraani näidata
    if (state.gameOver) {
      setDestructionQueue((q) => (q.some((e) => e.type === 'target') ? q.filter((e) => e.type === 'city') : q))
    }
  })

  // Kui järjekord tühjeneb (viimane aken suleti) → jätka mängu, kui see
  // enne animatsiooni jooksis. NB: ref'i EI tohi nullida lihtsalt len===0
  // pealt — sama render'i closure näeb veel vana tühja järjekorda hetkel,
  // kui paus alles algatati (see kustutaks ref'i enne modali avanemist).
  useEffect(() => {
    const len = destructionQueue.length
    if (prevQueueLenRef.current > 0 && len === 0) {
      // Järjekord JUST tühjenes
      if (resumeAfterDestructionRef.current && !state.gameOver && state.paused) {
        store.togglePause()
      }
      resumeAfterDestructionRef.current = false
    }
    prevQueueLenRef.current = len
  })

  const destructionEntry = destructionQueue[0] ?? null
  const destructionTarget =
    destructionEntry?.type === 'target'
      ? (state.targets.find((tt) => tt.id === destructionEntry.id) ?? null)
      : null
  const destructionCity =
    destructionEntry?.type === 'city'
      ? (state.cities.find((c) => c.id === destructionEntry.id) ?? null)
      : null

  // Kas on ootel linna kaotuse modal (või kohe tekkiv) — game over ekraan
  // ootab, kuni see on kinnitatud. Animatsioonide väljalülitamisel ei oota.
  const cityLossPending =
    animationsEnabled &&
    (destructionQueue.some((e) => e.type === 'city') ||
      state.cities.some((c) => c.destroyed && !seenCitiesRef.current.has(c.id)))

  // Kui järjekorra esimest objekti enam ei eksisteeri, eemalda see
  useEffect(() => {
    if (destructionEntry && !destructionTarget && !destructionCity) {
      setDestructionQueue((q) => q.slice(1))
    }
  })

  // Esimese rünnaku väljalaskmine → lae destruktsioonivideod vaikselt
  // brauseri cache'i, et modali avanedes oleks video kohe valmis.
  // Page load'i ajal EI laeta midagi; preload käivib ühe korra sessioonis
  // (mooduli taseme guard) ja droonil on niigi minutid lennuaega.
  const firstLaunchPreloadRef = useRef(false)
  useEffect(() => {
    if (!firstLaunchPreloadRef.current && state.started && state.missions.length > 0) {
      firstLaunchPreloadRef.current = true
      preloadCinematics()
    }
  })

  // Stabiilsed callback'id — DestructionScene on memo'itud, et 3D alam puu
  // ei renderduks uuesti iga App render'i peale (sujuva animatsiooni jaoks)
  const closeDestruction = useCallback(() => setDestructionQueue((q) => q.slice(1)), [])
  const disableDestruction = useCallback(() => {
    setAnimationsEnabled(false)
    setDestructionQueue([])
  }, [])

  // DW09: kui relokeeritav FOB hävib (või kaob), tühista relokatsioonirežiim
  useEffect(() => {
    if (relocatingFobId) {
      const fob = state.fobs.find((f) => f.id === relocatingFobId)
      if (!fob || fob.destroyed) {
        setRelocatingFobId(null)
        setFobError(null)
      }
    }
  })

  const attackMission = attackMissionId
    ? (state.missions.find((m) => m.id === attackMissionId) ?? null)
    : null
  const attackTarget = attackMission
    ? (state.targets.find((t2) => t2.id === attackMission.targetId) ?? null)
    : null

  const enemyInbound = state.missions.filter(
    (m) => m.side === 'enemy' && (m.status === 'enroute' || m.status === 'attacking'),
  ).length

  // Reaalajas assetite seis kategooriate kaupa – uueneb, kui toodetakse juurde
  // või missioonidega ära kulutatakse (App renderdub iga snapshot'i pealt uuesti).
  const shortList = state.droneTypes.filter((dt) => dt.kind !== 'rocket' && dt.range <= 1000)
  const longList = state.droneTypes.filter((dt) => dt.kind !== 'rocket' && dt.range > 1000)
  const rocketList = state.droneTypes.filter((dt) => dt.kind === 'rocket')
  const stockOf = (dt: { id: string }) => state.assets[dt.id] ?? 0
  const catCount = (list: typeof shortList) => list.reduce((a, dt) => a + stockOf(dt), 0)
  const catTitle = (label: string, list: typeof shortList) =>
    `${label}\n` +
    list
      .map((dt) => t('nav.stockLine', { name: dt.name, range: dt.range, stock: stockOf(dt) }))
      .join('\n')

  // About avab popupi ja paneb mängu pausile (kui juba pausis, jääb pausile)
  const openAbout = () => {
    if (state.started && !state.paused) store.togglePause()
    setAboutOpen(true)
  }

  // Uus stsenaarium: popup'is valitud raskusaste + seed (tühi = juhuslik)
  const createScenario = (seed: number | null, diff: Difficulty) => {
    setDifficulty(diff)
    setStore(new GameStore(seed ?? Math.floor(Math.random() * 1e9), diff))
    setSelectedTargetId(null)
    setSelectedCityId(null)
    setAttackMissionId(null)
    setAboutOpen(false)
    setFobMode(false)
    setFobError(null)
    setSelectedFobId(null)
    setRelocatingFobId(null)
    setGameOverDismissed(false)
    setOverlay(null)
    setScenarioPopupOpen(false)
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

  // Valiku käitlejad – detailid avanevad paremas paneelis, kaart jääb nähtavaks
  const selectTarget = (id: string | null) => {
    setSelectedTargetId(id)
    if (id) {
      setSelectedCityId(null)
      setSelectedFobId(null)
      setRightOpen(true)
    }
  }
  const selectCity = (id: string | null) => {
    setSelectedCityId(id)
    if (id) {
      setSelectedTargetId(null)
      setSelectedFobId(null)
      setRightOpen(true)
    }
  }
  const selectFob = (id: string | null) => {
    setSelectedFobId(id)
    if (id) {
      setSelectedTargetId(null)
      setSelectedCityId(null)
      setRightOpen(true)
    }
  }

  const selectedFob = selectedFobId
    ? (state.fobs.find((f) => f.id === selectedFobId) ?? null)
    : null
  const selectedTarget = selectedTargetId
    ? (state.targets.find((t2) => t2.id === selectedTargetId) ?? null)
    : null
  const selectedCity = selectedCityId
    ? (state.cities.find((c) => c.id === selectedCityId) ?? null)
    : null
  const activeFobCount = state.fobs.filter((f) => !f.destroyed).length
  const fobLimit = maxFobs(state)
  const fobBuildSeconds = Math.round((FOB_BUILD_TICKS * SIM_TICK_MS) / 1000)
  const citiesHeld = state.cities.filter((c) => !c.destroyed).length

  // Vertikaalse vasaku sakiriba nupp (ikoon + väike silt, ülalt alla loetav)
  const railBtnStyle = (active: boolean) =>
    ({
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 3,
      padding: '8px 2px',
      width: '100%',
      fontSize: 9,
      letterSpacing: '0.04em',
      background: active ? 'rgba(240, 180, 41, 0.08)' : 'transparent',
      color: active ? 'var(--amber)' : 'var(--text-dim)',
      border: 'none',
      borderLeft: active ? '2px solid var(--amber)' : '2px solid transparent',
      clipPath: 'none',
    }) as const
  const railButton = (active: boolean, onClick: () => void, icon: ReactNode, label: string) => (
    <button data-focusable onClick={onClick} title={label} style={railBtnStyle(active)}>
      {icon}
      <span>{label}</span>
    </button>
  )

  // Intro briefing'u sulgemine – EI jäeta enam localStorage'sse meelde
  // (briefing peab iga page load'il uuesti ilmuma, et helivalikud saaks teha)
  const dismissTutorial = () => {
    setTutorialOpen(false)
  }

  const onAction = useCallback(
    (action: GameAction) => {
      store.notifyInteraction()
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
          if (audioOpen) {
            setAudioOpen(false)
            break
          }
          if (langMenuOpen) {
            setLangMenuOpen(false)
            break
          }
          if (scenarioPopupOpen) {
            setScenarioPopupOpen(false)
            break
          }
          if (tutorialOpen && !state.started) {
            dismissTutorial()
            break
          }
          if (overlay) {
            setOverlay(null)
            break
          }
          if (aboutOpen) {
            setAboutOpen(false)
            break
          }
          // DW09: Esc/B tühistab alati FOB relokatsiooni- ja ehitusrežiimi
          if (relocatingFobId) {
            setRelocatingFobId(null)
            setFobError(null)
            break
          }
          if (fobMode) {
            setFobMode(false)
            setFobError(null)
            break
          }
          if (state.gameOver && !gameOverDismissed && !cityLossPending) {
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
    [store, state.speed, state.gameOver, state.started, attackMissionId, aboutOpen, gameOverDismissed, tutorialOpen, overlay, langMenuOpen, scenarioPopupOpen, audioOpen, relocatingFobId, fobMode, cityLossPending],
  )

  useGameInput({ onAction })

  // --- Heli sündmustele -------------------------------------------------------
  // Engine'i teated on sisemiselt alati EN – mustrid töötavad mõlemas UI keeles.
  // Dialoogi read mängivad inglise keeles ka ET versioonis (kasutaja otsus).
  const seenEventsRef = useRef<Set<string>>(new Set())
  const audioInitRef = useRef(false)
  useEffect(() => {
    // Uus stsenaarium (uus store) – nulli jälgimine, et tick'id ei kollideeruks
    seenEventsRef.current.clear()
    audioInitRef.current = false
  }, [store])
  useEffect(() => {
    const seen = seenEventsRef.current
    if (!audioInitRef.current) {
      // Esimene render: märgi olemasolevad sündmused nähtuks – EI mängi neid
      // page load'il (heli ainult uutele sündmustele)
      audioInitRef.current = true
      for (const e of state.events) seen.add(`${e.tick}|${e.message}`)
      return
    }
    if (seen.size > 400) seen.clear()
    for (const e of state.events) {
      const key = `${e.tick}|${e.message}`
      if (seen.has(key)) continue
      seen.add(key)
      const s = soundsForEvent(e.message)
      if (s?.dialogue && s?.sfx) {
        // Järjekord väldib kattumist: launch = dialoog→whoosh (kasutaja reegel),
        // teised paarid = sfx→dialoog (nt plahvatus→„Direct hit")
        if (s.order === 'dialogue-first') audio.playDialogueThenSfx(s.dialogue, s.sfx)
        else audio.playSfxThenDialogue(s.sfx, s.dialogue)
      } else if (s?.sfx) audio.playSfx(s.sfx)
      else if (s?.dialogue) audio.playDialogue(s.dialogue)
    }
    // NB: TAHTLIKULT ilma deps massiivita – store muteerib state.events
    // massiivi kohapeal (viide ei muutu), seega [state.events] dep ei
    // käivitaks effect'i kunagi uute sündmuste peale. Iga emit = uus
    // snapshot = render = see effect; seen-set välistab topeltmängimise.
  })

  // Sisendid, mis ei lähe action'ite kaudu – lähtestavad auto-pausi taimeri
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
          padding: '6px 12px',
          borderBottom: '1px solid var(--border)',
          gap: 12,
          flexWrap: 'wrap',
          background: 'var(--bg-panel)',
        }}
      >
        <h1 className="logo">
          <Crosshair size={18} strokeWidth={2.2} />
          DroneWars
          <span className="logo-version">v0.4</span>
        </h1>
        {/* Hoiatused header'i keskel – AINULT ÜKS (viimane = enemyInbound võidab,
            muidu retaliation), laius piiratud ja tekst ellipsisega, et nuppude
            rida ei läheks kunagi paigast (omaniku soov). Alla 1280px laiuse
            peidab CSS hoiatused täielikult (.header-warnings styles.css-is). */}
        {(state.retaliation || enemyInbound > 0) && (
          <div className="header-warnings">
            {enemyInbound > 0 ? (
              <span className="header-warning">
                <AlertTriangle size={14} className="header-warning-icon" />
                <span className="header-warning-text">
                  {t('sidebar.enemyInbound', {
                    n: enemyInbound,
                    s: enemyInbound > 1 ? t('sidebar.enemyInboundPlural') : '',
                  })}
                </span>
              </span>
            ) : (
              <span className="header-warning">
                <ShieldAlert size={14} className="header-warning-icon" />
                <span className="header-warning-text">{t('sidebar.retaliation')}</span>
              </span>
            )}
          </div>
        )}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {!state.started && (
            <button
              data-focusable
              className="btn-primary"
              onClick={() => store.startCampaign()}
              title={t('banner.scenarioReady')}
            >
              <Play size={12} /> {t('header.startCampaign')}
            </button>
          )}
          <button data-focusable onClick={() => setScenarioPopupOpen(true)}>
            <RotateCcw size={12} /> {t('header.newScenario')}
          </button>
          <button data-focusable onClick={openAbout}>
            <Info size={12} /> {t('header.about')}
          </button>
          <SpeedControls state={state} onSpeed={(s) => store.setSpeed(s)} onTogglePause={() => store.togglePause()} />
          {/* Seaded: hammasratta ikoon avab popup'i (heli + 3D animatsioonid) */}
          <button
            data-focusable
            onClick={() => setAudioOpen(true)}
            title={t('settings.title')}
            style={{ padding: '4px 8px', display: 'flex', alignItems: 'center' }}
          >
            <Settings size={14} color={audio.getSettings().musicOn ? 'var(--amber)' : 'var(--text-dim)'} />
          </button>
          {/* Keelevalik: üks nupp (näitab aktiivset keelt), klikk avab dropdown'i */}
          <div style={{ position: 'relative' }}>
            <button
              data-focusable
              onClick={() => setLangMenuOpen((v) => !v)}
              className="mono"
              style={{ fontSize: 11, padding: '4px 8px', fontWeight: 700 }}
              title={t('header.language')}
            >
              {lang.toUpperCase()}
            </button>
            {langMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: 4,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  zIndex: 80,
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border-bright)',
                  padding: 4,
                }}
              >
                {(['en', 'et'] as const).map((l) => (
                  <button
                    key={l}
                    data-focusable
                    onClick={() => {
                      setLang(l)
                      setLangMenuOpen(false)
                    }}
                    className="mono"
                    style={{
                      fontSize: 11,
                      padding: '4px 10px',
                      fontWeight: 700,
                      background: lang === l ? 'var(--amber)' : 'transparent',
                      color: lang === l ? '#14100a' : 'var(--text)',
                    }}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Map-first: vasakul vertikaalne sakiriba, keskel kaart, paremal abipaneel */}
      <main className="map-first-grid">
        <div className="left-rail">
          {railButton(
            overlay === 'targets',
            () => setOverlay(overlay === 'targets' ? null : 'targets'),
            <Crosshair size={16} />,
            t('nav.targets'),
          )}
          {railButton(rightOpen, () => setRightOpen((v) => !v), <TargetIcon size={16} />, t('nav.details'))}
          {railButton(
            overlay === 'rnd',
            () => setOverlay(overlay === 'rnd' ? null : 'rnd'),
            <FlaskConical size={16} />,
            t('nav.rnd'),
          )}
          {/* Objectives jääb järjekorras viimaseks */}
          {railButton(
            overlay === 'objectives',
            () => setOverlay(overlay === 'objectives' ? null : 'objectives'),
            <Flag size={16} />,
            t('obj.title'),
          )}
          {/* Cities: vasak alumine nurk – ainult ikoon + count, tooltip "Cities left" */}
          <button
            data-focusable
            onClick={() => setOverlay(overlay === 'cities' ? null : 'cities')}
            title={t('nav.citiesLeft', { a: citiesHeld, b: state.cities.length })}
            style={{ ...railBtnStyle(overlay === 'cities'), marginTop: 'auto' }}
          >
            <Building2 size={16} color={citiesHeld <= 3 ? 'var(--red)' : 'var(--blue)'} />
            <span
              className="mono"
              style={{ fontSize: 11, color: citiesHeld <= 3 ? 'var(--red)' : 'var(--text)' }}
            >
              {citiesHeld}/{state.cities.length}
            </span>
          </button>
        </div>
        <section className="center-col">
          {/* MapView on alati mounted – vaateasend ja zoom säilivad */}
          <MapView
            state={state}
            alpha={alpha}
            version={version}
            selectedTargetId={selectedTargetId}
            selectedCityId={selectedCityId}
            selectedFobId={selectedFobId}
            onSelectTarget={selectTarget}
            onSelectCity={selectCity}
            onSelectFOB={selectFob}
            fobPlacementMode={fobMode || relocatingFobId !== null}
            onPlaceFOB={placeFOB}
          />
        </section>

        {rightOpen && (
          <aside className="right-panel">
            {/* Assetite varude ülevaade – Mission Planning'u peal */}
            <div
              className="panel"
              style={{ padding: '6px 10px', display: 'flex', gap: 16, alignItems: 'center', flexShrink: 0 }}
            >
              <span
                title={catTitle(t('nav.shortRange'), shortList)}
                style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Send size={14} color="var(--amber)" />
                <span className="mono" style={{ fontSize: 13, color: 'var(--text)' }}>
                  {catCount(shortList)}
                </span>
              </span>
              <span
                title={catTitle(t('nav.longRange'), longList)}
                style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Plane size={14} color="var(--amber)" />
                <span className="mono" style={{ fontSize: 13, color: 'var(--text)' }}>
                  {catCount(longList)}
                </span>
              </span>
              <span
                title={catTitle(t('nav.rockets'), rocketList)}
                style={{ cursor: 'help', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Rocket size={14} color="var(--amber)" />
                <span className="mono" style={{ fontSize: 13, color: 'var(--text)' }}>
                  {catCount(rocketList)}
                </span>
              </span>
            </div>
            {/* Valitud objekti/linna/FOB detailid – TÄISKÕRGUSEL, ilma sisemise scrollita
                (playtest: launch nupp peab olema näha ilma kerimata) */}
            <div style={{ flexShrink: 0 }}>
              {selectedFob ? (
                <div className="panel" style={{ padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ letterSpacing: '0.06em', textTransform: 'uppercase', fontSize: 13 }}>
                      {selectedFob.name}
                    </strong>
                    <button
                      data-focusable
                      onClick={() => {
                        setSelectedFobId(null)
                        // DW09: X tühistab ka relokatsioonirežiimi
                        if (relocatingFobId === selectedFobId) {
                          setRelocatingFobId(null)
                          setFobError(null)
                        }
                      }}
                      style={{ padding: '2px 6px' }}
                      title={t('sidebar.close')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div style={{ color: '#8fa3c8', fontSize: 12 }}>
                    {selectedFob.destroyed
                      ? t('sidebar.fobDestroyed')
                      : selectedFob.constructionTicks > 0
                        ? t('sidebar.fobSettingUp', { n: selectedFob.constructionTicks })
                        : t('sidebar.fobOperational')}{' '}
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
                        selectedFob.constructionTicks > 0 || relocatingFobId === selectedFobId
                      }
                      style={{ marginTop: 6, fontSize: 12 }}
                    >
                      <Move size={13} />
                      {relocatingFobId === selectedFob.id
                        ? t('sidebar.relocateActive')
                        : t('sidebar.relocateFob')}
                    </button>
                  )}
                </div>
              ) : selectedCity ? (
                <CityPanel state={state} store={store} city={selectedCity} />
              ) : (
                <MissionPanel state={state} store={store} target={selectedTarget} version={version} />
              )}
            </div>

            {/* FOB ehituse juhtimine (paremal) */}
            <div className="panel" style={{ padding: 10, flexShrink: 0 }}>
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
                    ? t('sidebar.buildFobTitleStart')
                    : activeFobCount >= fobLimit
                      ? t('sidebar.buildFobTitleLimit', { a: activeFobCount, b: fobLimit })
                      : t('sidebar.buildFobTitleOk')
                }
                style={{ marginBottom: 6, width: '100%', justifyContent: 'center' }}
              >
                {fobMode ? (
                  <>
                    <X size={14} /> {t('sidebar.cancelFob')}
                  </>
                ) : (
                  <>
                    <Plus size={14} /> {t('sidebar.buildFob', { a: activeFobCount, b: fobLimit })}
                  </>
                )}
              </button>
              {state.started &&
                !fobMode &&
                activeFobCount < fobLimit &&
                state.fobs.some((f) => f.destroyed) && (
                  <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 6 }}>
                    {t('sidebar.fobLost', { a: activeFobCount, b: fobLimit })}
                  </div>
                )}
              {fobMode && (
                <div style={{ fontSize: 12, color: '#f0b429', marginBottom: 6 }}>
                  {t('sidebar.fobPlacementHint')}
                </div>
              )}
              {relocatingFobId && (
                <div style={{ fontSize: 12, color: '#f0b429', marginBottom: 6 }}>
                  {t('sidebar.relocateHint', {
                    name: selectedFob?.name ?? 'FOB',
                    s: fobBuildSeconds,
                  })}
                </div>
              )}
              {fobError && (
                <div style={{ fontSize: 12, color: '#e05252', marginBottom: 6 }}>
                  {translateError(fobError, lang)}
                </div>
              )}
            </div>

            {/* Aktiivsed missioonid – annab ruumi, kui missiooni planeerimine on pikk */}
            <div style={{ maxHeight: 170, overflowY: 'auto', flexShrink: 1, minHeight: 60 }}>
              <h3 style={{ margin: '0 0 6px' }}>{t('sidebar.activeMissions')}</h3>
              {/* 3D rünnakuvaade ajutiselt väljas (owner'i soov) — onShow3D prop
                  eemaldatud, seega OperationsPanel'i 3D nupp ei renderdu.
                  AttackScene kood jääb alles hilisemaks taastamiseks. */}
              <OperationsPanel state={state} store={store} />
            </div>

            {/* Event log – paremal, võtab ülejäänud kõrguse (võib kahaneda) */}
            <div style={{ flex: 1, minHeight: 100 }}>
              <EventLog state={state} />
            </div>
          </aside>
        )}
      </main>

      {/* Abipaneelid overlay'na kaardi peal */}
      {overlay === 'targets' && (
        <OverlayPanel
          title={
            <>
              <Crosshair size={14} /> {t('cc.title')}
            </>
          }
          onClose={() => setOverlay(null)}
          width={560}
        >
          <TargetListPanel
            state={state}
            selectedTargetId={selectedTargetId}
            onSelectTarget={(id) => {
              selectTarget(id)
              if (id) setOverlay(null)
            }}
          />
        </OverlayPanel>
      )}
      {overlay === 'objectives' && (
        <OverlayPanel
          title={
            <>
              <Flag size={14} /> {t('obj.title')}
            </>
          }
          onClose={() => setOverlay(null)}
          width={480}
        >
          <ObjectivesPanel state={state} />
        </OverlayPanel>
      )}
      {overlay === 'cities' && (
        <OverlayPanel
          title={
            <>
              <Building2 size={14} /> {t('cities.title')}
            </>
          }
          onClose={() => setOverlay(null)}
        >
          <CitiesPanel
            state={state}
            onSelectCity={(id) => {
              selectCity(id)
              setOverlay(null)
            }}
          />
        </OverlayPanel>
      )}
      {overlay === 'rnd' && (
        <OverlayPanel
          title={
            <>
              <FlaskConical size={14} /> {t('rnd.title')}
            </>
          }
          onClose={() => setOverlay(null)}
          width={780}
        >
          <ResearchPanel state={state} store={store} />
        </OverlayPanel>
      )}

      {scenarioPopupOpen && (
        <NewScenarioPopup
          initialDifficulty={difficulty}
          onCreate={(seed, diff) => {
            audio.start() // kasutaja žest – muusika võib nüüd käivituda (kui SEES)
            createScenario(seed, diff)
          }}
          onClose={() => setScenarioPopupOpen(false)}
        />
      )}

      {tutorialOpen && !state.started && !state.gameOver && (
        <ObjectivesOverlay
          onStart={() => {
            audio.start() // kasutaja žest – muusika käivitub kui SEES (V4 esmalt)
            store.startCampaign()
            dismissTutorial()
          }}
          onExplore={() => {
            audio.start()
            dismissTutorial()
          }}
        />
      )}

      {audioOpen && <AudioSettingsOverlay onClose={() => setAudioOpen(false)} />}

      {aboutOpen && <AboutPopup onClose={() => setAboutOpen(false)} />}

      {state.gameOver && !gameOverDismissed && !cityLossPending && (
        <GameOverOverlay
          state={state}
          onNewScenario={() => {
            // DW07: peida Game Over ENNE New Scenario avamist – muidu jääb
            // uus dialoog Game Over'i taha (z-index konflikt, nupp ei kliki)
            setGameOverDismissed(true)
            setScenarioPopupOpen(true)
          }}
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
          {t('banner.campaignOver', {
            result: t(state.gameOver === 'victory' ? 'banner.victory' : 'banner.defeat'),
          })}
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
          <Pause size={15} /> {t('banner.paused')}
        </div>
      )}

      {attackMission && attackTarget && (
        <AttackScene mission={attackMission} target={attackTarget} onClose={() => setAttackMissionId(null)} />
      )}

      {/* 3D destruktsioonianimatsioon — AINULT hävitatud vaenlase objektide jaoks */}
      {destructionTarget && (
        <DestructionScene
          key={destructionTarget.id}
          target={destructionTarget}
          onClose={closeDestruction}
          onDisable={disableDestruction}
        />
      )}
      {destructionCity && (
        <DestructionScene
          key={destructionCity.id}
          city={{ id: destructionCity.id, name: destructionCity.name }}
          onClose={closeDestruction}
          onDisable={disableDestruction}
        />
      )}
    </div>
  )
}
