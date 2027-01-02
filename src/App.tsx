import { useState } from 'react'
import { GameStore, useGameSnapshot } from './game/store'
import { CampaignScreen } from './screens/CampaignScreen'
import { NewScenarioPopup } from './ui/NewScenarioPopup'
import { ObjectivesOverlay } from './ui/ObjectivesOverlay'
import { audio } from './audio/audio'
import type { Difficulty } from './sim'

// DW-MISSION-001 vaheetapp (commit A): App omab veel store'i loomist,
// New Scenario popup'i ja intro briefing'ut; kogu in-mission UI on CampaignScreen'is.
// Järgmine samm (commit B): shell phase machine + scenario registry.
export default function App() {
  const [store, setStore] = useState(() => new GameStore(Math.floor(Math.random() * 1e9)))
  const { state } = useGameSnapshot(store)
  const [epoch, setEpoch] = useState(0)
  const [difficulty, setDifficulty] = useState<Difficulty>('veteran')
  const [scenarioPopupOpen, setScenarioPopupOpen] = useState(false)
  // Intro briefing kuvatakse ALATI page load'il (playtesti kriitiline parandus:
  // helivalikud saaks alati enne mängu algust teha). State on SIIN, mitte
  // CampaignScreen'is – muidu remount (uus stsenaarium) näitaks seda uuesti.
  const [tutorialOpen, setTutorialOpen] = useState(true)

  const createScenario = (seed: number | null, diff: Difficulty) => {
    setDifficulty(diff)
    setStore(new GameStore(seed ?? Math.floor(Math.random() * 1e9), diff))
    setEpoch((e) => e + 1) // remount CampaignScreen – puhas UI state (ei pärita stale state'i)
    setScenarioPopupOpen(false)
  }

  return (
    <>
      <CampaignScreen
        key={epoch}
        store={store}
        onNewScenario={() => setScenarioPopupOpen(true)}
        tutorialOpen={tutorialOpen}
        onDismissTutorial={() => setTutorialOpen(false)}
      />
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
            setTutorialOpen(false)
          }}
          onExplore={() => {
            audio.start()
            setTutorialOpen(false)
          }}
        />
      )}
    </>
  )
}
