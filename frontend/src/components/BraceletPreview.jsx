import { useRef, useState } from 'react'
import { BRACELET_POSITION_GAP } from '../lib/braceletLayout'
import './bracelet-preview.css'

const TRACK_START = 48
const TRACK_END = 312
const clamp = (value) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
const trackPoint = (position) => {
  const t = clamp(position)
  return { x: TRACK_START + (TRACK_END - TRACK_START) * t, y: 171 + 37 * (1 - ((2 * t) - 1) ** 2) }
}
const cubicPoint = (p0, p1, p2, p3, t) => {
  const inverse = 1 - t
  return {
    x: inverse ** 3 * p0.x + 3 * inverse ** 2 * t * p1.x + 3 * inverse * t ** 2 * p2.x + t ** 3 * p3.x,
    y: inverse ** 3 * p0.y + 3 * inverse ** 2 * t * p1.y + 3 * inverse * t ** 2 * p2.y + t ** 3 * p3.y,
  }
}
const tipTrackPoint = (side, position) => {
  const t = clamp(position)
  const point = t <= 0.5
    ? cubicPoint({ x: 164, y: 99 }, { x: 148, y: 84 }, { x: 127, y: 75 }, { x: 100, y: 83 }, t * 2)
    : cubicPoint({ x: 100, y: 83 }, { x: 29, y: 103 }, { x: 18, y: 143 }, { x: 48, y: 171 }, (t - 0.5) * 2)
  return { x: side === 'left' ? point.x : 360 - point.x, y: point.y }
}
const tipPositionForPoint = (side, x, y) => {
  let nearestPosition = 0
  let nearestDistance = Infinity
  for (let index = 0; index <= 200; index += 1) {
    const position = index / 200
    const point = tipTrackPoint(side, position)
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestPosition = position
    }
  }
  return nearestPosition
}

export default function BraceletPreview({ stones = [], thread, charm, metal, charms, metals, tipPairs = [], dropTarget = null, onMove, onSelect, svgRef: externalSvgRef }) {
  const internalSvgRef = useRef(null)
  const svgRef = externalSvgRef || internalSvgRef
  const dragRef = useRef(null)
  const dragStartX = useRef(0)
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
  const moveToPointer = (event) => {
    if (!dragRef.current || !svgRef.current || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return
    const rect = svgRef.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = ((event.clientX - rect.left) / rect.width) * 360
    const y = ((event.clientY - rect.top) / rect.height) * 270
    if (Math.abs(event.clientX - dragStartX.current) > 2) suppressClick.current = true
    const drag = dragRef.current
    const position = drag.track === 'tip'
      ? tipPositionForPoint(drag.side, x, y)
      : (x - TRACK_START) / (TRACK_END - TRACK_START)
    onMove(drag.key, clamp(position), drag.track)
  }
  const startDrag = (event, element) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.focus()
    const key = element.pairId || element.key
    dragRef.current = { key, track: element.track, side: element.side }
    dragStartX.current = event.clientX
    suppressClick.current = false
    setDraggingKey(element.key)
    event.currentTarget.ownerSVGElement?.setPointerCapture?.(event.pointerId)
  }
  const endDrag = (event) => {
    if (!dragRef.current) return
    if (Math.abs(event.clientX - dragStartX.current) > 2) moveToPointer(event)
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
        setAnnouncement(`Par de extremos en ${element.side === 'left' ? 'la punta izquierda' : 'la punta derecha'}: posición ${Math.round(nextPosition * 100)}% desde el nudo.`)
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
      <defs>
        <linearGradient id="cord" x1="0" y1="0" x2="1" y2="0"><stop stopColor={thread} /><stop offset=".5" stopColor="#806744" stopOpacity=".45" /><stop offset="1" stopColor={thread} /></linearGradient>
        <radialGradient id="gem"><stop offset="0" stopColor="#fff" stopOpacity=".8" /><stop offset=".48" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#33251e" stopOpacity=".22" /></radialGradient>
      </defs>
      <path d="M48 171 C18 143 29 103 100 83 C127 75 148 84 164 99" fill="none" stroke="url(#cord)" strokeWidth="6" strokeLinecap="round" />
      <path d="M312 171 C342 143 331 103 260 83 C233 75 212 84 196 99" fill="none" stroke="url(#cord)" strokeWidth="6" strokeLinecap="round" />
      <path d="M164 99 C155 95 148 91 139 89m57 10c9-4 16-8 25-10" fill="none" stroke="url(#cord)" strokeWidth="4" strokeLinecap="round" />
      <path d="M48 171 C88 200 117 208 180 208 C243 208 272 200 312 171" fill="none" stroke={thread} strokeWidth="30" strokeLinecap="round" />
      <path d="M48 171 C88 200 117 208 180 208 C243 208 272 200 312 171" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />
      <path d="M165 93 C169 88 191 88 195 93 L195 103 C191 108 169 108 165 103Z" fill={thread} stroke="#6f5940" strokeWidth="1.5" />
      <path d="M169 94v8m5-9v10m5-10v10m5-10v10m5-9v8" stroke="#fff" strokeOpacity=".4" strokeWidth="1" />
      <path data-drop-zone="center" aria-label="Destino del centro" d="M48 171 C88 200 117 208 180 208 C243 208 272 200 312 171" fill="none" stroke={dropTarget === 'center' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'center' ? '.45' : '0.01'} strokeWidth="34" strokeLinecap="round" />
      <path data-drop-zone="left-end" aria-label="Destino de la punta izquierda" d="M48 171 C18 143 29 103 100 83 C120 77 137 80 149 86" fill="none" stroke={dropTarget === 'left-end' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'left-end' ? '.55' : '0.01'} strokeWidth="16" strokeLinecap="round" />
      <path data-drop-zone="right-end" aria-label="Destino de la punta derecha" d="M312 171 C342 143 331 103 260 83 C240 77 223 80 211 86" fill="none" stroke={dropTarget === 'right-end' ? '#b28d4f' : 'transparent'} strokeOpacity={dropTarget === 'right-end' ? '.55' : '0.01'} strokeWidth="16" strokeLinecap="round" />
      {positionedElements.map((element) => {
        const point = element.track === 'tip' ? tipTrackPoint(element.side, element.item.position) : trackPoint(element.item.position)
        const { x, y } = point
        const siblings = positionedElements.filter((candidate) => candidate.track === element.track && candidate.side === element.side && candidate.item.position === element.item.position)
        const overlapOffset = siblings.length > 1 ? (siblings.indexOf(element) - (siblings.length - 1) / 2) * 6.5 : 0
        const nearestTipDistance = element.track === 'tip'
          ? positionedElements.filter((candidate) => candidate.track === 'tip' && candidate.side === element.side && candidate.pairId !== element.pairId)
            .reduce((nearest, candidate) => {
              const otherPoint = tipTrackPoint(candidate.side, candidate.item.position)
              return Math.min(nearest, Math.hypot(otherPoint.x - x, otherPoint.y - y))
            }, Infinity)
          : Infinity
        const baseImageSize = element.kind === 'metal' ? 20 : 30
        const imageSize = element.track === 'tip' && Number.isFinite(nearestTipDistance)
          ? Math.min(baseImageSize, nearestTipDistance * 0.8)
          : baseImageSize
        const targetRadius = element.track === 'tip' ? imageSize / 2 : element.kind === 'metal' ? 17 : 19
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
        const clipRadius = element.track === 'tip' ? imageSize / 2 : 10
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
