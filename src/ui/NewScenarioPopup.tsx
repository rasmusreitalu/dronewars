import { useState } from 'react'
import { RotateCcw, X } from 'lucide-react'
import type { Difficulty } from '../sim'
import { AudioToggles } from './AudioToggles'
import { useI18n } from '../i18n'

interface Props {
  initialDifficulty: Difficulty
  onCreate: (seed: number | null, difficulty: Difficulty) => void
  onClose: () => void
}

const DIFFS: Difficulty[] = ['recruit', 'veteran', 'commander']
const DIFF_NAME: Record<Difficulty, string> = {
  recruit: 'Recruit',
  veteran: 'Veteran',
  commander: 'Commander',
}

// Uue stsenaariumi popup: raskusaste seletustega + seed valik.
// Avaneb "New scenario" nupust (ka Game Over ekraanilt).
export function NewScenarioPopup({ initialDifficulty, onCreate, onClose }: Props) {
  const { t } = useI18n()
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty)
  const [seed, setSeed] = useState('')

  const create = () => {
    const parsed = Number(seed)
    const s =
      seed.trim() !== '' && Number.isFinite(parsed) ? Math.abs(Math.floor(parsed)) : null
    onCreate(s, difficulty)
  }

  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.85)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 60,
        padding: 16,
      }}
    >
      <div className="panel" style={{ maxWidth: 460, width: '100%', padding: '18px 22px' }}>
        <div className="panel-header">
          <RotateCcw size={14} /> {t('newscenario.title')}
        </div>
        <div className="micro" style={{ marginBottom: 6 }}>
          {t('newscenario.difficulty')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
          {DIFFS.map((d) => (
            <button
              key={d}
              data-focusable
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
                <strong
                  style={{ fontSize: 13, color: difficulty === d ? 'var(--amber)' : 'var(--text)' }}
                >
                  {DIFF_NAME[d]}
                </strong>
                {difficulty === d && (
                  <span className="micro" style={{ color: 'var(--amber)' }}>
                    ✓
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
                {t(`diff.${d}.desc`)}
              </div>
            </button>
          ))}
        </div>
        <label style={{ display: 'block', marginBottom: 14 }}>
          <span className="micro">{t('newscenario.seed')}</span>
          <input
            data-focusable
            type="text"
            inputMode="numeric"
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
            placeholder={t('newscenario.seedHint')}
            style={{ display: 'block', width: '100%', marginTop: 4, fontSize: 12 }}
          />
        </label>
        {/* Samad helivalikud mis intro popup'is (vaikimisi SEES) */}
        <AudioToggles />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button data-focusable onClick={onClose}>
            <X size={13} /> {t('newscenario.cancel')}
          </button>
          <button data-focusable className="btn-primary" onClick={create}>
            <RotateCcw size={13} /> {t('newscenario.create')}
          </button>
        </div>
      </div>
    </div>
  )
}
