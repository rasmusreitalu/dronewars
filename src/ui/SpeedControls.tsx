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
        {state.paused ? '▶ Resume' : '⏸ Pause'}
      </button>
      {SPEEDS.map((s) => (
        <button
          key={s}
          data-focusable
          onClick={() => onSpeed(s)}
          style={{
            fontWeight: state.speed === s && !state.paused ? 'bold' : 'normal',
            outline: state.speed === s && !state.paused ? '2px solid #f0b429' : undefined,
          }}
        >
          {s}x
        </button>
      ))}
      <span style={{ marginLeft: 12, fontFamily: 'monospace', color: '#9ecfff' }}>
        {gameTimeString(state)}
        {state.paused ? ' (paused)' : ''}
      </span>
    </div>
  )
}
