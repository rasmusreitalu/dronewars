import { useSyncExternalStore } from 'react'
import { audio, type AudioSettings } from './audio'

// React side audio manager'iga: settings + current track muutuste peale re-render.
export function useAudioSettings(): AudioSettings {
  return useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.getSettings(),
  )
}

export function useCurrentTrackName(): string {
  return useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.getCurrentTrackName(),
  )
}
