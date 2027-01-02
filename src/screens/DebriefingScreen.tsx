import { Map as MapIcon, RotateCcw, Skull, Trophy } from 'lucide-react'
import type { Difficulty } from '../sim'
import type { MissionResult } from '../scenarios/types'
import { useI18n } from '../i18n'
import { MenuTopBar } from '../ui/MenuTopBar'

interface Props {
  result: MissionResult
  scenarioName: string
  difficulty: Difficulty
  /** Sessiooni wall-clock kestus (ms). */
  durationMs: number
  onRetry: () => void
  onSelect: () => void
  onOpenSettings: () => void
  onOpenAbout: () => void
}

const DIFF_NAME: Record<Difficulty, string> = {
  recruit: 'Recruit',
  veteran: 'Veteran',
  commander: 'Commander',
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

// DW-MISSION-001: shared debriefing – tulemus tuleb active session'ilt
// (session.getResult), scenario defineerib oma metric label'id ja statistika.
// Retry = clean session samale stsenaariumile+raskusastmele; Select Mission =
// tagasi valikusse. Lõppenud simulatsiooni EI resuumita.
export function DebriefingScreen({
  result,
  scenarioName,
  difficulty,
  durationMs,
  onRetry,
  onSelect,
  onOpenSettings,
  onOpenAbout,
}: Props) {
  const { t } = useI18n()
  const victory = result.outcome === 'victory'
  const color = victory ? 'var(--amber)' : 'var(--red)'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg)' }}>
      <MenuTopBar onOpenSettings={onOpenSettings} onOpenAbout={onOpenAbout} />
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', display: 'flex', justifyContent: 'center' }}>
        <div
          className="panel"
          data-testid="debriefing-screen"
          style={{ maxWidth: 560, width: '100%', padding: '26px 30px', textAlign: 'center', height: 'fit-content' }}
        >
          <div className="micro" style={{ color: 'var(--text-dim)', marginBottom: 8 }}>
            {t('debrief.title')}
          </div>
          <div style={{ color, display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
            {victory ? <Trophy size={52} strokeWidth={1.5} /> : <Skull size={52} strokeWidth={1.5} />}
          </div>
          <h2 style={{ margin: '0 0 4px', color, fontSize: 28, letterSpacing: '0.14em' }} data-testid="debrief-outcome">
            {result.reason}
          </h2>
          <div className="micro" style={{ marginBottom: 14 }}>
            {t('debrief.scenario')}: <strong style={{ color: 'var(--text)' }}>{scenarioName}</strong> ·{' '}
            {t('header.difficulty')}: {DIFF_NAME[difficulty]} · {t('debrief.duration')}:{' '}
            {formatDuration(durationMs)}
          </div>
          <p style={{ fontSize: 14, color: 'var(--text-dim)' }}>{result.summary}</p>
          <div style={{ margin: '16px 0', textAlign: 'left' }}>
            {result.stats.map((s) => (
              <div
                key={s.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '5px 0',
                  borderBottom: '1px solid var(--border)',
                  fontSize: 13,
                }}
              >
                <span style={{ color: 'var(--text-dim)' }}>{s.label}</span>
                <span className="mono" style={{ color: 'var(--text)' }}>
                  {s.value}
                </span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button data-focusable data-testid="debrief-select" onClick={onSelect}>
              <MapIcon size={14} /> {t('debrief.select')}
            </button>
            <button
              data-focusable
              data-testid="debrief-retry"
              className="btn-primary"
              onClick={onRetry}
              style={{ justifyContent: 'center' }}
            >
              <RotateCcw size={14} /> {t('debrief.retry')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
