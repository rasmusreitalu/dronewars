import { Crosshair, Play, Send, Shield, Target } from 'lucide-react'

interface Props {
  onStart: () => void
  onExplore: () => void
}

// Esmakordne missiooni briefing – kuvatakse enne kampaania algust,
// kuni mängija selle sulgeb (localStorage 'dw_tutorial_v1').
export function ObjectivesOverlay({ onStart, onExplore }: Props) {
  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 15, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 65,
      }}
    >
      <div className="panel" style={{ maxWidth: 560, padding: '26px 30px' }}>
        <div className="panel-header" style={{ fontSize: 13 }}>
          <Target size={15} /> Mission briefing
        </div>

        <p style={{ fontSize: 15, marginTop: 4 }}>
          You command the drone forces of a small defender nation against a much larger adversary.
        </p>
        <p style={{ color: 'var(--amber)', fontSize: 14 }}>
          <strong>WIN:</strong> push the front line <strong>+600 km</strong> east (destroy bridges,
          depots, HQs, airfields, enemy FOBs). <strong>LOSE:</strong> all 12 cities destroyed. Watch
          the <span className="mono">FRONT</span> and <span className="mono">CITIES</span> counters
          in the nav bar.
        </p>

        <div style={{ margin: '16px 0' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
            <Crosshair size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>1. Select a target</strong> – click an enemy object on the map or in Command
              Center. Check distance, flight time and loss risk before launching.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
            <Send size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>2. Launch strikes</strong> – watch your drones fly in real time on the map.
              Bomb SAM sites off the route first. Expect <strong>retaliation</strong> against your
              launch area after each destroyed target.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Shield size={18} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 14 }}>
              <strong>3. Defend</strong> – build AD batteries, accelerate repairs (max 2 crews),
              relocate FOBs as the front moves. The enemy builds its own FOBs near your weakest
              cities – hunt them down.
            </div>
          </div>
        </div>

        <p className="mono" style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          Keyboard: arrows/WASD navigate · Enter confirm · Esc back · P pause · +/- speed · Gamepad
          supported · Auto-pause after 60 s idle
        </p>

        <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <button data-focusable className="btn-primary" onClick={onStart}>
            <Play size={14} /> Start campaign
          </button>
          <button data-focusable onClick={onExplore}>
            Explore map first
          </button>
        </div>
      </div>
    </div>
  )
}
