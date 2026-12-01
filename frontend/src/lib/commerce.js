export function formatPrice(value) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(value) || 0)
}

export function getConfigurationAccessories(configuration, kind) {
  const isCharm = kind === 'charm'
  const items = configuration?.[isCharm ? 'charms' : 'metals']
  if (Array.isArray(items)) return items

  const id = configuration?.[isCharm ? 'charm' : 'metal'] || configuration?.[isCharm ? 'charmId' : 'metalId']
  if (!id) return []
  return [{
    id,
    name: configuration?.[isCharm ? 'charmName' : 'metalName'] || id,
    image: configuration?.[isCharm ? 'charmImage' : 'metalImage'] || '',
    position: configuration?.[isCharm ? 'charmPosition' : 'metalPosition'] ?? 0.5,
  }]
}

export function braceletPrice(configuration, config, stones, metals, charms = []) {
  const stonePrices = (configuration.stones || []).reduce((sum, stone) => {
    const catalogStone = stones.find((item) => item.id === stone.stoneId)
    return sum + (catalogStone?.price || 0)
  }, 0)
  const metalPrice = getConfigurationAccessories(configuration, 'metal').reduce((sum, selection) => {
    const catalogMetal = metals.find((item) => item.id === (selection.id || selection.metalId))
    return sum + (catalogMetal?.price || 0)
  }, 0)
  const charmPrice = getConfigurationAccessories(configuration, 'charm').reduce((sum, selection) => {
    const catalogCharm = charms.find((item) => item.id === (selection.id || selection.charmId))
    return sum + (catalogCharm?.price || 0)
  }, 0)
  const tipPairPrice = (configuration.tipPairs || []).reduce((sum, pair) => {
    const id = pair.catalogId || pair.id || pair.stoneId || pair.charmId || pair.metalId
    const catalog = pair.kind === 'stone' ? stones : pair.kind === 'charm' ? charms : pair.kind === 'metal' ? metals : []
    const item = catalog.find((entry) => entry.id === id)
    return sum + 2 * (item?.price || 0)
  }, 0)
  return config.basePrice + stonePrices + metalPrice + charmPrice + tipPairPrice
}

export function braceletInventory(configuration, stones, metals, charms = []) {
  const rows = new Map()
  const addRow = (kind, catalogId, location, selectedName, quantity) => {
    if (!catalogId) return
    const catalog = kind === 'stone' ? stones : kind === 'charm' ? charms : kind === 'metal' ? metals : []
    const item = catalog.find((entry) => entry.id === catalogId)
    const key = JSON.stringify([kind, catalogId, location])
    const unitPrice = item?.price ?? null
    const row = rows.get(key) || {
      kind,
      catalogId,
      location,
      name: item?.name || selectedName || catalogId,
      quantity: 0,
      unitPrice,
      subtotal: unitPrice === null ? null : 0,
    }
    row.quantity += quantity
    if (row.subtotal !== null) row.subtotal += unitPrice * quantity
    rows.set(key, row)
  }

  ;(configuration.stones || []).forEach((selection) => addRow('stone', selection.stoneId, 'center', selection.name, 1))
  for (const kind of ['charm', 'metal']) {
    getConfigurationAccessories(configuration, kind).forEach((selection) => {
      addRow(kind, selection.id || selection[`${kind}Id`], 'center', selection.name, 1)
    })
  }
  ;(configuration.tipPairs || []).forEach((pair) => {
    const catalogId = pair.catalogId || pair.id || pair.stoneId || pair.charmId || pair.metalId
    addRow(pair.kind, catalogId, 'tips', pair.name, 2)
  })

  return [...rows.values()]
}

export function cartTotal(items) {
  return items.reduce((sum, item) => sum + (item.price * item.quantity), 0)
}

export function makeOrderMessage(items, total) {
  const details = items.map((item, index) => {
    if (item.type === 'custom') {
      const names = (item.configuration.stones || []).map((stone) => stone.name).join(', ')
      const charms = getConfigurationAccessories(item.configuration, 'charm').map((selection) => selection.name || selection.id).filter(Boolean)
      const metals = getConfigurationAccessories(item.configuration, 'metal').map((selection) => selection.name || selection.id).filter(Boolean)
      const charmDetail = charms.length > 1 ? `dijes: ${charms.join(', ')}` : charms.length ? `dije ${charms[0]}` : ''
      const metalDetail = metals.length > 1 ? `bolas metálicas: ${metals.join(', ')}` : metals.length ? `bola ${metals[0]}` : ''
      const tipPairs = (item.configuration.tipPairs || []).map((pair) => pair.name || pair.catalogId || pair.id).filter(Boolean)
      const tipDetail = tipPairs.length ? `pares en las puntas: ${tipPairs.map((name) => `par de ${name}`).join(', ')}` : ''
      const options = [item.configuration.weave, `hilo ${item.configuration.thread}`, names && `piedras: ${names}`, charmDetail, metalDetail, tipDetail].filter(Boolean).join(' · ')
      return `${index + 1}. ${item.name} × ${item.quantity} — ${formatPrice(item.price * item.quantity)}\n   ${options}`
    }
    return `${index + 1}. ${item.name} × ${item.quantity} — ${formatPrice(item.price * item.quantity)}`
  }).join('\n')
  return `Hola, quiero hacer este pedido:\n\n${details}\n\nTotal: ${formatPrice(total)}\n\nPedido enviado desde la tienda Poder Oculto.`
}

export function whatsappUrl(number, message) {
  return `https://wa.me/${String(number).replace(/\D/g, '')}?text=${encodeURIComponent(message)}`
}

export function readCart(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem('poder-oculto-cart')
    const parsed = saved ? JSON.parse(saved) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}
