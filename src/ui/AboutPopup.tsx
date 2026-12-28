import { Crosshair, X } from 'lucide-react'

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
        className="panel"
        style={{
          padding: '24px 28px',
          maxWidth: 540,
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
        <p style={{ color: 'var(--amber)', fontSize: 13 }}>
          <strong>Objective:</strong> destroy <strong>ALL enemy targets</strong> to win – every
          bridge, depot, HQ, airfield, SAM site, radar and enemy FOB. Lose{' '}
          <strong>all 12 cities</strong> and the campaign fails. Watch the FRONT and CITIES counters
          in the nav bar.
        </p>
        <h4 style={{ marginBottom: 6, marginTop: 14 }}>Command doctrine – the loop that wins</h4>
        <ul style={{ marginTop: 0, paddingLeft: 20, fontSize: 13, color: 'var(--text-dim)' }}>
          <li>
            <strong>AD first</strong> – upgrade city air defenses to level 2–3 early; city AD
            attrits every incoming enemy wave.
          </li>
          <li>
            <strong>FOBs forward</strong> – build FOBs east of the front; short-range drones reach
            far deeper from them.
          </li>
          <li>
            <strong>Replace losses immediately</strong> – the enemy prioritizes your FOBs (no AA);
            rebuild destroyed ones at once.
          </li>
          <li>
            <strong>Move with the front</strong> – relocate FOBs east as the front advances.
          </li>
          <li>
            <strong>Strike from FOBs</strong> – retaliation hits your launch area, so let the FOB
            take the hit instead of your city.
          </li>
        </ul>
        <h4 style={{ marginBottom: 6 }}>Tech stack</h4>
        <ul className="mono" style={{ marginTop: 0, paddingLeft: 20, fontSize: 12, color: 'var(--text-dim)' }}>
          <li>Vite + TypeScript</li>
          <li>React + react-three-fiber (Three.js) – 3D strike view</li>
          <li>Custom Canvas 2D strategic map (procedural, seeded)</li>
          <li>Gamepad API + keyboard/mouse input abstraction</li>
          <li>Vitest – deterministic simulation tests</li>
          <li>lucide-react icons · Rajdhani / Share Tech Mono / Orbitron fonts</li>
        </ul>
        <p style={{ color: 'var(--text-faint)', fontSize: 13, marginTop: 18 }}>
          Developed using Mistral 5 Flash
        </p>

        <h4 style={{ marginBottom: 6, marginTop: 18 }}>Controls</h4>
        <p className="mono" style={{ color: 'var(--text-dim)', fontSize: 12, marginTop: 0 }}>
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
          className="btn-primary"
          onClick={onClose}
          style={{ marginTop: 12, padding: '8px 18px' }}
        >
          <X size={14} /> Close (Esc/B)
        </button>
      </div>
    </div>
  )
}
