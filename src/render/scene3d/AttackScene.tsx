import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Mission, TARGET_KIND_LABEL, Target } from '../../sim'

interface Props {
  mission: Mission
  target: Target
  onClose: () => void
}

// Üks taaskasutatav stseenimall – sihtmärgi tüüp parameetriseerib geomeetria.
function TargetMesh({ kind }: { kind: Target['kind'] }) {
  switch (kind) {
    case 'bridge':
      return (
        <group>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[10, 1, 2.5]} />
            <meshStandardMaterial color="#8a8a8a" />
          </mesh>
          {[-4, 0, 4].map((x) => (
            <mesh key={x} position={[x, 0.25, 0]}>
              <boxGeometry args={[1, 0.5, 3]} />
              <meshStandardMaterial color="#6b6b6b" />
            </mesh>
          ))}
        </group>
      )
    case 'depot':
      return (
        <group>
          {[
            [-2, 1.25, -1],
            [2, 1.25, -1],
            [0, 1.25, 2],
          ].map((p, i) => (
            <mesh key={i} position={p as [number, number, number]}>
              <cylinderGeometry args={[1.2, 1.2, 2.5, 16]} />
              <meshStandardMaterial color="#7a8a4a" />
            </mesh>
          ))}
        </group>
      )
    case 'radar':
      return (
        <group>
          <mesh position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 3, 8]} />
            <meshStandardMaterial color="#999999" />
          </mesh>
          <mesh position={[0, 3.2, 0]} rotation={[Math.PI / 4, 0, 0]}>
            <sphereGeometry args={[1.4, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#c0c0c0" side={THREE.DoubleSide} />
          </mesh>
        </group>
      )
    case 'command':
      return (
        <group>
          <mesh position={[0, 1, 0]}>
            <boxGeometry args={[5, 2, 4]} />
            <meshStandardMaterial color="#5a6a7a" />
          </mesh>
          <mesh position={[0, 2.6, 0]}>
            <boxGeometry args={[2, 1.2, 2]} />
            <meshStandardMaterial color="#6a7a8a" />
          </mesh>
          <mesh position={[0, 4, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 2, 6]} />
            <meshStandardMaterial color="#aaaaaa" />
          </mesh>
        </group>
      )
    case 'airfield':
      return (
        <group>
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[14, 4]} />
            <meshStandardMaterial color="#3a3a3a" />
          </mesh>
          <mesh position={[0, 0.5, -4]}>
            <boxGeometry args={[3, 1, 2]} />
            <meshStandardMaterial color="#6a6a5a" />
          </mesh>
        </group>
      )
  }
}

// Üks droon parves – igaühel oma stardiaeg (stagger) ja väike kõrvalekalle sihtmärgi ümber
function SwarmDrone({
  index,
  count,
  progressRef,
  from,
}: {
  index: number
  count: number
  progressRef: { current: number }
  from: [number, number, number]
}) {
  const ref = useRef<THREE.Group>(null)
  const stagger = count > 1 ? 0.3 / (count - 1) : 0
  const span = 0.7
  useFrame(() => {
    if (!ref.current) return
    const t = progressRef.current
    const p = Math.min(1, Math.max(0, (t - index * stagger) / span))
    const angle = (index / Math.max(1, count)) * Math.PI * 2
    const spread = 1.5
    const tx = Math.cos(angle) * spread
    const tz = Math.sin(angle) * spread
    ref.current.position.set(
      from[0] * (1 - p) + tx * p,
      from[1] * (1 - p) + 0.5 * p,
      from[2] * (1 - p) + tz * p,
    )
    ref.current.lookAt(tx, 0.5, tz)
    ref.current.visible = p < 1
  })
  return (
    <group ref={ref}>
      <mesh>
        <coneGeometry args={[0.25, 1, 8]} />
        <meshStandardMaterial color="#f0b429" />
      </mesh>
      <mesh position={[0, 0, 0.5]} rotation={[Math.PI / 2, 0, 0]}>
        <boxGeometry args={[1.6, 0.05, 0.3]} />
        <meshStandardMaterial color="#f0b429" />
      </mesh>
    </group>
  )
}

