import { AlertTriangle, X } from 'lucide-react'
import { GameState, getAssetType } from '../sim'
import { GameStore } from '../game/store'
import { MISSION_STATUS_LABEL, useI18n } from '../i18n'

interface Props {
  state: GameState
  store: GameStore
  onShow3D?: (missionId: string) => void
}

export function OperationsPanel({ state, store, onShow3D }: Props) {
  const { t, lang } = useI18n()
  const STATUS_LABEL = MISSION_STATUS_LABEL[lang]
  const active = state.missions.filter((m) => m.status === 'enroute' || m.status === 'attacking')
  const recent = state.missions
    .filter((m) => m.status !== 'enroute' && m.status !== 'attacking')
    .slice(-5)
    .reverse()

  const targetName = (m: { targetId: string }) =>
    state.targets.find((t2) => t2.id === m.targetId)?.name ??
    state.cities.find((c) => c.id === m.targetId)?.name ??
    state.fobs.find((f) => f.id === m.targetId)?.name ??
    '?'

  return (
    <div>
      {active.length === 0 && (
        <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>{t('op.noActive')}</p>
      )}
      {active.map((m) => {
        const dt = getAssetType(state, m.droneTypeId)
        const progress = m.status === 'attacking' ? 1 : Math.min(1, m.distanceFlown / m.routeLength)
        const isEnemy = m.side === 'enemy'
        return (
          <div key={m.id} className="panel" style={{ padding: 8, marginBottom: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                {m.id}
              </span>
              <span
                className="micro"
                style={{ color: isEnemy || m.status === 'attacking' ? 'var(--red)' : 'var(--amber)' }}
              >
                {isEnemy && <AlertTriangle size={11} style={{ verticalAlign: '-2px' }} />}{' '}
                {isEnemy ? t('op.enemy') : ''}
                {STATUS_LABEL[m.status]}
              </span>
            </div>
            <div style={{ fontSize: 13, margin: '2px 0' }}>
              {dt?.name} → {targetName(m)}
            </div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
              {t('op.assets', { a: m.dronesAlive, b: m.totalDrones })}
            </div>
            <div className="bar" style={{ margin: '4px 0' }}>
              <div
                style={{
                  width: `${progress * 100}%`,
                  background: isEnemy ? 'var(--red)' : 'var(--amber)',
                }}
              />
            </div>
            {m.status === 'enroute' && !isEnemy && (
              <button
                data-focusable
                onClick={() => store.abort(m.id)}
                style={{ fontSize: 11, padding: '3px 10px' }}
              >
                <X size={11} /> {t('op.abort')}
              </button>
            )}
          </div>
        )
      })}
      {recent.length > 0 && (
        <>
          <h4 style={{ margin: '12px 0 6px' }}>{t('op.recent')}</h4>
          {recent.map((m) => (
            <div
              key={m.id}
              className="mono"
              style={{
                fontSize: 11,
                color: 'var(--text-dim)',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                padding: '3px 0',
                alignItems: 'center',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span>
                {m.id} → {targetName(m)}
              </span>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {STATUS_LABEL[m.status]}
                {m.status === 'completed' ? ` ${t('op.dmg', { n: m.damageDealt })}` : ''}
                {onShow3D && m.side === 'player' && (m.status === 'completed' || m.status === 'failed') && (
                  <button
                    data-focusable
                    onClick={() => onShow3D(m.id)}
                    style={{ fontSize: 10, padding: '1px 6px' }}
                  >
                    3D
                  </button>
                )}
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
