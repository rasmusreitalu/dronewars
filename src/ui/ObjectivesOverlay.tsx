import { Crosshair, Play, Send, Shield, Target } from 'lucide-react'
import { AudioToggles } from './AudioToggles'
import { useI18n } from '../i18n'

interface Props {
  onStart?: () => void
  onExplore?: () => void
  /** Menu režiim (scenario selection): üks Continue nupp kahe asemel. */
  onContinue?: () => void
}

// Esmakordne missiooni briefing – DW-MISSION-001 järgi kuvatakse page load'il
// scenario selection'i peal (sim EI käivitu) ühe Continue nupuga; helivalikud
// saavad alati enne mängu teha (omaniku kriitiline playtesti-parandus).
export function ObjectivesOverlay({ onStart, onExplore, onContinue }: Props) {
  const { t } = useI18n()
  const doctrine = [1, 2, 3, 4, 5]

  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 65,
      }}
    >
      <div className="panel" style={{ maxWidth: 620, padding: '26px 30px' }}>
        <div className="panel-header" style={{ fontSize: 13 }}>
          <Target size={15} /> {t('briefing.title')}
        </div>

        <p style={{ fontSize: 15, marginTop: 4 }}>{t('briefing.intro')}</p>
        <p style={{ color: 'var(--amber)', fontSize: 14 }}>
          <strong>{t('briefing.winLose')}</strong>
        </p>

        <div style={{ margin: '16px 0' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
            <Crosshair size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>{t('briefing.step1.title')}</strong> {t('briefing.step1.text')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
            <Send size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>{t('briefing.step2.title')}</strong> {t('briefing.step2.text')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Shield size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>{t('briefing.step3.title')}</strong> {t('briefing.step3.text')}
            </div>
          </div>
        </div>

        {/* Strateegiline loop, millest uued mängijad (sh AI testijad) kipuvad
            aru saama – kirjutatud selgelt lahti */}
        <div
          style={{
            border: '1px solid var(--border)',
            borderLeft: '3px solid var(--amber)',
            padding: '10px 14px',
            margin: '4px 0 14px',
            background: 'rgba(240, 180, 41, 0.05)',
          }}
        >
          <div className="micro" style={{ color: 'var(--amber)', marginBottom: 6 }}>
            {t('briefing.doctrine.title')}
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-dim)' }}>
            {doctrine.map((n) => (
              <li key={n} style={{ marginBottom: n < 5 ? 4 : 0 }}>
                <strong style={{ color: 'var(--text)' }}>{t(`briefing.doctrine.${n}.lead`)}</strong>{' '}
                {t(`briefing.doctrine.${n}.text`)}
              </li>
            ))}
          </ol>
        </div>

        <p className="mono" style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          {t('briefing.controls')}
        </p>

        {/* Helivalikud – vaikimisi mõlemad SEES; muusika käivitub alles
            nupuvajutuse peale (mitte page load'il) */}
        <AudioToggles />

        <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          {onContinue ? (
            <button data-focusable data-testid="intro-continue" className="btn-primary" onClick={onContinue}>
              <Play size={14} /> {t('briefing.continue')}
            </button>
          ) : (
            <>
              <button data-focusable className="btn-primary" onClick={onStart}>
                <Play size={14} /> {t('briefing.start')}
              </button>
              <button data-focusable onClick={onExplore}>
                {t('briefing.explore')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
