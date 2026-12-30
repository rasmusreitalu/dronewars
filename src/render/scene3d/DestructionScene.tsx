import { Canvas, useFrame } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { VideoOff } from 'lucide-react'
import { Target } from '../../sim'
import { KIND_LABEL, pickAckLine, pickDestructionLine, useI18n } from '../../i18n'

// ---------------------------------------------------------------------------
// DESTRUCTION SCENE (owner'i soov): kuvatakse AINULT siis, kui vaenlase
// objekt hävitatakse (TARGET DESTROYED). Akna ülesehitus:
//   üleval    – rändom hävitusteade sihtmärgi tüübi kohta
//   keskel    – 3D animatsioon (max ~5 s, seejärel järelpilt)
//   all       – nupp rändom kinnitustekstiga
//   paremal üleval – "Disable animations" nupp
//
// MOCKUPI STAATUS: detailne animatsioon on tehtud AINULT airfield'i jaoks
// (~20x detailsem kui vana placeholder). Teised tüübid saavad praegu
// generic placeholder'i — ootavad owner'i heakskiitu mockup'ile, enne kui
// iga tüübi jaoks eraldi animatsioonid treitakse. TODO(kind-animations).
// ---------------------------------------------------------------------------

interface Props {
  target: Target
  onClose: () => void
  onDisable: () => void
}

// --- Ajajoon (sekundid) -----------------------------------------------------
const T_IMPACT = 1.2 // pearakk tabab apron'i
const T_TOTAL = 5.0 // animatsiooni pikkus; pärast seda järelpilt

interface SecondaryBlast {
  pos: [number, number, number]
  t: number
  size: number
}

// Õhkimaa sekundaarsed plahvatused: hangar, kütusemahutid, lennukid
const SECONDARY_BLASTS: SecondaryBlast[] = [
  { pos: [-8, 1.5, -6], t: 1.7, size: 1.15 }, // hangar
  { pos: [7, 1.2, -4], t: 2.1, size: 1.5 }, // kütusemahuti 1
  { pos: [9.5, 1.2, -1.5], t: 2.35, size: 1.3 }, // kütusemahuti 2
  { pos: [-3, 0.6, 4], t: 2.6, size: 0.85 }, // lennuk 1
  { pos: [2.5, 0.6, 5], t: 2.85, size: 0.85 }, // lennuk 2
]

const FIRE_SPOTS: { pos: [number, number, number]; t: number; scale: number }[] = [
  { pos: [-8, 0.4, -6], t: 1.7, scale: 1.3 }, // hangar
  { pos: [7, 0.4, -4], t: 2.1, scale: 1.1 }, // mahuti 1
  { pos: [9.5, 0.4, -1.5], t: 2.35, scale: 1.0 }, // mahuti 2
  { pos: [-3, 0.3, 4], t: 2.6, scale: 0.7 }, // lennuk 1
  { pos: [2.5, 0.3, 5], t: 2.85, scale: 0.7 }, // lennuk 2
  { pos: [0, 0.3, 2], t: T_IMPACT, scale: 0.9 }, // pearakk
]

// --- Protseduurilised tekstuurid --------------------------------------------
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
  const tex = new THREE.CanvasTexture(c)
  return tex
}

// --- Plahvatus (kihiline tulekera + lööklaine + valgus) ---------------------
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

// --- Praht (instanced, gravitatsioon + üks põrge) ----------------------------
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
  const settled = useMemo(() => new Float32Array(COUNT * 3), []) // x,y,z kui maandunud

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
        // maandunud — liiguta mööda maad hõõrdumisega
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

