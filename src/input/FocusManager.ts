// Fookuspõhine navigatsioon (konsoolimängude standard):
// d-pad/pulk/nooled liigutavad fookust [data-focusable] elementide vahel,
// A/Enter = kinnita (click), B/Esc = tagasi.

function focusableElements(): HTMLElement[] {
  // Kui modaal on avatud (data-modal), piira fookus ainult modaali sisse
  const modal = document.querySelector('[data-modal]')
  const root: ParentNode = modal ?? document
  return Array.from(root.querySelectorAll<HTMLElement>('[data-focusable]')).filter(
    (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
  )
}

export function moveFocus(direction: 'up' | 'down' | 'left' | 'right'): void {
  const els = focusableElements()
  if (els.length === 0) return
  const current = document.activeElement as HTMLElement | null
  let idx = current ? els.indexOf(current) : -1
  if (idx === -1) idx = direction === 'up' || direction === 'left' ? 0 : -1
  const delta = direction === 'up' || direction === 'left' ? -1 : 1
  const next = els[(idx + delta + els.length) % els.length]
  next.focus()
}

export function confirmFocus(): void {
  const el = document.activeElement as HTMLElement | null
  if (el && el.hasAttribute('data-focusable')) el.click()
}
