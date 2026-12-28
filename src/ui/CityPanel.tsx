import { useState } from 'react'
import {
  City,
  GameState,
  MAX_AD_LEVEL,
  MAX_REPAIR_BOOSTS,
  cityADZone,
  cityTerminalAD,
} from '../sim'
import { GameStore } from '../game/store'

interface Props {
  state: GameState
  store: GameStore
  city: City
}

// Linna paneel: HP, õhutõrje (tase + ehitamine), kiirendatud remont (max 2 asukohta)
export function CityPanel({ state, store, city }: Props) {
  const [error, setError] = useState<string | null>(null)
  const zone = cityADZone(city)
  const terminalAD = cityTerminalAD(city)
  const activeBoosts = state.cities.filter((c) => c.repairBoost).length
  const damaged = city.hp < city.maxHp && !city.destroyed

  const toggleRepair = () => {
    const res = store.toggleRepairBoost(city.id)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }
  const buildAD = () => {
    const res = store.buildAD(city.id)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }

  return (
    <div style={{ border: '1px solid #2a3350', padding: 12 }}>
      <h3 style={{ marginTop: 0 }}>City: {city.name}</h3>
      <p style={{ margin: '4px 0', color: city.destroyed ? '#e05252' : damaged ? '#e0a052' : '#9ecfff' }}>
        Status: {city.destroyed ? 'DESTROYED' : damaged ? 'Damaged' : 'Operational'}
      </p>

      <div style={{ fontSize: 13, color: '#9ecfff' }}>
        HP: {Math.round(city.hp)}/{city.maxHp}
      </div>
      <div style={{ height: 8, background: '#1a2138', margin: '4px 0 12px' }}>
        <div
          style={{
            height: 8,
            width: `${(city.hp / city.maxHp) * 100}%`,
            background: city.destroyed ? '#555' : damaged ? '#e0a052' : '#5aa9e6',
          }}
        />
      </div>

      <h4 style={{ margin: '8px 0 4px' }}>Air defense</h4>
      <div style={{ fontSize: 13, color: '#9ecfff' }}>
        Level: {city.adLevel}/{MAX_AD_LEVEL} · zone: {zone.radius} km, strength{' '}
        {Math.round(zone.strength * 100)}% · terminal intercept: {Math.round(terminalAD * 100)}%
        {city.hp < city.maxHp && !city.destroyed ? ' (weakened by damage)' : ''}
      </div>
      {city.adBuilding > 0 ? (
        <div style={{ fontSize: 13, color: '#f0b429', margin: '6px 0' }}>
          Construction in progress… {city.adBuilding} ticks remaining
        </div>
      ) : (
        <button
          data-focusable
          onClick={buildAD}
          disabled={city.destroyed || city.adLevel >= MAX_AD_LEVEL}
          style={{ margin: '6px 0', fontSize: 12 }}
        >
          Build AD battery → level {Math.min(MAX_AD_LEVEL, city.adLevel + 1)}
        </button>
      )}

      <h4 style={{ margin: '12px 0 4px' }}>Repair</h4>
      <div style={{ fontSize: 13, color: '#9ecfff' }}>
        Repair crews busy: {activeBoosts}/{MAX_REPAIR_BOOSTS} locations
        {city.repairBoost ? ' · this city: repairing at 3x speed' : ''}
      </div>
      <button
        data-focusable
        onClick={toggleRepair}
        disabled={city.destroyed || (!city.repairBoost && !damaged)}
        style={{
          margin: '6px 0',
          fontSize: 12,
          background: city.repairBoost ? '#7a4a1a' : undefined,
        }}
      >
        {city.repairBoost ? 'Stop repair boost' : 'Accelerate repair (3x)'}
      </button>
      {city.destroyed && (
        <div style={{ fontSize: 12, color: '#8fa3c8' }}>Destroyed cities cannot be repaired yet.</div>
      )}

      {error && <p style={{ color: '#e05252', fontSize: 13 }}>{error}</p>}
    </div>
  )
}
