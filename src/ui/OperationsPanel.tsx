import { GameState, getAssetType } from '../sim'
import { GameStore } from '../game/store'

interface Props {
  state: GameState
  store: GameStore
  onShow3D?: (missionId: string) => void
}

const STATUS_LABEL: Record<string, string> = {
  enroute: 'en route',
  attacking: 'attacking',
  completed: 'completed',
  failed: 'failed',
  aborted: 'aborted',
}

export function OperationsPanel({ state, store, onShow3D }: Props) {
  const active = state.missions.filter((m) => m.status === 'enroute' || m.status === 'attacking')
  const recent = state.missions
    .filter((m) => m.status !== 'enroute' && m.status !== 'attacking')
    .slice(-5)
    .reverse()

  return (
    <div>
      {active.length === 0 && (
        <p style={{ color: '#8fa3c8', fontSize: 13 }}>No active missions.</p>
      )}
      {active.map((m) => {
        const targetName =
          state.targets.find((t) => t.id === m.targetId)?.name ??
          state.cities.find((c) => c.id === m.targetId)?.name ??
          state.fobs.find((f) => f.id === m.targetId)?.name ??
          '?'
        const dt = getAssetType(state, m.droneTypeId)
        const progress = m.status === 'attacking' ? 1 : Math.min(1, m.distanceFlown / m.routeLength)
        return (
          <div
            key={m.id}
            style={{ border: '1px solid #2a3350', padding: 8, marginBottom: 6, fontSize: 13 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{m.id}</strong>
              <span style={{ color: m.side === 'enemy' || m.status === 'attacking' ? '#e05252' : '#f0b429' }}>
                {m.side === 'enemy' ? '⚠ ENEMY · ' : ''}
                {STATUS_LABEL[m.status]}
              </span>
            </div>
            <div>
              {dt?.name} → {targetName}
            </div>
            <div>
              Assets remaining: {m.dronesAlive}/{m.totalDrones}
            </div>
            <div style={{ height: 5, background: '#1a2138', margin: '4px 0' }}>
              <div style={{ height: 5, width: `${progress * 100}%`, background: '#f0b429' }} />
            </div>
            {m.status === 'enroute' && m.side === 'player' && (
              <button data-focusable onClick={() => store.abort(m.id)} style={{ fontSize: 12 }}>
                Abort
              </button>
            )}
          </div>
        )
      })}
      {recent.length > 0 && (
        <>
          <h4 style={{ margin: '12px 0 6px' }}>Recent</h4>
          {recent.map((m) => (
            <div
              key={m.id}
              style={{
                fontSize: 12,
                color: '#8fa3c8',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                padding: '2px 0',
                alignItems: 'center',
              }}
            >
              <span>
                {m.id} →{' '}
                {state.targets.find((t) => t.id === m.targetId)?.name ??
                  state.cities.find((c) => c.id === m.targetId)?.name ??
                  state.fobs.find((f) => f.id === m.targetId)?.name ??
                  '?'}
              </span>
              <span>
                {STATUS_LABEL[m.status]}
                {m.status === 'completed' ? ` · ${m.damageDealt} dmg` : ''}
              </span>
              {onShow3D && m.side === 'player' && (m.status === 'completed' || m.status === 'failed') && (
                <button data-focusable onClick={() => onShow3D(m.id)} style={{ fontSize: 11 }}>
                  3D
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
