import type Feature from 'ol/Feature'
import type Polygon from 'ol/geom/Polygon'
import { Style } from 'ol/style.js'

type Direction = 'up' | 'down' | 'both'

export function linkStairs(stairs: Feature[]) {
  const floors = new Map<number, Set<number>>()
  for (const stair of stairs) {
    const id = stair.get('stair_id')
    if (id == null) continue
    if (!floors.has(id)) floors.set(id, new Set())
    floors.get(id)!.add(stair.get('floor'))
  }
  for (const stair of stairs) {
    const levels = floors.get(stair.get('stair_id'))
    const floor = stair.get('floor')
    const up = levels?.has(floor + 1)
    const down = levels?.has(floor - 1)
    if (up || down) stair.set('direction', up && down ? 'both' : up ? 'up' : 'down')
  }
}

function stairIcon(direction: Direction) {
  return new Style({
    zIndex: 6,
    geometry: feature => (feature.getGeometry() as Polygon).getInteriorPoint(),
    renderer(position, { context: ctx, pixelRatio, resolution }) {
      const [x, y] = position as number[]
      const scale = pixelRatio * Math.min(1.2, Math.max(0.65, 0.21 / resolution))
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(scale, scale)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-12, 8)
      for (let i = 0; i < 3; i++) {
        ctx.lineTo(-7 + 5 * i, 8 - 5 * i)
        ctx.lineTo(-7 + 5 * i, 3 - 5 * i)
      }
      ctx.lineTo(5, -7)
      ctx.moveTo(10, -8)
      ctx.lineTo(10, 8)
      for (const sign of [-1, 1]) {
        if (sign < 0 && direction === 'down') continue
        if (sign > 0 && direction === 'up') continue
        ctx.moveTo(6.5, sign * 4.5)
        ctx.lineTo(10, sign * 8)
        ctx.lineTo(13.5, sign * 4.5)
      }
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 4.5
      ctx.stroke()
      ctx.strokeStyle = '#c4202d'
      ctx.lineWidth = 2.4
      ctx.stroke()
      ctx.restore()
    },
  })
}

export const stairIcons: Record<string, Style> = {
  up: stairIcon('up'),
  down: stairIcon('down'),
  both: stairIcon('both'),
}
