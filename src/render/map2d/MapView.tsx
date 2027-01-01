import { useCallback, useEffect, useRef, useState } from 'react'
import {
  City,
  FOB,
  GameState,
  Target,
  TUNING,
  WORLD_H,
  WORLD_W,
  borderX,
  cityADZone,
  frontX,
  getAssetType,
  pointAtRoute,
} from '../../sim'
import { useI18n } from '../../i18n'

interface Props {
  state: GameState
  alpha: number // 0..1 interpolatsioon järgmise tick'ini (sujuv 60 fps liikumine)
  version: number // DW06: store'i emit'i loendur – tagab redraw ka pausil
  selectedTargetId: string | null
  selectedCityId: string | null
  selectedFobId: string | null
  onSelectTarget: (id: string) => void
  onSelectCity: (id: string) => void
  onSelectFOB: (id: string) => void
  fobPlacementMode: boolean
  onPlaceFOB: (x: number, y: number) => void
}

const CANVAS_W = 1000
const CANVAS_H = 667 // world is 1200x800 km → 3:2 aspect
const MIN_SCALE = 1 // ei saa välja zoomida kaugemale kui "kogu kaart mahub"
const MAX_SCALE = 6

interface View {
  scale: number
  ox: number
  oy: number
}

// Range clamp: kaart peab ALATI kogu lõuendi katma – dragida saab ainult
// kaardi piires, tühja ruumi serva taha ei tohi tekkida. Seetõttu on pan
// scale=1 juures (terve kaart mahub ekraanile) loomulikult lukus; algvaade
// on veidi sisse zoom'itud, et drag kohe töötaks.
function clampView(v: View): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale))
  const minOx = CANVAS_W - CANVAS_W * scale // ≤ 0
  const minOy = CANVAS_H - CANVAS_H * scale // ≤ 0
  return {
    scale,
    ox: Math.min(0, Math.max(minOx, v.ox)),
    oy: Math.min(0, Math.max(minOy, v.oy)),
  }
}

// Algvaade: veidi sisse zoom'itud, lääne serva ankurdatud (mängija linnad ja
// rinne on mapgen'i järgi alati läänes) – drag töötab kohe kaardi piires ja
// algus näitab kohe oma linnu + rindejoont. Double-click resetib siia.
const INITIAL_SCALE = 1.25
const INITIAL_VIEW: View = {
  scale: INITIAL_SCALE,
  ox: 0, // lääne serv – oma linnad ja front on kohe näha
  oy: (CANVAS_H - CANVAS_H * INITIAL_SCALE) / 2,
}

// Continuous terrain color ramp (deep water → shallows → shore → grass →
// forest → hills → rock → peaks), lerped between stops for smooth gradients.
const TERRAIN_STOPS: [number, [number, number, number]][] = [
  [0.0, [13, 30, 52]],
  [0.3, [22, 50, 79]],
  [0.34, [29, 74, 110]],
  [0.37, [122, 115, 85]],
  [0.42, [63, 92, 54]],
  [0.58, [51, 80, 44]],
  [0.72, [74, 74, 60]],
  [0.85, [107, 107, 96]],
  [1.0, [140, 140, 130]],
]

function terrainRGB(h: number): [number, number, number] {
  for (let i = 1; i < TERRAIN_STOPS.length; i++) {
    if (h <= TERRAIN_STOPS[i][0]) {
      const [h0, c0] = TERRAIN_STOPS[i - 1]
      const [h1, c1] = TERRAIN_STOPS[i]
      const t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)))
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * t),
        Math.round(c0[1] + (c1[1] - c0[1]) * t),
        Math.round(c0[2] + (c1[2] - c0[2]) * t),
      ]
    }
  }
  return [140, 140, 130]
}

