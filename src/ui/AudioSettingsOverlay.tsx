import { useState } from 'react'
import { Settings, SkipForward, Volume2, X } from 'lucide-react'
import { audio } from '../audio/audio'
import { DIALOGUE_FILES, SFX_FILES } from '../audio/eventSounds'
import { useAudioSettings, useCurrentTrackName } from '../audio/useAudio'
import { setAnimationsEnabled, useAnimationsEnabled } from '../render/scene3d/animationSettings'
import { useI18n } from '../i18n'

interface Props {
  onClose: () => void
}

// Seadete screen — avaneb header'i hammasratta ikoonist.
// 3D animatsioonid sisse/välja + muusika/heli sisse-välja, järgmise loo valik,
// 3 eraldi helitugevust (muusika / heliefektid / dialoog).
export function AudioSettingsOverlay({ onClose }: Props) {
  const { t } = useI18n()
  const s = useAudioSettings()
  const animationsOn = useAnimationsEnabled()
  const trackName = useCurrentTrackName()
  const [testLine, setTestLine] = useState(DIALOGUE_FILES[0].src)

  const slider = (label: string, value: number, onChange: (v: number) => void) => (
    <label style={{ display: 'block', marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span className="micro">{label}</span>
        <span className="mono" style={{ fontSize: 11 }}>
          {Math.round(value * 100)}%
        </span>
      </div>
      <input
        data-focusable
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        style={{ width: '100%' }}
      />
    </label>
  )

  const toggle = (on: boolean, label: string, onToggle: () => void) => (
    <button
      data-focusable
      onClick={onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: '8px 12px',
        marginBottom: 8,
        fontSize: 12,
        borderColor: on ? 'var(--amber)' : 'var(--border)',
        background: on ? 'rgba(240, 180, 41, 0.08)' : 'var(--bg-panel-2)',
        color: on ? 'var(--amber)' : 'var(--text-dim)',
      }}
    >
      <span>{label}</span>
      <span className="mono" style={{ marginLeft: 'auto', fontSize: 11 }}>
        {on ? t('audio.on') : t('audio.off')}
      </span>
    </button>
  )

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
        zIndex: 70,
        padding: 16,
      }}
    >
      <div className="panel" style={{ maxWidth: 400, width: '100%', padding: '18px 22px' }}>
        <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Settings size={14} /> {t('settings.title')}
          </span>
          <button data-focusable onClick={onClose} style={{ padding: '2px 8px' }}>
            <X size={13} />
          </button>
        </div>

        {/* 3D destruktsioonianimatsioonid (owner'i soov) */}
        {toggle(animationsOn, t('settings.animations'), () => setAnimationsEnabled(!animationsOn))}
        <div className="micro" style={{ margin: '-4px 0 10px', color: 'var(--text-faint)', lineHeight: 1.4 }}>
          {t('settings.animationsHint')}
        </div>

        {toggle(s.musicOn, t('audio.music'), () => audio.updateSettings({ musicOn: !s.musicOn }))}
        {toggle(s.sfxOn, t('audio.sfx'), () => audio.updateSettings({ sfxOn: !s.sfxOn }))}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            margin: '12px 0',
            padding: '8px 12px',
            border: '1px solid var(--border)',
            fontSize: 12,
          }}
        >
          <Volume2 size={14} color="var(--amber)" />
          <span className="micro">{t('audio.nowPlaying')}</span>
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 11 }}>
            {trackName}
          </span>
          <button
            data-focusable
            onClick={() => audio.next()}
            title={t('audio.nextTrack')}
            style={{ padding: '3px 8px', fontSize: 11 }}
          >
            <SkipForward size={12} /> {t('audio.nextTrack')}
          </button>
        </div>

        {slider(t('audio.volumeMusic'), s.musicVolume, (v) => audio.updateSettings({ musicVolume: v }))}
        {slider(t('audio.volumeSfx'), s.sfxVolume, (v) => audio.updateSettings({ sfxVolume: v }))}
        {slider(t('audio.volumeDialogue'), s.dialogueVolume, (v) =>
          audio.updateSettings({ dialogueVolume: v }),
        )}

        {/* Testnupud – kuula ridu/efekte kohe, ilma mängu käivitamata */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
          <div className="micro" style={{ marginBottom: 6 }}>
            {t('audio.test')}
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <select
              data-focusable
              value={testLine}
              onChange={(e) => setTestLine(e.target.value)}
              style={{ flex: 1, fontSize: 11, minWidth: 0 }}
            >
              {DIALOGUE_FILES.map((f) => (
                <option key={f.src} value={f.src}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              data-focusable
              onClick={() => audio.playDialogue(testLine)}
              title={t('audio.test')}
              style={{ padding: '4px 10px', fontSize: 11 }}
            >
              ▶
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {SFX_FILES.map((f) => (
              <button
                key={f.src}
                data-focusable
                onClick={() => audio.playSfx(f.src)}
                style={{ padding: '4px 10px', fontSize: 11 }}
              >
                ▶ {f.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button data-focusable className="btn-primary" onClick={onClose}>
            {t('audio.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