// --- Suits (sprite'id, tõusevad ja hajuvad) ----------------------------------
function SmokePlumes({ texture }: { texture: THREE.Texture }) {
  const group = useRef<THREE.Group>(null)
  const sprites = useMemo(() => {
    const arr: { mat: THREE.SpriteMaterial; base: [number, number, number]; spawn: number; rise: number; drift: [number, number]; maxScale: number }[] = []
    let seed = 13
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (const spot of FIRE_SPOTS) {
      for (let i = 0; i < 6; i++) {
        const mat = new THREE.SpriteMaterial({
          map: texture,
          color: new THREE.Color().setHSL(0.05, 0.05, 0.16 + rnd() * 0.1),
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
        arr.push({
          mat,
          base: [spot.pos[0] + (rnd() - 0.5) * 1.5, spot.pos[1], spot.pos[2] + (rnd() - 0.5) * 1.5],
          spawn: spot.t + i * 0.22 + rnd() * 0.1,
          rise: 1.1 + rnd() * 0.9,
          drift: [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5],
          maxScale: 2.2 + rnd() * 2.2,
        })
      }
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
    <group ref={group}>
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

// --- Põlevad tulekolded (värelevad leegid + valgus) --------------------------
function Fires() {
  const refs = useRef<{ cones: (THREE.Mesh | null)[]; light: THREE.PointLight | null }[]>([])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    FIRE_SPOTS.forEach((spot, i) => {
      const r = refs.current[i]
      if (!r) return
      const age = t - spot.t
      const active = age > 0
      r.cones.forEach((c, ci) => {
        if (!c) return
        c.visible = active
        if (!active) return
        const phase = i * 1.7 + ci * 2.3
        const flick = 1 + 0.28 * Math.sin(t * 17 + phase) + 0.14 * Math.sin(t * 31 + phase * 2)
        c.scale.set(spot.scale * (0.8 + 0.1 * Math.sin(t * 13 + phase)), spot.scale * flick * (1 - ci * 0.25), spot.scale * (0.8 + 0.1 * Math.cos(t * 11 + phase)))
      })
      if (r.light) {
        r.light.visible = active
        if (active) r.light.intensity = spot.scale * (14 + 7 * Math.sin(t * 23 + i * 2.1) + 3 * Math.sin(t * 37 + i))
      }
    })
  })

  return (
    <>
      {FIRE_SPOTS.map((spot, i) => (
        <group key={i} position={spot.pos}>
          {[0, 1, 2].map((ci) => (
            <mesh
              key={ci}
              ref={(el) => {
                if (!refs.current[i]) refs.current[i] = { cones: [], light: null }
                refs.current[i].cones[ci] = el
              }}
              position={[ (ci - 1) * 0.35 * spot.scale, 0.5 * spot.scale, (ci % 2) * 0.3 * spot.scale ]}
              visible={false}
            >
              <coneGeometry args={[0.6, 2.2, 8]} />
              <meshBasicMaterial
                color={ci === 0 ? '#ffdf80' : ci === 1 ? '#ff9a3c' : '#ff6a2a'}
                transparent
                opacity={0.85 - ci * 0.2}
                depthWrite={false}
              />
            </mesh>
          ))}
          <pointLight
            ref={(el) => {
              if (!refs.current[i]) refs.current[i] = { cones: [], light: null }
              refs.current[i].light = el
            }}
            color="#ff8c3a"
            intensity={0}
            distance={28}
            decay={2}
            position={[0, 1.5, 0]}
            visible={false}
          />
        </group>
      ))}
    </>
  )
}

// --- Sissetulev rakett suitsurajaga (0 – T_IMPACT) ---------------------------
function IncomingRocket() {
  const group = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const trailRefs = useRef<(THREE.Mesh | null)[]>([])
  const FROM: [number, number, number] = [17, 13, 11]
  const TO: [number, number, number] = [0, 0.6, 2]

  const posAt = (t: number): [number, number, number] => {
    const p = Math.min(1, Math.max(0, t / T_IMPACT))
    // kiirenev langus
    const e = p * p
    return [FROM[0] + (TO[0] - FROM[0]) * e, FROM[1] + (TO[1] - FROM[1]) * e, FROM[2] + (TO[2] - FROM[2]) * e]
  }

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const active = t < T_IMPACT
    if (group.current) {
      group.current.visible = active
      if (active) {
        const p = posAt(t)
        group.current.position.set(p[0], p[1], p[2])
        group.current.lookAt(TO[0], TO[1], TO[2])
      }
    }
    if (light.current) {
      light.current.visible = active
      if (active) {
        const p = posAt(t)
        light.current.position.set(p[0], p[1], p[2])
        light.current.intensity = 40
      }
    }
    // suitsuraja täpid — igaüks näitab raketi asukohta veidi varasemal hetkel
    trailRefs.current.forEach((m, i) => {
      if (!m) return
      const tt = t - (i + 1) * 0.06
      const show = active && tt > 0
      m.visible = show
      if (show) {
        const p = posAt(tt)
        m.position.set(p[0], p[1], p[2])
        const s = 0.25 + i * 0.08
        m.scale.setScalar(s)
        ;(m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.5 - i * 0.05)
      }
    })
  })

  return (
    <>
      <group ref={group} visible={false}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.18, 0.3, 2.2, 10]} />
          <meshBasicMaterial color="#ffd9a0" />
        </mesh>
        <mesh position={[0, 0, 1.3]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.3, 0.8, 10]} />
          <meshBasicMaterial color="#fff3c4" />
        </mesh>
        {/* leegisaba */}
        <mesh position={[0, 0, -1.6]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.22, 1.4, 10]} />
          <meshBasicMaterial color="#ff9a3c" transparent opacity={0.85} depthWrite={false} />
        </mesh>
        <pointLight ref={light} color="#ffcf8a" intensity={0} distance={30} decay={2} />
      </group>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            trailRefs.current[i] = el
          }}
          visible={false}
        >
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial color="#6a6560" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

