import { Crosshair, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  onClose: () => void
}

// About popup – avamisel pannakse mäng pausile (App teeb seda).
// data-modal → fookus püsib popupi sees (gamepad navigatsioon).
// Kompaktne ja skrollitav, et mahtuks ka väiksemale ekraanile.
export function AboutPopup({ onClose }: Props) {
  const { t } = useI18n()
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
      <div
        className="panel"
        style={{
          padding: '18px 22px',
          maxWidth: 540,
          maxHeight: '88vh',
          overflowY: 'auto',
          fontSize: 13,
          lineHeight: 1.45,
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 20 }}>
          <Crosshair size={20} style={{ color: 'var(--amber)' }} />
          DroneWars <span className="logo-version">v0.2</span>
        </h2>
        <p style={{ margin: '6px 0' }}>{t('about.intro')}</p>
        <p style={{ color: 'var(--amber)', fontSize: 12, margin: '6px 0' }}>
          <strong>{t('about.objective')}</strong>
        </p>
        <h4 style={{ marginBottom: 4, marginTop: 10, fontSize: 13 }}>{t('about.doctrine.title')}</h4>
        <ul style={{ marginTop: 0, marginBottom: 6, paddingLeft: 18, fontSize: 12, color: 'var(--text-dim)' }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n} style={{ marginBottom: 2 }}>
              {t(`about.doctrine.${n}`)}
            </li>
          ))}
        </ul>
        <h4 style={{ marginBottom: 4, marginTop: 8, fontSize: 12 }}>{t('about.tech')}</h4>
        <ul
          className="mono"
          style={{ marginTop: 0, marginBottom: 6, paddingLeft: 18, fontSize: 10.5, lineHeight: 1.5, color: 'var(--text-dim)' }}
        >
          <li>Vite + TypeScript</li>
          <li>React + react-three-fiber (Three.js) – 3D strike view</li>
          <li>Custom Canvas 2D strategic map (procedural, seeded)</li>
          <li>Gamepad API + keyboard/mouse input abstraction</li>
          <li>Vitest – deterministic simulation tests</li>
          <li>lucide-react icons · Rajdhani / Share Tech Mono / Orbitron fonts</li>
        </ul>

        <h4 style={{ marginBottom: 4, marginTop: 8, fontSize: 12 }}>{t('about.controls')}</h4>
        <p
          className="mono"
          style={{ color: 'var(--text-dim)', fontSize: 10.5, lineHeight: 1.5, margin: '0 0 10px', whiteSpace: 'pre-line' }}
        >
          {t('about.controlsText')}
        </p>
        <button
          data-focusable
          className="btn-primary"
          onClick={onClose}
          style={{ padding: '6px 16px', fontSize: 12 }}
        >
          <X size={13} /> {t('about.close')}
        </button>

        {/* Päris all ja kõige väiksemas kirjas */}
        <p
          style={{
            color: 'var(--text-faint)',
            fontSize: 9.5,
            textAlign: 'center',
            margin: '12px 0 0',
            letterSpacing: '0.04em',
          }}
        >
          {t('about.developed')}
        </p>
      </div>
    </div>
  )
}
