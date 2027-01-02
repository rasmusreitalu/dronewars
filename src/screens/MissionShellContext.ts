import { createContext, useContext } from 'react'

// ---------------------------------------------------------------------------
// MissionShellContext – common shell'i poolt scenario screen'ile antavad
// väärtused (scenario nimi + pause menu avamine). Nii ei pea generic
// Screen komponendi props'e iga stsenaariumi jaoks laiendama.
// ---------------------------------------------------------------------------

export interface MissionShellValue {
  scenarioName: string
  onOpenPauseMenu: () => void
}

export const MissionShellContext = createContext<MissionShellValue>({
  scenarioName: '',
  onOpenPauseMenu: () => {},
})

export const useMissionShell = (): MissionShellValue => useContext(MissionShellContext)
