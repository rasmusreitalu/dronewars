import { Check, Circle, Target } from 'lucide-react'
import { GameState } from '../sim'

// Püsiv objectives-checklist sidebar'is – näitab kampaania edenemist.
export function ObjectivesPanel({ state }: { state: GameState }) {
  const items = [
    { label: 'Launch your first strike', done: state.missions.some((m) => m.side === 'player') },
    { label: 'Build a forward operating base', done: state.fobs.length > 0 },
    {
      label: 'Build an AD battery (level 2+)',
      done: state.cities.some((c) => c.adLevel >= 2 || c.adBuilding > 0),
    },
    { label: 'Advance the front line', done: state.frontShift > 0 },
    {
      label: 'Complete a research',
      done: Object.values(state.research.levels).some((l) => l > 0),
    },
    {
      label: 'Destroy ALL enemy targets (win condition)',
      done: state.targets.length > 0 && state.targets.every((t) => t.destroyed),
    },
  ]
  const doneCount = items.filter((i) => i.done).length

  return (
    <div className="panel" style={{ padding: 10, marginBottom: 10 }}>
      <div className="panel-header" style={{ marginBottom: 6 }}>
        <Target size={13} /> Objectives
        <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-faint)', fontSize: 10 }}>
          {doneCount}/{items.length}
        </span>
      </div>
      {items.map((item) => (
        <div
          key={item.label}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '2px 0',
            fontSize: 12,
            color: item.done ? 'var(--text-faint)' : 'var(--text-dim)',
          }}
        >
          {item.done ? (
            <Check size={13} color="var(--green)" style={{ flexShrink: 0 }} />
          ) : (
            <Circle size={13} color="var(--text-faint)" style={{ flexShrink: 0 }} />
          )}
          <span style={{ textDecoration: item.done ? 'line-through' : 'none' }}>{item.label}</span>
        </div>
      ))}
      <p className="micro" style={{ margin: '6px 0 0', color: 'var(--text-faint)' }}>
        Doctrine: AD early → FOBs forward → replace losses immediately
      </p>
    </div>
  )
}
