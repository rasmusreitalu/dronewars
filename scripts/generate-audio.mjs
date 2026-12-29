// ElevenLabs assetide generaator DroneWars'i jaoks.
// Kasutamine:
//   node scripts/generate-audio.mjs voices            – listib saadaolevad hääled
//   node scripts/generate-audio.mjs sample <voiceId>  – 1 näidisdialoog + 4 sfx (kuulamiseks)
//   node scripts/generate-audio.mjs all <voiceId>     – kõik 20 faili (4 sfx + 8 EN + 8 ET)
//
// Võti loetakse .env failist (ELEVENLABS_API_KEY) – SEDA KUNAGI EI TRÜKITA.
// Failid lähevad public/audio/ kausta. Mäng ise EI kutsu ElevenLabs'i runtime'is.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'audio')
const API = 'https://api.elevenlabs.io/v1'

function loadKey() {
  const env = readFileSync(join(ROOT, '.env'), 'utf8')
  const line = env.split(/\r?\n/).find((l) => l.startsWith('ELEVENLABS_API_KEY='))
  if (!line) throw new Error('ELEVENLABS_API_KEY not found in .env')
  return line.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '')
}

const KEY = loadKey()
mkdirSync(OUT, { recursive: true })

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    ...options,
    headers: {
      'xi-api-key': KEY,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`API ${path} failed: ${res.status} ${text.slice(0, 300)}`)
  }
  return res
}

// --- Dialoogi read (EN + ET) -------------------------------------------------
const DIALOGUE = {
  en: {
    'mission-launched': 'Mission launched.',
    'target-destroyed': 'Target destroyed.',
    'city-under-attack': 'City under attack!',
    'city-lost': 'City lost.',
    'fob-operational': 'Forward operating base operational.',
    'enemy-fob-detected': 'Enemy F O B detected!',
    victory: 'Victory. Every enemy target destroyed.',
    defeat: 'Defeat. All cities lost.',
  },
  et: {
    'mission-launched': 'Missioon käivitatud.',
    'target-destroyed': 'Sihtmärk hävitatud.',
    'city-under-attack': 'Linn on rünnaku all!',
    'city-lost': 'Linn kaotatud.',
    'fob-operational': 'Eesmine tugipunkt on töövalmis.',
    'enemy-fob-detected': 'Vaenlase tugipunkt tuvastatud!',
    victory: 'Võit. Kõik vaenlase objektid on hävitatud.',
    defeat: 'Kaotus. Kõik linnad on kaotatud.',
  },
}

// --- Heliefektid (sound generation) -------------------------------------------
const SFX = {
  'sfx-click': 'short subtle sci-fi military interface UI click, clean digital tick',
  'sfx-launch': 'drone missile launch whoosh, rising airy propulsion sound, cinematic',
  'sfx-explosion': 'distant military explosion with low boom and debris, cinematic game sound',
  'sfx-alarm': 'urgent military alarm klaxon siren, two alternating tones, warning',
}

const MODEL_TTS = process.env.ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2'

// Hääled rollide kaupa (kasutaja valik):
//  - Operations Officer (mees, RP) – infoteated
//  - Tactical Control (naine, US) – hoiatused
const VOICES = {
  officer: 'qHRI5hjDKMrRBtbRn8EC', // Dronewars Operations Officer
  control: 'Ia0dKt4JfpTiBSXxpXuj', // Dronewars Tactical Control
}
const LINE_ROLE = {
  'mission-launched': 'officer',
  'target-destroyed': 'officer',
  'fob-operational': 'officer',
  victory: 'officer',
  defeat: 'officer',
  'city-under-attack': 'control',
  'city-lost': 'control',
  'enemy-fob-detected': 'control',
}

async function listVoices() {
  const res = await api('/voices')
  const data = await res.json()
  for (const v of data.voices ?? []) {
    const labels = v.labels ? Object.entries(v.labels).map(([k, val]) => `${k}:${val}`).join(', ') : ''
    console.log(`${v.voice_id}  ${v.name}  [${labels}]`)
  }
}

async function tts(text, voiceId, outFile) {
  const res = await api(`/text-to-speech/${voiceId}`, {
    method: 'POST',
    body: JSON.stringify({
      text,
      model_id: MODEL_TTS,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  })
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(join(OUT, outFile), buf)
  console.log(`  ✓ ${outFile} (${(buf.length / 1024).toFixed(0)} KB)`)
}

async function sfx(prompt, outFile) {
  const res = await api('/sound-generation', {
    method: 'POST',
    body: JSON.stringify({ text: prompt, duration_seconds: 2 }),
  })
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(join(OUT, outFile), buf)
  console.log(`  ✓ ${outFile} (${(buf.length / 1024).toFixed(0)} KB)`)
}

const [cmd] = process.argv.slice(2)

if (cmd === 'voices') {
  await listVoices()
} else if (cmd === 'sample') {
  console.log('Generating samples: 1 line per voice (EN + ET) + all 4 sfx…')
  await tts(DIALOGUE.en['mission-launched'], VOICES.officer, 'sample-en-officer.mp3')
  await tts(DIALOGUE.et['mission-launched'], VOICES.officer, 'sample-et-officer.mp3')
  await tts(DIALOGUE.en['city-under-attack'], VOICES.control, 'sample-en-control.mp3')
  await tts(DIALOGUE.et['city-under-attack'], VOICES.control, 'sample-et-control.mp3')
  for (const [name, prompt] of Object.entries(SFX)) {
    await sfx(prompt, `${name}.mp3`)
  }
  console.log('Samples done – listen in dev build, then run: node scripts/generate-audio.mjs all')
} else if (cmd === 'all') {
  console.log(`Generating all dialogue (model: ${MODEL_TTS}) + sfx…`)
  for (const lang of ['en', 'et']) {
    for (const [name, text] of Object.entries(DIALOGUE[lang])) {
      await tts(text, VOICES[LINE_ROLE[name]], `dlg-${lang}-${name}.mp3`)
    }
  }
  for (const [name, prompt] of Object.entries(SFX)) {
    const file = `${name}.mp3`
    // sfx on juba sample'iga genereeritud – genereeri uuesti ainult kui puudub
    try {
      readFileSync(join(OUT, file))
      console.log(`  – ${file} juba olemas, jätan vahele`)
    } catch {
      await sfx(prompt, file)
    }
  }
  console.log('All done.')
} else {
  console.log('usage: voices | sample | all')
}
