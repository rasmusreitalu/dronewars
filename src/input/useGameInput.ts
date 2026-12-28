import { useEffect, useRef } from 'react'
import { GameAction, gamepadToActions, keyboardToAction } from './actions'

interface Handlers {
  onAction: (action: GameAction) => void
}

// Ühendab klaviatuuri ja gamepad'i üheks tegevuste vooks.
export function useGameInput({ onAction }: Handlers): void {
  const handlerRef = useRef(onAction)
  handlerRef.current = onAction

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = keyboardToAction(e)
      if (!action) return
      // Vormiväljas (input/select/textarea) jäävad nooled/Enter/tähed välja
      // enda kätte, AGA globaalsed klahvid töötavad alati:
      // P = paus, +/- = kiirus, Esc = tagasi. Nii töötab paus ka siis,
      // kui fookus on planeerimisvormi väljal (muidu tundus, et paus ei tööta).
      const target = e.target as HTMLElement | null
      const inFormField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      if (inFormField) {
        const isGlobalKey =
          action === 'toggle-pause' ||
          action === 'speed-up' ||
          action === 'speed-down' ||
          e.key === 'Escape'
        if (!isGlobalKey) return
      }
      e.preventDefault()
      handlerRef.current(action)
    }
    window.addEventListener('keydown', onKey)

    // Gamepad'i pollenmine (Gamepad API ei saada evente, tuleb pollenida)
    let raf = 0
    const prev = { buttons: [] as boolean[], axisX: 0, axisY: 0 }
    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : []
      for (const pad of pads) {
        if (!pad) continue
        const { actions, next } = gamepadToActions(pad, prev)
        prev.buttons = next.buttons
        prev.axisX = next.axisX
        prev.axisY = next.axisY
        actions.forEach((a) => handlerRef.current(a))
        break // ainult esimene ühendatud kontroller
      }
      raf = requestAnimationFrame(poll)
    }
    raf = requestAnimationFrame(poll)

    return () => {
      window.removeEventListener('keydown', onKey)
      cancelAnimationFrame(raf)
    }
  }, [])
}
