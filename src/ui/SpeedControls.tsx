import { Pause, Play } from 'lucide-react'
import { GameState, gameTimeString } from '../sim'

interface Props {
  state: GameState
  onSpeed: (s: number) => void
  onTogglePause: () => void
}

const SPEEDS = [1, 2, 4, 8]

export function SpeedControls({ state, onSpeed, onTogglePause }: Props) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <button data-focusable onClick={onTogglePause} title="Pause (P / Start)" disabled={!state.started}>
        {state.paused ? <Play size={13} /> : <Pause size={13} />}
        {state.paused ? 'Resume' : 'Pause'}
      </button>
      {SPEEDS.map((s) => (
        <button
          key={s}
          data-focusable
          onClick={() => onSpeed(s)}
          className="mono"
          style={{
            padding: '6px 10px',
            fontWeight: 700,
            ...(state.speed === s && !state.paused
              ? {
                  borderColor: 'var(--amber)',
                  color: 'var(--amber)',
                  background: 'rgba(240, 180, 41, 0.08)',
                }
              : {}),
          }}
        >
          {s}x
        </button>
      ))}
      <span className="mono" style={{ marginLeft: 12, color: 'var(--blue)', fontSize: 14 }}>
        {gameTimeString(state)}
        {state.paused ? ' (PAUSED)' : ''}
      </span>
    </div>
  )
}
