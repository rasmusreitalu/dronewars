import { Crosshair } from 'lucide-react'

interface Props {
  onClose: () => void
}

// About popup – avamisel pannakse mäng pausile (App teeb seda).
// data-modal → fookus püsib popupi sees (gamepad navigatsioon).
export function AboutPopup({ onClose }: Props) {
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
        zIndex: 60,
      }}
    >
      <div
        style={{
          background: '#0f1630',
          border: '1px solid #3a4a7a',
          borderRadius: 8,
          padding: '24px 28px',
          maxWidth: 540,
          color: '#dfe6f5',
          fontSize: 14,
          lineHeight: 1.5,
        }}
      >
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Crosshair size={22} style={{ color: 'var(--amber)' }} />
          DroneWars <span className="logo-version">v0.1</span>
        </h2>
        <p>
          DroneWars – a strategic drone-warfare simulation. You command the drone forces of a
          small defender nation in an active conflict against a much larger adversary: plan
          strikes deep behind enemy lines, bomb air defenses off the route first, watch your
          drones fly on the strategic map, defend your cities – and push the front line east,
          one destroyed target at a time.
        </p>
        <h4 style={{ marginBottom: 6 }}>Tech stack</h4>
        <ul style={{ marginTop: 0, paddingLeft: 20 }}>
          <li>Vite + TypeScript</li>
          <li>React + react-three-fiber (Three.js) – 3D strike view</li>
          <li>Custom Canvas 2D strategic map (procedural, seeded)</li>
          <li>Gamepad API + keyboard/mouse input abstraction</li>
          <li>Vitest – deterministic simulation tests</li>
        </ul>
        <p style={{ color: '#8fa3c8', fontSize: 13, marginTop: 18 }}>
          Developed using Mistral 5 Flash
        </p>

        <h4 style={{ marginBottom: 6, marginTop: 18 }}>Controls</h4>
        <p style={{ color: '#8fa3c8', fontSize: 13, marginTop: 0 }}>
          Keyboard: arrows/WASD = navigate, Enter = confirm, Esc = back, P = pause, +/- = speed
          <br />
          Gamepad: d-pad/left stick = navigate, A = confirm, B = back, Start = pause, LB/RB =
          speed
          <br />
          Mouse: drag = pan map, wheel = zoom, click = select target/city
          <br />
          Auto-pause: simulation pauses automatically after 60 s without any input
        </p>
        <button
          data-focusable
          onClick={onClose}
          style={{
            marginTop: 8,
            background: '#f0b429',
            color: '#1a1a1a',
            fontWeight: 'bold',
            border: 'none',
            padding: '8px 18px',
          }}
        >
          Close (Esc/B)
        </button>
      </div>
    </div>
  )
}
