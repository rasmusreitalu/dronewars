import { useEffect, useState } from 'react'
import { GameState, SIM_TICK_MS, TARGET_KIND_LABEL, planMission } from '../sim'
import { GameStore } from '../game/store'
import { OperationsPanel } from './OperationsPanel'
import { CityPanel } from './CityPanel'

interface Props {
  state: GameState
  store: GameStore
  selectedTargetId: string | null
  selectedCityId: string | null
  onSelectTarget: (id: string | null) => void
  onShow3D: (missionId: string) => void
}

export function CommandCenter({ state, store, selectedTargetId, selectedCityId, onSelectTarget, onShow3D }: Props) {
  const [droneTypeId, setDroneTypeId] = useState(state.droneTypes[0].id)
  const [count, setCount] = useState(1)
  const [error, setError] = useState<string | null>(null)

  const target = state.targets.find((t) => t.id === selectedTargetId) ?? null
  const city = state.cities.find((c) => c.id === selectedCityId) ?? null

  // Plan for every asset type against the selected target.
  // The dropdown only shows assets that are IN RANGE for this target.
  const plans = state.droneTypes.map((dt) => ({
    dt,
    plan: target ? planMission(state, target, dt) : null,
  }))
  const inRange = plans.filter((p) => p.plan !== null && p.plan.distance <= p.dt.range)
  // Valikus ainult vahendid, mis on ulatuses JA laos (stock > 0)
  const selectable = inRange.filter((p) => (state.assets[p.dt.id] ?? 0) > 0)
  const selectedSelectable = selectable.some((p) => p.dt.id === droneTypeId)
  const selectedPlan = plans.find((p) => p.dt.id === droneTypeId)?.plan ?? null
  const available = state.assets[droneTypeId] ?? 0
  const minDistance =
    target && plans.length > 0
      ? Math.min(...plans.map((p) => p.plan?.distance ?? Infinity))
      : null

  // If the selected asset is out of range or out of stock, auto-switch
  // to the first selectable asset.
  useEffect(() => {
    if (target && !selectedSelectable && selectable.length > 0) {
      setDroneTypeId(selectable[0].dt.id)
      setCount(1)
      setError(null)
    }
  }, [target, selectedSelectable, selectable])

  const launch = () => {
    if (!target || !selectedSelectable) return
    const res = store.launch(target.id, droneTypeId, count)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <div>
        <h3>Enemy targets behind the lines</h3>
        <div style={{ maxHeight: 480, overflowY: 'auto', border: '1px solid #2a3350' }}>
          {state.targets.map((t) => (
            <div
              key={t.id}
              data-focusable
              tabIndex={0}
              onClick={() => onSelectTarget(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectTarget(t.id)
              }}
              style={{
                padding: '8px 10px',
                cursor: 'pointer',
                background: t.id === selectedTargetId ? '#1d2a4a' : 'transparent',
                borderBottom: '1px solid #1a2138',
                opacity: t.destroyed ? 0.5 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{t.name}</strong>
                <span style={{ color: '#8fa3c8', fontSize: 12 }}>
                  {TARGET_KIND_LABEL[t.kind]}
                  {t.destroyed ? ' – DESTROYED' : ''}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#9ecfff' }}>
                HP {Math.round(t.hp)}/{t.maxHp} · AD estimate {Math.round(t.intel.knownAirDefense * 100)}% ·
                intel confidence {Math.round(t.intel.confidence * 100)}%
              </div>
              <div style={{ height: 4, background: '#1a2138', marginTop: 4 }}>
                <div
                  style={{
                    height: 4,
                    width: `${(t.hp / t.maxHp) * 100}%`,
                    background: t.destroyed ? '#555' : '#e05252',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        {city ? (
          <CityPanel state={state} store={store} city={city} />
        ) : (
          <>
        <h3>Mission planning</h3>
        {!target ? (
          <p style={{ color: '#8fa3c8' }}>Select a target from the list or on the map.</p>
        ) : (
          <div style={{ border: '1px solid #2a3350', padding: 12 }}>
            <p style={{ marginTop: 0 }}>
              <strong>{target.name}</strong> ({TARGET_KIND_LABEL[target.kind]})
            </p>

            {selectable.length === 0 ? (
              <p style={{ color: '#e05252' }}>
                {inRange.length === 0
                  ? `No asset in range for this target (distance ~${Math.round(minDistance ?? 0)} km).`
                  : 'All in-range assets are out of stock – wait for production.'}
              </p>
            ) : (
              <>
                <label style={{ display: 'block', margin: '8px 0' }}>
                  Asset (in range & in stock):{' '}
                  <select
                    data-focusable
                    value={droneTypeId}
                    onChange={(e) => {
                      setDroneTypeId(e.target.value)
                      setCount(1)
                      setError(null)
                    }}
                  >
                    {selectable.map(({ dt }) => (
                      <option key={dt.id} value={dt.id}>
                        {dt.name} (stock {state.assets[dt.id] ?? 0}, range {dt.range} km)
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'block', margin: '8px 0' }}>
                  Count:{' '}
                  <input
                    data-focusable
                    type="number"
                    min={1}
                    max={Math.max(1, available)}
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
                    style={{ width: 70 }}
                  />
                </label>
                <div style={{ display: 'flex', gap: 6, margin: '6px 0 10px' }}>
                  <button
                    data-focusable
                    onClick={() => setCount(Math.max(1, available))}
                    disabled={available < 1}
                    style={{ fontSize: 12 }}
                  >
                    Use all ({available})
                  </button>
                  <button
                    data-focusable
                    onClick={() => setCount(Math.max(1, Math.floor(available / 2)))}
                    disabled={available < 2}
                    style={{ fontSize: 12 }}
                  >
                    Use half
                  </button>
                </div>

                {selectedPlan && selectedSelectable && (
                  <p style={{ fontSize: 13, color: '#9ecfff' }}>
                    Distance: {Math.round(selectedPlan.distance)} km · flight time:{' '}
                    ~{Math.round((selectedPlan.etaTicks * SIM_TICK_MS) / 1000)} s (at 1x)
                    <br />
                    Estimated loss risk en route:{' '}
                    <strong style={{ color: selectedPlan.risk > 0.5 ? '#e05252' : '#f0b429' }}>
                      {Math.round(selectedPlan.risk * 100)}%
                    </strong>
                    <br />
                    Assets in stock: {available} · range:{' '}
                    {plans.find((p) => p.dt.id === droneTypeId)?.dt.range} km
                  </p>
                )}
              </>
            )}

            {error && <p style={{ color: '#e05252' }}>{error}</p>}
            <button
              data-focusable
              onClick={launch}
              disabled={target.destroyed || !selectedSelectable}
              style={{
                padding: '8px 16px',
                background: '#f0b429',
                color: '#1a1a1a',
                border: 'none',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              Launch mission
            </button>
          </div>
        )}
          </>
        )}

        <h3 style={{ marginTop: 20 }}>Active missions</h3>
        <OperationsPanel state={state} store={store} onShow3D={onShow3D} />
      </div>
    </div>
  )
}
