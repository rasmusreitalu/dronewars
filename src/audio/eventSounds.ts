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
}

const A = (f: string) => `/audio/${f}`

/** Kaardista engine'i sündmuseteade heli(de)ks. null = heli pole. */
export function soundsForEvent(message: string): EventSound | null {
  // Kampaania lõpp – kõigepealt (VICTORY/FAILED on unikaalsed)
  if (message.startsWith('VICTORY:')) return { dialogue: A('dlg-en-victory.mp3') }
  if (message.startsWith('CAMPAIGN FAILED:')) return { dialogue: A('dlg-en-defeat.mp3') }

  // Mängija tegevused
  if (message.startsWith('LAUNCH:')) {
    return { sfx: A('sfx-launch.mp3'), dialogue: A('dlg-en-mission-launched.mp3') }
  }
  if (message.startsWith('TARGET DESTROYED:')) {
    return { sfx: A('sfx-explosion.mp3'), dialogue: A('dlg-en-target-destroyed.mp3') }
  }
  if (message.includes('operational – drones can launch from here')) {
    return { dialogue: A('dlg-en-fob-operational.mp3') }
  }

  // Vaenlase tegevus / hoiatused
  if (message.startsWith('ENEMY FOB detected:')) {
    return { sfx: A('sfx-alarm.mp3'), dialogue: A('dlg-en-enemy-fob-detected.mp3') }
  }
  if (
    message.startsWith('ENEMY ATTACK') ||
    message.startsWith('ENEMY RETALIATION') ||
    message.startsWith('ENEMY STRIKE INBOUND')
  ) {
    return { sfx: A('sfx-alarm.mp3'), dialogue: A('dlg-en-city-under-attack.mp3') }
  }
  if (message.startsWith('ENEMY STRIKE on')) {
    return { sfx: A('sfx-explosion.mp3') }
  }
  // Linna kaotus: "Front line pushed back west (-60 km) – <nimi> lost"
  if (message.startsWith('Front line pushed back west') && message.endsWith(' lost')) {
    return { sfx: A('sfx-explosion.mp3'), dialogue: A('dlg-en-city-lost.mp3') }
  }
  if (message.startsWith('FOB DESTROYED:')) {
    return { sfx: A('sfx-explosion.mp3') }
  }

  return null
}
