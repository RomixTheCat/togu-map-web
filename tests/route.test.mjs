import test from 'node:test'
import assert from 'node:assert/strict'
import { createRouter, estimate } from '../src/route.ts'

function point(id, room_ids, floor = 1, corridor = true) {
  return {
    id,
    properties: { floor, room_ids, corridor },
    geometry: { coordinates: [id, floor] },
  }
}

function edge(a, b, cost = 1) {
  return {
    properties: { from: a.id, to: b.id, cost },
    geometry: { coordinates: [a.geometry.coordinates, b.geometry.coordinates] },
  }
}

test('prefer reachable corridor doors and minimise weighted cost', () => {
  const a = point(1, [10])
  const b = point(2, [20])
  const c = point(3, [20], 1, false)
  const junction = point(4, [])
  const route = createRouter([a, b, c, junction], [
    edge(a, c), edge(a, b, 5), edge(a, junction), edge(b, junction),
  ])
  assert.deepEqual(route(10, 20)[0].points, [[1, 1], [4, 1], [2, 1]])
  assert.deepEqual(route(20, 10)[0].points, [[2, 1], [4, 1], [1, 1]])
})

test('split stairs at each floor without drawing vertical links', () => {
  const a = point(1, [10])
  const b = point(2, [])
  const c = point(3, [20], 2, false)
  const route = createRouter([a, b, c, point(4, [20], 2)], [edge(a, b), edge(b, c)])
  assert.deepEqual(route(20, 10), [
    { floor: 2, points: [[3, 2]] },
    { floor: 1, points: [[2, 1], [1, 1]] },
  ])
})

test('distinguish shared, unreachable and missing doors', () => {
  const route = createRouter([point(1, [10, 20]), point(2, [30])], [])
  assert.deepEqual(route(10, 20), [{ floor: 1, points: [[1, 1]] }])
  assert.deepEqual(route(10, 30), [])
  assert.deepEqual(route(10, 40), [])
})

test('combine consecutive floors on one staircase in both directions', () => {
  const points = [1, 2, 3, 4, 5].map(n => point(n, [n], n))
  const paths = [7, 7, 7, 8].map((stair_id, i) => {
    const path = edge(points[i], points[i + 1])
    path.properties.stair_id = stair_id
    return path
  })
  const route = createRouter(points, paths)
  assert.deepEqual(route(1, 5).map(s => s.floor), [1, 4, 5])
  assert.deepEqual(route(5, 1).map(s => s.floor), [5, 4, 1])
})

test('measure bends and all floors of a merged staircase in both directions', () => {
  const steps = [
    { floor: 1, points: [[0, 0], [3, 4], [8, 4]] },
    { floor: 6, points: [[100, 100]] },
  ]
  assert.deepEqual(estimate(steps), { metres: 60, seconds: 108 })
  assert.deepEqual(estimate(steps.reverse()), { metres: 60, seconds: 83 })
  assert.deepEqual(estimate([steps[0]]), { metres: 0, seconds: 0 })
})
