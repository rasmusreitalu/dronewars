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
      <div className="panel" style={{ maxWidth: 620, padding: '26px 30px' }}>
        <div className="panel-header" style={{ fontSize: 13 }}>
          <Target size={15} /> Mission briefing
        </div>

        <p style={{ fontSize: 15, marginTop: 4 }}>
          You command the drone forces of a small defender nation against a much larger adversary.
        </p>
        <p style={{ color: 'var(--amber)', fontSize: 14 }}>
          <strong>WIN:</strong> destroy <strong>ALL enemy targets</strong> – every bridge, depot,
          HQ, airfield, SAM site, radar and enemy FOB. <strong>LOSE:</strong> all 12 cities
          destroyed. Watch the <span className="mono">FRONT</span> and{' '}
          <span className="mono">CITIES</span> counters in the nav bar.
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
              <strong>3. Defend</strong> – follow the command doctrine below; it is what keeps your
              cities alive.
            </div>
          </div>
        </div>

        {/* Strateegiline loop, millest uued mängijad (sh AI testijad) kipuvad
            aru saama – kirjutatud selgelt lahti */}
        <div
          style={{
            border: '1px solid var(--border)',
            borderLeft: '3px solid var(--amber)',
            padding: '10px 14px',
            margin: '4px 0 14px',
            background: 'rgba(240, 180, 41, 0.05)',
          }}
        >
          <div className="micro" style={{ color: 'var(--amber)', marginBottom: 6 }}>
            Command doctrine – the loop that wins
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-dim)' }}>
            <li style={{ marginBottom: 4 }}>
              <strong style={{ color: 'var(--text)' }}>AD first.</strong> Upgrade city air defenses
              to level 2–3 early (click a city → Build AD). City AD attrits every incoming enemy
              wave – skip this and cities fall fast.
            </li>
            <li style={{ marginBottom: 4 }}>
              <strong style={{ color: 'var(--text)' }}>FOBs forward.</strong> Build FOBs east of
              the front line – short-range drones reach far deeper when launching from them.
            </li>
            <li style={{ marginBottom: 4 }}>
              <strong style={{ color: 'var(--text)' }}>Replace losses immediately.</strong> The
              enemy prioritizes your FOBs (they have no AA). When one is destroyed, rebuild at
              once – the Build FOB slot frees up.
            </li>
            <li style={{ marginBottom: 4 }}>
              <strong style={{ color: 'var(--text)' }}>Move with the front.</strong> Relocate FOBs
              east as the front advances, or they fall out of range.
            </li>
            <li>
              <strong style={{ color: 'var(--text)' }}>Strike from FOBs.</strong> Retaliation hits
              your launch area – launching from a FOB means the FOB takes the hit, not your city.
            </li>
          </ol>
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
