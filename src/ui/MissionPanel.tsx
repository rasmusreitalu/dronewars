import { useEffect, useMemo, useState } from 'react'
import { Send, Target as TargetIcon } from 'lucide-react'
import { GameState, INTEL_CONFIDENCE_THRESHOLD, SIM_TICK_MS, Target, planMission, presentEnRouteExposure } from '../sim'
import { GameStore } from '../game/store'
import { KIND_LABEL, translateError, useI18n } from '../i18n'

interface Props {
  state: GameState
  store: GameStore
  target: Target | null
  version: number // REVIEW-002: snapshot version for plan memoization
}

// Parem paneel: valitud sihtmärgi missiooni planeerimine (map-first layout).
// Launch nupp on disabled koos nähtava põhjusega ENNE klõpsu (Dot'i pisiviga).
export function MissionPanel({ state, store, target, version }: Props) {
  const { t, lang } = useI18n()
  const kindLabel = target ? KIND_LABEL[lang][target.kind] : ''
  // Assetite järjekord TAGURPIDI (playtesti soov): tugevaim/pikkaima ulatusega
  // enne – lance → hammer → shrike. Esimesena pakutakse seega lance'i.
  const orderedTypes = [...state.droneTypes].reverse()
  const [droneTypeId, setDroneTypeId] = useState(orderedTypes[0].id)
  const [count, setCount] = useState(1)
  const [error, setError] = useState<string | null>(null)

  // REVIEW-002 A2: memoize mission plans — recalculated only when the snapshot
  // version or selected target changes, not on every render. The engine-level
  // exposure cache makes each planMission call ~0.01ms when warm, but avoiding
  // unnecessary calls entirely is still better.
  const plans = useMemo(
    () =>
      orderedTypes.map((dt) => ({
        dt,
        plan: target ? planMission(state, target, dt) : null,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, target?.id],
  )
  const inRange = plans.filter((p) => p.plan !== null && p.plan.distance <= p.dt.range)
  const selectable = inRange.filter((p) => (state.assets[p.dt.id] ?? 0) > 0)
  const selectedSelectable = selectable.some((p) => p.dt.id === droneTypeId)
  const selectedPlan = plans.find((p) => p.dt.id === droneTypeId)?.plan ?? null
  const available = state.assets[droneTypeId] ?? 0
  const minDistance =
    target && plans.length > 0
      ? Math.min(...plans.map((p) => p.plan?.distance ?? Infinity))
      : null

  // Kui valitud vahend on ulatusest väljas või laost otsas, vaheta automaatselt
  useEffect(() => {
    if (target && !selectedSelectable && selectable.length > 0) {
      setDroneTypeId(selectable[0].dt.id)
      setCount(1)
      setError(null)
    }
  }, [target, selectedSelectable, selectable])

  // Launch nupu keelamise põhjus – nähtav juba enne klõpsu
  const disabledReason: string | null = !target
    ? null
    : state.gameOver
      ? t('err.campaignOver')
      : target.destroyed
        ? t('err.targetDestroyed')
        : selectable.length === 0
          ? inRange.length === 0
            ? t('cc.noAssetInRange', { d: Math.round(minDistance ?? 0) })
            : t('cc.outOfStock')
          : !selectedSelectable
            ? t('err.noAsset')
            : count > available
              ? t('err.onlyInStock', { n: available })
              : null

  const launch = () => {
    if (!target || disabledReason) return
    const res = store.launch(target.id, droneTypeId, count)
    setError(res.ok ? null : (res.error ?? 'Error'))
  }

  if (!target) {
    return (
      <div className="panel" style={{ padding: 10 }}>
        <div className="panel-header">
          <TargetIcon size={13} /> {t('cc.planning')}
        </div>
        <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>{t('panel.selectHint')}</p>
      </div>
    )
  }

  return (
    <div className="panel" style={{ padding: 10 }}>
      <div className="panel-header">
        <TargetIcon size={13} /> {t('cc.planning')}
      </div>
      <p style={{ marginTop: 0, fontSize: 15 }}>
        <strong>{target.name}</strong> <span className="micro">({kindLabel})</span>
      </p>

      {selectable.length === 0 ? (
        <p style={{ color: 'var(--red)', fontSize: 13 }}>
          {inRange.length === 0
            ? t('cc.noAssetInRange', { d: Math.round(minDistance ?? 0) })
            : t('cc.outOfStock')}
        </p>
      ) : (
        <>
          <label style={{ display: 'block', margin: '8px 0' }}>
            <span className="micro">{t('cc.assetLabel')}</span>
            <select
              data-focusable
              value={droneTypeId}
              onChange={(e) => {
                setDroneTypeId(e.target.value)
                setCount(1)
                setError(null)
              }}
              style={{ display: 'block', width: '100%', marginTop: 4 }}
            >
              {selectable.map(({ dt }) => (
                <option key={dt.id} value={dt.id}>
                  {t('cc.assetOption', {
                    name: dt.name,
                    stock: state.assets[dt.id] ?? 0,
                    range: dt.range,
                  })}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'block', margin: '8px 0' }}>
            <span className="micro">{t('cc.countLabel')}</span>
            <input
              data-focusable
              type="number"
              min={1}
              max={Math.max(1, available)}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
              style={{ display: 'block', width: 90, marginTop: 4 }}
            />
          </label>
          <div style={{ display: 'flex', gap: 6, margin: '6px 0 10px' }}>
            <button
              data-focusable
              onClick={() => setCount(Math.max(1, available))}
              disabled={available < 1}
              style={{ fontSize: 11, padding: '4px 10px' }}
            >
              {t('cc.useAll', { n: available })}
            </button>
            <button
              data-focusable
              onClick={() => setCount(Math.max(1, Math.floor(available / 2)))}
              disabled={available < 2}
              style={{ fontSize: 11, padding: '4px 10px' }}
            >
              {t('cc.useHalf')}
            </button>
          </div>

          {selectedPlan && selectedSelectable && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span className="micro">{t('cc.distance')}</span>
                <span className="mono">{Math.round(selectedPlan.distance)} km</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span className="micro">{t('cc.flightTime')}</span>
                <span className="mono">~{Math.round((selectedPlan.etaTicks * SIM_TICK_MS) / 1000)} s</span>
              </div>
              {/* REVIEW-002C Issue 2: aus riski esitus.
                  En-route: HINNANG (mitte garantii) — ohu tase
                  (madal/mõõdukas/kõrge) + hinnangulised kaotused "≈" raamides.
                  Ebapiisava luure korral "Andmed puuduvad" — unknown EI TOHI
                  kunagi näida ohutu. Confidence EI korruta ohu hinda.
                  Terminal: õhutõrje HINNANG (knownAirDefense, cap 0.95) EI
                  korrutata confidence'iga — confidence näitab hinnangul
                  usaldusväärsust, mitte ohu taset. Madala confidence'iga
                  kuvatakse "andmed puuduvad" selle asemel et ohtu 0-ks teha. */}
              {(() => {
                const confidence = target.intel.confidence
                const exposure = presentEnRouteExposure(selectedPlan.enRouteLosses, count, confidence)
                const intelSufficient = confidence >= INTEL_CONFIDENCE_THRESHOLD
                const levelLabel =
                  exposure.level === 'low'
                    ? t('cc.low')
                    : exposure.level === 'moderate'
                      ? t('cc.moderate')
                      : t('cc.high')
                return (
                  <>
                    {/* En-route: hinnanguline ohu tase + hinnangulised kaotused */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                      <span className="micro" title={t('cc.enRouteLossesHint')}>
                        {t('cc.enRouteThreat')}
                      </span>
                      <span
                        className="mono"
                        style={{
                          color:
                            exposure.level === 'unknown'
                              ? 'var(--text-dim)'
                              : exposure.level === 'high'
                                ? 'var(--red)'
                                : exposure.level === 'moderate'
                                  ? 'var(--amber)'
                                  : 'var(--text-dim)',
                        }}
                      >
                        {exposure.level === 'unknown'
                          ? t('cc.dataInsufficient')
                          : exposure.estimatedLosses > 0
                            ? `${levelLabel} · ≈${exposure.estimatedLosses} ${t('cc.estimatedLosses')}`
                            : exposure.progressToNext > 0.01
                              ? `${levelLabel} · ${Math.round(exposure.progressToNext * 100)}% ${t('cc.toFirstLoss')}`
                              : levelLabel}
                      </span>
                    </div>
                    {/* Terminal: õhutõrje hinnang + confidence eraldi */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                      <span className="micro" title={t('cc.terminalRiskHint')}>
                        {t('cc.terminalRisk')}
                      </span>
                      <span
                        className="mono"
                        style={{
                          color: !intelSufficient
                            ? 'var(--text-dim)'
                            : selectedPlan.terminalRisk > 0.5
                              ? 'var(--red)'
                              : selectedPlan.terminalRisk > 0.2
                                ? 'var(--amber)'
                                : 'var(--text-dim)',
                        }}
                      >
                        {intelSufficient
                          ? `≈${Math.round(selectedPlan.terminalRisk * 100)}%`
                          : t('cc.dataInsufficient')}
                      </span>
                    </div>
                    {/* Intel confidence — eraldi real, ei mõjuta ohu hinnangut */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                      <span className="micro" title={t('cc.intelConfidenceHint')}>
                        {t('cc.intelConfidence')}
                      </span>
                      <span
                        className="mono"
                        style={{
                          color:
                            confidence >= 0.7
                              ? 'var(--green)'
                              : confidence >= 0.3
                                ? 'var(--amber)'
                                : 'var(--red)',
                        }}
                      >
                        {Math.round(confidence * 100)}%
                        {confidence < INTEL_CONFIDENCE_THRESHOLD ? ` (${t('cc.low')})` : ''}
                      </span>
                    </div>
                  </>
                )
              })()}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span className="micro">{t('cc.stockRange')}</span>
                <span className="mono">
                  {available} · {plans.find((p) => p.dt.id === droneTypeId)?.dt.range} km
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {error && <p style={{ color: 'var(--red)', fontSize: 13 }}>{translateError(error, lang)}</p>}
      {disabledReason && (
        <p className="micro" style={{ color: 'var(--amber)', margin: '4px 0' }}>
          {disabledReason}
        </p>
      )}
      <button
        data-focusable
        className="btn-primary"
        onClick={launch}
        disabled={!!disabledReason}
        title={disabledReason ?? undefined}
        style={{ width: '100%', justifyContent: 'center', padding: '9px 16px' }}
      >
        <Send size={14} /> {t('cc.launch')}
      </button>
    </div>
  )
}
