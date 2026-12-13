import { restroomStyle } from './restrooms'
import { linkStairs, stairIcons } from './stairs'
import { doorStyle, outside } from './doors'
import { getCenter, type Extent } from 'ol/extent'
import Map from 'ol/Map'
import View from 'ol/View'
import GeoJSON from 'ol/format/GeoJSON'
import WebGLVectorLayer from 'ol/layer/WebGLVector'
import { getContext } from 'ol/webgl'
import type { Rule } from 'ol/style/flat'
import VectorImageLayer from 'ol/layer/VectorImage'
import VectorSource from 'ol/source/Vector'
import { Fill, Stroke, Style, Text } from 'ol/style'
import VectorLayer from 'ol/layer/Vector'
import { LineString, Point } from 'ol/geom'
import CircleStyle from 'ol/style/Circle'
import type { Step } from './route'
import Feature from 'ol/Feature'
import type Polygon from 'ol/geom/Polygon'
import { defaults } from 'ol/interaction/defaults'

export type Room = Feature<Polygon>
const kinds = ['building', 'corridors', 'stairs', 'rooms', 'doors']

const day = ['#d3d5d7', '#fcfcfc', '#bdc0c5', '#e2e4e6', '#fcfcfc']
const night = ['#313337', '#25272a', '#63656a', '#494c51', '#25272a']
const wall = { dark: '#97999e', light: '#797d83' }

function color(index: number) {
  return ['case', ['var', 'dark'], night[index], day[index]]
}

export async function fetchData(file: string) {
  const response = await fetch(
    'https://raw.githubusercontent.com/RomixTheCat/togu-map-gis/geojson/' + file + '.geojson',
    { signal: AbortSignal.timeout(20000) },
  )
  if (!response.ok) throw Error(response.statusText)
  return await response.json()
}

export async function download() {
  const format = new GeoJSON()
  return (
    await Promise.all(
      kinds.map(async (kind) => {
        const features = format.readFeatures(await fetchData(kind), {
          dataProjection: 'EPSG:3857',
        })
        for (const feature of features) {
          feature.setId(kind + feature.getId())
          feature.set('kind', kind)
        }
        if (kind === 'stairs') linkStairs(features)
        return features
      }),
    )
  ).flat()
}

const labelLimit = 0.34
const labelFont = (resolution: number, active = false) =>
  `600 ${active ? 16 : resolution < 0.14 ? 14 : 12}px Arial`

function readableView(features: Feature[], extent: Extent, initial: number) {
  const labels = features
    .filter((f) => f.get('number'))
    .map((f) => {
      const [x, y] = (f as Room)
        .getGeometry()!
        .getInteriorPoint()
        .getCoordinates()
      return { x, y, text: f.get('number') as string }
    })
  const center = getCenter(extent)
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx || !labels.length) return { center, resolution: initial }

  // Estimate label collisions in screen pixels before the first render.
  let resolution = Math.min(initial, labelLimit)
  while (resolution > 0.1) {
    ctx.font = labelFont(resolution)
    const placed: { x: number; y: number; width: number }[] = []
    for (const { x, y, text } of labels) {
      const width = Math.ceil(ctx.measureText(text).width) + 10
      if (
        !placed.some(
          (p) =>
            Math.abs(p.y - y) < 22 * resolution &&
            Math.abs(p.x - x) < ((width + p.width) * resolution) / 2,
        )
      ) {
        placed.push({ x, y, width })
      }
    }
    if (placed.length >= labels.length * 0.65) break
    resolution *= 0.9
  }

  return { center, resolution }
}

const positionKey = 'togu.map.position'

function readPosition() {
  try {
    const saved = JSON.parse(localStorage.getItem(positionKey) ?? 'null')
    if (Number.isInteger(saved?.floor) && saved.floor >= 1 && saved.floor <= 6 &&
        Array.isArray(saved.center) && saved.center.length === 2 &&
        saved.center.every(Number.isFinite) &&
        Number.isFinite(saved.zoom) && saved.zoom >= 0 && saved.zoom <= 24) {
      return saved as { floor: number; center: number[]; zoom: number }
    }
  } catch {
    // Storage may be unavailable or contain an invalid entry.
  }
}

