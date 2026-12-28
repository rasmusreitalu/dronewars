import { useState } from 'react'
import { Bomb, Factory, Flag, Gauge } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  GameState,
  MAX_RESEARCH_LEVEL,
  RESEARCH_COST_TICKS,
  ResearchBranch,
  SIM_TICK_MS,
  maxFobs,
} from '../sim'
import { GameStore } from '../game/store'

const BRANCHES: { id: ResearchBranch; name: string; desc: string; Icon: LucideIcon }[] = [
  { id: 'production', name: 'Faster production', desc: 'Build time -15% per level', Icon: Factory },
  { id: 'speed', name: 'Faster flight', desc: 'Asset speed +15% per level', Icon: Gauge },
  { id: 'payload', name: 'Bigger payload', desc: 'Damage +20% per level', Icon: Bomb },
  { id: 'fob', name: 'Extra FOB slot', desc: '+1 max FOB (3 → 4) · long research', Icon: Flag },
]

interface Props {
  state: GameState
  store: GameStore
}

// R&D paneel: 3 haru, korraga üks uurimus, edeneb tick'idega
export function ResearchPanel({ state, store }: Props) {
  const [error, setError] = useState<string | null>(null)
  const r = state.research

  const start = (b: ResearchBranch) => {
    const res = store.startResearch(b)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }

  return (
    <div style={{ maxWidth: 900 }}>
      <h3>Research & Development</h3>
      <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>
        One research at a time – progress advances only while the campaign is running. Choose
        what to invest time in.
      </p>
      {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{error}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        {BRANCHES.map((b) => {
          const level = r.levels[b.id]
          const maxLevel = MAX_RESEARCH_LEVEL[b.id]
          const maxed = level >= maxLevel
          const nextLevel = level + 1
          const cost = RESEARCH_COST_TICKS[b.id][nextLevel] ?? 0
          const isActive = r.active === b.id
          const progress = isActive && cost > 0 ? Math.min(1, r.progress / cost) : 0
          return (
            <div key={b.id} className="panel" style={{ padding: 12 }}>
              <div style={{ color: 'var(--amber)', marginBottom: 4 }}>
                <b.Icon size={24} strokeWidth={1.8} />
              </div>
              <strong style={{ letterSpacing: '0.04em', textTransform: 'uppercase', fontSize: 14 }}>
                {b.name}
              </strong>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', margin: '4px 0 8px' }}>{b.desc}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span className="micro">Level</span>
                <span className="mono">
                  {level}/{maxLevel}
                </span>
              </div>
              <div className="bar" style={{ margin: '4px 0 8px' }}>
                <div
                  style={{
                    width: `${(level / maxLevel) * 100}%`,
                    background: 'var(--blue)',
                  }}
                />
              </div>
              {isActive && (
                <div style={{ marginBottom: 8 }}>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--amber)' }}>
                    RESEARCHING… {Math.round(progress * 100)}% ({r.progress}/{cost} TICKS)
                  </div>
                  <div className="bar" style={{ marginTop: 4 }}>
                    <div style={{ width: `${progress * 100}%`, background: 'var(--amber)' }} />
                  </div>
                </div>
              )}
              {maxed ? (
                <div className="micro" style={{ color: 'var(--blue)', fontWeight: 700 }}>
                  MAX LEVEL
                </div>
              ) : (
                <button
                  data-focusable
                  onClick={() => start(b.id)}
                  disabled={r.active !== null}
                  style={{ fontSize: 12, marginTop: 4 }}
                >
                  Research L{nextLevel} (~{Math.round((cost * SIM_TICK_MS) / 1000)}s at 1x)
                </button>
              )}
            </div>
          )
        })}
      </div>

      <h4 style={{ marginTop: 24 }}>Enemy escalation</h4>
      <p style={{ fontSize: 13, color: 'var(--amber)' }}>
        Enemy tier: <strong>{state.enemyTier}</strong> – over time their assets become faster and
        hit harder. Expect heavier attacks as the campaign drags on.
      </p>

      <h4 style={{ marginTop: 24 }}>Forward operating bases</h4>
      <p style={{ fontSize: 13, color: 'var(--text-dim)' }}>
        FOBs active: {state.fobs.filter((f) => !f.destroyed).length} / {maxFobs(state)} – build them
        from the Map tab ('Build FOB' button) on occupied territory east of the front line, or
        select an existing FOB on the map to relocate it. They shorten strike routes, but have no
        air defense and can be destroyed easily.
      </p>
    </div>
  )
}
