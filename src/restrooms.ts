import { Icon, Style } from 'ol/style'
import type Polygon from 'ol/geom/Polygon'

function restroomIcon(color: string, figure: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="15" fill="${color}" stroke="white" stroke-width="2"/>
    <circle cx="16" cy="8" r="2.7" fill="white"/>
    <path d="${figure}" fill="white" stroke="white" stroke-linejoin="round" stroke-width="1"/>
  </svg>`
  return [18, 24, 30].map(size => new Style({
    zIndex: 8,
    geometry: feature => (feature.getGeometry() as Polygon).getInteriorPoint(),
    image: new Icon({
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
      scale: size / 32,
      displacement: [0, size === 30 ? 11 : 0],
      declutterMode: 'none',
    }),
  }))
}

const icons = new Map([
  ['wc_male', restroomIcon('#279fe0',
    'M10.5 19V14Q10.5 12 13 12H19Q21.5 12 21.5 14V19H20V14H19V26H17V19H15V26H13V14H12V19Z')],
  ['wc_female', restroomIcon('#ed589b',
    'M8.8 19L12 12H20L23.2 19H21.5L19 14H18L21 21H18.5V26H16.9V21H15.1V26H13.5V21H11L14 14H13L10.5 19Z')],
])

export function restroomStyle(name: string, resolution: number) {
  return icons.get(name)?.[resolution > 0.22 ? 0 : resolution > 0.1 ? 1 : 2]
}