// Distinct icon per target kind
function drawTargetIcon(
  ctx: CanvasRenderingContext2D,
  kind: Target['kind'],
  x: number,
  y: number,
  color: string,
): void {
  ctx.fillStyle = color
  ctx.strokeStyle = color
  switch (kind) {
    case 'bridge': {
      // sild: tekki, kaks sammast, kaar ja vesi
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x - 9, y - 3)
      ctx.lineTo(x + 9, y - 3)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x - 5, y - 3)
      ctx.lineTo(x - 5, y + 4)
      ctx.moveTo(x + 5, y - 3)
      ctx.lineTo(x + 5, y + 4)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y + 4, 5, Math.PI, 0)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x - 9, y + 7)
      ctx.lineTo(x + 9, y + 7)
      ctx.stroke()
      break
    }
    case 'depot': {
      // kütusemahutid: kolm ringi alusel
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x - 9, y + 6)
      ctx.lineTo(x + 9, y + 6)
      ctx.stroke()
      for (const dx of [-6, 0, 6]) {
        ctx.beginPath()
        ctx.arc(x + dx, y + 1, 3.5, 0, Math.PI * 2)
        ctx.stroke()
      }
      break
    }
    case 'radar': {
      // radariantenn: mast + taldrik + signaalilained
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x - 2, y + 7)
      ctx.lineTo(x + 2, y + 7)
      ctx.moveTo(x, y + 7)
      ctx.lineTo(x, y - 1)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y - 4, 5, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x, y - 1)
      ctx.lineTo(x, y - 4)
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(x, y - 4, 8, Math.PI * 1.15, Math.PI * 1.45)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y - 4, 11, Math.PI * 1.2, Math.PI * 1.4)
      ctx.stroke()
      break
    }
    case 'command': {
      // HQ: hoone akendega + antenn + lipp
      ctx.lineWidth = 1.5
      ctx.strokeRect(x - 7, y - 1, 14, 8)
      ctx.fillRect(x - 5, y + 2, 2, 2)
      ctx.fillRect(x - 1, y + 2, 2, 2)
      ctx.fillRect(x + 3, y + 2, 2, 2)
      ctx.beginPath()
      ctx.moveTo(x, y - 1)
      ctx.lineTo(x, y - 9)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x, y - 9)
      ctx.lineTo(x + 6, y - 7)
      ctx.lineTo(x, y - 5)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'sam': {
      // SAM patarei (air defence): roomikshassii + kabiin + kaks 45° tõstetud
      // raketti lõhkepeade ja stabilisaatoritega + radariantenn.
      // Statiiline – animatsioon rikuks pausil "ei joonista pidevalt" testi.
      ctx.save()
      ctx.translate(x, y)

      // roomikud: lint + 3 ratast
      ctx.lineWidth = 1.5
      ctx.strokeRect(-9, 4, 17, 3)
      for (const wx of [-6, -0.5, 5]) {
        ctx.beginPath()
        ctx.arc(wx, 5.5, 1.1, 0, Math.PI * 2)
        ctx.fill()
      }

      // kabiin (esiosa), poolläbipaistev täide
      ctx.globalAlpha = 0.3
      ctx.fillRect(3, 0, 5, 4)
      ctx.globalAlpha = 1
      ctx.strokeRect(3, 0, 5, 4)

      // platvormi post + hüdrotugi
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(-3, 4)
      ctx.lineTo(-3, 1)
      ctx.moveTo(-1, 4)
      ctx.lineTo(1.5, -0.5)
      ctx.stroke()

      // kaks raketti kaldus rööpal: rööbas (-3,1)->(4,-6),
      // suund d=(s,-s), risti p=(s,s), s=√½
      const s = Math.SQRT1_2
      for (const off of [-1.7, 1.7]) {
        const ox = s * off
        const oy = s * off
        const tailX = -3 + ox
        const tailY = 1 + oy
        const tipX = 4 + ox
        const tipY = -6 + oy
        // keha
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(tipX, tipY)
        ctx.stroke()
        // lõhkepea: täidetud kolmnurk
        ctx.beginPath()
        ctx.moveTo(tipX + s * 2.6, tipY - s * 2.6)
        ctx.lineTo(tipX + s * 1.5, tipY + s * 1.5)
        ctx.lineTo(tipX - s * 1.5, tipY - s * 1.5)
        ctx.closePath()
        ctx.fill()
        // stabilisaatorid saba juures
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(tailX + s * 1.6, tailY + s * 1.6)
        ctx.lineTo(tailX - s * 1.6, tailY - s * 1.6)
        ctx.stroke()
      }

      // radariantenn taga: mast + taldrik (avamine üles) + toidevarras
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.moveTo(-7, 4)
      ctx.lineTo(-7, -1)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(-7, -3, 2.2, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-7, -3)
      ctx.lineTo(-7, -5.4)
      ctx.stroke()

      ctx.restore()
      break
    }
    case 'airfield': {
      // lennurada: kaldus rada keskjoonega + torn
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-0.35)
      ctx.lineWidth = 1.5
      ctx.strokeRect(-9, -3, 18, 6)
      ctx.setLineDash([2, 2])
      ctx.beginPath()
      ctx.moveTo(-8, 0)
      ctx.lineTo(8, 0)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()
      ctx.fillRect(x + 7, y - 9, 4, 4)
      break
    }
    case 'fob': {
      // vaenlase FOB: konteinerid + lipuvarras
      ctx.lineWidth = 1.5
      ctx.strokeRect(x - 8, y - 2, 6, 5)
      ctx.strokeRect(x - 1, y - 2, 6, 5)
      ctx.strokeRect(x - 5, y + 4, 6, 4)
      ctx.beginPath()
      ctx.moveTo(x + 7, y + 8)
      ctx.lineTo(x + 7, y - 8)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x + 7, y - 8)
      ctx.lineTo(x + 12, y - 6)
      ctx.lineTo(x + 7, y - 4)
      ctx.closePath()
      ctx.fill()
      break
    }
  }
}

