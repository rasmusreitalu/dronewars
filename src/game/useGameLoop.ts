import { useEffect } from 'react'
import { GameStore } from './store'

// Põhitsükkel: requestAnimationFrame → store.advance(dt) → sim tick'id → renderdus.
// Loop'i haldus on store'i sees (startLoop/stopLoop), et oleks garaneeritud
// täpselt üks loop ka StrictMode'i ja HMR-i korral.
export function useGameLoop(store: GameStore): void {
  useEffect(() => {
    store.startLoop()
    return () => store.stopLoop()
  }, [store])
}
