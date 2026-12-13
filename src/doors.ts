import type { LineString, Polygon } from 'ol/geom'
import { Style } from 'ol/style.js'

export function outside(door: LineString, room: Polygon) {
  const [x, y] = door.getCoordinateAt(0.5)
  const [bx, by] = room.getClosestPoint([x, y])
  // Match the GIS door midpoint tolerance and probe both sides of the wall.
  if (Math.hypot(x - bx, y - by) > 0.001) return 0
  const [ax, ay] = door.getFirstCoordinate()
  const scale = 0.02 / Math.hypot(x - ax, y - ay)
  const dx = (ay - y) * scale
  const dy = (x - ax) * scale
  return Number(room.intersectsCoordinate([x - dx, y - dy])) -
    Number(room.intersectsCoordinate([x + dx, y + dy]))
}

export function doorStyle(background: string, ink: string, side: number) {
  return new Style({
    zIndex: side ? 9 : 8,
    renderer(coords, { context: ctx, pixelRatio }) {
      const [a, b] = coords as number[][]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const length = Math.hypot(dx, dy) / pixelRatio
      ctx.save()
      ctx.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      ctx.rotate(Math.atan2(dy, dx))
      ctx.scale(pixelRatio, pixelRatio)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(-length / 2, 0)
      ctx.lineTo(length / 2, 0)
      ctx.strokeStyle = background
      ctx.lineWidth = 4
      ctx.stroke()

      const count = Math.max(1, Math.round(length / 4))
      ctx.fillStyle = ink
      for (let i = 0; i < count; i++) {
        ctx.beginPath()
        ctx.arc(length * ((i + 0.5) / count - 0.5), 0, 1, 0, Math.PI * 2)
        ctx.fill()
      }
      if (side) {
        // Screen Y increases downwards, opposite to map Y.
        ctx.scale(1, -side)
        ctx.beginPath()
        ctx.moveTo(0, 22)
        ctx.lineTo(0, 5)
        ctx.moveTo(-6, 11)
        ctx.lineTo(0, 5)
        ctx.lineTo(6, 11)
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 6
        ctx.stroke()
        ctx.strokeStyle = '#b71628'
        ctx.lineWidth = 3
        ctx.stroke()
      }
      ctx.restore()
    },
  })
}
