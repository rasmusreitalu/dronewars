import { Crosshair, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  onClose: () => void
}

// About popup – avamisel pannakse mäng pausile (App teeb seda).
// data-modal → fookus püsib popupi sees (gamepad navigatsioon).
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
      }}
    >
      <div
        className="panel"
        style={{
          padding: '24px 28px',
          maxWidth: 540,
          fontSize: 14,
          lineHeight: 1.5,
        }}
      >
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Crosshair size={22} style={{ color: 'var(--amber)' }} />
          DroneWars <span className="logo-version">v0.1</span>
        </h2>
        <p>{t('about.intro')}</p>
        <p style={{ color: 'var(--amber)', fontSize: 13 }}>
          <strong>{t('about.objective')}</strong>
        </p>
        <h4 style={{ marginBottom: 6, marginTop: 14 }}>{t('about.doctrine.title')}</h4>
        <ul style={{ marginTop: 0, paddingLeft: 20, fontSize: 13, color: 'var(--text-dim)' }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n}>{t(`about.doctrine.${n}`)}</li>
          ))}
        </ul>
        <h4 style={{ marginBottom: 6 }}>{t('about.tech')}</h4>
        <ul className="mono" style={{ marginTop: 0, paddingLeft: 20, fontSize: 12, color: 'var(--text-dim)' }}>
          <li>Vite + TypeScript</li>
          <li>React + react-three-fiber (Three.js) – 3D strike view</li>
          <li>Custom Canvas 2D strategic map (procedural, seeded)</li>
          <li>Gamepad API + keyboard/mouse input abstraction</li>
          <li>Vitest – deterministic simulation tests</li>
          <li>lucide-react icons · Rajdhani / Share Tech Mono / Orbitron fonts</li>
        </ul>
        <p style={{ color: 'var(--text-faint)', fontSize: 13, marginTop: 18 }}>
          {t('about.developed')}
        </p>

        <h4 style={{ marginBottom: 6, marginTop: 18 }}>{t('about.controls')}</h4>
        <p
          className="mono"
          style={{ color: 'var(--text-dim)', fontSize: 12, marginTop: 0, whiteSpace: 'pre-line' }}
        >
          {t('about.controlsText')}
        </p>
        <button
          data-focusable
          className="btn-primary"
          onClick={onClose}
          style={{ marginTop: 12, padding: '8px 18px' }}
        >
          <X size={14} /> {t('about.close')}
        </button>
      </div>
    </div>
  )
}