function Explosion({ active }: { active: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const tRef = useRef(0)
  useFrame((_, delta) => {
    if (!active || !meshRef.current) return
    tRef.current = Math.min(1, tRef.current + delta * 0.8)
    const t = tRef.current
    meshRef.current.scale.setScalar(1 + t * 6)
    ;(meshRef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - t * 0.8)
    if (lightRef.current) lightRef.current.intensity = Math.max(0, 30 * (1 - t * 1.5))
  })
  if (!active) return null
  return (
    <>
      <mesh ref={meshRef} position={[0, 1, 0]}>
        <sphereGeometry args={[1, 16, 16]} />
        <meshBasicMaterial color="#ffaa33" transparent opacity={0.8} />
      </mesh>
      <pointLight ref={lightRef} position={[0, 2, 0]} color="#ffaa33" intensity={30} />
    </>
  )
}

function SceneContent({
  target,
  droneCount,
  progressRef,
  onImpact,
}: {
  target: Target
  droneCount: number
  progressRef: { current: number }
  onImpact: () => void
}) {
  const impactedRef = useRef(false)
  const [impacted, setImpacted] = useState(false)
  const from = useMemo<[number, number, number]>(() => [10, 12, 8], [])

  useFrame((state, delta) => {
    progressRef.current = Math.min(1, progressRef.current + delta * 0.45)
    if (progressRef.current >= 1 && !impactedRef.current) {
      impactedRef.current = true
      setImpacted(true)
      onImpact()
    }
    // Aeglane kaamera orbiit ümber sihtmärgi
    const t = state.clock.elapsedTime * 0.15
    state.camera.position.set(Math.sin(t) * 14, 9, Math.cos(t) * 14)
    state.camera.lookAt(0, 1, 0)
  })

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 15, 5]} intensity={1.2} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#3d4a2d" />
      </mesh>
      <TargetMesh kind={target.kind} />
      {!impacted &&
        Array.from({ length: droneCount }, (_, i) => (
          <SwarmDrone key={i} index={i} count={droneCount} progressRef={progressRef} from={from} />
        ))}
      <Explosion active={impacted} />
    </>
  )
}

export function AttackScene({ mission, target, onClose }: Props) {
  const progressRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const [phase, setPhase] = useState<'incoming' | 'result'>('incoming')

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  // Päris missiooni andmed juhivad vaadet
  const arrived = mission.dronesAtTarget > 0 ? mission.dronesAtTarget : mission.totalDrones
  const droneCount = Math.max(1, Math.min(arrived, 10))
  const resolved = mission.status === 'completed' || mission.status === 'failed'
  const lostTotal = mission.totalDrones - mission.dronesAlive

  const handleImpact = () => {
    timerRef.current = window.setTimeout(() => setPhase('result'), 1200)
  }

  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.9)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 50,
      }}
    >
      <div
        style={{
          padding: '10px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          color: '#eee',
          borderBottom: '1px solid #2a3350',
          gap: 12,
        }}
      >
        <div>
          <strong>{mission.id}</strong> – strike on <strong>{target.name}</strong> (
          {TARGET_KIND_LABEL[target.kind]}) – {arrived}/{mission.totalDrones} assets arrived
        </div>
        <button data-focusable onClick={onClose}>
          Close (Esc/B)
        </button>
      </div>
      <div style={{ flex: 1, position: 'relative' }}>
        <Canvas camera={{ position: [14, 9, 14], fov: 50 }}>
          <SceneContent
            target={target}
            droneCount={droneCount}
            progressRef={progressRef}
            onImpact={handleImpact}
          />
        </Canvas>

        {phase === 'result' && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 24,
              transform: 'translateX(-50%)',
              background: 'rgba(10, 15, 30, 0.94)',
              border: '1px solid #3a4a7a',
              borderRadius: 6,
              padding: '14px 20px',
              minWidth: 380,
              color: '#dfe6f5',
              fontSize: 14,
            }}
          >
            <h3 style={{ marginTop: 0 }}>Strike result – {mission.id}</h3>
            <div>
              Target: <strong>{target.name}</strong> ({TARGET_KIND_LABEL[target.kind]})
            </div>
            <div style={{ margin: '6px 0' }}>
              Launched: {mission.totalDrones} · arrived: {mission.dronesAtTarget} · lost total:{' '}
              {lostTotal}
            </div>
            <div>
              Damage to target:{' '}
              <strong style={{ color: '#f0b429' }}>{resolved ? mission.damageDealt : '…'}</strong>
              {!resolved && <span style={{ color: '#8fa3c8' }}> (attack still in progress)</span>}
            </div>
            <div style={{ margin: '10px 0 4px' }}>
              Target HP: {Math.round(target.hp)}/{target.maxHp}
              {target.destroyed ? ' – TARGET DESTROYED' : ''}
              <div style={{ height: 8, background: '#1a2138', marginTop: 4 }}>
                <div
                  style={{
                    height: 8,
                    width: `${(target.hp / target.maxHp) * 100}%`,
                    background: target.destroyed ? '#555' : '#e05252',
                  }}
                />
              </div>
            </div>
            <button
              data-focusable
              onClick={onClose}
              style={{
                marginTop: 10,
                background: '#f0b429',
                color: '#1a1a1a',
                fontWeight: 'bold',
                border: 'none',
                padding: '8px 18px',
              }}
            >
              Continue
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
