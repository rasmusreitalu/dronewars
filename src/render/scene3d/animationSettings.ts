import { useSyncExternalStore } from 'react'

// ---------------------------------------------------------------------------
// 3D destruktsiooni-animatsioonide seade (owner'i soov REVIEW-002C järel):
// animatsioon kuvatakse AINULT siis, kui vaenlase objekt hävitatakse.
// Seade püsib localStorage's ('dw_animations_v1'), vaikimisi SEES.
// Saab välja lülitada: hävitusakna paremast ülanurgast VÕI seadete popup'ist.
// ---------------------------------------------------------------------------

export const ANIMATIONS_STORAGE_KEY = 'dw_animations_v1'

type Listener = () => void

function readInitial(): boolean {
  try {
    const raw = localStorage.getItem(ANIMATIONS_STORAGE_KEY)
    if (raw === null) return true // vaikimisi sees
    return raw === 'true'
  } catch {
    return true
  }
}

let enabled = readInitial()
const listeners = new Set<Listener>()

export function getAnimationsEnabled(): boolean {
  return enabled
}

export function setAnimationsEnabled(v: boolean): void {
  if (enabled === v) return
  enabled = v
  try {
    localStorage.setItem(ANIMATIONS_STORAGE_KEY, String(v))
  } catch {
    /* ignore */
  }
  for (const fn of listeners) fn()
}

function subscribe(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useAnimationsEnabled(): boolean {
  return useSyncExternalStore(subscribe, getAnimationsEnabled, () => true)
}
