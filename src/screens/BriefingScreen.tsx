import { useState } from 'react'
import { ArrowLeft, Clock, Play, ShieldAlert, Target } from 'lucide-react'
import type { Difficulty } from '../sim'
import type { ScenarioDefinition } from '../scenarios/types'
import { useI18n } from '../i18n'
import { MenuTopBar } from '../ui/MenuTopBar'
import { AudioToggles } from '../ui/AudioToggles'

interface Props {
  def: ScenarioDefinition
  onBack: () => void
  onStart: (difficulty: Difficulty, seed: number | null) => void
  onOpenSettings: () => void
  onOpenAbout: () => void
}

// Sama raskusastme nimed mis NewScenarioPopup kasutas (EN nimed ka ET UI-s –
// olemasolev käitumine säilib).
const DIFF_NAME: Record<Difficulty, string> = {
  recruit: 'Recruit',
  veteran: 'Veteran',
  commander: 'Commander',
}

// DW-MISSION-001: eraldi briefing enne live mängu – premise, objective,
// reeglid, kaotuse tingimus, kestus, raskusaste (+ seed capability) ja Start.
// Back läheb valikusse ilma globaalseid seadeid kaotamata.
export function BriefingScreen({ def, onBack, onStart, onOpenSettings, onOpenAbout }: Props) {
  const { t, lang } = useI18n()
  const [difficulty, setDifficulty] = useState<Difficulty>(
    def.difficulties.includes('veteran') ? 'veteran' : def.difficulties[0],
  )
  const [seed, setSeed] = useState('')

  const start = () => {
    const parsed = Number(seed)
    const s = seed.trim() !== '' && Number.isFinite(parsed) ? Math.abs(Math.floor(parsed)) : null
    onStart(difficulty, s)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg)' }}>
      <MenuTopBar onOpenSettings={onOpenSettings} onOpenAbout={onOpenAbout} />
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px' }}>
        <div className="panel" style={{ maxWidth: 720, margin: '0 auto', padding: '22px 26px' }} data-testid="briefing-screen">
          <div className="panel-header" style={{ fontSize: 14 }}>
            <Target size={15} /> {def.card.name[lang]}
          </div>

          <p style={{ fontSize: 14, marginTop: 8 }}>{def.card.premise[lang]}</p>

          <div style={{ margin: '14px 0' }}>
            <div className="micro" style={{ color: 'var(--amber)', marginBottom: 4 }}>
              {t('brief.objective')}
            </div>
            <div style={{ fontSize: 14, color: 'var(--amber)', fontWeight: 700 }}>
              {def.briefing.objective[lang]}
            </div>
          </div>

          <div style={{ margin: '14px 0' }}>
            <div className="micro" style={{ color: 'var(--amber)', marginBottom: 4 }}>
              {t('brief.rules')}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>
              {def.briefing.rules.map((r, i) => (
                <div key={i} style={{ marginBottom: 4 }}>
                  {r[lang]}
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              border: '1px solid var(--border)',
              borderLeft: '3px solid var(--red)',
              padding: '8px 12px',
              margin: '14px 0',
              fontSize: 13,
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
            }}
          >
            <ShieldAlert size={15} color="var(--red)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <span className="micro" style={{ color: 'var(--red)' }}>
                {t('brief.defeat')}:{' '}
              </span>
              {def.briefing.defeatCondition[lang]}
            </div>
          </div>

          <div className="micro" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 14 }}>
            <Clock size={11} /> {t('menu.duration')}: {def.card.duration[lang]}
          </div>

          <div className="micro" style={{ marginBottom: 6 }}>
            {t('header.difficulty')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {def.difficulties.map((d) => (
              <button
                key={d}
                data-focusable
                data-testid={`brief-diff-${d}`}
                onClick={() => setDifficulty(d)}
                style={{
                  textAlign: 'left',
                  textTransform: 'none',
                  letterSpacing: '0.02em',
                  padding: '8px 12px',
                  borderColor: difficulty === d ? 'var(--amber)' : 'var(--border)',
                  background: difficulty === d ? 'rgba(240, 180, 41, 0.08)' : 'var(--bg-panel-2)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13, color: difficulty === d ? 'var(--amber)' : 'var(--text)' }}>
                    {DIFF_NAME[d]}
                  </strong>
                  {difficulty === d && <span className="micro" style={{ color: 'var(--amber)' }}>✓</span>}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
                  {t(`diff.${d}.desc`)}
                </div>
              </button>
            ))}
          </div>

          {def.capabilities.seedInput && (
            <label style={{ display: 'block', marginBottom: 14 }}>
              <span className="micro">{t('newscenario.seed')}</span>
              <input
                data-focusable
                data-testid="brief-seed"
                type="text"
                inputMode="numeric"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder={t('newscenario.seedHint')}
                style={{ display: 'block', width: '100%', marginTop: 4, fontSize: 12 }}
              />
            </label>
          )}

          <AudioToggles />

          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button data-focusable data-testid="brief-back" onClick={onBack}>
              <ArrowLeft size={14} /> {t('brief.back')}
            </button>
            <button
              data-focusable
              data-testid="brief-start"
              className="btn-primary"
              onClick={start}
              style={{ justifyContent: 'center' }}
            >
              <Play size={14} /> {t('brief.start')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
