import { useEffect, useState } from 'react'
import {
  Building2,
  Crosshair,
  Flag,
  Plane,
  Radar,
  Send,
  Shield,
  Target as TargetIcon,
  Warehouse,
  Waves,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { GameState, SIM_TICK_MS, TARGET_KIND_LABEL, TargetKind, planMission, routeDistance } from '../sim'
import { GameStore } from '../game/store'
import { OperationsPanel } from './OperationsPanel'
import { CityPanel } from './CityPanel'

const KIND_ICON: Record<TargetKind, LucideIcon> = {
  bridge: Waves,
  depot: Warehouse,
  radar: Radar,
  command: Building2,
  airfield: Plane,
  sam: Shield,
  fob: Flag,
}

function KindIcon({ kind, color }: { kind: TargetKind; color: string }) {
  const Icon = KIND_ICON[kind]
  return <Icon size={13} color={color} style={{ flexShrink: 0 }} />
}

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
  // Target list filters (Dot'i tagasiside: 40 objekti nimekiri vajab filtreid/sortimist)
  const [kindFilter, setKindFilter] = useState<'all' | TargetKind>('all')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'name' | 'distance' | 'hp'>('name')
  const [inRangeOnly, setInRangeOnly] = useState(false)

  // Kaugus igast sihtmärgist lähimast stardipunktist (ühekordne arvutus render'i kohta)
  const distances = new Map(state.targets.map((t) => [t.id, routeDistance(state, t)]))
  const maxRange = Math.max(...state.droneTypes.map((dt) => dt.range))
  const kinds = Array.from(new Set(state.targets.map((t) => t.kind)))
  const filteredTargets = state.targets
    .filter((t) => kindFilter === 'all' || t.kind === kindFilter)
    .filter((t) => search.trim() === '' || t.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((t) => !inRangeOnly || (distances.get(t.id) ?? Infinity) <= maxRange)
    .sort((a, b) => {
      if (sortBy === 'distance') return (distances.get(a.id) ?? 0) - (distances.get(b.id) ?? 0)
      if (sortBy === 'hp') return a.hp / a.maxHp - b.hp / b.maxHp
      return a.name.localeCompare(b.name)
    })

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
      <div className="panel" style={{ padding: 10, display: 'flex', flexDirection: 'column' }}>
        <div className="panel-header">
          <Crosshair size={13} /> Enemy targets behind the lines
          <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-faint)', fontSize: 10 }}>
            {filteredTargets.filter((t) => !t.destroyed).length}/{state.targets.length}
          </span>
        </div>
        {/* Kind filter chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
          <button
            data-focusable
            onClick={() => setKindFilter('all')}
            style={{
              fontSize: 10,
              padding: '2px 8px',
              background: kindFilter === 'all' ? 'var(--amber)' : 'var(--bg-panel-2)',
              color: kindFilter === 'all' ? '#14100a' : 'var(--text-dim)',
            }}
          >
            All
          </button>
          {kinds.map((k) => (
            <button
              key={k}
              data-focusable
              onClick={() => setKindFilter(kindFilter === k ? 'all' : k)}
              title={TARGET_KIND_LABEL[k]}
              style={{
                fontSize: 10,
                padding: '2px 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                background: kindFilter === k ? 'var(--amber)' : 'var(--bg-panel-2)',
                color: kindFilter === k ? '#14100a' : 'var(--text-dim)',
              }}
            >
              <KindIcon kind={k} color={kindFilter === k ? '#14100a' : 'var(--text-dim)'} />
              {TARGET_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        {/* Search + sort + in-range toggle */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
          <input
            data-focusable
            type="text"
            placeholder="Search name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '3px 8px' }}
          />
          <select
            data-focusable
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            style={{ fontSize: 11, padding: '3px 4px' }}
            title="Sort targets"
          >
            <option value="name">A–Z</option>
            <option value="distance">Distance</option>
            <option value="hp">HP %</option>
          </select>
          <button
            data-focusable
            onClick={() => setInRangeOnly((v) => !v)}
            title={`Only targets within range of some asset (max ${maxRange} km)`}
            style={{
              fontSize: 10,
              padding: '3px 8px',
              whiteSpace: 'nowrap',
              background: inRangeOnly ? 'var(--green)' : 'var(--bg-panel-2)',
              color: inRangeOnly ? '#0a140e' : 'var(--text-dim)',
            }}
          >
            In range
          </button>
        </div>
        <div style={{ overflowY: 'auto', maxHeight: 560 }}>
          {filteredTargets.map((t) => (
            <div
              key={t.id}
              data-focusable
              tabIndex={0}
              onClick={() => onSelectTarget(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectTarget(t.id)
              }}
              style={{
                padding: '7px 10px',
                cursor: 'pointer',
                background: t.id === selectedTargetId ? 'rgba(240, 180, 41, 0.08)' : 'transparent',
                borderLeft: t.id === selectedTargetId ? '3px solid var(--amber)' : '3px solid transparent',
                borderBottom: '1px solid var(--border)',
                opacity: t.destroyed ? 0.45 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <strong
                  style={{
                    fontSize: 14,
                    letterSpacing: '0.03em',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <KindIcon
                    kind={t.kind}
                    color={
                      t.destroyed
                        ? 'var(--text-faint)'
                        : t.id === selectedTargetId
                          ? 'var(--amber)'
                          : 'var(--red)'
                    }
                  />
                  {t.name}
                </strong>
                <span className="micro" style={{ textAlign: 'right' }}>
                  {TARGET_KIND_LABEL[t.kind]}
                  {t.destroyed ? ' – DESTROYED' : ''}
                  {t.buildTicks > 0 ? ` – BUILDING ${t.buildTicks}` : ''}
                </span>
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-dim)', margin: '2px 0 4px' }}>
                HP {Math.round(t.hp)}/{t.maxHp} · {Math.round(distances.get(t.id) ?? 0)} km · AD est{' '}
                {Math.round(t.intel.knownAirDefense * 100)}% · intel {Math.round(t.intel.confidence * 100)}%
              </div>
              <div className="bar" style={{ height: 4 }}>
                <div
                  style={{
                    width: `${(t.hp / t.maxHp) * 100}%`,
                    background: t.destroyed ? 'var(--text-faint)' : 'var(--red)',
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
          <div className="panel">
            <div className="panel-header">
              <TargetIcon size={13} /> Mission planning
            </div>
            {!target ? (
              <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>
                Select a target from the list or on the map.
              </p>
            ) : (
              <>
                <p style={{ marginTop: 0, fontSize: 15 }}>
                  <strong>{target.name}</strong>{' '}
                  <span className="micro">({TARGET_KIND_LABEL[target.kind]})</span>
                </p>

                {selectable.length === 0 ? (
                  <p style={{ color: 'var(--red)', fontSize: 13 }}>
                    {inRange.length === 0
                      ? `No asset in range for this target (distance ~${Math.round(minDistance ?? 0)} km).`
                      : 'All in-range assets are out of stock – wait for production.'}
                  </p>
                ) : (
                  <>
                    <label style={{ display: 'block', margin: '8px 0' }}>
                      <span className="micro">Asset (in range & in stock)</span>
                      <select
                        data-focusable
                        value={droneTypeId}
                        onChange={(e) => {
                          setDroneTypeId(e.target.value)
                          setCount(1)
                          setError(null)
                        }}
                        style={{ display: 'block', width: '100%', marginTop: 4 }}
                      >
                        {selectable.map(({ dt }) => (
                          <option key={dt.id} value={dt.id}>
                            {dt.name} (stock {state.assets[dt.id] ?? 0}, range {dt.range} km)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: 'block', margin: '8px 0' }}>
                      <span className="micro">Count</span>
                      <input
                        data-focusable
                        type="number"
                        min={1}
                        max={Math.max(1, available)}
                        value={count}
                        onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
                        style={{ display: 'block', width: 90, marginTop: 4 }}
                      />
                    </label>
                    <div style={{ display: 'flex', gap: 6, margin: '6px 0 10px' }}>
                      <button
                        data-focusable
                        onClick={() => setCount(Math.max(1, available))}
                        disabled={available < 1}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        Use all ({available})
                      </button>
                      <button
                        data-focusable
                        onClick={() => setCount(Math.max(1, Math.floor(available / 2)))}
                        disabled={available < 2}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        Use half
                      </button>
                    </div>

                    {selectedPlan && selectedSelectable && (
                      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">Distance</span>
                          <span className="mono">{Math.round(selectedPlan.distance)} km</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">Flight time (1x)</span>
                          <span className="mono">~{Math.round((selectedPlan.etaTicks * SIM_TICK_MS) / 1000)} s</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">Loss risk en route</span>
                          <span
                            className="mono"
                            style={{ color: selectedPlan.risk > 0.5 ? 'var(--red)' : 'var(--amber)' }}
                          >
                            {Math.round(selectedPlan.risk * 100)}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">Assets in stock · range</span>
                          <span className="mono">
                            {available} · {plans.find((p) => p.dt.id === droneTypeId)?.dt.range} km
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{error}</p>}
                <button
                  data-focusable
                  className="btn-primary"
                  onClick={launch}
                  disabled={target.destroyed || !selectedSelectable}
                  style={{ width: '100%', justifyContent: 'center', padding: '9px 16px' }}
                >
                  <Send size={14} /> Launch mission
                </button>
              </>
            )}
          </div>
        )}

        <h3 style={{ marginTop: 20 }}>Active missions</h3>
        <OperationsPanel state={state} store={store} onShow3D={onShow3D} />
      </div>
    </div>
  )
}
