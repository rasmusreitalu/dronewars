import { useState } from 'react'
import { Shield, Wrench } from 'lucide-react'
import {
  City,
  GameState,
  MAX_AD_LEVEL,
  MAX_REPAIR_BOOSTS,
  cityADZone,
  cityTerminalAD,
} from '../sim'
import { GameStore } from '../game/store'
import { translateError, useI18n } from '../i18n'

interface Props {
  state: GameState
  store: GameStore
  city: City
}

// Linna paneel: HP, õhutõrje (tase + ehitamine), kiirendatud remont (max 2 asukohta)
export function CityPanel({ state, store, city }: Props) {
  const { t, lang } = useI18n()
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

  const status = city.destroyed
    ? t('city.destroyed')
    : damaged
      ? t('city.damaged')
      : t('city.operational')
  const statusColor = city.destroyed ? 'var(--red)' : damaged ? 'var(--amber)' : 'var(--green)'

  return (
    <div className="panel">
      <div className="panel-header">
        <Shield size={13} /> {t('city.title', { name: city.name })}
        <span className="mono" style={{ marginLeft: 'auto', color: statusColor, fontSize: 11 }}>
          {status}
        </span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
        <span className="micro">HP</span>
        <span className="mono">
          {Math.round(city.hp)}/{city.maxHp}
        </span>
      </div>
      <div className="bar" style={{ margin: '4px 0 12px' }}>
        <div
          style={{
            width: `${(city.hp / city.maxHp) * 100}%`,
            background: city.destroyed ? 'var(--text-faint)' : damaged ? 'var(--amber)' : 'var(--blue)',
          }}
        />
      </div>

      <h4 style={{ margin: '8px 0 4px' }}>{t('city.ad')}</h4>
      <div style={{ fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '1px 0' }}>
          <span className="micro">{t('city.level')}</span>
          <span className="mono">
            {city.adLevel}/{MAX_AD_LEVEL}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '1px 0' }}>
          <span className="micro">{t('city.zone')}</span>
          <span className="mono">
            {zone.radius} km · {Math.round(zone.strength * 100)}%
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '1px 0' }}>
          <span className="micro">{t('city.terminal')}</span>
          <span className="mono">{Math.round(terminalAD * 100)}%</span>
        </div>
        {city.hp < city.maxHp && !city.destroyed && (
          <div className="micro" style={{ marginTop: 2 }}>
            {t('city.weakened')}
          </div>
        )}
      </div>
      {city.adBuilding > 0 ? (
        <div className="mono" style={{ fontSize: 12, color: 'var(--amber)', margin: '6px 0' }}>
          {t('city.construction', { n: city.adBuilding })}
        </div>
      ) : (
        <button
          data-focusable
          onClick={buildAD}
          disabled={city.destroyed || city.adLevel >= MAX_AD_LEVEL}
          style={{ margin: '6px 0', fontSize: 12 }}
        >
          <Shield size={13} /> {t('city.buildAD', { n: Math.min(MAX_AD_LEVEL, city.adLevel + 1) })}
        </button>
      )}

      <h4 style={{ margin: '12px 0 4px' }}>{t('city.repair')}</h4>
      <div style={{ fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '1px 0' }}>
          <span className="micro">{t('city.crewsBusy')}</span>
          <span className="mono">{t('city.locations', { a: activeBoosts, b: MAX_REPAIR_BOOSTS })}</span>
        </div>
        {city.repairBoost && (
          <div className="micro" style={{ color: 'var(--amber)' }}>
            {t('city.repairing3x')}
          </div>
        )}
      </div>
      <button
        data-focusable
        onClick={toggleRepair}
        disabled={city.destroyed || (!city.repairBoost && !damaged)}
        style={{ margin: '6px 0', fontSize: 12 }}
      >
        <Wrench size={13} /> {city.repairBoost ? t('city.stopBoost') : t('city.startBoost')}
      </button>
      {city.destroyed && (
        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('city.cannotRepair')}</div>
      )}

      {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{translateError(error, lang)}</p>}
    </div>
  )
}
