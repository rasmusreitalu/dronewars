import { Map as MapIcon, RotateCcw, Skull, Trophy } from 'lucide-react'
import { GameState, gameTimeString } from '../sim'

interface Props {
  state: GameState
  onNewScenario: () => void
  onClose: () => void
}

// Kampaania lõpu overlay: tulemus + statistika + restart.
// data-modal → gamepad'i fookus püsib overlay sees.
export function GameOverOverlay({ state, onNewScenario, onClose }: Props) {
  const victory = state.gameOver === 'victory'
  const targetsDestroyed = state.targets.filter((t) => t.destroyed).length
  const citiesHeld = state.cities.filter((c) => !c.destroyed).length
  const missionsLaunched = state.missions.filter((m) => m.side === 'player').length
  const enemyAttacks = state.missions.filter((m) => m.side === 'enemy').length

  const stats: { label: string; value: string }[] = [
    { label: 'Game time', value: gameTimeString(state) },
    { label: 'Targets destroyed', value: `${targetsDestroyed}/${state.targets.length}` },
    { label: 'Cities held', value: `${citiesHeld}/${state.cities.length}` },
    { label: 'Front advance', value: `+${state.frontShift} km` },
    { label: 'Missions launched', value: `${missionsLaunched}` },
    { label: 'Enemy attacks faced', value: `${enemyAttacks}` },
  ]

  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 70,
      }}
    >
      <div className="panel" style={{ maxWidth: 520, padding: '28px 32px', textAlign: 'center' }}>
        <div
          style={{
            color: victory ? 'var(--amber)' : 'var(--red)',
            display: 'flex',
            justifyContent: 'center',
            marginBottom: 10,
          }}
        >
          {victory ? <Trophy size={52} strokeWidth={1.5} /> : <Skull size={52} strokeWidth={1.5} />}
        </div>
        <h2
          style={{
            margin: '0 0 6px',
            color: victory ? 'var(--amber)' : 'var(--red)',
            fontSize: 28,
            letterSpacing: '0.14em',
          }}
        >
          {victory ? 'VICTORY' : 'CAMPAIGN FAILED'}
        </h2>
        <p style={{ color: 'var(--text-dim)', fontSize: 14, marginTop: 0 }}>
          {victory
            ? 'Every enemy target destroyed – the adversary has been driven out and the occupied territory is liberated.'
            : 'All cities have been lost. The drone command can no longer operate.'}
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px 24px',
            margin: '20px 0',
            textAlign: 'left',
            borderTop: '1px solid var(--border)',
            borderBottom: '1px solid var(--border)',
            padding: '12px 0',
          }}
        >
          {stats.map((s) => (
            <div key={s.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span className="micro">{s.label}</span>
              <span className="mono" style={{ fontSize: 13 }}>
                {s.value}
              </span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button data-focusable className="btn-primary" onClick={onNewScenario}>
            <RotateCcw size={14} /> New scenario
          </button>
          <button data-focusable onClick={onClose}>
            <MapIcon size={14} /> View battlefield
          </button>
        </div>
      </div>
    </div>
  )
}
