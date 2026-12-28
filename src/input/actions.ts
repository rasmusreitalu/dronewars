// Abstraktsed tegevused – klaviatuur, hiir ja gamepad mapitakse kõik siia.
export type GameAction =
  | 'nav-up'
  | 'nav-down'
  | 'nav-left'
  | 'nav-right'
  | 'confirm'
  | 'cancel'
  | 'toggle-pause'
  | 'speed-up'
  | 'speed-down'

export function keyboardToAction(e: KeyboardEvent): GameAction | null {
  switch (e.key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'nav-up'
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'nav-down'
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'nav-left'
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'nav-right'
    case 'Enter':
    case ' ':
      return 'confirm'
    case 'Escape':
    case 'Backspace':
      return 'cancel'
    case 'p':
    case 'P':
      return 'toggle-pause'
    case '+':
    case '=':
      return 'speed-up'
    case '-':
    case '_':
      return 'speed-down'
    default:
      return null
  }
}

// Gamepad API "standard" mapping
const GAMEPAD_BUTTONS: Record<number, GameAction> = {
  0: 'confirm', // A
  1: 'cancel', // B
  9: 'toggle-pause', // Start
  12: 'nav-up', // d-pad üles
  13: 'nav-down', // d-pad alla
  14: 'nav-left', // d-pad vasak
  15: 'nav-right', // d-pad parem
  4: 'speed-down', // LB
  5: 'speed-up', // RB
}

export interface GamepadPrevState {
  buttons: boolean[]
  axisX: number
  axisY: number
}

// Tagastab uued tegevused (ainult edge'd – nupu allavajutus, mitte allhoidmine)
// ja järgmise eeloleku.
export function gamepadToActions(
  pad: Gamepad,
  prev: GamepadPrevState,
): { actions: GameAction[]; next: GamepadPrevState } {
  const actions: GameAction[] = []
  const buttons = pad.buttons.map((b) => b.pressed)
  buttons.forEach((pressed, i) => {
    if (pressed && !prev.buttons[i]) {
      const a = GAMEPAD_BUTTONS[i]
      if (a) actions.push(a)
    }
  })
  // Vasak pulk navigeerimiseks (deadzone + edge detection)
  const axisX = pad.axes[0] ?? 0
  const axisY = pad.axes[1] ?? 0
  const DZ = 0.5
  if (Math.abs(axisX) > DZ && Math.abs(prev.axisX) <= DZ) {
    actions.push(axisX < 0 ? 'nav-left' : 'nav-right')
  }
  if (Math.abs(axisY) > DZ && Math.abs(prev.axisY) <= DZ) {
    actions.push(axisY < 0 ? 'nav-up' : 'nav-down')
  }
  return { actions, next: { buttons, axisX, axisY } }
}
