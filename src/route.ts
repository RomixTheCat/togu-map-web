import PriorityQueue from 'ol/structs/PriorityQueue.js'

type Point = number[]
type Waypoint = {
  id: number
  properties: { floor: number; room_ids?: number[]; corridor?: boolean }
  geometry: { coordinates: Point }
}
type Path = {
  properties: { from: number; to: number; cost: number; stair_id?: number }
  geometry: { coordinates: Point[] }
}
type Edge = { to: number; cost: number; line: Point[]; stairId?: number }
export type Step = { floor: number; points: Point[] }

export function createRouter(waypoints: Waypoint[], paths: Path[]) {
  const nodes = new Map(waypoints.map(w => [w.id, { ...w, edges: [] as Edge[] }]))
  const doors = new Map<number, number[]>()
  for (const { id, properties } of waypoints) {
    for (const room of properties.room_ids ?? []) {
      if (!doors.has(room)) doors.set(room, [])
      doors.get(room)!.push(id)
    }
  }
  for (const { properties: { from, to, cost, stair_id: stairId }, geometry } of paths) {
    nodes.get(from)!.edges.push({ to, cost, stairId, line: geometry.coordinates })
    nodes.get(to)!.edges.push({ to: from, cost, stairId, line: geometry.coordinates.slice().reverse() })
  }

  return function route(start: number, end: number): Step[] {
    // One extra non-corridor endpoint outweighs any simple path.
    const penalty = paths.reduce((sum, p) => sum + p.properties.cost, 1)
    const access = (id: number) => nodes.get(id)!.properties.corridor ? 0 : penalty
    const queue = new PriorityQueue<{ id: number; cost: number }>(
      item => item.cost, item => item.id + '/' + item.cost,
    )
    const distance = new Map<number, number>()
    const previous = new Map<number, { from: number; line: Point[]; stairId?: number }>()
    for (const id of doors.get(start) ?? []) {
      distance.set(id, access(id))
      queue.enqueue({ id, cost: access(id) })
    }
    while (!queue.isEmpty()) {
      const { id, cost } = queue.dequeue()
      if (cost !== distance.get(id)) continue
      for (const edge of nodes.get(id)!.edges) {
        const next = cost + edge.cost
        if (next >= (distance.get(edge.to) ?? Infinity)) continue
        distance.set(edge.to, next)
        previous.set(edge.to, { from: id, line: edge.line, stairId: edge.stairId })
        queue.enqueue({ id: edge.to, cost: next })
      }
    }

    const total = (id: number) => distance.get(id)! + access(id)
    let id = doors.get(end)?.filter(i => distance.has(i)).sort((a,b) => total(a) - total(b))[0]
    if (id === undefined) return []
    const steps: Step[] = []
    let outgoingStair: number | undefined
    while (true) {
      const node = nodes.get(id)!
      const floor = node.properties.floor
      const edge = previous.get(id)
      const step = steps[0]
      // Skip only intermediate landings on the same uninterrupted flight.
      if (edge?.stairId != null && edge.stairId === outgoingStair &&
          (step.floor - floor) * (floor - nodes.get(edge.from)!.properties.floor) > 0) {
        id = edge.from
        continue
      }
      if (!step || step.floor !== floor) {
        steps.unshift({ floor, points: [node.geometry.coordinates] })
      }
      if (!edge) break
      outgoingStair = edge.stairId
      if (nodes.get(edge.from)!.properties.floor === floor)
        steps[0].points.unshift(...edge.line.slice(0, -1))
      id = edge.from
    }
    return steps
  }
}

// Approximate door-to-door travel independently of routing penalties.
export function estimate(steps: Step[]) {
  let walking = 0
  let up = 0
  let down = 0
  for (const [i, { floor, points }] of steps.entries()) {
    const change = i ? floor - steps[i - 1].floor : 0
    up += Math.max(change, 0)
    down += Math.max(-change, 0)
    for (let j = 1; j < points.length; j++) {
      const [x, y] = points[j - 1]
      walking += Math.hypot(points[j][0] - x, points[j][1] - y)
    }
  }
  // Assume 1.25 m/s on level ground and 10 m of stairs per floor.
  return {
    metres: walking + (up + down) * 10,
    seconds: walking / 1.25 + up * 20 + down * 15,
  }
}
