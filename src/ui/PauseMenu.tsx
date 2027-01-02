import { useState } from 'react'
import { Play, RotateCcw, Settings, LogOut, X } from 'lucide-react'
import type { MissionHud } from '../scenarios/types'
import { useI18n } from '../i18n'

interface Props {
  scenarioName: string
  hud: MissionHud | null
  onResume: () => void
  onRestart: () => void
  onQuit: () => void
  onOpenSettings: () => void
}

// DW-MISSION-001: konsistentne pause menu – Resume, Restart Mission,
// Quit to Scenario Selection + seaded. Restart/Quit nõuavad kinnitust
// (selles release'is missiooni salvestust pole). Cancel taastab eelmise
// oleku – menu jääb avatuks ja sim püsib täpselt nii nagu enne.
export function PauseMenu({ scenarioName, hud, onResume, onRestart, onQuit, onOpenSettings }: Props) {
  const { t } = useI18n()
  const [confirm, setConfirm] = useState<'restart' | 'quit' | null>(null)

  return (
    <div
      data-modal
      data-testid="pause-menu"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.85)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 75,
        padding: 16,
      }}
    >
      <div className="panel" style={{ maxWidth: 460, width: '100%', padding: '20px 24px' }}>
        <div className="panel-header">
          <Play size={14} /> {t('pause.title')}
        </div>
        <div className="micro" style={{ marginBottom: 12 }}>
          {scenarioName}
        </div>

        {hud && (
          <div
            style={{
              border: '1px solid var(--border)',
              padding: '8px 10px',
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            {hud.metrics.map((m) => (
              <div key={m.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '2px 0' }}>
                <span style={{ color: 'var(--text-dim)' }}>{m.label}</span>
                <span className="mono">{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {confirm === null ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button data-focusable data-testid="pause-resume" className="btn-primary" onClick={onResume} style={{ justifyContent: 'center' }}>
              <Play size={14} /> {t('pause.resume')}
            </button>
            <button data-focusable data-testid="pause-restart" onClick={() => setConfirm('restart')}>
              <RotateCcw size={14} /> {t('pause.restart')}
            </button>
            <button data-focusable data-testid="pause-quit" onClick={() => setConfirm('quit')}>
              <LogOut size={14} /> {t('pause.quit')}
            </button>
            <button data-focusable data-testid="pause-settings" onClick={onOpenSettings}>
              <Settings size={14} /> {t('pause.settings')}
            </button>
            <div className="micro" style={{ marginTop: 6, color: 'var(--text-faint)' }}>
              {t('pause.noSaveNote')}
            </div>
          </div>
        ) : (
          <div data-testid="pause-confirm">
            <div style={{ fontSize: 14, marginBottom: 14 }}>
              {confirm === 'restart' ? t('pause.confirmRestart') : t('pause.confirmQuit')}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button data-focusable data-testid="pause-confirm-no" onClick={() => setConfirm(null)}>
                <X size={13} /> {t('pause.confirmNo')}
              </button>
              <button
                data-focusable
                data-testid="pause-confirm-yes"
                className="btn-primary"
                onClick={confirm === 'restart' ? onRestart : onQuit}
              >
                {t('pause.confirmYes')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
