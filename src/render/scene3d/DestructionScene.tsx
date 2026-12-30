import { Canvas, useFrame } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { VideoOff } from 'lucide-react'
import { Target } from '../../sim'
import { KIND_LABEL, pickAckLine, pickCityAckLine, pickCityLossLine, pickDestructionLine, useI18n } from '../../i18n'

// ---------------------------------------------------------------------------
// DESTRUCTION SCENE (owner'i soov): kuvatakse AINULT siis, kui vaenlase
// objekt hävitatakse (TARGET DESTROYED). Akna ülesehitus:
//   üleval    – rändom hävitusteade sihtmärgi tüübi kohta
//   keskel    – animatsioon (max ~5 s)
//   all       – nupp rändom kinnitustekstiga
//   paremal üleval – "Disable animations" nupp
//
// ANIMATSIOONI ALLIKAS: owner kiitis heaks suuna A — eelrenderdatud video
// (Blender, tools/blender/), mitte proseduraalne three.js. Kõik 7 sihtmärgi
// tüüpi on kaetud (CINEMATICS kaart allpool); generic three.js placeholder
// on alles ainult tundmatu tüübi varuvariandiks.
//
// Mäng pannakse animatsiooni ajaks pausile ja jätkatakse pärast ack-nuppu
// (App.tsx). Video on mute — helid tulevad mängu enda audio-süsteemist.
// ---------------------------------------------------------------------------

interface Props {
  target?: Target
  /** City mode: oma linna kaotus vaenlase kätte — sombrne toon, oma video. */
  city?: { id: string; name: string }
  onClose: () => void
  onDisable: () => void
}

// Eelrenderdatud videod sihtmärgi tüübi kohta (Blender pipeline:
// tools/blender/airfield_cinematic.py + kind_cinematics.py + cinematic_lib.py).
// Kõik 7 tüüpi on kaetud; puuduva faili korral brauser lihtsalt ei mängi
// videot (poster jääb mustaks) — generic three.js placeholder on varuvariant
// ainult tundmatu tüübi jaoks.
const CINEMATICS: Partial<Record<Target['kind'], string>> = {
  airfield: '/cinematics/airfield-destroyed.mp4',
  bridge: '/cinematics/bridge-destroyed.mp4',
  sam: '/cinematics/sam-destroyed.mp4',
  depot: '/cinematics/depot-destroyed.mp4',
  radar: '/cinematics/radar-destroyed.mp4',
  command: '/cinematics/command-destroyed.mp4',
  fob: '/cinematics/fob-destroyed.mp4',
}

// --- Generic placeholder teiste tüüpide jaoks (TODO(kind-animations)) ---------

function makeSmokeTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.35)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

function Fireball({ position, start, size }: { position: [number, number, number]; start: number; size: number }) {
  const core = useRef<THREE.Mesh>(null)
  const mid = useRef<THREE.Mesh>(null)
  const outer = useRef<THREE.Mesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const light = useRef<THREE.PointLight>(null)

  useFrame((state) => {
    const t = state.clock.elapsedTime - start
    const active = t >= 0 && t < 1.6
    for (const m of [core.current, mid.current, outer.current, ring.current]) {
      if (m) m.visible = active
    }
    if (light.current) light.current.visible = active
    if (!active) return
    const p = Math.min(1, t / 1.1)
    if (core.current) {
      core.current.scale.setScalar(size * (0.3 + p * 1.1))
      ;(core.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p * 1.5)
    }
    if (mid.current) {
      mid.current.scale.setScalar(size * (0.5 + p * 2.0))
      ;(mid.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - p)
    }
    if (outer.current) {
      outer.current.scale.setScalar(size * (0.8 + p * 2.6))
      ;(outer.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.45 - p * 0.4)
    }
    if (ring.current) {
      const rp = Math.min(1, t / 0.7)
      ring.current.scale.setScalar(size * (1 + rp * 7))
      ;(ring.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 - rp * 0.6)
    }
    if (light.current) light.current.intensity = 90 * size * Math.max(0, 1 - p * 1.3)
  })

  return (
    <group position={position}>
      <mesh ref={core}>
        <sphereGeometry args={[1, 20, 20]} />
        <meshBasicMaterial color="#fff3c4" transparent opacity={1} depthWrite={false} />
      </mesh>
      <mesh ref={mid}>
        <sphereGeometry args={[1, 20, 20]} />
        <meshBasicMaterial color="#ff9a3c" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh ref={outer}>
        <sphereGeometry args={[1, 16, 16]} />
        <meshBasicMaterial color="#3a3230" transparent opacity={0.45} depthWrite={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -position[1] + 0.06, 0]}>
        <ringGeometry args={[0.9, 1.1, 40]} />
        <meshBasicMaterial color="#ffd9a0" transparent opacity={0.6} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <pointLight ref={light} color="#ffb055" intensity={0} distance={60} decay={2} />
    </group>
  )
}

