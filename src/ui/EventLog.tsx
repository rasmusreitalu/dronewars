import { ScrollText } from 'lucide-react'
import { GameState, formatGameTime } from '../sim'

export function EventLog({ state }: { state: GameState }) {
  const events = state.events.slice(-40).reverse()
  return (
    <div
      className="panel"
      style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: 10 }}
    >
      <div className="panel-header">
        <ScrollText size={13} /> Event log
        <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-faint)', fontSize: 10 }}>
          {state.events.length} EVENTS
        </span>
      </div>
      <div className="mono" style={{ flex: 1, overflowY: 'auto', fontSize: 12 }}>
        {events.length === 0 && (
          <div style={{ color: 'var(--text-faint)' }}>No events yet – start the campaign.</div>
        )}
        {events.map((e, i) => {
          const msg = e.message
          const color =
            msg.includes('ENEMY') || msg.includes('DESTROYED') || msg.includes('LOST') || msg.includes('CITY LOST')
              ? 'var(--red)'
              : msg.includes('lost') || msg.includes('failed') || msg.includes('FAILED') || msg.includes('ABORT')
                ? 'var(--amber)'
                : msg.includes('R&D') || msg.includes('operational') || msg.includes('SATELLITE') || msg.includes('online')
                  ? 'var(--green)'
                  : 'var(--text-dim)'
          return (
            <div
              key={i}
              style={{
                color,
                padding: '3px 0',
                borderBottom: '1px solid var(--border)',
                lineHeight: 1.35,
              }}
            >
              <span style={{ color: 'var(--text-faint)' }}>[{formatGameTime(e.tick)}]</span> {msg}
            </div>
          )
        })}
      </div>
    </div>
  )
}
