import { useEffect, useState } from 'react'
import {
  Building2,
  Crosshair,
  Flag,
  Plane,
  Radar,
  Rocket,
  Warehouse,
  Waves,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { GameState, TargetKind, routeDistance } from '../sim'
import { KIND_LABEL, useI18n } from '../i18n'

const KIND_ICON: Record<TargetKind, LucideIcon> = {
  bridge: Waves,
  depot: Warehouse,
  radar: Radar,
  command: Building2,
  airfield: Plane,
  sam: Rocket,
  fob: Flag,
}

function KindIcon({ kind, color }: { kind: TargetKind; color: string }) {
  const Icon = KIND_ICON[kind]
  return <Icon size={13} color={color} style={{ flexShrink: 0 }} />
}

interface Props {
  state: GameState
  selectedTargetId: string | null
  onSelectTarget: (id: string | null) => void
}

// Vasak paneel: otsitav/filterdatav sihtmärkide nimekiri (map-first layout).
// Filtreerimisel peidetud valik tühjeneb (Dot'i pisiviga).
export function TargetListPanel({ state, selectedTargetId, onSelectTarget }: Props) {
  const { t, lang } = useI18n()
  const kindLabel = (k: TargetKind) => KIND_LABEL[lang][k]
  const [kindFilter, setKindFilter] = useState<'all' | TargetKind>('all')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'name' | 'distance' | 'hp'>('name')
  const [inRangeOnly, setInRangeOnly] = useState(false)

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

  // Kui valitud objekt filtreeriti välja, tühjenda valik (muidu jääks
  // parempoolses paneelis nähtamatu objekt valituks)
  useEffect(() => {
    if (selectedTargetId && !filteredTargets.some((t2) => t2.id === selectedTargetId)) {
      onSelectTarget(null)
    }
  }, [filteredTargets, selectedTargetId, onSelectTarget])

  return (
    <div className="panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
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
      <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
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
                  fontSize: 13,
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
  )
}