// --- Staatiline detailne lennuväli (mockup) ----------------------------------
function AirfieldStatic() {
  const radarBar = useRef<THREE.Mesh>(null)
  const beacon = useRef<THREE.Mesh>(null)
  const hangarRoof = useRef<THREE.Group>(null)
  const towerTop = useRef<THREE.Group>(null)
  const aircraft1 = useRef<THREE.Group>(null)
  const aircraft2 = useRef<THREE.Group>(null)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    // radar pöörleb
    if (radarBar.current) radarBar.current.rotation.y = t * 1.6
    // tornibeacon vilgub
    if (beacon.current) {
      const on = Math.sin(t * 4) > 0.2
      ;(beacon.current.material as THREE.MeshBasicMaterial).color.set(on ? '#ff4444' : '#441111')
    }
    // hangari katus vajub pärast tabamust (t=1.7)
    if (hangarRoof.current) {
      const d = Math.max(0, t - 1.7)
      hangarRoof.current.rotation.z = Math.min(0.55, d * 0.9)
      hangarRoof.current.position.y = 3 - Math.min(1.6, d * 1.4)
    }
    // torn kaldub pärast t=2.6
    if (towerTop.current) {
      const d = Math.max(0, t - 2.6)
      towerTop.current.rotation.z = Math.min(0.3, d * 0.35)
    }
    // lennukid saavad tabamuse (t=2.6 / 2.85) — tiivad vajuvad
    for (const [ref, tt] of [
      [aircraft1, 2.6],
      [aircraft2, 2.85],
    ] as const) {
      if (ref.current) {
        const d = Math.max(0, t - tt)
        ref.current.rotation.z = Math.min(0.5, d * 0.8)
        ref.current.scale.y = Math.max(0.35, 1 - d * 0.5)
      }
    }
  })

  const runwayLights = useMemo(() => {
    const pts: [number, number, number][] = []
    for (let x = -17; x <= 17; x += 2.5) {
      pts.push([x, 0.12, -2.7])
      pts.push([x, 0.12, 2.7])
    }
    return pts
  }, [])

  const centerDashes = useMemo(() => {
    const pts: number[] = []
    for (let x = -16; x <= 16; x += 3) pts.push(x)
    return pts
  }, [])

  const fencePosts = useMemo(() => {
    const pts: number[] = []
    for (let x = -16; x <= 16; x += 4) pts.push(x)
    return pts
  }, [])

  return (
    <group>
      {/* maapind */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#3c4530" roughness={1} />
      </mesh>

      {/* lennurada */}
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[36, 0.1, 5]} />
        <meshStandardMaterial color="#26262a" roughness={0.95} />
      </mesh>
      {/* keskjoone kriipsud */}
      {centerDashes.map((x) => (
        <mesh key={`dash${x}`} position={[x, 0.11, 0]}>
          <boxGeometry args={[1.6, 0.02, 0.22]} />
          <meshStandardMaterial color="#b8b8a8" emissive="#3a3a30" />
        </mesh>
      ))}
      {/* läve märgised mõlemas otsas */}
      {[-17.2, 17.2].map((x) =>
        [-1.8, -0.6, 0.6, 1.8].map((z) => (
          <mesh key={`thr${x}${z}`} position={[x, 0.11, z]}>
            <boxGeometry args={[0.9, 0.02, 0.3]} />
            <meshStandardMaterial color="#c8c8b8" emissive="#3a3a30" />
          </mesh>
        )),
      )}
      {/* raja ääretuled */}
      {runwayLights.map((p, i) => (
        <mesh key={`light${i}`} position={p}>
          <sphereGeometry args={[0.07, 8, 8]} />
          <meshBasicMaterial color="#ffd98a" />
        </mesh>
      ))}

      {/* ruleerimistee + apron */}
      <mesh position={[0, 0.04, 3.6]}>
        <boxGeometry args={[2.5, 0.08, 3]} />
        <meshStandardMaterial color="#2c2c30" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.04, 7.5]}>
        <boxGeometry args={[15, 0.08, 7]} />
        <meshStandardMaterial color="#3a3a3e" roughness={0.95} />
      </mesh>

      {/* hangar */}
      <group position={[-8, 0, -6]}>
        <mesh position={[0, 1.5, 0]}>
          <boxGeometry args={[7, 3, 5]} />
          <meshStandardMaterial color="#4a4a42" roughness={0.9} />
        </mesh>
        {/* ukseaav */}
        <mesh position={[0, 1.2, 2.51]}>
          <boxGeometry args={[4.4, 2.4, 0.06]} />
          <meshStandardMaterial color="#1c1c1e" />
        </mesh>
        <group ref={hangarRoof} position={[0, 3, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[2.6, 2.6, 7, 16, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#55554a" roughness={0.85} side={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>

      {/* juhtimistorn */}
      <group position={[10, 0, -8]}>
        <mesh position={[0, 3, 0]}>
          <boxGeometry args={[1.6, 6, 1.6]} />
          <meshStandardMaterial color="#5a5a52" roughness={0.9} />
        </mesh>
        <group ref={towerTop} position={[0, 6, 0]}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[2.6, 1.4, 2.6]} />
            <meshStandardMaterial color="#6a6a5e" roughness={0.8} />
          </mesh>
          {/* aknariba */}
          <mesh position={[0, 0.85, 0]}>
            <boxGeometry args={[2.66, 0.45, 2.66]} />
            <meshStandardMaterial color="#0e1a20" emissive="#7ec8e3" emissiveIntensity={0.55} />
          </mesh>
          <mesh position={[0, 1.5, 0]}>
            <boxGeometry args={[3, 0.18, 3]} />
            <meshStandardMaterial color="#4a4a44" />
          </mesh>
          {/* radar */}
          <mesh position={[0, 1.9, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.8, 6]} />
            <meshStandardMaterial color="#888888" />
          </mesh>
          <mesh ref={radarBar} position={[0, 2.3, 0]}>
            <boxGeometry args={[1.6, 0.06, 0.18]} />
            <meshStandardMaterial color="#999999" />
          </mesh>
          {/* beacon */}
          <mesh ref={beacon} position={[1.1, 1.65, 1.1]}>
            <sphereGeometry args={[0.09, 8, 8]} />
            <meshBasicMaterial color="#ff4444" />
          </mesh>
        </group>
      </group>

      {/* kütusemahutid */}
      {[
        [7, -4],
        [9.5, -1.5],
      ].map(([x, z], i) => (
        <group key={`tank${i}`} position={[x, 0, z]}>
          <mesh position={[0, 1.1, 0]}>
            <cylinderGeometry args={[1.2, 1.2, 2.2, 20]} />
            <meshStandardMaterial color="#6a6a4a" roughness={0.7} metalness={0.3} />
          </mesh>
          <mesh position={[0, 2.2, 0]}>
            <sphereGeometry args={[1.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#72724f" roughness={0.7} metalness={0.3} />
          </mesh>
          {/* toru */}
          <mesh position={[0.9, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.08, 0.08, 1.8, 8]} />
            <meshStandardMaterial color="#555555" metalness={0.5} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* parkinud lennukid */}
      {[
        { ref: aircraft1, pos: [-3, 0, 4] as [number, number, number], rotY: 0.25 },
        { ref: aircraft2, pos: [2.5, 0, 5] as [number, number, number], rotY: -0.4 },
      ].map(({ ref, pos, rotY }, i) => (
        <group key={`ac${i}`} ref={ref} position={pos} rotation={[0, rotY, 0]}>
          {/* kere */}
          <mesh position={[0, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.32, 0.32, 3, 12]} />
            <meshStandardMaterial color="#7a7f85" roughness={0.5} metalness={0.4} />
          </mesh>
          {/* nina */}
          <mesh position={[1.6, 0.55, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.32, 0.7, 12]} />
            <meshStandardMaterial color="#8a8f95" roughness={0.5} metalness={0.4} />
          </mesh>
          {/* tiivad */}
          <mesh position={[0.1, 0.5, 0]}>
            <boxGeometry args={[0.9, 0.07, 4.2]} />
            <meshStandardMaterial color="#6f747a" roughness={0.5} metalness={0.4} />
          </mesh>
          {/* saba */}
          <mesh position={[-1.35, 0.95, 0]}>
            <boxGeometry args={[0.5, 0.8, 0.06]} />
            <meshStandardMaterial color="#6f747a" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh position={[-1.35, 0.55, 0]}>
            <boxGeometry args={[0.4, 0.06, 1.4]} />
            <meshStandardMaterial color="#6f747a" roughness={0.5} metalness={0.4} />
          </mesh>
          {/* kabin */}
          <mesh position={[0.75, 0.85, 0]}>
            <sphereGeometry args={[0.26, 10, 8]} />
            <meshStandardMaterial color="#1c2a33" emissive="#3a5a6a" emissiveIntensity={0.4} />
          </mesh>
          {/* mootorid tiibade all */}
          {[-1.1, 1.1].map((z) => (
            <mesh key={z} position={[0.15, 0.32, z]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.14, 0.14, 0.7, 10]} />
              <meshStandardMaterial color="#5a5f65" metalness={0.5} roughness={0.4} />
            </mesh>
          ))}
        </group>
      ))}

      {/* tuulesukk */}
      <group position={[-14, 0, 2]}>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 3, 6]} />
          <meshStandardMaterial color="#888888" />
        </mesh>
        <mesh position={[0.45, 2.9, 0]} rotation={[0, 0, -Math.PI / 2.4]}>
          <coneGeometry args={[0.18, 0.9, 8, 1, true]} />
          <meshStandardMaterial color="#e8762c" side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* piirdeaed */}
      {fencePosts.map((x) => (
        <mesh key={`post${x}`} position={[x, 0.6, -12]}>
          <boxGeometry args={[0.08, 1.2, 0.08]} />
          <meshStandardMaterial color="#4a4a44" />
        </mesh>
      ))}
      {[0.45, 0.95].map((y) => (
        <mesh key={`wire${y}`} position={[0, y, -12]}>
          <boxGeometry args={[32.2, 0.03, 0.03]} />
          <meshStandardMaterial color="#3a3a36" />
        </mesh>
      ))}

      {/* sõidukid hangari kõrval */}
      {[
        [-4.5, -3.5],
        [-11, -3],
      ].map(([x, z], i) => (
        <group key={`veh${i}`} position={[x, 0, z]} rotation={[0, i * 0.7, 0]}>
          <mesh position={[0, 0.35, 0.5]}>
            <boxGeometry args={[1.1, 0.7, 0.9]} />
            <meshStandardMaterial color="#4a5240" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.3, -0.6]}>
            <boxGeometry args={[1.1, 0.5, 1.4]} />
            <meshStandardMaterial color="#3f4636" roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* kõrvenenud jäljed (ilmuvad pärast tabamusi) */}
      {[
        { pos: [0, 2] as [number, number], t: T_IMPACT, r: 2.2 },
        { pos: [-8, -6] as [number, number], t: 1.7, r: 2.6 },
        { pos: [7, -4] as [number, number], t: 2.1, r: 2.0 },
        { pos: [9.5, -1.5] as [number, number], t: 2.35, r: 1.8 },
      ].map((s, i) => (
        <ScorchMark key={i} x={s.pos[0]} z={s.pos[1]} t={s.t} r={s.r} />
      ))}
    </group>
  )
}

