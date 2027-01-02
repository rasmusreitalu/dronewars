import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { scenarioRegistry } from './scenarios'
import { canTransition } from './scenarios/types'
import type { MissionResult, MissionSession, ShellPhase } from './scenarios/types'
import { ScenarioSelectScreen } from './screens/ScenarioSelectScreen'
import { BriefingScreen } from './screens/BriefingScreen'
import { DebriefingScreen } from './screens/DebriefingScreen'
import { MissionShellContext } from './screens/MissionShellContext'
import { PauseMenu } from './ui/PauseMenu'
import { ObjectivesOverlay } from './ui/ObjectivesOverlay'
import { AudioSettingsOverlay } from './ui/AudioSettingsOverlay'
import { AboutPopup } from './ui/AboutPopup'
import { useGameInput } from './input/useGameInput'
import { confirmFocus, moveFocus } from './input/FocusManager'
import type { GameAction } from './input/actions'
import { audio } from './audio/audio'
import { useI18n } from './i18n'
import type { Difficulty } from './sim'

// ---------------------------------------------------------------------------
// DW-MISSION-001 SHELL – common runtime, mis omab:
//  - menu/briefing navigeerimist (phase machine, valideeritud siirded)
//  - session'i elutsüklit (täpselt ÜKS session + ÜKS clock korraga)
//  - pause/confirmation flow'd, tulemuse käitlemist, safe disposal'i
// Scenario omab reegleid ja andmeid (registry + adapter). Shell EI tohi
// key'edida loogikat konkreetse stsenaariumi ID järgi – capability lipud
// ja explicit interface'id (MissionSession) on ainus kontaktpind.
// ---------------------------------------------------------------------------

