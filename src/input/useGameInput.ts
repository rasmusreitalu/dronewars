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
      // DW13: vormiväljas (input/select/textarea) lähevad KÕIK trükitähed
      // (sh p, +, -, w, a, s, d) välja enda kätte – ainult Esc jääb globaalseks
      // (sulgemiseks/tagasi). Varem varastasid P/+/- väljadelt tähti ("Depot"→"Deot").
      const target = e.target as HTMLElement | null
      const inFormField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      if (inFormField && e.key !== 'Escape') return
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
