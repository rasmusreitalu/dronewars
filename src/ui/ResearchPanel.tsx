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
import { translateError, useI18n } from '../i18n'

const BRANCH_ICONS: Record<ResearchBranch, LucideIcon> = {
  production: Factory,
  speed: Gauge,
  payload: Bomb,
  fob: Flag,
}

interface Props {
  state: GameState
  store: GameStore
}

// R&D paneel: 3 haru + FOB, korraga üks uurimus, edeneb tick'idega
export function ResearchPanel({ state, store }: Props) {
  const { t, lang } = useI18n()
  const [error, setError] = useState<string | null>(null)
  const r = state.research

  const start = (b: ResearchBranch) => {
    const res = store.startResearch(b)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }

  const branches: ResearchBranch[] = ['production', 'speed', 'payload', 'fob']

  return (
    <div style={{ maxWidth: 900 }}>
      <h3>{t('rnd.title')}</h3>
      <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>{t('rnd.subtitle')}</p>
      {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{translateError(error, lang)}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        {branches.map((b) => {
          const Icon = BRANCH_ICONS[b]
          const level = r.levels[b]
          const maxLevel = MAX_RESEARCH_LEVEL[b]
          const maxed = level >= maxLevel
          const nextLevel = level + 1
          const cost = RESEARCH_COST_TICKS[b][nextLevel] ?? 0
          const isActive = r.active === b
          const progress = isActive && cost > 0 ? Math.min(1, r.progress / cost) : 0
          return (
            <div key={b} className="panel" style={{ padding: 12 }}>
              <div style={{ color: 'var(--amber)', marginBottom: 4 }}>
                <Icon size={24} strokeWidth={1.8} />
              </div>
              <strong style={{ letterSpacing: '0.04em', textTransform: 'uppercase', fontSize: 14 }}>
                {t(`rnd.branch.${b}.name`)}
              </strong>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', margin: '4px 0 8px' }}>
                {t(`rnd.branch.${b}.desc`)}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span className="micro">{t('rnd.level')}</span>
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
                    {t('rnd.researching', {
                      p: Math.round(progress * 100),
                      a: r.progress,
                      b: cost,
                    })}
                  </div>
                  <div className="bar" style={{ marginTop: 4 }}>
                    <div style={{ width: `${progress * 100}%`, background: 'var(--amber)' }} />
                  </div>
                </div>
              )}
              {maxed ? (
                <div className="micro" style={{ color: 'var(--blue)', fontWeight: 700 }}>
                  {t('rnd.maxLevel')}
                </div>
              ) : (
                <button
                  data-focusable
                  onClick={() => start(b)}
                  disabled={r.active !== null}
                  style={{ fontSize: 12, marginTop: 4 }}
                >
                  {t('rnd.researchBtn', {
                    n: nextLevel,
                    s: Math.round((cost * SIM_TICK_MS) / 1000),
                  })}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <h4 style={{ marginTop: 24 }}>{t('rnd.escalation')}</h4>
      <p style={{ fontSize: 13, color: 'var(--amber)' }}>{t('rnd.tierText', { t: state.enemyTier })}</p>

      <h4 style={{ marginTop: 24 }}>{t('rnd.fobTitle')}</h4>
      <p style={{ fontSize: 13, color: 'var(--text-dim)' }}>
        {t('rnd.fobText', {
          a: state.fobs.filter((f) => !f.destroyed).length,
          b: maxFobs(state),
        })}
      </p>
    </div>
  )
}