function Debris({ blasts }: { blasts: { pos: [number, number, number]; t: number; size: number }[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const COUNT = 150
  const parts = useMemo(() => {
    const arr = []
    let seed = 7
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < COUNT; i++) {
      const b = blasts[i % blasts.length]
      const angle = rnd() * Math.PI * 2
      const speed = 3 + rnd() * 9 * b.size
      arr.push({
        origin: b.pos,
        spawn: b.t + rnd() * 0.15,
        vx: Math.cos(angle) * speed * (0.4 + rnd() * 0.6),
        vy: 4 + rnd() * 8 * b.size,
        vz: Math.sin(angle) * speed * (0.4 + rnd() * 0.6),
        wx: (rnd() - 0.5) * 12,
        wy: (rnd() - 0.5) * 12,
        wz: (rnd() - 0.5) * 12,
        size: 0.06 + rnd() * 0.16,
        color: new THREE.Color().setHSL(0.08, 0.1 + rnd() * 0.2, 0.18 + rnd() * 0.25),
      })
    }
    return arr
  }, [blasts])

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const settled = useMemo(() => new Float32Array(COUNT * 3), [])

  useFrame((state) => {
    if (!mesh.current) return
    const t = state.clock.elapsedTime
    for (let i = 0; i < COUNT; i++) {
      const p = parts[i]
      const age = t - p.spawn
      if (age < 0) {
        dummy.position.set(0, -100, 0)
        dummy.scale.setScalar(0)
        dummy.updateMatrix()
        mesh.current.setMatrixAt(i, dummy.matrix)
        continue
      }
      let x: number, y: number, z: number
      const si = i * 3
      if (settled[si + 1] > 0) {
        const st = settled[si + 1]
        const slide = Math.max(0, age - st)
        x = settled[si] + p.vx * 0.25 * Math.max(0, 1 - slide * 2) * slide
        z = settled[si + 2] + p.vz * 0.25 * Math.max(0, 1 - slide * 2) * slide
        y = p.size * 0.5
      } else {
        x = p.origin[0] + p.vx * age
        y = p.origin[1] + p.vy * age - 4.9 * age * age
        z = p.origin[2] + p.vz * age
        if (y <= p.size * 0.5 && age > 0.05) {
          settled[si] = x
          settled[si + 1] = age
          settled[si + 2] = z
          y = p.size * 0.5
        }
      }
      dummy.position.set(x, Math.max(y, p.size * 0.5), z)
      dummy.rotation.set(p.wx * age, p.wy * age, p.wz * age)
      const fade = Math.max(0, 1 - Math.max(0, age - 3.5) / 1.5)
      dummy.scale.setScalar(p.size * fade)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
      mesh.current.setColorAt(i, p.color)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="#8a8378" roughness={0.9} />
    </instancedMesh>
  )
}

function SmokePlumes({ texture }: { texture: THREE.Texture }) {
  const sprites = useMemo(() => {
    const arr: { mat: THREE.SpriteMaterial; base: [number, number, number]; spawn: number; rise: number; drift: [number, number]; maxScale: number }[] = []
    let seed = 13
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texture,
        color: new THREE.Color().setHSL(0.05, 0.05, 0.16 + rnd() * 0.1),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      arr.push({
        mat,
        base: [(rnd() - 0.5) * 3, 0.5, (rnd() - 0.5) * 3],
        spawn: 0.8 + i * 0.12 + rnd() * 0.1,
        rise: 1.1 + rnd() * 0.9,
        drift: [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5],
        maxScale: 2.2 + rnd() * 2.2,
      })
    }
    return arr
  }, [texture])

  const refs = useRef<(THREE.Sprite | null)[]>([])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    sprites.forEach((s, i) => {
      const sp = refs.current[i]
      if (!sp) return
      const age = t - s.spawn
      if (age < 0) {
        sp.visible = false
        return
      }
      sp.visible = true
      sp.position.set(s.base[0] + s.drift[0] * age, s.base[1] + s.rise * age, s.base[2] + s.drift[1] * age)
      const sc = 0.6 + age * 1.1
      sp.scale.setScalar(Math.min(sc, s.maxScale))
      s.mat.opacity = 0.32 * Math.max(0, 1 - age / 5.5) * Math.min(1, age * 3)
    })
  })

  return (
    <group>
      {sprites.map((s, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          material={s.mat}
          visible={false}
        />
      ))}
    </group>
  )
}

function CameraRig() {
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const angle = 0.6 + t * 0.1
    const radius = 30 + Math.min(6, t * 1.2)
    const d = t - 0.8
    const shake = d >= 0 && d < 0.6 ? 1 - d / 0.6 : 0
    const sx = Math.sin(t * 47) * shake * 0.5
    const sy = Math.sin(t * 61 + 1.3) * shake * 0.5
    state.camera.position.set(Math.sin(angle) * radius + sx, 15 + sy, Math.cos(angle) * radius)
    state.camera.lookAt(0, 2, 0)
  })
  return null
}

