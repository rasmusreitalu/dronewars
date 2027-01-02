import { useState } from 'react'
import { Check, ChevronDown, Crosshair, Settings, Info } from 'lucide-react'
import { useI18n } from '../i18n'

// Jagatud keelevaliku nupp (menu ekraanid; CampaignScreen'i header'is on
// oma inline variant – DW-MISSION-001 ei puutu töötavat gameplay UI-d).
export function LangSwitch() {
  const { lang, setLang, t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <button
        data-focusable
        onClick={() => setOpen((v) => !v)}
        className="mono"
        style={{ fontSize: 11, padding: '4px 8px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}
        title={t('header.language')}
      >
        {lang.toUpperCase()} <ChevronDown size={11} />
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            zIndex: 80,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border-bright)',
            padding: 4,
          }}
        >
          {(['en', 'et'] as const).map((l) => (
            <button
              key={l}
              data-focusable
              onClick={() => {
                setLang(l)
                setOpen(false)
              }}
              className="mono"
              style={{
                fontSize: 11,
                padding: '4px 10px',
                fontWeight: 700,
                background: lang === l ? 'var(--amber)' : 'transparent',
                color: lang === l ? '#14100a' : 'var(--text)',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {lang === l && <Check size={11} />} {l.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Menu ekraanide ühine ülariba: logo + keelevalik + seaded + about. */
export function MenuTopBar({
  onOpenSettings,
  onOpenAbout,
}: {
  onOpenSettings: () => void
  onOpenAbout: () => void
}) {
  const { t } = useI18n()
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '10px 20px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg-panel)',
        flexWrap: 'wrap',
      }}
    >
      <h1 className="logo" style={{ margin: 0 }}>
        <Crosshair size={18} strokeWidth={2.2} />
        DroneWars
        <span className="logo-version">v0.4</span>
      </h1>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button data-focusable onClick={onOpenAbout} title={t('header.about')} style={{ padding: '4px 8px', display: 'flex', alignItems: 'center' }}>
          <Info size={14} />
        </button>
        <button
          data-focusable
          data-testid="menu-settings"
          onClick={onOpenSettings}
          title={t('settings.title')}
          style={{ padding: '4px 8px', display: 'flex', alignItems: 'center' }}
        >
          <Settings size={14} />
        </button>
        <LangSwitch />
      </div>
    </div>
  )
}
