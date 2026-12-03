import { useRef, useState } from 'react'
import { BRACELET_POSITION_GAP } from '../lib/braceletLayout'
import './bracelet-preview.css'

const TRACK_START = 61
const TRACK_END = 299
const clamp = (value) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
const cubicPoint = (p0, p1, p2, p3, t) => {
  const inverse = 1 - t
  return {
    x: inverse ** 3 * p0.x + 3 * inverse ** 2 * t * p1.x + 3 * inverse * t ** 2 * p2.x + t ** 3 * p3.x,
    y: inverse ** 3 * p0.y + 3 * inverse ** 2 * t * p1.y + 3 * inverse * t ** 2 * p2.y + t ** 3 * p3.y,
  }
}
const createTrack = (pointAtParameter) => {
  const samples = []
  let totalLength = 0
  for (let index = 0; index <= 240; index += 1) {
    const point = pointAtParameter(index / 240)
    if (index > 0) {
      const previous = samples[index - 1]
      totalLength += Math.hypot(point.x - previous.x, point.y - previous.y)
    }
    samples.push({ ...point, distance: totalLength })
  }
  const pointAtPosition = (position) => {
    const targetDistance = clamp(position) * totalLength
    let low = 1
    let high = samples.length - 1
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (samples[middle].distance < targetDistance) low = middle + 1
      else high = middle
    }
    const before = samples[low - 1]
    const after = samples[low]
    const segmentLength = after.distance - before.distance
    const ratio = segmentLength ? (targetDistance - before.distance) / segmentLength : 0
    return { x: before.x + (after.x - before.x) * ratio, y: before.y + (after.y - before.y) * ratio }
  }
  const positionForPoint = (x, y) => {
    let nearestPosition = 0
    let nearestDistance = Infinity
    for (let index = 1; index < samples.length; index += 1) {
      const before = samples[index - 1]
      const after = samples[index]
      const dx = after.x - before.x
      const dy = after.y - before.y
      const segmentLengthSquared = dx * dx + dy * dy
      const projection = segmentLengthSquared ? clamp(((x - before.x) * dx + (y - before.y) * dy) / segmentLengthSquared) : 0
      const pointX = before.x + dx * projection
      const pointY = before.y + dy * projection
      const distance = (pointX - x) ** 2 + (pointY - y) ** 2
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestPosition = (before.distance + Math.sqrt(segmentLengthSquared) * projection) / totalLength
      }
    }
    return nearestPosition
  }
  return { pointAtPosition, positionForPoint }
}
const centerTrack = createTrack((position) => position <= 0.5
  ? cubicPoint({ x: TRACK_START, y: 151 }, { x: 91, y: 187 }, { x: 124, y: 207 }, { x: 180, y: 207 }, position * 2)
  : cubicPoint({ x: 180, y: 207 }, { x: 236, y: 207 }, { x: 269, y: 187 }, { x: TRACK_END, y: 151 }, (position - 0.5) * 2))
const tipTrackSegments = [
  [
    { x: 146.216, y: 39.808 },
    { x: 120.36, y: 35.84 },
    { x: 92.2, y: 38.4 },
    { x: 73, y: 48 },
  ],
  [
    { x: 73, y: 48 },
    { x: 52, y: 60 },
    { x: 36, y: 81 },
    { x: 27, y: 105 },
  ],
]
const svgPathFromSegments = (segments) => `M${segments[0][0].x} ${segments[0][0].y} ${segments.map(([, ...points]) => `C${points.map(({ x, y }) => `${x} ${y}`).join(' ')}`).join(' ')}`
const TIP_LEFT_TRACK_PATH = svgPathFromSegments(tipTrackSegments)
const TIP_RIGHT_TRACK_PATH = svgPathFromSegments(tipTrackSegments.map((segment) => segment.map(({ x, y }) => ({ x: 360 - x, y }))))
const tipTrack = createTrack((position) => {
  const segmentIndex = position <= 0.5 ? 0 : 1
  const segmentPosition = position <= 0.5 ? position * 2 : (position - 0.5) * 2
  return cubicPoint(...tipTrackSegments[segmentIndex], segmentPosition)
})
const trackPoint = centerTrack.pointAtPosition
const tipTrackPoint = (side, position) => {
  const point = tipTrack.pointAtPosition(position)
  return { x: side === 'left' ? point.x : 360 - point.x, y: point.y }
}
const tipPositionForPoint = (side, x, y) => tipTrack.positionForPoint(side === 'left' ? x : 360 - x, y)

