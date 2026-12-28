import { AlertTriangle, Building2 } from 'lucide-react'
import { GameState } from '../sim'
import { useI18n } from '../i18n'

interface Props {
  state: GameState
  onSelectCity: (id: string) => void
}

// Linnade koondvaade: kõik 12 linna ühes vaates HP/AD/staatusega.
// Klikk valib linna ja avab CityPanel'i Command Center'is.
export function CitiesPanel({ state, onSelectCity }: Props) {
  const { t } = useI18n()
  const held = state.cities.filter((c) => !c.destroyed).length
  const inboundFor = (cityId: string) =>
    state.missions.filter(
      (m) =>
        m.side === 'enemy' &&
        m.targetId === cityId &&
        (m.status === 'enroute' || m.status === 'attacking'),
    ).length

  return (
    <div>
      <div className="panel" style={{ marginBottom: 12, padding: 10 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <Building2 size={13} /> {t('cities.title')}
          <span
            className="mono"
            style={{ marginLeft: 'auto', color: held <= 3 ? 'var(--red)' : 'var(--text)', fontSize: 12 }}
          >
            {t('cities.held', { a: held, b: state.cities.length })}
          </span>
        </div>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: 10,
        }}
      >
        {state.cities.map((c) => {
          const inbound = inboundFor(c.id)
          const damaged = c.hp < c.maxHp && !c.destroyed
          return (
            <div
              key={c.id}
              className="panel"
              data-focusable
              tabIndex={0}
              onClick={() => onSelectCity(c.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectCity(c.id)
              }}
              style={{ padding: 10, cursor: 'pointer', opacity: c.destroyed ? 0.5 : 1 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong
                  style={{ fontSize: 14, letterSpacing: '0.04em', textTransform: 'uppercase' }}
                >
                  {c.name}
                </strong>
                <span
                  className="micro"
                  style={{
                    color: c.destroyed ? 'var(--red)' : damaged ? 'var(--amber)' : 'var(--green)',
                  }}
                >
                  {c.destroyed
                    ? t('cities.destroyed')
                    : damaged
                      ? t('cities.damaged')
                      : t('cities.ok')}
                </span>
              </div>
              <div className="bar" style={{ margin: '6px 0' }}>
                <div
                  style={{
                    width: `${(c.hp / c.maxHp) * 100}%`,
                    background: c.destroyed
                      ? 'var(--text-faint)'
                      : damaged
                        ? 'var(--amber)'
                        : 'var(--blue)',
                  }}
                />
              </div>
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: 'var(--text-dim)',
                  display: 'flex',
                  gap: 12,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <span>
                  HP {Math.round(c.hp)}/{c.maxHp}
                </span>
                <span>
                  AD {c.adLevel}/3{c.adBuilding > 0 ? ` (+${c.adBuilding})` : ''}
                </span>
                {c.repairBoost && <span style={{ color: 'var(--amber)' }}>{t('cities.repair')}</span>}
                {inbound > 0 && (
                  <span style={{ color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AlertTriangle size={11} /> {t('cities.inbound', { n: inbound })}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="micro" style={{ marginTop: 10 }}>
        {t('cities.footer')}
      </p>
    </div>
  )
}
