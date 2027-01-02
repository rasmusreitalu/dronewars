import { Clock, Map as MapIcon, Play } from 'lucide-react'
import type { ScenarioDefinition } from '../scenarios/types'
import { useI18n } from '../i18n'
import { MenuTopBar } from '../ui/MenuTopBar'

interface Props {
  scenarios: ScenarioDefinition[]
  error: string | null
  onOpen: (id: string) => void
  onOpenSettings: () => void
  onOpenAbout: () => void
}

// DW-MISSION-001: full-screen scenario selection – EI ole modal töötava
// mängu peal. Page load'il sim EI käivitu (shell ei loo session'i enne
// Start Mission'i). Card'id skaleeruvad ühest mitmele ilma redesign'ita.

// Placeholder art per art võti – selgelt märgistatud, lokaalselt joonistatud
// (CSS gradient + ikoon), ei mingeid väliseid sõltuvusi.
const ART: Record<string, { gradient: string; icon: string }> = {
  'border-war': {
    gradient: 'linear-gradient(135deg, #1d2b1f 0%, #3a2c14 55%, #4a1f1f 100%)',
    icon: '⚔',
  },
  synthetic: {
    gradient: 'linear-gradient(135deg, #1a2138 0%, #2c1a38 100%)',
    icon: '∑',
  },
}

function CardArt({ artKey }: { artKey: string }) {
  const { t } = useI18n()
  const art = ART[artKey] ?? ART['border-war']
  return (
    <div
      style={{
        height: 120,
        background: art.gradient,
        border: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        position: 'relative',
      }}
    >
      <span style={{ fontSize: 40, color: 'var(--amber)', opacity: 0.9 }}>{art.icon}</span>
      <span className="micro" style={{ color: 'var(--text-faint)', fontSize: 9 }}>
        {t('menu.placeholderArt')}
      </span>
    </div>
  )
}

export function ScenarioSelectScreen({ scenarios, error, onOpen, onOpenSettings, onOpenAbout }: Props) {
  const { t, lang } = useI18n()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg)' }}>
      <MenuTopBar onOpenSettings={onOpenSettings} onOpenAbout={onOpenAbout} />
      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 20px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          <h2
            style={{
              margin: '0 0 4px',
              fontSize: 26,
              letterSpacing: '0.14em',
              color: 'var(--amber)',
              textTransform: 'uppercase',
            }}
          >
            {t('menu.title')}
          </h2>
          <p className="micro" style={{ marginBottom: 20 }}>
            {t('menu.subtitle')}
          </p>
          {error && (
            <div
              data-testid="menu-error"
              style={{
                border: '1px solid var(--red)',
                color: 'var(--red)',
                padding: '8px 12px',
                marginBottom: 16,
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 18,
            }}
          >
            {scenarios.map((def) => (
              <div
                key={def.id}
                data-testid={`scenario-card-${def.id}`}
                className="panel"
                style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <CardArt artKey={def.card.art} />
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--amber)',
                  }}
                >
                  {def.card.name[lang]}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-dim)', flex: 1 }}>
                  {def.card.premise[lang]}
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="micro">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={11} /> {t('menu.duration')}: {def.card.duration[lang]}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <MapIcon size={11} /> {def.difficulties.length} × {t('header.difficulty')}
                  </span>
                </div>
                <button
                  data-focusable
                  data-testid={`scenario-open-${def.id}`}
                  className="btn-primary"
                  onClick={() => onOpen(def.id)}
                  style={{ justifyContent: 'center' }}
                >
                  <Play size={13} /> {t('menu.openBriefing')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