export default function BraceletPreview({ stones = [], thread, charm, metal, charms, metals, tipPairs = [], dropTarget = null, onMove, onSelect, svgRef: externalSvgRef }) {
  const internalSvgRef = useRef(null)
  const svgRef = externalSvgRef || internalSvgRef
  const dragRef = useRef(null)
  const dragStartX = useRef(0)
  const dragStartY = useRef(0)
  const suppressClick = useRef(false)
  const [draggingKey, setDraggingKey] = useState(null)
  const [selectedKey, setSelectedKey] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const charmItems = Array.isArray(charms) ? charms : charm ? [charm] : []
  const metalItems = Array.isArray(metals) ? metals : metal ? [metal] : []
  const positionedElements = [
    ...stones.map((stone) => ({ key: stone.instanceId, kind: 'stone', item: stone, track: 'center' })),
    ...charmItems.map((item, index) => ({ key: item.instanceId || `charm-${index}`, kind: 'charm', item, instanceNumber: index + 1, track: 'center' })),
    ...metalItems.map((item, index) => ({ key: item.instanceId || `metal-${index}`, kind: 'metal', item, instanceNumber: index + 1, track: 'center' })),
    ...tipPairs.flatMap((pair) => ['left', 'right'].map((side) => ({
      key: `${pair.pairId}-${side}`, pairId: pair.pairId, kind: pair.kind, item: pair, side, track: 'tip',
    }))),
  ].sort((a, b) => a.item.position - b.item.position || a.key.localeCompare(b.key))
  const closestElementDistance = positionedElements.reduce((closest, element) => {
    const point = element.track === 'tip' ? tipTrackPoint(element.side, element.item.position) : trackPoint(element.item.position)
    const nearest = positionedElements.filter((candidate) => candidate.track === element.track && candidate.side === element.side && candidate.key !== element.key && candidate.item.position !== element.item.position)
      .reduce((distance, candidate) => {
        const otherPoint = candidate.track === 'tip' ? tipTrackPoint(candidate.side, candidate.item.position) : trackPoint(candidate.item.position)
        return Math.min(distance, Math.hypot(otherPoint.x - point.x, otherPoint.y - point.y))
      }, Infinity)
    return Math.min(closest, nearest)
  }, Infinity)
  const sharedImageSize = Math.min(30, closestElementDistance * 0.8)
  const moveToPointer = (event) => {
    if (!dragRef.current || !svgRef.current || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return
    const rect = svgRef.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = ((event.clientX - rect.left) / rect.width) * 360
    const y = ((event.clientY - rect.top) / rect.height) * 270
    if (Math.hypot(event.clientX - dragStartX.current, event.clientY - dragStartY.current) > 2) suppressClick.current = true
    const drag = dragRef.current
    const position = drag.track === 'tip'
      ? tipPositionForPoint(drag.side, x, y)
      : centerTrack.positionForPoint(x, y)
    onMove(drag.key, clamp(position), drag.track)
  }
  const startDrag = (event, element) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.focus()
    const key = element.pairId || element.key
    dragRef.current = { key, track: element.track, side: element.side }
    dragStartX.current = event.clientX
    dragStartY.current = event.clientY
    suppressClick.current = false
    setDraggingKey(element.key)
    event.currentTarget.ownerSVGElement?.setPointerCapture?.(event.pointerId)
  }
  const endDrag = (event) => {
    if (!dragRef.current) return
    if (Math.hypot(event.clientX - dragStartX.current, event.clientY - dragStartY.current) > 2) moveToPointer(event)
    const drag = dragRef.current
    const wasTap = !suppressClick.current
    dragRef.current = null
    setDraggingKey(null)
    suppressClick.current = false
    if (wasTap) {
      const element = positionedElements.find((candidate) => candidate.key === `${drag.key}-${drag.side}` || candidate.key === drag.key)
      if (element) {
        const selectedKey = element.pairId || element.key
        setSelectedKey(selectedKey)
        onSelect(selectedKey, element.track === 'tip' ? 'tip' : element.kind, false)
      }
    }
  }
  const cancelDrag = () => {
    dragRef.current = null
    setDraggingKey(null)
    suppressClick.current = false
  }
  const onKeyDown = (event, element) => {
    const key = element.pairId || element.key
    const kind = element.track === 'tip' ? 'tip' : element.kind
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const step = BRACELET_POSITION_GAP + 0.02
      const nextPosition = clamp(element.item.position + (event.key === 'ArrowRight' ? step : -step))
      onMove(key, nextPosition, element.track)
      if (element.track === 'tip') {
        setAnnouncement(`Par de extremos en ${element.side === 'left' ? 'la punta izquierda' : 'la punta derecha'}: posición ${Math.round(nextPosition * 100)}% entre el nudo central y la punta.`)
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onSelect(key, kind, true)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedKey(key)
      onSelect(key, kind, false)
    }
  }
  const endPairCount = tipPairs.length
  return <div className="bracelet-preview" aria-label="Vista previa de tu manilla">
    <svg ref={svgRef} viewBox="0 0 360 270" role="group" aria-label={`Manilla con ${stones.length} ${stones.length === 1 ? 'piedra' : 'piedras'}${charmItems.length ? `, ${charmItems.length} ${charmItems.length === 1 ? 'dije' : 'dijes'}` : ''}${metalItems.length ? `, ${metalItems.length} ${metalItems.length === 1 ? 'bola metálica' : 'bolas metálicas'}` : ''}${endPairCount ? `, ${endPairCount} ${endPairCount === 1 ? 'par' : 'pares'} en las puntas` : ''}`} onPointerMove={moveToPointer} onPointerUp={endDrag} onPointerCancel={cancelDrag}>
      <path d="M165 48 C132 50 94 60 73 84 C57 102 53 126 61 151" fill="none" stroke={thread} strokeWidth="5" strokeLinecap="round" />
      <path d="M195 48 C228 50 266 60 287 84 C303 102 307 126 299 151" fill="none" stroke={thread} strokeWidth="5" strokeLinecap="round" />
      <path d="M165 44 C135 35 97 36 73 48 C52 60 36 81 27 105" fill="none" stroke={thread} strokeWidth="4" strokeLinecap="round" />
      <path d="M195 44 C225 35 263 36 287 48 C308 60 324 81 333 105" fill="none" stroke={thread} strokeWidth="4" strokeLinecap="round" />
      <path d="M61 151 C91 187 124 207 180 207 C236 207 269 187 299 151" fill="none" stroke={thread} strokeWidth="8" strokeLinecap="round" />
      <path d="M165 43 C169 38 191 38 195 43 L195 53 C191 58 169 58 165 53Z" fill={thread} stroke={thread} strokeWidth="1.5" />
      <path data-drop-zone="center" aria-label="Destino del centro" d="M61 151 C91 187 124 207 180 207 C236 207 269 187 299 151" fill="none" stroke={dropTarget === 'center' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'center' ? '.45' : '0.01'} strokeWidth="34" strokeLinecap="round" />
      <path data-drop-zone="left-end" aria-label="Destino de la punta izquierda" d={TIP_LEFT_TRACK_PATH} fill="none" stroke={dropTarget === 'left-end' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'left-end' ? '.55' : '0.01'} strokeWidth="16" strokeLinecap="round" />
      <path data-drop-zone="right-end" aria-label="Destino de la punta derecha" d={TIP_RIGHT_TRACK_PATH} fill="none" stroke={dropTarget === 'right-end' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'right-end' ? '.55' : '0.01'} strokeWidth="16" strokeLinecap="round" />
      {positionedElements.map((element) => {
        const point = element.track === 'tip' ? tipTrackPoint(element.side, element.item.position) : trackPoint(element.item.position)
        const { x, y } = point
        const siblings = positionedElements.filter((candidate) => candidate.track === element.track && candidate.side === element.side && candidate.item.position === element.item.position)
        const overlapOffset = siblings.length > 1 ? (siblings.indexOf(element) - (siblings.length - 1) / 2) * 6.5 : 0
        const imageSize = sharedImageSize
        const targetRadius = imageSize / 2
        const selected = selectedKey === (element.pairId || element.key)
        const itemName = element.item.name || (element.kind === 'stone' ? 'piedra' : element.kind === 'charm' ? 'dije' : 'bola metálica')
        const label = element.track === 'tip'
          ? `${itemName}, par de extremos, punta ${element.side === 'left' ? 'izquierda' : 'derecha'}, mover o editar`
          : element.kind === 'stone' ? `Piedra ${stones.findIndex((stone) => stone.instanceId === element.item.instanceId) + 1}: ${itemName}, mover o editar` : element.kind === 'charm' ? `Dije ${element.instanceNumber}: ${itemName}, mover o quitar` : `Bola metálica ${element.instanceNumber}: ${itemName}, mover o quitar`
        const draggableProps = {
          tabIndex: 0,
          role: 'button',
          'aria-label': label,
          className: `preview-element preview-${element.kind}${element.track === 'tip' ? ' preview-tip-pair' : ''}${draggingKey === element.key ? ' is-dragging' : ''}${selected ? ' is-selected' : ''}`,
          onPointerDown: (event) => startDrag(event, element),
          onKeyDown: (event) => onKeyDown(event, element),
        }
        if (element.kind !== 'metal') return <g key={element.key} {...draggableProps}>
          {element.item.image && <image href={element.item.image} x={x - imageSize / 2} y={y + overlapOffset - imageSize / 2} width={imageSize} height={imageSize} preserveAspectRatio="xMidYMid meet" />}
          <circle cx={x} cy={y + overlapOffset} r={targetRadius} fill="transparent" />
        </g>
        const clipId = `clip-${element.key}`
        const clipRadius = imageSize / 2
        return <g key={element.key} {...draggableProps}>
          <defs><clipPath id={clipId}><circle cx={x} cy={y + overlapOffset} r={clipRadius} /></clipPath></defs>
          {element.item.image && <image href={element.item.image} x={x - imageSize / 2} y={y + overlapOffset - imageSize / 2} width={imageSize} height={imageSize} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} />}
          <circle cx={x} cy={y + overlapOffset} r={targetRadius} fill="transparent" />
        </g>
      })}
    </svg>
    <span className="preview-visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
    {!stones.length && !charmItems.length && !metalItems.length && !tipPairs.length && <p className="preview-note">Tus piedras aparecerán aquí</p>}
  </div>
}