export function MapView({ state, alpha, version, selectedTargetId, selectedCityId, selectedFobId, onSelectTarget, onSelectCity, onSelectFOB, fobPlacementMode, onPlaceFOB }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const terrainRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null)
  const [view, setView] = useState<View>({ ...INITIAL_VIEW })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const { t } = useI18n()

  // Canvas skaleerub TÄITMA saadaolevat ruumi (aspect ratio 3:2 säilib) – kaart
  // on peamine interfeiss, mitte pisike kast keset tühja pinda. ResizeObserver
  // arvutab suurima ristküliku, mis wrapper'isse mahub; elemendi kast = bitmap,
  // seega pointer-koordinaatide matemaatika jääb korrektseks.
  const wrapRef = useRef<HTMLDivElement>(null)
  const [cssSize, setCssSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      if (r.width < 10 || r.height < 10) return
      const scale = Math.min(r.width / CANVAS_W, r.height / CANVAS_H)
      setCssSize({
        w: Math.max(1, Math.floor(CANVAS_W * scale)),
        h: Math.max(1, Math.floor(CANVAS_H * scale)),
      })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const dragRef = useRef<{
    x: number
    y: number
    ox: number
    oy: number
    scaleX: number
    scaleY: number
  } | null>(null)

  const worldToScreen = useCallback(
    (x: number, y: number) => ({
      x: (x / WORLD_W) * CANVAS_W * view.scale + view.ox,
      y: (y / WORLD_H) * CANVAS_H * view.scale + view.oy,
    }),
    [view],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { map, cities, targets, missions } = state
    const S = (CANVAS_W / WORLD_W) * view.scale

    // --- Static terrain layer, cached per view (pan/zoom) ---
    const terrainKey = `${view.scale}|${view.ox}|${view.oy}|${map.seed}|${state.frontShift}`
    if (!terrainRef.current || terrainRef.current.key !== terrainKey) {
      const off = document.createElement('canvas')
      off.width = CANVAS_W
      off.height = CANVAS_H
      const tctx = off.getContext('2d')!
      tctx.fillStyle = '#0b1020'
      tctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

      // Smooth terrain: one pixel per heightmap cell with a continuous color
      // ramp, then bilinear upscale → soft gradients instead of hard blocks.
      const small = document.createElement('canvas')
      small.width = map.cellsX
      small.height = map.cellsY
      const sctx = small.getContext('2d')!
      const img = sctx.createImageData(map.cellsX, map.cellsY)
      for (let i = 0; i < map.cellsX * map.cellsY; i++) {
        const [r, g, b] = terrainRGB(map.heightmap[i])
        img.data[i * 4] = r
        img.data[i * 4 + 1] = g
        img.data[i * 4 + 2] = b
        img.data[i * 4 + 3] = 255
      }
      sctx.putImageData(img, 0, 0)
      tctx.imageSmoothingEnabled = true
      tctx.imageSmoothingQuality = 'high'
      tctx.drawImage(small, view.ox, view.oy, CANVAS_W * view.scale, CANVAS_H * view.scale)

      // Strategic grid every 100 km
      tctx.strokeStyle = 'rgba(223, 230, 245, 0.05)'
      tctx.lineWidth = 1
      for (let gx = 250; gx < WORLD_W; gx += 250) {
        const p = worldToScreen(gx, 0)
        tctx.beginPath()
        tctx.moveTo(p.x, 0)
        tctx.lineTo(p.x, CANVAS_H)
        tctx.stroke()
      }
      for (let gy = 250; gy < WORLD_H; gy += 250) {
        const p = worldToScreen(0, gy)
        tctx.beginPath()
        tctx.moveTo(0, p.y)
        tctx.lineTo(CANVAS_W, p.y)
        tctx.stroke()
      }

      // Occupied defender territory (between front line and border) – light red
      tctx.beginPath()
      for (let y = 0; y <= WORLD_H; y += 10) {
        const p = worldToScreen(frontX(map.front, y, state.frontShift), y)
        if (y === 0) tctx.moveTo(p.x, p.y)
        else tctx.lineTo(p.x, p.y)
      }
      for (let y = WORLD_H; y >= 0; y -= 10) {
        const p = worldToScreen(borderX(map, y, state.frontShift), y)
        tctx.lineTo(p.x, p.y)
      }
      tctx.closePath()
      tctx.fillStyle = 'rgba(120, 30, 30, 0.10)'
      tctx.fill()

      // Enemy proper (east of the border) – stronger red
      tctx.beginPath()
      tctx.moveTo(CANVAS_W + 50, -50)
      for (let y = 0; y <= WORLD_H; y += 10) {
        const p = worldToScreen(borderX(map, y, state.frontShift), y)
        tctx.lineTo(p.x, p.y)
      }
      tctx.lineTo(CANVAS_W + 50, CANVAS_H + 50)
      tctx.closePath()
      tctx.fillStyle = 'rgba(120, 30, 30, 0.22)'
      tctx.fill()

      // International border – solid light line
      tctx.beginPath()
      for (let y = 0; y <= WORLD_H; y += 10) {
        const p = worldToScreen(borderX(map, y, state.frontShift), y)
        if (y === 0) tctx.moveTo(p.x, p.y)
        else tctx.lineTo(p.x, p.y)
      }
      tctx.strokeStyle = '#dfe6f5'
      tctx.lineWidth = 2.5
      tctx.stroke()

      // Front line – thick bright red dashed, with hachures pointing east
      tctx.beginPath()
      for (let y = 0; y <= WORLD_H; y += 10) {
        const p = worldToScreen(frontX(map.front, y, state.frontShift), y)
        if (y === 0) tctx.moveTo(p.x, p.y)
        else tctx.lineTo(p.x, p.y)
      }
      tctx.strokeStyle = '#ff5252'
      tctx.lineWidth = 3
      tctx.setLineDash([10, 6])
      tctx.stroke()
      tctx.setLineDash([])

      // Hachures (small ticks on the enemy side of the front line)
      tctx.strokeStyle = '#ff5252'
      tctx.lineWidth = 1.5
      for (let y = 0; y <= WORLD_H; y += 30) {
        const p = worldToScreen(frontX(map.front, y, state.frontShift), y)
        const p2 = worldToScreen(frontX(map.front, y + 30, state.frontShift), y + 30)
        const ang = Math.atan2(p2.y - p.y, p2.x - p.x)
        let nx = Math.cos(ang + Math.PI / 2)
        let ny = Math.sin(ang + Math.PI / 2)
        if (nx < 0) {
          nx = -nx
          ny = -ny
        } // point east
        tctx.beginPath()
        tctx.moveTo(p.x, p.y)
        tctx.lineTo(p.x + nx * 7, p.y + ny * 7)
        tctx.stroke()
      }

      // Labels for border and front line
      tctx.font = 'bold 12px sans-serif'
      const fp = worldToScreen(frontX(map.front, 100, state.frontShift), 100)
      tctx.fillStyle = '#ff8080'
      tctx.fillText('FRONT LINE', fp.x + 8, 37)
      const bp = worldToScreen(borderX(map, 100, state.frontShift), 100)
      tctx.fillStyle = '#dfe6f5'
      tctx.fillText('BORDER', bp.x + 8, 59)

      terrainRef.current = { key: terrainKey, canvas: off }
    }
    ctx.drawImage(terrainRef.current.canvas, 0, 0)

    // --- Dynamic layer ---

    // FOB placement mode: highlight the valid band east of the front line
    if (fobPlacementMode) {
      ctx.beginPath()
      for (let y = 0; y <= WORLD_H; y += 20) {
        const p = worldToScreen(frontX(map.front, y, state.frontShift), y)
        if (y === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      for (let y = WORLD_H; y >= 0; y -= 20) {
        const p = worldToScreen(frontX(map.front, y, state.frontShift) + TUNING.fobMaxDistFromFront, y)
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      ctx.fillStyle = 'rgba(46, 125, 50, 0.18)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(46, 125, 50, 0.6)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 4])
      ctx.stroke()
      ctx.setLineDash([])
    }

    // Player city AD zones (blue) – intercept enemy missions en route
    for (const c of cities) {
      if (c.destroyed) continue
      const zone = cityADZone(c)
      const p = worldToScreen(c.pos.x, c.pos.y)
      ctx.beginPath()
      ctx.arc(p.x, p.y, zone.radius * S, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(90, 169, 230, ${0.04 + 0.05 * c.adLevel})`
      ctx.fill()
      ctx.strokeStyle = `rgba(90, 169, 230, ${0.15 + 0.1 * c.adLevel})`
      ctx.lineWidth = 1
      ctx.stroke()
    }

    // Air defense zones – intel-based only (fog of war)
    for (const t of targets) {
      if (t.destroyed || t.intel.confidence < 0.15) continue
      const p = worldToScreen(t.zone.x, t.zone.y)
      ctx.beginPath()
      ctx.arc(p.x, p.y, t.zone.radius * S, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(224, 82, 82, ${0.05 + 0.15 * t.intel.knownAirDefense * t.intel.confidence})`
      ctx.fill()
      ctx.strokeStyle = `rgba(224, 82, 82, ${0.2 + 0.4 * t.intel.confidence})`
      ctx.lineWidth = 1
      ctx.stroke()
    }

    // Missions: faint full route, bright flown trail, heading-rotated markers.
    // Distance is interpolated with alpha → smooth 60 fps movement between ticks.
    // REVIEW-003: Asset-specific visuals — iga assetitüüp on visuaalselt eristatav
    // (värv + kuju + silt + trail), et oleks kohe näha mis välja lasti ja liigub.
    for (const m of missions) {
      if (m.status !== 'enroute' && m.status !== 'attacking') continue
      const dt = getAssetType(state, m.droneTypeId)
      const isRocket = dt?.kind === 'rocket'
      const isEnemy = m.side === 'enemy'
      const assetId = m.droneTypeId

      // --- Assetipõhine värviskeem ---
      // Player: shrike=sini (kiire), hammer=amber (raske), lance=kuld (rakett)
      // Enemy: geran=punane, khinzal=oranž-punane
      const ASSET_COLORS: Record<string, { main: string; trail: string; glow: string; label: string }> = {
        shrike:  { main: '#5aa9e6', trail: 'rgba(90, 169, 230, 0.6)',  glow: 'rgba(90, 169, 230, 0.15)',  label: '#9ecfff' },
        hammer:  { main: '#f0b429', trail: 'rgba(240, 180, 41, 0.6)',  glow: 'rgba(240, 180, 41, 0.15)',  label: '#ffd27a' },
        lance:   { main: '#ffd27a', trail: 'rgba(255, 210, 122, 0.7)', glow: 'rgba(255, 210, 122, 0.2)',  label: '#ffe4a3' },
        geran:   { main: '#ff6b6b', trail: 'rgba(224, 82, 82, 0.6)',   glow: 'rgba(224, 82, 82, 0.15)',   label: '#ff8080' },
        khinzal: { main: '#ff9940', trail: 'rgba(255, 153, 64, 0.7)',  glow: 'rgba(255, 153, 64, 0.2)',   label: '#ffb366' },
      }
      const colors = ASSET_COLORS[assetId] ?? (isEnemy
        ? { main: '#ff6b6b', trail: 'rgba(224, 82, 82, 0.6)', glow: 'rgba(224, 82, 82, 0.15)', label: '#ff8080' }
        : { main: '#f0b429', trail: 'rgba(240, 180, 41, 0.6)', glow: 'rgba(240, 180, 41, 0.15)', label: '#f0b429' })

      // --- Full route (faint dashed) ---
      ctx.beginPath()
      m.route.forEach((wp, i) => {
        const p = worldToScreen(wp.x, wp.y)
        if (i === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      })
      ctx.strokeStyle = isEnemy ? 'rgba(224, 82, 82, 0.25)' : 'rgba(240, 180, 41, 0.22)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 6])
      ctx.stroke()
      ctx.setLineDash([])

      // --- Launch flash: expanding ring at origin for first ~30 ticks ---
      const ticksSinceLaunch = state.tick - m.launchedTick
      if (ticksSinceLaunch >= 0 && ticksSinceLaunch < 30 && m.route.length > 0) {
        const origin = worldToScreen(m.route[0].x, m.route[0].y)
        const progress = ticksSinceLaunch / 30
        const radius = 8 + progress * 22
        ctx.beginPath()
        ctx.arc(origin.x, origin.y, radius, 0, Math.PI * 2)
        ctx.strokeStyle = colors.main
        ctx.globalAlpha = 1 - progress
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.globalAlpha = 1
        // Inner flash
        ctx.beginPath()
        ctx.arc(origin.x, origin.y, 4 + progress * 6, 0, Math.PI * 2)
        ctx.fillStyle = colors.glow
        ctx.fill()
      }

      if (m.status === 'enroute' && dt) {
        const d = Math.min(m.distanceFlown + dt.speed * alpha, m.routeLength)

        // Flown trail (bright) – asset-specific color
        const N = 24
        ctx.beginPath()
        for (let i = 0; i <= N; i++) {
          const wp = pointAtRoute(m.route, m.cumLengths, (i / N) * d)
          const sp = worldToScreen(wp.x, wp.y)
          if (i === 0) ctx.moveTo(sp.x, sp.y)
          else ctx.lineTo(sp.x, sp.y)
        }
        ctx.strokeStyle = colors.trail
        ctx.lineWidth = isRocket ? 2.5 : 2
        ctx.stroke()

        // Heading from recent movement
        const pos = pointAtRoute(m.route, m.cumLengths, d)
        const back = pointAtRoute(m.route, m.cumLengths, Math.max(0, d - 3))
        const ang = Math.atan2(pos.y - back.y, pos.x - back.x)
        const p = worldToScreen(pos.x, pos.y)

        // Glow around the group – asset-specific color
        ctx.beginPath()
        ctx.arc(p.x, p.y, 10, 0, Math.PI * 2)
        ctx.fillStyle = colors.glow
        ctx.fill()

        // --- Formation markers: asset-specific shapes ---
        const shown = Math.min(m.dronesAlive, 8)
        for (let i = 0; i < shown; i++) {
          const ox = ((i % 3) - 1) * 9
          const oy = (Math.floor(i / 3) - 0.5) * 9
          ctx.save()
          ctx.translate(p.x + ox, p.y + oy)
          ctx.rotate(ang)

          if (isRocket) {
            // Rocket: elongated body + flame trail
            // Flame
            ctx.beginPath()
            ctx.moveTo(-5, 0)
            ctx.lineTo(-18 - Math.random() * 4, 0)
            ctx.strokeStyle = isEnemy ? 'rgba(255, 100, 50, 0.9)' : 'rgba(255, 140, 50, 0.9)'
            ctx.lineWidth = 2.5
            ctx.stroke()
            // Body: elongated hexagon
            ctx.beginPath()
            ctx.moveTo(9, 0)
            ctx.lineTo(4, -3)
            ctx.lineTo(-5, -3)
            ctx.lineTo(-5, 3)
            ctx.lineTo(4, 3)
            ctx.closePath()
            ctx.fillStyle = colors.main
            ctx.fill()
            // Nose highlight
            ctx.beginPath()
            ctx.moveTo(9, 0)
            ctx.lineTo(4, -3)
            ctx.lineTo(4, 3)
            ctx.closePath()
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
            ctx.fill()
          } else if (assetId === 'shrike' || assetId === 'geran') {
            // Shrike/Geran: small swift chevron (fast attack drone)
            ctx.beginPath()
            ctx.moveTo(8, 0)
            ctx.lineTo(-2, -5)
            ctx.lineTo(0, 0)
            ctx.lineTo(-2, 5)
            ctx.closePath()
            ctx.fillStyle = colors.main
            ctx.fill()
          } else {
            // Hammer: wide heavy triangle (heavy payload drone)
            ctx.beginPath()
            ctx.moveTo(7, 0)
            ctx.lineTo(-5, -6)
            ctx.lineTo(-3, 0)
            ctx.lineTo(-5, 6)
            ctx.closePath()
            ctx.fillStyle = colors.main
            ctx.fill()
            // Heavy back edge
            ctx.beginPath()
            ctx.moveTo(-5, -6)
            ctx.lineTo(-5, 6)
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)'
            ctx.lineWidth = 1.5
            ctx.stroke()
          }
          ctx.restore()
        }

        // --- Asset type label + progress ---
        const assetLabel = isEnemy
          ? (assetId === 'khinzal' ? 'KHINZAL' : 'GERAN')
          : (assetId === 'shrike' ? 'SHRIKE' : assetId === 'hammer' ? 'HAMMER' : 'LANCE')
        ctx.fillStyle = colors.label
        ctx.font = 'bold 10px monospace'
        ctx.fillText(assetLabel, p.x + 14, p.y - 20)
        ctx.font = '11px monospace'
        ctx.fillText(
          `${m.id} ${m.dronesAlive}/${m.totalDrones} ${Math.round((d / m.routeLength) * 100)}%`,
          p.x + 14,
          p.y - 8,
        )
      }
    }

    // Label collision avoidance: iga joonistatud silt registreeritakse AABB'na;
    // uus silt, mis kattuks olemasolevaga, jäetakse vahele (Dot'i tagasiside:
    // kaardisildid kattusid). Valitud objekt joonistatakse alati.
    const labelRects: { x: number; y: number; w: number; h: number }[] = []
    const tryDrawLabel = (text: string, x: number, y: number, always = false): boolean => {
      ctx.font = '11px sans-serif'
      const w = ctx.measureText(text).width
      const rect = { x: x - 2, y: y - 11, w: w + 4, h: 14 }
      const collides = labelRects.some(
        (r) => rect.x < r.x + r.w && rect.x + rect.w > r.x && rect.y < r.y + r.h && rect.y + rect.h > r.y,
      )
      if (!always && collides) return false
      labelRects.push(rect)
      ctx.fillText(text, x, y)
      return true
    }

    // Player cities (ring marker, hp bar when damaged, X when destroyed)
    cities.forEach((c, idx) => {
      const p = worldToScreen(c.pos.x, c.pos.y)
      const damaged = c.hp < c.maxHp && !c.destroyed
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2)
      ctx.fillStyle = c.destroyed ? '#555' : damaged ? '#e0a052' : '#5aa9e6'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
      ctx.strokeStyle = c.destroyed ? 'rgba(120,120,120,0.4)' : 'rgba(90, 169, 230, 0.4)'
      ctx.lineWidth = 1
      ctx.stroke()
      if (c.destroyed) {
        ctx.strokeStyle = '#888'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(p.x - 5, p.y - 5)
        ctx.lineTo(p.x + 5, p.y + 5)
        ctx.moveTo(p.x + 5, p.y - 5)
        ctx.lineTo(p.x - 5, p.y + 5)
        ctx.stroke()
      }
      ctx.fillStyle = c.destroyed ? '#777' : damaged ? '#ffb3b3' : '#9ecfff'
      tryDrawLabel(c.name, p.x + 9, idx % 2 === 0 ? p.y + 4 : p.y - 8, c.id === selectedCityId)
      if (damaged) {
        ctx.fillStyle = '#1a2138'
        ctx.fillRect(p.x - 20, p.y + 9, 40, 3)
        ctx.fillStyle = '#e05252'
        ctx.fillRect(p.x - 20, p.y + 9, 40 * (c.hp / c.maxHp), 3)
      }
      if (c.id === selectedCityId) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2)
        ctx.strokeStyle = '#f0b429'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    })

    // FOBs (forward operating bases) – diamond markers, no AA capability
    state.fobs.forEach((f) => {
      const p = worldToScreen(f.pos.x, f.pos.y)
      const building = f.constructionTicks > 0
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = f.destroyed ? '#555' : building ? '#8a6d1a' : '#2e7d32'
      ctx.fillRect(-5, -5, 10, 10)
      ctx.strokeStyle = f.destroyed ? '#777' : '#7ee08a'
      ctx.lineWidth = 1.5
      ctx.strokeRect(-5, -5, 10, 10)
      ctx.restore()
      if (f.destroyed) {
        ctx.strokeStyle = '#888'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(p.x - 6, p.y - 6)
        ctx.lineTo(p.x + 6, p.y + 6)
        ctx.moveTo(p.x + 6, p.y - 6)
        ctx.lineTo(p.x - 6, p.y + 6)
        ctx.stroke()
      }
      ctx.fillStyle = f.destroyed ? '#777' : '#7ee08a'
      tryDrawLabel(
        f.name + (building && !f.destroyed ? ` (${f.constructionTicks})` : ''),
        p.x + 9,
        p.y + 4,
        f.id === selectedFobId,
      )
      if (f.hp < f.maxHp && !f.destroyed) {
        ctx.fillStyle = '#1a2138'
        ctx.fillRect(p.x - 20, p.y + 9, 40, 3)
        ctx.fillStyle = '#e05252'
        ctx.fillRect(p.x - 20, p.y + 9, 40 * (f.hp / f.maxHp), 3)
      }
      if (f.id === selectedFobId) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2)
        ctx.strokeStyle = '#f0b429'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    })

    // Targets with distinct icons per kind (alternating label offset)
    targets.forEach((t, idx) => {
      const p = worldToScreen(t.pos.x, t.pos.y)
      const selected = t.id === selectedTargetId
      const color = t.destroyed ? '#555' : selected ? '#f0b429' : '#e05252'
      drawTargetIcon(ctx, t.kind, p.x, p.y, color)
      if (t.destroyed) {
        ctx.strokeStyle = '#888'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(p.x - 6, p.y - 6)
        ctx.lineTo(p.x + 6, p.y + 6)
        ctx.moveTo(p.x + 6, p.y - 6)
        ctx.lineTo(p.x - 6, p.y + 6)
        ctx.stroke()
      }
      ctx.fillStyle = t.destroyed ? '#777' : '#ffb3b3'
      tryDrawLabel(
        t.name + (t.buildTicks > 0 ? ` (${t.buildTicks})` : ''),
        p.x + 11,
        idx % 2 === 0 ? p.y + 4 : p.y - 10,
        selected,
      )
      if (selected) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2)
        ctx.strokeStyle = '#f0b429'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    })

    // --- Screen-space overlays ---

    // Map frame – corner brackets (war-room stiil)
    ctx.strokeStyle = 'rgba(240, 180, 41, 0.55)'
    ctx.lineWidth = 2
    const bl = 26 // bracket length
    const corners: [number, number, number, number][] = [
      [1, 1, 1, 1],
      [CANVAS_W - 2, 1, -1, 1],
      [1, CANVAS_H - 2, 1, -1],
      [CANVAS_W - 2, CANVAS_H - 2, -1, -1],
    ]
    for (const [x, y, dx, dy] of corners) {
      ctx.beginPath()
      ctx.moveTo(x + dx * bl, y)
      ctx.lineTo(x, y)
      ctx.lineTo(x, y + dy * bl)
      ctx.stroke()
    }

    // Scale bar (200 km), bottom-left
    const barKm = 500
    const barPx = (barKm / WORLD_W) * CANVAS_W * view.scale
    const bx = 18
    const by = CANVAS_H - 22
    ctx.strokeStyle = '#dfe6f5'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(bx, by)
    ctx.lineTo(bx + barPx, by)
    ctx.moveTo(bx, by - 4)
    ctx.lineTo(bx, by + 4)
    ctx.moveTo(bx + barPx, by - 4)
    ctx.lineTo(bx + barPx, by + 4)
    ctx.stroke()
    ctx.fillStyle = '#dfe6f5'
    ctx.font = '11px sans-serif'
    ctx.fillText(`${barKm} km`, bx + barPx + 8, by + 4)

    // North arrow, top-right
    const nx = CANVAS_W - 34
    const ny = 34
    ctx.fillStyle = '#dfe6f5'
    ctx.beginPath()
    ctx.moveTo(nx, ny - 12)
    ctx.lineTo(nx - 6, ny + 6)
    ctx.lineTo(nx, ny + 2)
    ctx.lineTo(nx + 6, ny + 6)
    ctx.closePath()
    ctx.fill()
    ctx.font = 'bold 11px sans-serif'
    ctx.fillText('N', nx - 4, ny + 20)
  }, [state, alpha, version, view, selectedTargetId, selectedCityId, selectedFobId, fobPlacementMode, worldToScreen])

  // Zoom: center-anchored, clamped so you can never zoom out past the full map
  const onWheel = (e: React.WheelEvent) => {
    setView((v) => {
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
      const k = newScale / v.scale
      const cx = CANVAS_W / 2
      const cy = CANVAS_H / 2
      return clampView({
        scale: newScale,
        ox: cx - (cx - v.ox) * k,
        oy: cy - (cy - v.oy) * k,
      })
    })
  }
  // Drag-pan: pointer events + pointer capture → lohistamine töötab ka siis,
  // kui kursor libiseb lõuendi pealt välja. Delta skaliseeritakse lõuendi
  // kuvamis-suhte järgi (CSS px → lõuendi px), et kaart liiguks kursori all.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const rect = (e.target as HTMLElement).getBoundingClientRect()
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: view.ox,
      oy: view.oy,
      scaleX: CANVAS_W / rect.width,
      scaleY: CANVAS_H / rect.height,
    }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (d) {
      const dx = (e.clientX - d.x) * d.scaleX
      const dy = (e.clientY - d.y) * d.scaleY
      setView((v) => clampView({ ...v, ox: d.ox + dx, oy: d.oy + dy }))
      return
    }
    // Hover-koordinaadid header'is (uuenda ainult kui kursori asukoht muutus >10 km)
    const rect = (e.target as HTMLElement).getBoundingClientRect()
    const cx = (e.clientX - rect.left) * (CANVAS_W / rect.width)
    const cy = (e.clientY - rect.top) * (CANVAS_H / rect.height)
    const wx = ((cx - view.ox) / (CANVAS_W * view.scale)) * WORLD_W
    const wy = ((cy - view.oy) / (CANVAS_H * view.scale)) * WORLD_H
    setHover((h) => (h && Math.abs(h.x - wx) < 10 && Math.abs(h.y - wy) < 10 ? h : { x: wx, y: wy }))
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!d) return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) {
      // Click (mitte drag): hit-test sihtmärgid ja linnad
      const rect = (e.target as HTMLElement).getBoundingClientRect()
      const cx = (e.clientX - rect.left) * (CANVAS_W / rect.width)
      const cy = (e.clientY - rect.top) * (CANVAS_H / rect.height)
      if (fobPlacementMode) {
        // FOB placement: teisenda ekraani-koordinaadid maailma koordinaatideks
        const wx = ((cx - view.ox) / (CANVAS_W * view.scale)) * WORLD_W
        const wy = ((cy - view.oy) / (CANVAS_H * view.scale)) * WORLD_H
        onPlaceFOB(wx, wy)
        return
      }
      let bestTarget: Target | null = null
      let bestCity: City | null = null
      let bestFob: FOB | null = null
      let bestD = 16
      for (const t of state.targets) {
        const p = worldToScreen(t.pos.x, t.pos.y)
        const dd = Math.hypot(p.x - cx, p.y - cy)
        if (dd < bestD) {
          bestD = dd
          bestTarget = t
          bestCity = null
          bestFob = null
        }
      }
      for (const c of state.cities) {
        const p = worldToScreen(c.pos.x, c.pos.y)
        const dd = Math.hypot(p.x - cx, p.y - cy)
        if (dd < bestD) {
          bestD = dd
          bestCity = c
          bestTarget = null
          bestFob = null
        }
      }
      for (const f of state.fobs) {
        const p = worldToScreen(f.pos.x, f.pos.y)
        const dd = Math.hypot(p.x - cx, p.y - cy)
        if (dd < bestD) {
          bestD = dd
          bestFob = f
          bestTarget = null
          bestCity = null
        }
      }
      if (bestTarget) onSelectTarget(bestTarget.id)
      else if (bestCity) onSelectCity(bestCity.id)
      else if (bestFob) onSelectFOB(bestFob.id)
    }
  }

  return (
    <div
      className="panel"
      style={{ padding: 4, display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, width: '100%' }}
    >
      {/* Canvas täidab kogu pinna; koordinaadid nõrgalt paremas alanurgas */}
      <div ref={wrapRef} style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* Sisemine kast = täpne canvas'i suurus, et koordinaadid oleksid KAARDI peal */}
        <div style={{ position: 'relative', width: cssSize?.w, height: cssSize?.h, maxWidth: '100%', maxHeight: '100%' }}>
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          data-focusable
          tabIndex={0}
          style={{
            width: '100%',
            height: '100%',
            background: '#0b1020',
            cursor: fobPlacementMode ? 'crosshair' : dragging ? 'grabbing' : 'grab',
            touchAction: 'none',
            display: 'block',
          }}
        title={t('map.canvasTitle')}
        onDoubleClick={() => setView({ ...INITIAL_VIEW })}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragRef.current = null
          setDragging(false)
        }}
        />
        {/* Koordinaadid nõrgalt nähtavad KAARDI paremas alanurgas (ainult hover'il) */}
        {hover && (
          <div
            className="mono"
            style={{
              position: 'absolute',
              right: 6,
              bottom: 4,
              fontSize: 10,
              color: 'rgba(223, 230, 245, 0.35)',
              pointerEvents: 'none',
              letterSpacing: '0.06em',
            }}
          >
            X {Math.round(hover.x)} · Y {Math.round(hover.y)} km
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
