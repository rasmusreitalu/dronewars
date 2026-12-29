// ---------------------------------------------------------------------------
// Sündmus → heli kaardistus. Engine'i teated on sisemiselt ALATI inglise
// keeles (translateEvent tõlgib ainult kuvamiseks), seega mustrid töötavad
// mõlemas UI keeles. Dialoogi read mängivad inglise keeles ka ET versioonis
// (kasutaja otsus: ElevenLabs'i eesti keel ei kõla hästi).
// Puhas funktsioon – ühikutestitav ilma Audio API-ta.
// ---------------------------------------------------------------------------

export interface EventSound {
  sfx?: string // /audio/... fail (sfx bus)
  dialogue?: string // /audio/... fail (dialogue bus)
  /** Kui mõlemad olemas: kumba enne mängida (et ei kattuks ja mõlemast saaks aru) */
  order?: 'dialogue-first' | 'sfx-first'
}

const A = (f: string) => `/audio/${f}`

// Random variandid (kasutaja soov: sama rida ei korduks iga kord):
//  - launch → 5 varianti, tabamus → 3, R&D valmis → 2
const LAUNCH_LINES = [
  'dlg-en-confirmed.mp3',
  'dlg-en-orders-received.mp3',
  'dlg-en-yes-commander.mp3',
  'dlg-en-understood.mp3',
  'dlg-en-attack-launched.mp3',
]
const HIT_LINES = ['dlg-en-impact-confirmed.mp3', 'dlg-en-direct-hit.mp3', 'dlg-en-target-hit.mp3']
const RND_LINES = ['dlg-en-upgrade-complete.mp3', 'dlg-en-rnd-complete.mp3']

function pick(lines: string[], rng: () => number): string {
  return A(lines[Math.floor(rng() * lines.length) % lines.length])
}

/**
 * Kaardista engine'i sündmuseteade heli(de)ks. null = heli pole.
 * rng parameeter võimaldab deterministlikke teste; vaikimisi Math.random.
 */
export function soundsForEvent(message: string, rng: () => number = Math.random): EventSound | null {
  // Kampaania lõpp – kõigepealt (VICTORY/FAILED on unikaalsed)
  if (message.startsWith('VICTORY:')) return { dialogue: A('dlg-en-victory.mp3') }
  if (message.startsWith('CAMPAIGN FAILED:')) return { dialogue: A('dlg-en-defeat.mp3') }

  // Mängija tegevused
  if (message.startsWith('LAUNCH:')) {
    // Kasutaja reegel: kõigepealt dialoog, siis whoosh
    return { sfx: A('sfx-launch.mp3'), dialogue: pick(LAUNCH_LINES, rng), order: 'dialogue-first' }
  }
  if (message.startsWith('TARGET DESTROYED:')) {
    // Plahvatus enne, kinnitus pärast („Direct hit" pärast boom'i)
    return { sfx: A('sfx-explosion.mp3'), dialogue: pick(HIT_LINES, rng), order: 'sfx-first' }
  }
  if (message.startsWith('R&D complete:')) {
    return { dialogue: pick(RND_LINES, rng) }
  }
  if (message.includes('operational – drones can launch from here')) {
    return { dialogue: A('dlg-en-fob-operational.mp3') }
  }

  // Vaenlase tegevus / hoiatused
  if (message.startsWith('ENEMY FOB detected:')) {
    return { sfx: A('sfx-alarm.mp3'), dialogue: A('dlg-en-enemy-fob-detected.mp3'), order: 'sfx-first' }
  }
  if (
    message.startsWith('ENEMY ATTACK') ||
    message.startsWith('ENEMY RETALIATION') ||
    message.startsWith('ENEMY STRIKE INBOUND')
  ) {
    return { sfx: A('sfx-alarm.mp3'), dialogue: A('dlg-en-city-under-attack.mp3'), order: 'sfx-first' }
  }
  if (message.startsWith('ENEMY STRIKE on')) {
    return { sfx: A('sfx-explosion.mp3') }
  }
  // Linna kaotus: "Front line pushed back west (-60 km) – <nimi> lost"
  if (message.startsWith('Front line pushed back west') && message.endsWith(' lost')) {
    return { sfx: A('sfx-explosion.mp3'), dialogue: A('dlg-en-city-lost.mp3'), order: 'sfx-first' }
  }
  if (message.startsWith('FOB DESTROYED:')) {
    return { sfx: A('sfx-explosion.mp3') }
  }

  return null
}

// --- Testnuppude nimekirjad (audio settings screen) ---------------------------
export const DIALOGUE_FILES = [
  { src: A('dlg-en-confirmed.mp3'), label: 'Confirmed' },
  { src: A('dlg-en-orders-received.mp3'), label: 'Orders received' },
  { src: A('dlg-en-yes-commander.mp3'), label: 'Yes, commander' },
  { src: A('dlg-en-understood.mp3'), label: 'Understood' },
  { src: A('dlg-en-attack-launched.mp3'), label: 'Attack launched' },
  { src: A('dlg-en-impact-confirmed.mp3'), label: 'Impact confirmed' },
  { src: A('dlg-en-direct-hit.mp3'), label: 'Direct hit' },
  { src: A('dlg-en-target-hit.mp3'), label: 'Target hit' },
  { src: A('dlg-en-upgrade-complete.mp3'), label: 'Upgrade complete' },
  { src: A('dlg-en-rnd-complete.mp3'), label: 'R&D complete' },
  { src: A('dlg-en-city-under-attack.mp3'), label: 'City under attack!' },
  { src: A('dlg-en-city-lost.mp3'), label: 'City lost' },
  { src: A('dlg-en-fob-operational.mp3'), label: 'FOB operational' },
  { src: A('dlg-en-enemy-fob-detected.mp3'), label: 'Enemy FOB detected!' },
  { src: A('dlg-en-victory.mp3'), label: 'Victory' },
  { src: A('dlg-en-defeat.mp3'), label: 'Defeat' },
]

export const SFX_FILES = [
  { src: A('sfx-launch.mp3'), label: 'Launch' },
  { src: A('sfx-explosion.mp3'), label: 'Explosion' },
  { src: A('sfx-alarm.mp3'), label: 'Alarm' },
]
