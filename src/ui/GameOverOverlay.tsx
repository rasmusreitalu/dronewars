import { Map as MapIcon, RotateCcw, Skull, Trophy } from 'lucide-react'
import { GameState, gameTimeString } from '../sim'
import { signedKm, useI18n } from '../i18n'

interface Props {
  state: GameState
  onNewScenario: () => void
  onClose: () => void
}

// Kampaania lõpu overlay: tulemus + statistika + restart.
// data-modal → gamepad'i fookus püsib overlay sees.
export function GameOverOverlay({ state, onNewScenario, onClose }: Props) {
  const { t } = useI18n()
  const victory = state.gameOver === 'victory'
  const targetsDestroyed = state.targets.filter((t2) => t2.destroyed).length
  const citiesHeld = state.cities.filter((c) => !c.destroyed).length
  const missionsLaunched = state.missions.filter((m) => m.side === 'player').length
  const enemyAttacks = state.missions.filter((m) => m.side === 'enemy').length

  const stats: { label: string; value: string }[] = [
    { label: t('over.stat.gameTime'), value: gameTimeString(state) },
    { label: t('over.stat.targetsDestroyed'), value: `${targetsDestroyed}/${state.targets.length}` },
    { label: t('over.stat.citiesHeld'), value: `${citiesHeld}/${state.cities.length}` },
    { label: t('over.stat.frontAdvance'), value: `${signedKm(state.frontShift)} km` },
    { label: t('over.stat.missionsLaunched'), value: `${missionsLaunched}` },
    { label: t('over.stat.enemyAttacks'), value: `${enemyAttacks}` },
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
          {victory ? t('over.victory') : t('over.defeat')}
        </h2>
        <p style={{ color: 'var(--text-dim)', fontSize: 14, marginTop: 0 }}>
          {victory ? t('over.victoryText') : t('over.defeatText')}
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
            <RotateCcw size={14} /> {t('over.newScenario')}
          </button>
          <button data-focusable onClick={onClose}>
            <MapIcon size={14} /> {t('over.viewBattlefield')}
          </button>
        </div>
      </div>
    </div>
  )
}