function GenericSceneContent({ smokeTexture }: { smokeTexture: THREE.Texture }) {
  const blasts = useMemo(() => [{ pos: [0, 1, 0] as [number, number, number], t: 0.8, size: 1.6 }], [])
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#8fa8d8', '#3d4a2d', 0.5]} />
      <directionalLight position={[10, 15, 5]} intensity={1.1} />
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#3d4a2d" />
      </mesh>
      <mesh position={[0, 1, 0]}>
        <boxGeometry args={[4, 2, 3]} />
        <meshStandardMaterial color="#6a6a5a" />
      </mesh>
      {blasts.map((b, i) => (
        <Fireball key={i} position={b.pos} start={b.t} size={b.size} />
      ))}
      <Debris blasts={blasts} />
      <SmokePlumes texture={smokeTexture} />
      <CameraRig />
    </>
  )
}

// --- Akna komponent ------------------------------------------------------------
// memo: mäng on animatsiooni ajal pausil, aga kasutaja tegevused võivad siiski
// emiteerida — memo + stabiilsed callback'id hoiavad alam puu renderdamast
// uuesti (jõnksutamise vältimine).
export const DestructionScene = memo(function DestructionScene({ target, city, onClose, onDisable }: Props) {
  const { t, lang } = useI18n()
  const cityMode = !!city
  const kindLabel = target ? KIND_LABEL[lang][target.kind] : ''
  // Rändom tekstid valitakse ÜKS kord akna avanemisel
  const { line, ack } = useMemo(() => {
    const r1 = Math.random()
    const r2 = Math.random()
    if (city) {
      return { line: pickCityLossLine(lang, city.name, r1), ack: pickCityAckLine(lang, r2) }
    }
    return { line: pickDestructionLine(lang, target!.kind, r1), ack: pickAckLine(lang, r2) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const smokeTexture = useMemo(() => makeSmokeTexture(), [])
  const videoSrc = cityMode ? '/cinematics/city-destroyed.mp4' : target ? CINEMATICS[target.kind] : undefined
  const headerName = city ? city.name : target?.name ?? ''
  const headerKind = cityMode ? '' : kindLabel
  const modalKey = city ? city.id : target?.id

  return (
    <div
      data-modal
      data-destruction-modal
      {...(cityMode ? { 'data-destr-city': 'true' } : {})}
      style={{
        position: 'fixed',
        inset: 0,
        background: '#05080f',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 60,
      }}
    >
      {/* Parem ülanurk: animatsioonide väljalülitamine */}
      <div style={{ position: 'absolute', top: 10, right: 12, zIndex: 5 }}>
        <button
          data-focusable
          data-destr-disable
          onClick={onDisable}
          title={t('destr.disable')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            padding: '6px 12px',
            borderColor: 'var(--red)',
            color: 'var(--red)',
          }}
        >
          <VideoOff size={14} /> {t('destr.disable')}
        </button>
      </div>

      {/* Üleval: rändom hävitusteade */}
      <div style={{ textAlign: 'center', padding: '18px 16px 6px' }}>
        <div className="micro" style={{ color: 'var(--red)', letterSpacing: '0.2em' }}>
          {cityMode ? t('destr.cityLostLabel') : t('destr.destroyedLabel')} — {headerName}{' '}
          {headerKind ? <span style={{ color: 'var(--text-dim)' }}>({headerKind})</span> : null}
        </div>
        <div
          data-destr-line
          style={{
            fontSize: 26,
            fontWeight: 700,
            color: 'var(--amber)',
            marginTop: 6,
            textShadow: '0 0 18px rgba(240, 180, 41, 0.35)',
          }}
        >
          {line}
        </div>
      </div>

      {/* Keskel: animatsioon — eelrenderdatud video või generic placeholder */}
      <div style={{ flex: 1, position: 'relative', minHeight: 0, background: '#0a0f18' }}>
        {videoSrc ? (
          <video
            key={modalKey}
            data-destr-video
            src={videoSrc}
            autoPlay
            muted
            playsInline
            preload="auto"
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
          />
        ) : (
          <Canvas camera={{ position: [20, 15, 20], fov: 50 }} dpr={[1, 1.5]}>
            <GenericSceneContent smokeTexture={smokeTexture} />
          </Canvas>
        )}
      </div>

      {/* All: nupp rändom kinnitustekstiga */}
      <div style={{ display: 'flex', justifyContent: 'center', padding: '14px 16px 20px' }}>
        <button
          data-focusable
          data-destr-ack
          className="btn-primary"
          onClick={onClose}
          style={{ padding: '10px 34px', fontSize: 16, minWidth: 220 }}
        >
          {ack}
        </button>
      </div>
    </div>
  )
})
