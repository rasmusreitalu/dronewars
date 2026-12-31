import { Target } from '../../sim'

// Eelrenderdatud destruktsioonivideote allikad (Blender pipeline:
// tools/blender/). Eraldatud oma moodulisse, et nii DestructionScene kui
// preload-loogika saaksid sama nimekirja kasutada.
export const CINEMATICS: Partial<Record<Target['kind'], string>> = {
  airfield: '/cinematics/airfield-destroyed.mp4',
  bridge: '/cinematics/bridge-destroyed.mp4',
  sam: '/cinematics/sam-destroyed.mp4',
  depot: '/cinematics/depot-destroyed.mp4',
  radar: '/cinematics/radar-destroyed.mp4',
  command: '/cinematics/command-destroyed.mp4',
  fob: '/cinematics/fob-destroyed.mp4',
}

export const CITY_VIDEO = '/cinematics/city-destroyed.mp4'

export const ALL_CINEMATIC_SOURCES: string[] = [...Object.values(CINEMATICS), CITY_VIDEO]

let preloadStarted = false

/**
 * Laeb kõik destruktsioonivideod vaikselt brauseri HTTP cache'i.
 * Käivitatakse ÜKS kord sessiooni jooksul — App.tsx kutsub seda esimese
 * rünnaku väljalaskmisel, et modali avanedes oleks video juba cache'is
 * (hilisem <video> päring teeb siis vaid 304 revalidate'i).
 * Page load'i ajal EI laeta midagi — alles esimese launch'i järel.
 */
export function preloadCinematics(): void {
  if (preloadStarted || typeof fetch === 'undefined') return
  preloadStarted = true
  for (const src of ALL_CINEMATIC_SOURCES) {
    fetch(src).catch(() => {
      // vaikselt ebaõnnestub — modal mängib video siis on-demand
    })
  }
}
