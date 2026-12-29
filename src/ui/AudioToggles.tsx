import { Music, Volume2 } from 'lucide-react'
import { audio } from '../audio/audio'
import { useAudioSettings } from '../audio/useAudio'
import { useI18n } from '../i18n'

// Korduvakasutatav muusika/heli sisse-välja valik (intro popup + new scenario popup).
// Vaikimisi mõlemad SEES. Muudatus rakendub kohe (localStorage + audio manager).
export function AudioToggles() {
  const { t } = useI18n()
  const s = useAudioSettings()

  const row = (on: boolean, label: string, icon: React.ReactNode, onToggle: () => void) => (
    <button
      data-focusable
      onClick={onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        fontSize: 12,
        borderColor: on ? 'var(--amber)' : 'var(--border)',
        background: on ? 'rgba(240, 180, 41, 0.08)' : 'var(--bg-panel-2)',
        color: on ? 'var(--amber)' : 'var(--text-dim)',
      }}
    >
      {icon}
      <span>{label}</span>
      <span className="mono" style={{ marginLeft: 'auto', fontSize: 11 }}>
        {on ? t('audio.on') : t('audio.off')}
      </span>
    </button>
  )

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
      {row(s.musicOn, t('audio.music'), <Music size={14} />, () =>
        audio.updateSettings({ musicOn: !s.musicOn }),
      )}
      {row(s.sfxOn, t('audio.sfx'), <Volume2 size={14} />, () =>
        audio.updateSettings({ sfxOn: !s.sfxOn }),
      )}
    </div>
  )
}