function ScorchMark({ x, z, t, r }: { x: number; z: number; t: number; r: number }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    if (!ref.current) return
    const age = state.clock.elapsedTime - t
    const m = ref.current.material as THREE.MeshBasicMaterial
    m.opacity = age > 0 ? Math.min(0.85, age * 2) : 0
    ref.current.visible = age > 0
  })
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.13, z]} visible={false}>
      <circleGeometry args={[r, 24]} />
      <meshBasicMaterial color="#14100c" transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

// --- Kaamera: aeglane orbiit + tabamuste värin --------------------------------
function CameraRig() {
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const angle = 0.6 + t * 0.1
    const radius = 30 + Math.min(6, t * 1.2)
    let shake = 0
    for (const b of [{ t: T_IMPACT, s: 1 }, ...SECONDARY_BLASTS.map((b) => ({ t: b.t, s: b.size * 0.7 }))]) {
      const d = t - b.t
      if (d >= 0 && d < 0.6) shake += b.s * (1 - d / 0.6) * 0.5
    }
    const sx = Math.sin(t * 47) * shake
    const sy = Math.sin(t * 61 + 1.3) * shake
    state.camera.position.set(Math.sin(angle) * radius + sx, 15 + sy, Math.cos(angle) * radius)
    state.camera.lookAt(0, 2, 0)
  })
  return null
}

