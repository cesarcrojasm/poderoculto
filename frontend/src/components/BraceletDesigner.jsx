import { useEffect, useRef, useState } from 'react'
import { CHARMS as DEFAULT_CHARMS, CONFIG as DEFAULT_CONFIG, METALS as DEFAULT_METALS, STONES as DEFAULT_STONES, THREADS as DEFAULT_THREADS, WEAVES as DEFAULT_WEAVES } from '../data/catalog'
import { repositionBraceletElement } from '../lib/braceletLayout'
import { braceletInventory, braceletPrice, formatPrice, whatsappUrl } from '../lib/commerce'
import { loadDesignerOptions } from '../lib/supabase'
import { createDesignPng, downloadDesignPng } from '../lib/shareDesign'
import BraceletPreview from './BraceletPreview'
import './bracelet-designer.css'

const MAX_CENTER_PIECES = 14

export default function BraceletDesigner({ onAdd }) {
  const nextId = useRef(1)
  const svgRef = useRef(null)
  const [options, setOptions] = useState({ config: DEFAULT_CONFIG, stones: DEFAULT_STONES, threads: DEFAULT_THREADS, weaves: DEFAULT_WEAVES, charms: DEFAULT_CHARMS, metals: DEFAULT_METALS })
  const { config, stones: stoneOptions, threads, weaves, charms, metals } = options
  const [weave, setWeave] = useState(DEFAULT_WEAVES[0])
  const [thread, setThread] = useState(DEFAULT_THREADS[0])
  useEffect(() => { loadDesignerOptions().then((result) => { if (result) { setOptions(result); setWeave(result.weaves[0] || DEFAULT_WEAVES[0]); setThread(result.threads[0] || DEFAULT_THREADS[0]) } }).catch(() => {}) }, [])
  const [stones, setStones] = useState([])
  const [charmSelections, setCharmSelections] = useState([])
  const [metalSelections, setMetalSelections] = useState([])
  const [tipPairs, setTipPairs] = useState([])
  const [draggedCatalogItem, setDraggedCatalogItem] = useState(null)
  const [catalogDropTarget, setCatalogDropTarget] = useState(null)
  const catalogDragRef = useRef(null)
  const catalogDragCleanupRef = useRef(null)
  const [selectedElement, setSelectedElement] = useState(null)
  useEffect(() => () => catalogDragCleanupRef.current?.(), [])
  const [shareStatus, setShareStatus] = useState('')
  useEffect(() => {
    if (!selectedElement) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setSelectedElement(null) }
    const closeOnOutsideClick = (event) => {
      if (!event.target.closest('.element-editor, .preview-element')) setSelectedElement(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [selectedElement])
  const fullConfiguration = {
    weave, thread: thread.name, threadColor: thread.color,
    tipPairs: tipPairs.map((pair) => {
      const item = pair.kind === 'stone' ? stoneOptions.find((option) => option.id === pair.catalogId) : pair.kind === 'charm' ? charms.find((option) => option.id === pair.catalogId) : metals.find((option) => option.id === pair.catalogId)
      return { ...pair, name: item?.name || pair.catalogId, image: item?.image || '' }
    }),
    stones: [...stones].sort((a, b) => a.position - b.position).map((selection) => {
      const item = stoneOptions.find((stone) => stone.id === selection.stoneId) || stoneOptions[0]
      return { ...selection, name: item?.name || 'Piedra', image: item?.image || '' }
    }),
    charms: [...charmSelections].sort((a, b) => a.position - b.position).map((selection) => {
      const item = charms.find((charm) => charm.id === selection.id)
      return { ...selection, name: item?.name || 'Dije', image: item?.image || '' }
    }),
    metals: [...metalSelections].sort((a, b) => a.position - b.position).map((selection) => {
      const item = metals.find((metal) => metal.id === selection.id)
      return { ...selection, name: item?.name || 'Bola metálica', image: item?.image || '' }
    }),
  }
  const centerPieceCount = stones.length + charmSelections.length + metalSelections.length
  const atCapacity = centerPieceCount >= MAX_CENTER_PIECES
  const invalidStoneMinimum = config.minStones > MAX_CENTER_PIECES
  const atTipCapacity = tipPairs.length >= 14
  const total = braceletPrice(fullConfiguration, config, stoneOptions, metals, charms)
  const inventoryRows = braceletInventory(fullConfiguration, stoneOptions, metals, charms)
  const hasPieces = centerPieceCount > 0 || tipPairs.length > 0
  const addTipPair = (kind, catalogId) => {
    if (atTipCapacity) return
    const pairId = `tip-${nextId.current++}`
    setTipPairs((current) => {
      if (current.length >= 14) return current
      const positioned = repositionBraceletElement([...current.map((pair) => ({ key: pair.pairId, position: pair.position })), { key: pairId, position: 0.9 }], pairId, 0.9)
      const positions = new Map(positioned.map((pair) => [pair.key, pair.position]))
      return [...current, { pairId, kind, catalogId, position: positions.get(pairId) ?? 0.5 }].map((pair) => ({ ...pair, position: positions.get(pair.pairId) ?? pair.position }))
    })
  }
  const handleCatalogDrop = (item, zone) => {
    if (zone === 'center') {
      if (item.kind === 'stone') addStone(item.catalogId)
      else addAccessory(item.kind, item.catalogId)
      return
    }
    if (zone === 'left-end' || zone === 'right-end') addTipPair(item.kind, item.catalogId)
  }
  const isCatalogDropAllowed = (item, zone) => {
    if (zone === 'center') return !atCapacity && (item.kind !== 'stone' || stones.length < config.maxStones)
    return (zone === 'left-end' || zone === 'right-end') && !atTipCapacity
  }
  const getCatalogDropZone = (event) => {
    const eventTarget = event.target?.closest?.('[data-drop-zone]')
    const hit = eventTarget || document.elementFromPoint?.(event.clientX, event.clientY)
    const zoneElement = hit?.closest?.('[data-drop-zone]')
    if (!zoneElement || !svgRef.current?.contains(zoneElement)) return null
    return zoneElement.getAttribute('data-drop-zone')
  }
  const startCatalogDrag = (event, kind, catalogId) => {
    if (event.button !== undefined && event.button !== 0) return
    event.preventDefault()
    catalogDragCleanupRef.current?.()
    const drag = {
      item: { kind, catalogId },
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      started: false,
    }
    catalogDragRef.current = drag
    const matchesPointer = (pointerEvent) => pointerEvent.pointerId === drag.pointerId
    const updateTarget = (pointerEvent) => {
      const zone = getCatalogDropZone(pointerEvent)
      setCatalogDropTarget(isCatalogDropAllowed(drag.item, zone) ? zone : null)
    }
    const onPointerMove = (pointerEvent) => {
      if (!matchesPointer(pointerEvent)) return
      if (!drag.started && Math.hypot(pointerEvent.clientX - drag.startX, pointerEvent.clientY - drag.startY) >= 5) {
        drag.started = true
        setDraggedCatalogItem(drag.item)
      }
      if (drag.started) updateTarget(pointerEvent)
    }
    const cleanup = () => {
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('pointercancel', onPointerCancel)
      catalogDragRef.current = null
      catalogDragCleanupRef.current = null
      setDraggedCatalogItem(null)
      setCatalogDropTarget(null)
    }
    const onPointerCancel = (pointerEvent) => {
      if (matchesPointer(pointerEvent)) cleanup()
    }
    const onPointerUp = (pointerEvent) => {
      if (!matchesPointer(pointerEvent)) return
      if (!drag.started && Math.hypot(pointerEvent.clientX - drag.startX, pointerEvent.clientY - drag.startY) >= 5) drag.started = true
      if (drag.started) {
        const zone = getCatalogDropZone(pointerEvent)
        if (isCatalogDropAllowed(drag.item, zone)) handleCatalogDrop(drag.item, zone)
      }
      cleanup()
    }
    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('pointercancel', onPointerCancel)
    catalogDragCleanupRef.current = cleanup
  }
  const addStone = (stoneId) => {
    if (stones.length >= config.maxStones || atCapacity) return
    setStones((current) => [...current, { instanceId: `stone-${nextId.current++}`, stoneId, position: 0.5 }])
  }
  const addAccessory = (kind, id) => {
    if (atCapacity) return
    const selection = { instanceId: `${kind}-${nextId.current++}`, id, position: 0.5 }
    if (kind === 'charm') setCharmSelections((current) => [...current, selection])
    else setMetalSelections((current) => [...current, selection])
  }
  const changeStone = (instanceId, stoneId) => setStones((current) => current.map((stone) => stone.instanceId === instanceId ? { ...stone, stoneId } : stone))
  const removeStone = (instanceId) => {
    setStones((current) => current.filter((stone) => stone.instanceId !== instanceId))
    setSelectedElement(null)
  }
  const allElements = [
    ...stones.map((stone) => ({ key: stone.instanceId, position: stone.position })),
    ...charmSelections.map((charm) => ({ key: charm.instanceId, position: charm.position })),
    ...metalSelections.map((metal) => ({ key: metal.instanceId, position: metal.position })),
  ]
  const moveElement = (key, position, track = 'center') => {
    if (track === 'tip') {
      setTipPairs((current) => {
        const repositioned = repositionBraceletElement(current.map((pair) => ({ key: pair.pairId, position: pair.position })), key, position)
        return current.map((pair) => ({ ...pair, position: repositioned.find((element) => element.key === pair.pairId)?.position ?? pair.position }))
      })
      return
    }
    const repositioned = repositionBraceletElement(allElements, key, position)
    const positionFor = (instanceId, currentPosition) => repositioned.find((element) => element.key === instanceId)?.position ?? currentPosition
    setStones((current) => current.map((stone) => ({ ...stone, position: positionFor(stone.instanceId, stone.position) })))
    setCharmSelections((current) => current.map((charm) => ({ ...charm, position: positionFor(charm.instanceId, charm.position) })))
    setMetalSelections((current) => current.map((metal) => ({ ...metal, position: positionFor(metal.instanceId, metal.position) })))
  }
  const changeTipPair = (pairId, selection) => {
    const [kind, catalogId] = selection.split(':')
    if (!['stone', 'charm', 'metal'].includes(kind) || !catalogId) return
    setTipPairs((current) => current.map((pair) => pair.pairId === pairId ? { ...pair, kind, catalogId } : pair))
    setSelectedElement(null)
  }
  const selectElement = (key, kind, remove = false) => {
    if (remove) {
      if (kind === 'tip') { setTipPairs((current) => current.filter((pair) => pair.pairId !== key)); setSelectedElement(null) }
      else if (kind === 'stone') removeStone(key)
      else if (kind === 'charm') { setCharmSelections((current) => current.filter((charm) => charm.instanceId !== key)); setSelectedElement(null) }
      else if (kind === 'metal') { setMetalSelections((current) => current.filter((metal) => metal.instanceId !== key)); setSelectedElement(null) }
      return
    }
    setSelectedElement({ key, kind })
  }
  const removeSelectedElement = () => {
    if (!selectedElement) return
    selectElement(selectedElement.key, selectedElement.kind, true)
  }
  const removeInventoryRow = (row) => {
    if (row.location === 'tips') {
      const pairIds = new Set(tipPairs.filter((item) => item.kind === row.kind && item.catalogId === row.catalogId).map((item) => item.pairId))
      if (!pairIds.size) return
      setTipPairs((current) => current.filter((item) => !pairIds.has(item.pairId)))
      setSelectedElement((current) => current?.kind === 'tip' && pairIds.has(current.key) ? null : current)
      return
    }

    const selectionGroup = row.kind === 'stone'
      ? { selections: stones, setSelections: setStones, catalogKey: 'stoneId' }
      : row.kind === 'charm'
        ? { selections: charmSelections, setSelections: setCharmSelections, catalogKey: 'id' }
        : { selections: metalSelections, setSelections: setMetalSelections, catalogKey: 'id' }
    const instanceIds = new Set(selectionGroup.selections.filter((item) => item[selectionGroup.catalogKey] === row.catalogId).map((item) => item.instanceId))
    if (!instanceIds.size) return
    selectionGroup.setSelections((current) => current.filter((item) => !instanceIds.has(item.instanceId)))
    setSelectedElement((current) => current?.kind === row.kind && instanceIds.has(current.key) ? null : current)
  }
  const shareDesign = async () => {
    setShareStatus('')
    try {
      const image = await createDesignPng(svgRef.current, {
        basePrice: config.basePrice,
        weave,
        thread: thread.name,
        inventoryRows,
        total,
      })
      const caption = 'Hola, quiero esta manilla personalizada. Adjunto la imagen con el diseño y el detalle del precio.'
      if (navigator.canShare?.({ files: [image] }) && navigator.share) {
        await navigator.share({ files: [image], text: caption, title: 'Mi manilla personalizada' })
        setShareStatus('Diseño compartido. Elige WhatsApp y el chat de Poder Oculto.')
        return
      }
      downloadDesignPng(image)
      window.open(whatsappUrl(import.meta.env.VITE_WHATSAPP_NUMBER || '573214411674', caption), '_blank', 'noopener,noreferrer')
      setShareStatus('Descargamos la imagen y abrimos WhatsApp. Adjunta la imagen para enviar el diseño y el detalle del precio.')
    } catch (error) {
      if (error.name !== 'AbortError') setShareStatus('No fue posible compartir el diseño. Intenta de nuevo.')
    }
  }
  const renderCatalogChoice = (item, kind, centerDisabled) => {
    const kindName = kind === 'stone' ? 'piedra' : kind === 'charm' ? 'dije' : 'bola metálica'
    return <div className="catalog-choice" key={item.id} role="group" aria-label={`${kindName} ${item.name}`}>
      <span className="catalog-drag-handle" aria-hidden="true" title={`Arrastra ${item.name} para elegir destino`} onPointerDown={(event) => startCatalogDrag(event, kind, item.id)}>⠿</span>
      <button type="button" className="catalog-center-choice" aria-label={kind === 'charm' ? `Agregar dije ${item.name} por ${formatPrice(item.price)}` : kind === 'metal' ? `Agregar bola metálica ${item.name} por ${formatPrice(item.price)}` : undefined} disabled={centerDisabled} onClick={() => kind === 'stone' ? addStone(item.id) : addAccessory(kind, item.id)}><img src={item.image} alt="" />{item.name}<small>+{formatPrice(item.price)}</small></button>
      <button type="button" className="catalog-end-choice" aria-label={`Agregar a los extremos, por ${formatPrice(item.price * 2)}`} disabled={atTipCapacity} onClick={() => addTipPair(kind, item.id)}>Agregar a los extremos<small>Par · +{formatPrice(item.price * 2)}</small></button>
    </div>
  }
  return <section className="section designer-section" id="crear">
    <div className="section-heading"><span className="eyebrow">HECHA A TU MANERA</span><h2>Diseña tu manilla</h2><p>Elige tus tonos, suma piedras y acomódalas a tu gusto. El precio se actualiza contigo.</p></div>
    <div className="designer-card">
      <div className="designer-visual">
        <BraceletPreview svgRef={svgRef} stones={fullConfiguration.stones} thread={thread.color} charms={fullConfiguration.charms} metals={fullConfiguration.metals} tipPairs={fullConfiguration.tipPairs} dropTarget={draggedCatalogItem ? catalogDropTarget : null} onMove={moveElement} onSelect={selectElement} />
        <div className="price-pill" aria-live="polite" aria-atomic="true"><span>Tu diseño</span><strong>{formatPrice(total)}</strong></div>
        {hasPieces && <section className="design-inventory" aria-label="Inventario del diseño">
          <h3>Detalle del precio</h3>
          <div className="design-inventory__base"><span>Base</span><strong>{formatPrice(config.basePrice)}</strong></div>
          <div className="design-inventory__options">
            <p><span>Tejido</span><strong>{weave}</strong><small>Sin costo</small></p>
            <p><span>Hilo</span><strong>{thread.name}</strong><small>Sin costo</small></p>
          </div>
          <ul className="design-inventory__items" aria-label="Piezas agrupadas por ubicación">
            {inventoryRows.map((row) => {
              const kindName = row.kind === 'stone' ? 'Piedra' : row.kind === 'charm' ? 'Dije' : row.kind === 'metal' ? 'Bola metálica' : 'Artículo'
              const locationName = row.location === 'center' ? 'centro' : 'puntas'
              const pluralItemName = row.kind === 'stone' ? 'piedras' : row.kind === 'charm' ? 'dijes' : 'bolas metálicas'
              const pluralArticle = row.kind === 'charm' ? 'todos los' : 'todas las'
              const removeLabel = row.location === 'tips'
                ? `Quitar todos los pares de ${pluralItemName} ${row.name} de las puntas`
                : `Quitar ${pluralArticle} ${pluralItemName} ${row.name} del centro`
              const pairCount = row.quantity / 2
              const pairLabel = pairCount === 1 ? 'par' : 'pares'
              const quantityLabel = row.location === 'tips' ? `${row.quantity} unidades (${pairCount} ${pairLabel})` : `${row.quantity} unidades`
              const unitPriceLabel = row.unitPrice === null ? 'precio por pieza desconocido' : `por pieza ${formatPrice(row.unitPrice)}`
              const subtotalLabel = row.subtotal === null ? 'subtotal desconocido' : `subtotal ${formatPrice(row.subtotal)}`
              return <li className="design-inventory__item" key={`${row.kind}-${row.catalogId}-${row.location}`} aria-label={`${kindName} ${row.name}, ${locationName}, ${quantityLabel}, ${unitPriceLabel}, ${subtotalLabel}`}>
                <div className="design-inventory__item-header">
                  <strong>{kindName} · {row.name} <span>{locationName}</span></strong>
                  <button type="button" className="design-inventory__remove" aria-label={removeLabel} title={removeLabel} onClick={() => removeInventoryRow(row)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14M10 11v5m4-5v5" /></svg>
                  </button>
                </div>
                <dl>
                  <div><dt>Cantidad</dt><dd>{quantityLabel}</dd></div>
                  <div><dt>Por pieza</dt><dd>{row.unitPrice === null ? '—' : formatPrice(row.unitPrice)}</dd></div>
                  <div><dt>Subtotal</dt><dd>{row.subtotal === null ? '—' : formatPrice(row.subtotal)}</dd></div>
                </dl>
                {row.unitPrice === null && <small className="design-inventory__unknown">Sin precio de catálogo</small>}
              </li>
            })}
          </ul>
          <div className="design-inventory__total"><span>Total</span><strong>{formatPrice(total)}</strong></div>
        </section>}
        {selectedElement && <div className="element-editor" role="group" aria-label={selectedElement.kind === 'tip' ? 'Editar par de extremos seleccionado' : selectedElement.kind === 'stone' ? 'Editar piedra seleccionada' : selectedElement.kind === 'charm' ? 'Editar dije seleccionado' : 'Editar bola metálica seleccionada'}>
          <strong className="element-editor-title">{selectedElement.kind === 'tip' ? 'Editar par de extremos seleccionado' : selectedElement.kind === 'stone' ? 'Editar piedra seleccionada' : selectedElement.kind === 'charm' ? 'Editar dije seleccionado' : 'Editar bola metálica seleccionada'}</strong>
          {selectedElement.kind === 'stone' && <label>Tipo de piedra<select aria-label="Tipo de piedra seleccionada" value={stones.find((stone) => stone.instanceId === selectedElement.key)?.stoneId || ''} onChange={(event) => { changeStone(selectedElement.key, event.target.value); setSelectedElement(null) }}>{stoneOptions.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatPrice(item.price)}</option>)}</select></label>}
          {selectedElement.kind === 'tip' && <label>Artículo del par<select aria-label="Artículo del par seleccionado" value={`${tipPairs.find((pair) => pair.pairId === selectedElement.key)?.kind}:${tipPairs.find((pair) => pair.pairId === selectedElement.key)?.catalogId}`} onChange={(event) => changeTipPair(selectedElement.key, event.target.value)}>
            <optgroup label="Piedras">{stoneOptions.map((item) => <option key={`stone-${item.id}`} value={`stone:${item.id}`}>{item.name} · {formatPrice(item.price)} cada una</option>)}</optgroup>
            <optgroup label="Dijes">{charms.map((item) => <option key={`charm-${item.id}`} value={`charm:${item.id}`}>{item.name} · {formatPrice(item.price)} cada uno</option>)}</optgroup>
            <optgroup label="Bolas metálicas">{metals.map((item) => <option key={`metal-${item.id}`} value={`metal:${item.id}`}>{item.name} · {formatPrice(item.price)} cada una</option>)}</optgroup>
          </select></label>}
          <button type="button" className="button button-danger button-small" onClick={removeSelectedElement}>{selectedElement.kind === 'tip' ? 'Quitar par de extremos' : `Quitar ${selectedElement.kind === 'stone' ? 'piedra' : selectedElement.kind === 'charm' ? 'dije' : 'bola metálica'}`}</button>
          <button type="button" className="icon-button" aria-label="Cerrar controles de pieza" onClick={() => setSelectedElement(null)}>×</button>
        </div>}
      </div>
      <div className="designer-controls">
        <fieldset><legend>1. Elige el tejido</legend><div className="choice-buttons">{weaves.map((item) => <button type="button" key={item} className={`choice-button${weave === item ? ' selected' : ''}`} onClick={() => setWeave(item)}>{item}</button>)}</div></fieldset>
        <fieldset><legend>2. Color del hilo</legend><div className="swatches">{threads.map((item) => <button type="button" key={item.name} className={`swatch${thread.name === item.name ? ' selected' : ''}`} style={{ '--swatch': item.color }} aria-label={item.name} title={item.name} onClick={() => setThread(item)} />)}</div><span className="selection-note">{thread.name}</span></fieldset>
        <fieldset><legend>3. Agrega piedras <small>({stones.length}/{config.maxStones}; mínimo {config.minStones}; centro {centerPieceCount}/{MAX_CENTER_PIECES})</small></legend><div className="stone-picker">{stoneOptions.map((item) => renderCatalogChoice(item, 'stone', stones.length >= config.maxStones || atCapacity))}</div>
          {(stones.length > 0 || charmSelections.length > 0 || metalSelections.length > 0 || tipPairs.length > 0) && <p className="fine-print">Toca una pieza del dibujo para abrir sus controles; los pares de las puntas se editan juntos.</p>}
        </fieldset>
        <div className="option-grid accessory-picker-grid">
          <fieldset><legend>4. Agrega dijes</legend><div className="stone-picker accessory-picker">{charms.map((item) => renderCatalogChoice(item, 'charm', atCapacity))}</div></fieldset>
          <fieldset><legend>5. Agrega bolas metálicas</legend><div className="stone-picker accessory-picker">{metals.map((item) => renderCatalogChoice(item, 'metal', atCapacity))}</div></fieldset>
        </div>
        {invalidStoneMinimum && <p className="capacity-notice" role="alert">Configuración no válida: el mínimo de {config.minStones} piedras supera el límite de {MAX_CENTER_PIECES} piezas centrales. Ajusta los límites de la manilla.</p>}
        {atCapacity && <p className="capacity-notice" role="status" aria-live="polite">Máximo de 14 piezas centrales entre piedras, dijes y bolas metálicas. Quita una para agregar otra.</p>}
        {atTipCapacity && <p className="capacity-notice" role="status" aria-live="polite">Máximo de 14 pares en las puntas. Quita un par para agregar otro.</p>}
        <div className="designer-action-buttons">{(invalidStoneMinimum || stones.length >= config.minStones) && <button type="button" className="button button-primary add-custom" disabled={invalidStoneMinimum} onClick={() => onAdd(fullConfiguration, total)}>{invalidStoneMinimum ? 'Revisar configuración de piedras' : 'Agregar mi diseño al carrito'} <span aria-hidden="true">→</span></button>}<button type="button" className="button button-outline share-design" onClick={shareDesign}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/></svg><span>Compartir mi diseño</span></button></div>
        {shareStatus && <p className="form-status" role="status">{shareStatus}</p>}
        <p className="fine-print">Haz tu propia edición limitada: una sola unidad, hecha exactamente como la soñaste. El precio de cada pieza central se suma individualmente y cada par de las puntas cuesta dos unidades. Arrastra los artículos del catálogo a la banda o a cualquiera de las puntas; también puedes usar los botones de destino. Arrastra las piezas del dibujo para acomodarlas o usa las flechas izquierda/derecha para moverlas, Enter o espacio para editarlas y Suprimir o Retroceso para quitarlas.</p>
      </div>
    </div>
  </section>
}
