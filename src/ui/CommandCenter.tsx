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
import { GameState, SIM_TICK_MS, TargetKind, planMission, routeDistance } from '../sim'
import { GameStore } from '../game/store'
import { OperationsPanel } from './OperationsPanel'
import { CityPanel } from './CityPanel'
import { KIND_LABEL, translateError, useI18n } from '../i18n'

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
  const { t, lang } = useI18n()
  const kindLabel = (k: TargetKind) => KIND_LABEL[lang][k]
  const [droneTypeId, setDroneTypeId] = useState(state.droneTypes[0].id)
  const [count, setCount] = useState(1)
  const [error, setError] = useState<string | null>(null)
  // Target list filters (Dot'i tagasiside: 40 objekti nimekiri vajab filtreid/sortimist)
  const [kindFilter, setKindFilter] = useState<'all' | TargetKind>('all')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'name' | 'distance' | 'hp'>('name')
  const [inRangeOnly, setInRangeOnly] = useState(false)

  // Kaugus igast sihtmärgist lähimast stardipunktist (ühekordne arvutus render'i kohta)
  const distances = new Map(state.targets.map((t2) => [t2.id, routeDistance(state, t2)]))
  const maxRange = Math.max(...state.droneTypes.map((dt) => dt.range))
  const kinds = Array.from(new Set(state.targets.map((t2) => t2.kind)))
  const filteredTargets = state.targets
    .filter((t2) => kindFilter === 'all' || t2.kind === kindFilter)
    .filter((t2) => search.trim() === '' || t2.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((t2) => !inRangeOnly || (distances.get(t2.id) ?? Infinity) <= maxRange)
    .sort((a, b) => {
      if (sortBy === 'distance') return (distances.get(a.id) ?? 0) - (distances.get(b.id) ?? 0)
      if (sortBy === 'hp') return a.hp / a.maxHp - b.hp / b.maxHp
      return a.name.localeCompare(b.name)
    })

  const target = state.targets.find((t2) => t2.id === selectedTargetId) ?? null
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
          <Crosshair size={13} /> {t('cc.title')}
          <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-faint)', fontSize: 10 }}>
            {filteredTargets.filter((t2) => !t2.destroyed).length}/{state.targets.length}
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
            {t('cc.all')}
          </button>
          {kinds.map((k) => (
            <button
              key={k}
              data-focusable
              onClick={() => setKindFilter(kindFilter === k ? 'all' : k)}
              title={kindLabel(k)}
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
              {kindLabel(k)}
            </button>
          ))}
        </div>
        {/* Search + sort + in-range toggle */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
          <input
            data-focusable
            type="text"
            placeholder={t('cc.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '3px 8px' }}
          />
          <select
            data-focusable
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            style={{ fontSize: 11, padding: '3px 4px' }}
            title={t('cc.sortTitle')}
          >
            <option value="name">{t('cc.sortName')}</option>
            <option value="distance">{t('cc.sortDistance')}</option>
            <option value="hp">{t('cc.sortHp')}</option>
          </select>
          <button
            data-focusable
            onClick={() => setInRangeOnly((v) => !v)}
            title={t('cc.inRangeTitle', { max: maxRange })}
            style={{
              fontSize: 10,
              padding: '3px 8px',
              whiteSpace: 'nowrap',
              background: inRangeOnly ? 'var(--green)' : 'var(--bg-panel-2)',
              color: inRangeOnly ? '#0a140e' : 'var(--text-dim)',
            }}
          >
            {t('cc.inRange')}
          </button>
        </div>
        <div style={{ overflowY: 'auto', maxHeight: 560 }}>
          {filteredTargets.map((t2) => (
            <div
              key={t2.id}
              data-focusable
              tabIndex={0}
              onClick={() => onSelectTarget(t2.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectTarget(t2.id)
              }}
              style={{
                padding: '7px 10px',
                cursor: 'pointer',
                background: t2.id === selectedTargetId ? 'rgba(240, 180, 41, 0.08)' : 'transparent',
                borderLeft: t2.id === selectedTargetId ? '3px solid var(--amber)' : '3px solid transparent',
                borderBottom: '1px solid var(--border)',
                opacity: t2.destroyed ? 0.45 : 1,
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
                    kind={t2.kind}
                    color={
                      t2.destroyed
                        ? 'var(--text-faint)'
                        : t2.id === selectedTargetId
                          ? 'var(--amber)'
                          : 'var(--red)'
                    }
                  />
                  {t2.name}
                </strong>
                <span className="micro" style={{ textAlign: 'right' }}>
                  {kindLabel(t2.kind)}
                  {t2.destroyed ? ` ${t('cc.destroyed')}` : ''}
                  {t2.buildTicks > 0 ? ` ${t('cc.building', { n: t2.buildTicks })}` : ''}
                </span>
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-dim)', margin: '2px 0 4px' }}>
                {t('cc.rowInfo', {
                  hp: Math.round(t2.hp),
                  maxHp: t2.maxHp,
                  dist: Math.round(distances.get(t2.id) ?? 0),
                  ad: Math.round(t2.intel.knownAirDefense * 100),
                  intel: Math.round(t2.intel.confidence * 100),
                })}
              </div>
              <div className="bar" style={{ height: 4 }}>
                <div
                  style={{
                    width: `${(t2.hp / t2.maxHp) * 100}%`,
                    background: t2.destroyed ? 'var(--text-faint)' : 'var(--red)',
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
              <TargetIcon size={13} /> {t('cc.planning')}
            </div>
            {!target ? (
              <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>{t('cc.selectTarget')}</p>
            ) : (
              <>
                <p style={{ marginTop: 0, fontSize: 15 }}>
                  <strong>{target.name}</strong>{' '}
                  <span className="micro">({kindLabel(target.kind)})</span>
                </p>

                {selectable.length === 0 ? (
                  <p style={{ color: 'var(--red)', fontSize: 13 }}>
                    {inRange.length === 0
                      ? t('cc.noAssetInRange', { d: Math.round(minDistance ?? 0) })
                      : t('cc.outOfStock')}
                  </p>
                ) : (
                  <>
                    <label style={{ display: 'block', margin: '8px 0' }}>
                      <span className="micro">{t('cc.assetLabel')}</span>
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
                            {t('cc.assetOption', {
                              name: dt.name,
                              stock: state.assets[dt.id] ?? 0,
                              range: dt.range,
                            })}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: 'block', margin: '8px 0' }}>
                      <span className="micro">{t('cc.countLabel')}</span>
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
                        {t('cc.useAll', { n: available })}
                      </button>
                      <button
                        data-focusable
                        onClick={() => setCount(Math.max(1, Math.floor(available / 2)))}
                        disabled={available < 2}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        {t('cc.useHalf')}
                      </button>
                    </div>

                    {selectedPlan && selectedSelectable && (
                      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">{t('cc.distance')}</span>
                          <span className="mono">{Math.round(selectedPlan.distance)} km</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">{t('cc.flightTime')}</span>
                          <span className="mono">~{Math.round((selectedPlan.etaTicks * SIM_TICK_MS) / 1000)} s</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">{t('cc.lossRisk')}</span>
                          <span
                            className="mono"
                            style={{ color: selectedPlan.risk > 0.5 ? 'var(--red)' : 'var(--amber)' }}
                          >
                            {Math.round(selectedPlan.risk * 100)}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                          <span className="micro">{t('cc.stockRange')}</span>
                          <span className="mono">
                            {available} · {plans.find((p) => p.dt.id === droneTypeId)?.dt.range} km
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{translateError(error, lang)}</p>}
                <button
                  data-focusable
                  className="btn-primary"
                  onClick={launch}
                  disabled={target.destroyed || !selectedSelectable}
                  style={{ width: '100%', justifyContent: 'center', padding: '9px 16px' }}
                >
                  <Send size={14} /> {t('cc.launch')}
                </button>
              </>
            )}
          </div>
        )}

        <h3 style={{ marginTop: 20 }}>{t('cc.activeMissions')}</h3>
        <OperationsPanel state={state} store={store} onShow3D={onShow3D} />
      </div>
    </div>
  )
}