export default function App() {
  const { t, lang } = useI18n()
  const [phase, setPhase] = useState<ShellPhase>('selection')
  const [scenarioId, setScenarioId] = useState<string | null>(null)
  const [session, setSession] = useState<MissionSession | null>(null)
  const [result, setResult] = useState<MissionResult | null>(null)
  const [menuError, setMenuError] = useState<string | null>(null)
  const [introOpen, setIntroOpen] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [lastDifficulty, setLastDifficulty] = useState<Difficulty>('veteran')

  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const sessionRef = useRef(session)
  sessionRef.current = session
  const startingRef = useRef(false) // double-click guard loading'u ajal
  const resultCommittedRef = useRef(false) // tulemus commit'itakse ÜKS kord
  const pausedByMenuRef = useRef(false) // kas menu pausi sim'i ise

  const transition = useCallback((to: ShellPhase) => {
    setPhase((p) => {
      if (!canTransition(p, to)) {
        console.warn(`[shell] invalid transition ${p} -> ${to} ignored`)
        return p
      }
      return to
    })
  }, [])

  const scenario = scenarioId ? scenarioRegistry.get(scenarioId) : undefined
  const scenarioName = scenario ? scenario.card.name[lang] : ''

  // --- Navigeerimine -------------------------------------------------------
  const openBriefing = useCallback(
    (id: string) => {
      const def = scenarioRegistry.get(id)
      if (!def) {
        // Tundmatu ID → recovery menu'sse veateatega
        setMenuError(t('menu.errorUnknown'))
        return
      }
      setMenuError(null)
      setScenarioId(id)
      transition('briefing')
    },
    [t, transition],
  )

  const backToSelection = useCallback(() => {
    setMenuError(null)
    transition('selection')
  }, [transition])

  // --- Session'i elutsükkel ------------------------------------------------
  const startMission = useCallback(
    (difficulty: Difficulty, seed: number | null) => {
      if (startingRef.current) return // double invocation guard
      const def = scenarioId ? scenarioRegistry.get(scenarioId) : undefined
      if (!def) {
        setMenuError(t('menu.errorUnknown'))
        transition('selection')
        return
      }
      startingRef.current = true
      setMenuError(null)
      transition('loading')
      const useSeed = seed ?? Math.floor(Math.random() * 1e9)
      // Väike viide: loading faas on päriselt nähtav ja guard jõuab rakenduda
      window.setTimeout(() => {
        try {
          const s = def.createSession({ difficulty, seed: useSeed })
          resultCommittedRef.current = false
          setResult(null)
          setSession(s)
          setLastDifficulty(difficulty)
          transition('running')
        } catch (e) {
          console.error('[shell] createSession failed', e)
          setMenuError(t('menu.errorLoad'))
          setSession(null)
          transition('selection')
        } finally {
          startingRef.current = false
        }
      }, 30)
    },
    [scenarioId, t, transition],
  )

  const disposeSession = useCallback(() => {
    const s = sessionRef.current
    if (s) s.dispose()
    sessionRef.current = null
    setSession(null)
  }, [])

  const quitToSelection = useCallback(() => {
    disposeSession()
    setResult(null)
    resultCommittedRef.current = false
    transition('selection')
  }, [disposeSession, transition])

  const restartMission = useCallback(() => {
    disposeSession()
    setResult(null)
    resultCommittedRef.current = false
    startMission(lastDifficulty, null)
  }, [disposeSession, startMission, lastDifficulty])

  // --- Tulemuse käitlemine (commit'itakse ÜKS kord) -------------------------
  useEffect(() => {
    if (!session || (phase !== 'running' && phase !== 'paused')) return
    const check = () => {
      if (resultCommittedRef.current) return
      const r = session.getResult(lang)
      if (r) {
        resultCommittedRef.current = true
        setResult(r)
        transition('finished')
      }
    }
    const unsub = session.subscribe(check)
    check()
    return unsub
  }, [session, phase, lang, transition])

  // --- Pause menu -----------------------------------------------------------
  const openPauseMenu = useCallback(() => {
    const s = sessionRef.current
    if (phaseRef.current !== 'running' || !s) return
    pausedByMenuRef.current = s.isPaused ? !s.isPaused() : true
    s.pause?.()
    transition('paused')
  }, [transition])

  const resumeFromPause = useCallback(() => {
    const s = sessionRef.current
    if (s && pausedByMenuRef.current) s.resume?.()
    pausedByMenuRef.current = false
    transition('running')
  }, [transition])

  // --- Menu keyboard/gamepad nav (running faasis on CampaignScreen'i oma) ---
  const onMenuAction = useCallback(
    (action: GameAction) => {
      const p = phaseRef.current
      if (p === 'running') return // in-mission input kuulub CampaignScreen'ile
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
          if (settingsOpen) {
            setSettingsOpen(false)
            break
          }
          if (aboutOpen) {
            setAboutOpen(false)
            break
          }
          if (p === 'selection' && introOpen) {
            setIntroOpen(false)
            break
          }
          if (p === 'briefing') {
            backToSelection()
            break
          }
          if (p === 'paused') {
            resumeFromPause()
            break
          }
          break
        default:
          break
      }
    },
    [settingsOpen, aboutOpen, introOpen, backToSelection, resumeFromPause],
  )
  useGameInput({ onAction: onMenuAction })

  // --- Dev test hook (ainult DEV) -------------------------------------------
  useEffect(() => {
    if (import.meta.env.DEV) {
      ;(window as any).__dwShell = {
        getPhase: () => phaseRef.current,
        getScenarioId: () => scenarioId,
        hasSession: () => sessionRef.current !== null,
        openBriefing: (id: string) => openBriefing(id),
      }
    }
  }, [scenarioId, openBriefing])

  // --- Render ---------------------------------------------------------------
  let screen: ReactNode
  if (phase === 'selection') {
    screen = (
      <ScenarioSelectScreen
        scenarios={scenarioRegistry.list()}
        error={menuError}
        onOpen={openBriefing}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />
    )
  } else if (phase === 'briefing' && scenario) {
    screen = (
      <BriefingScreen
        def={scenario}
        onBack={backToSelection}
        onStart={startMission}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />
    )
  } else if (phase === 'loading') {
    screen = (
      <div
        data-testid="loading-screen"
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg)',
          color: 'var(--amber)',
          fontSize: 18,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        {t('loading.title')}
      </div>
    )
  } else if ((phase === 'running' || phase === 'paused') && session) {
    screen = (
      <MissionShellContext.Provider value={{ scenarioName, onOpenPauseMenu: openPauseMenu }}>
        <session.Screen session={session} />
      </MissionShellContext.Provider>
    )
  } else if (phase === 'finished' && result && scenario && session) {
    screen = (
      <DebriefingScreen
        result={result}
        scenarioName={scenarioName}
        difficulty={session.difficulty}
        durationMs={Date.now() - session.startedAtMs}
        onRetry={restartMission}
        onSelect={quitToSelection}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />
    )
  } else {
    // Taaste: ootuamatu olek → tagasi valikusse (unknown ID / load failure recovery)
    screen = (
      <ScenarioSelectScreen
        scenarios={scenarioRegistry.list()}
        error={menuError}
        onOpen={openBriefing}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />
    )
  }

  return (
    <>
      {screen}
      {/* Intro briefing page load'il selection'i peal – sim EI käivitu.
          Üks Continue nupp (omaniku otsus); helivalikud alati enne mängu. */}
      {phase === 'selection' && introOpen && (
        <ObjectivesOverlay
          onContinue={() => {
            audio.start() // kasutaja žest – muusika käivitub kui SEES
            setIntroOpen(false)
          }}
        />
      )}
      {phase === 'paused' && session && (
        <PauseMenu
          scenarioName={scenarioName}
          hud={session.getHud(lang)}
          onResume={resumeFromPause}
          onRestart={restartMission}
          onQuit={quitToSelection}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {settingsOpen && <AudioSettingsOverlay onClose={() => setSettingsOpen(false)} />}
      {aboutOpen && <AboutPopup onClose={() => setAboutOpen(false)} />}
    </>
  )
}
