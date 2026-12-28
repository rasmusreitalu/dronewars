import { GameState } from '../sim'

export function EventLog({ state }: { state: GameState }) {
  const events = state.events.slice(-40).reverse()
  return (
    <div
      style={{
        border: '1px solid #2a3350',
        padding: 8,
        height: '100%',
        overflowY: 'auto',
        fontSize: 12,
        fontFamily: 'monospace',
      }}
    >
      <h3 style={{ marginTop: 0 }}>Event log</h3>
      {events.map((e, i) => (
        <div
          key={i}
          style={{
            color: e.message.includes('ENEMY') || e.message.includes('DESTROYED')
              ? '#e05252'
              : e.message.includes('lost') || e.message.includes('failed')
                ? '#e0a052'
                : '#9ecfff',
            padding: '2px 0',
            borderBottom: '1px solid #141b30',
          }}
        >
          [{e.tick}] {e.message}
        </div>
      ))}
    </div>
  )
}