export function createMap(target: HTMLElement, pick: (room?: Room) => void) {
  const source = new VectorSource<Feature>()
  const layer = new VectorImageLayer({
    source,
    declutter: true,
    imageRatio: 1.6,
  })
  const widths = [1.8, 1, 1, 1, 2.6]
  const probe = getContext(document.createElement('canvas'))
  let geometry = probe
    ? new WebGLVectorLayer({
        source,
        disableHitDetection: true,
        variables: { dark: false },
        style: kinds.map((kind, i): Rule => ({
          filter: ['==', ['get', 'kind'], kind],
          style: {
            ...(kind === 'doors' ? {} : { 'fill-color': color(i) }),
            'stroke-color':
              kind === 'doors'
                ? color(i)
                : ['case', ['var', 'dark'], wall.dark, wall.light],
            'stroke-width': widths[i],
          },
        })),
      })
    : undefined
  probe?.getExtension('WEBGL_lose_context')?.loseContext()
  const view = new View({
    maxZoom: 24,
    constrainRotation: false,
    enableRotation: false,
  })
  const map = new Map({
    target,
    view,
    layers: geometry ? [geometry, layer] : [layer],
    controls: [],
    interactions: defaults({ altShiftDragRotate: false, pinchRotate: false }),
  })
  const trail = new VectorSource<Feature>()
  map.addLayer(new VectorLayer({ source: trail }))

  function draw(steps: Step[], index: number) {
    trail.clear()
    const step = steps[index]
    if (!step) return
    const { points } = step
    const line = new Feature(new LineString(points))
    line.setStyle(['white', '#2454d6'].map((color, i) =>
      new Style({ stroke: new Stroke({ color, width: i ? 5 : 8 }) }),
    ))
    trail.addFeature(line)
    const marker = (position: number[], text: string) => {
      const pin = new Feature(new Point(position))
      pin.setStyle(new Style({
        image: new CircleStyle({
          radius: 13, fill: new Fill({ color: '#183b98' }),
          stroke: new Stroke({ color: 'white', width: 2 }),
        }),
        text: new Text({ text, font: 'bold 14px Arial', fill: new Fill({ color: 'white' }) }),
      }))
      trail.addFeature(pin)
    }
    const next = steps[index + 1]
    const start = index ? '●' : 'А'
    const end = next ? (next.floor > step.floor ? '↑' : '↓') : 'Б'
    if (points.length === 1) marker(points[0], next ? end : index ? 'Б' : 'АБ')
    else {
      marker(points[0], start)
      marker(points.at(-1)!, end)
    }
    const mobile = parseFloat(getComputedStyle(target.parentElement!).paddingBottom) > 0
    const height = target.clientHeight
    const top = mobile ? 24 : Math.min(160, height * 0.4)
    const bottom = mobile ? Math.min(height * 0.55, target.clientHeight -
      target.parentElement!.querySelector('header')!.getBoundingClientRect().top + 90) : Math.min(110, height * 0.3)
    view.cancelAnimations()
    view.fit(trail.getExtent()!, {
      padding: [top, 92, bottom, mobile ? 92 : 36], maxZoom: 21,
    })
    overview = false
  }

  map.on('singleclick', (event) => {
    const room = source
      .getFeaturesAtCoordinate(event.coordinate)
      .find(
        (f) => f.get('kind') === 'rooms' && (f.get('number') || f.get('name')),
      )
    pick(room as Room | undefined)
  })

  function fallback() {
    if (!geometry) return
    map.removeLayer(geometry)
    geometry.dispose()
    geometry = undefined
    layer.changed()
  }
  target.addEventListener('webglcontextlost', fallback, true)
  target.addEventListener('webglcontextcreationerror', fallback, true)

  function paint(dark: boolean, selected?: Room) {
    geometry?.updateStyleVariables({ dark })
    const ink = dark ? '#fafafa' : '#303238'
    const fills = dark ? night : day
    const stroke = dark ? wall.dark : wall.light
    const styles = kinds.map(
      (kind, i) =>
        new Style({
          fill: new Fill({ color: fills[i] }),
          stroke: new Stroke({
            color: kind === 'doors' ? fills[i] : stroke,
            width: widths[i],
          }),
          zIndex: i,
        }),
    )
    const highlight = new Style({
      fill: new Fill({ color: '#c92d36' }),
      stroke: new Stroke({ color: '#a41320', width: 2 }),
      zIndex: 5,
    })
    const doors = [-1, 0, 1].map(side => doorStyle(fills[1], ink, side))
    const room = selected?.getGeometry()
    layer.setStyle((feature, resolution) => {
      if (feature.get('kind') === 'doors') {
        const side = room ? outside(feature.getGeometry() as LineString, room) : 0
        return doors[side + 1]
      }
      const active = feature === selected
      const style = active
        ? highlight
        : geometry
          ? undefined
          : styles[kinds.indexOf(feature.get('kind'))]
      if (feature.get('kind') === 'stairs') {
        const icon = stairIcons[feature.get('direction')]
        if (icon) return style ? [style, icon] : icon
      }
      const icon = restroomStyle(feature.get('special'), active ? 0.1 : resolution)
      const base = icon ? (style ? [style, icon] : [icon]) : style
      if (icon && !active && resolution > 0.1) return base
      const number = feature.get('number')
      if (!number || (!active && resolution > labelLimit)) return base
      const label = new Style({
        zIndex: active ? 7 : 6,
        text: new Text({
          text: number,
          offsetY: icon ? 15 : 0,
          overflow: true,
          stroke: active
            ? undefined
            : new Stroke({ color: fills[3], width: 2 }),
          padding: [2, 3, 2, 3],
          font: labelFont(resolution, active),
          fill: new Fill({ color: active ? 'white' : ink }),
        }),
      })
      if (Array.isArray(base)) return [...base, label]
      return base ? [base, label] : label
    })
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const viewport = map.getViewport()!
  let transition: Animation | undefined
  let currentFloor: number | undefined
  let direction = 0
  const saved = readPosition()

  function savePosition() {
    const center = view.getCenter()
    const zoom = view.getZoom()
    if (!currentFloor || !center || zoom === undefined) return
    try {
      localStorage.setItem(positionKey, JSON.stringify({ floor: currentFloor, center, zoom }))
    } catch {
      // Keep navigation usable when storage is disabled or full.
    }
  }
  map.on('moveend', savePosition)
  window.addEventListener('pagehide', savePosition)

  function revealFloor() {
    viewport.style.opacity = ''
    transition = viewport.animate(
      [
        {
          opacity: 0,
          transform: `translateY(${direction * -32}px) scale(0.98)`,
        },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    )
  }

  let overview: 'auto' | 'full' | false = false
  map.on('pointerdrag', () => {
    overview = false
  })
  view.on('change:resolution', () => {
    if (!view.getAnimating()) overview = false
  })
  map.on('change:size', () => {
    if (overview) fit(undefined, false, overview === 'auto')
  })

  function fit(room?: Room, animate = true, auto = false) {
    const extent = source.getExtent()
    if (!extent || source.isEmpty()) return
    const controlsHeight = parseFloat(
      getComputedStyle(target.parentElement!).paddingBottom,
    )
    const mobile = controlsHeight > 0
    const vertical = Math.min(target.clientHeight * 0.22, 92)
    const bottom = mobile
      ? Math.min(controlsHeight, target.clientHeight * 0.6)
      : vertical
    const top = mobile ? 12 : vertical
    const horizontal = mobile ? 12 : 28
    view.cancelAnimations()
    view.setMinZoom(
      Math.floor(
        view.getZoomForResolution(
          view.getResolutionForExtent(extent, map.getSize()),
        ) ?? 0,
      ) - 1,
    )
    const duration =
      animate && !reducedMotion.matches && view.getCenter() ? 320 : undefined
    if (auto) {
      const size = [
        Math.max(1, target.clientWidth - 2 * horizontal),
        Math.max(1, target.clientHeight - top - bottom),
      ]
      const { center, resolution } = readableView(
        source.getFeatures(),
        extent,
        view.getResolutionForExtent(extent, size),
      )
      if (mobile) center[1] -= ((bottom - top) * resolution) / 2
      if (duration) view.animate({ center, resolution, duration })
      else {
        view.setCenter(center)
        view.setResolution(resolution)
      }
      overview = 'auto'
      return
    }
    view.fit(room?.getGeometry() ?? extent, {
      padding: room
        ? mobile
          ? [12, 24, Math.min(bottom + 78, target.clientHeight * 0.48), 24]
          : [110, 95, 115, 95]
        : [top, horizontal, bottom, horizontal],
      maxZoom: room ? 21 : undefined,
      duration,
    })
    overview = room ? false : 'full'
  }

  return {
    initialFloor: saved?.floor ?? 1,
    draw,
    paint,
    fit,
    show(features: Feature[], floor: number, room?: Room) {
      transition?.cancel()
      map.un('rendercomplete', revealFloor)
      viewport.style.opacity = ''
      const restore = currentFloor === undefined && saved?.floor === floor
      const keepView = currentFloor !== undefined && !room
      direction = Math.sign(floor - (currentFloor ?? floor))
      currentFloor = floor
      if (direction && !reducedMotion.matches) {
        // Wait for both the WebGL buffers and the label layer before revealing the new floor.
        viewport.style.opacity = '0'
        map.once('rendercomplete', revealFloor)
      }
      source.clear()
      source.addFeatures(features)
      if (keepView) {
        view.cancelAnimations()
        overview = false
      } else {
        fit(room, false, !room)
        if (restore && !room) {
          overview = false
          view.setZoom(saved.zoom)
          view.setCenter(saved.center)
        }
      }
      savePosition()
    },
    zoom(delta: number) {
      overview = false
      view.animate({ zoom: (view.getZoom() ?? 18) + delta, duration: 200 })
    },
    dispose() {
      savePosition()
      window.removeEventListener('pagehide', savePosition)
      transition?.cancel()
      map.un('rendercomplete', revealFloor)
      target.removeEventListener('webglcontextlost', fallback, true)
      target.removeEventListener('webglcontextcreationerror', fallback, true)
      map.dispose()
      geometry?.dispose()
    },
  }
}