// --- Õhkimaa stseeni sisu ------------------------------------------------------
function AirfieldSceneContent({ smokeTexture }: { smokeTexture: THREE.Texture }) {
  const blasts = useMemo(
    () => [{ pos: [0, 0.6, 2] as [number, number, number], t: T_IMPACT, size: 1.6 }, ...SECONDARY_BLASTS],
    [],
  )
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#8fa8d8', '#2e3524', 0.5]} />
      <directionalLight position={[18, 26, 10]} intensity={1.15} color="#c8d4ec" />
      <AirfieldStatic />
      <IncomingRocket />
      {blasts.map((b, i) => (
        <Fireball key={i} position={b.pos} start={b.t} size={b.size} />
      ))}
      <Debris blasts={blasts} />
      <SmokePlumes texture={smokeTexture} />
      <Fires />
      <CameraRig />
    </>
  )
}

// --- Generic placeholder teiste tüüpide jaoks (TODO(kind-animations)) ---------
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
// emiteerida — memo + stabiilsed callback'id hoiavad 3D alam puu renderdamast
// uuesti (jõnksutamise vältimine).
export const DestructionScene = memo(function DestructionScene({ target, onClose, onDisable }: Props) {
  const { t, lang } = useI18n()
  const kindLabel = KIND_LABEL[lang][target.kind]
  // Rändom tekstid valitakse ÜKS kord akna avanemisel
  const { line, ack } = useMemo(() => {
    const r1 = Math.random()
    const r2 = Math.random()
    return { line: pickDestructionLine(lang, target.kind, r1), ack: pickAckLine(lang, r2) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const smokeTexture = useMemo(() => makeSmokeTexture(), [])
  const isAirfield = target.kind === 'airfield'

  return (
    <div
      data-modal
      data-destruction-modal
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
          {t('destr.destroyedLabel')} — {target.name} <span style={{ color: 'var(--text-dim)' }}>({kindLabel})</span>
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

      {/* Keskel: 3D animatsioon */}
      <div style={{ flex: 1, position: 'relative', minHeight: 0, background: '#0a0f18' }}>
        <Canvas camera={{ position: [20, 15, 20], fov: 50 }} dpr={[1, 1.5]}>
          {isAirfield ? (
            <AirfieldSceneContent smokeTexture={smokeTexture} />
          ) : (
            <GenericSceneContent smokeTexture={smokeTexture} />
          )}
        </Canvas>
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
