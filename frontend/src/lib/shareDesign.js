import { formatPrice } from './commerce'

const XLINK_NS = 'http://www.w3.org/1999/xlink'
const PNG_WIDTH = 1080
const PREVIEW_HEIGHT = 810
const PAGE_PADDING = 64
const COLORS = { ink: '#28231d', paper: '#fffdf8', muted: '#756d60', line: '#e5d8c8', item: '#f8f4ec', border: '#eee7da' }

const blobToDataUri = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

// <image> hrefs in the live preview are root-relative (e.g. "/personalizacion/...").
// Browsers treat an SVG rasterized through an <img>/blob URL as a sandboxed "image
// resource": any <image> it references externally (even same-origin, even with an
// absolute URL) is refused, so the piece artwork silently disappears from the
// exported PNG while the rest of the drawing renders fine. Fetching each referenced
// image and inlining it as a data URI before serializing avoids that restriction.
const inlinePieceImages = async (svg) => {
  await Promise.all([...svg.querySelectorAll('image')].map(async (image) => {
    const href = image.getAttribute('href') || image.getAttributeNS(XLINK_NS, 'href')
    if (!href || href.startsWith('data:')) return
    try {
      const response = await fetch(new URL(href, window.location.href).href)
      if (!response.ok) return
      const dataUri = await blobToDataUri(await response.blob())
      image.setAttribute('href', dataUri)
      image.setAttributeNS(XLINK_NS, 'xlink:href', dataUri)
    } catch {
      // Leave the original href; worst case this one piece's artwork is missing.
    }
  }))
}

const inventoryLabels = {
  stone: 'Piedra',
  charm: 'Dije',
  metal: 'Bola metálica',
}

function drawPriceDetails(context, details, top) {
  const left = PAGE_PADDING
  const right = PNG_WIDTH - PAGE_PADDING
  const contentWidth = right - left
  let y = top

  context.fillStyle = COLORS.ink
  context.font = '500 34px Georgia, serif'
  context.textAlign = 'left'
  context.fillText('Detalle del precio', left, y + 38)
  y += 58

  context.font = '20px Arial, sans-serif'
  context.fillText('Base', left, y + 27)
  context.font = 'bold 22px Arial, sans-serif'
  context.textAlign = 'right'
  context.fillText(formatPrice(details.basePrice), right, y + 27)
  context.textAlign = 'left'
  context.strokeStyle = COLORS.line
  context.beginPath()
  context.moveTo(left, y + 48)
  context.lineTo(right, y + 48)
  context.stroke()
  y += 62

  const optionColumnWidth = contentWidth / 2
  for (const [index, [label, value]] of [['Tejido', details.weave], ['Hilo', details.thread]].entries()) {
    const x = left + index * optionColumnWidth
    context.fillStyle = COLORS.muted
    context.font = '16px Arial, sans-serif'
    context.fillText(label, x, y + 20)
    context.fillStyle = COLORS.ink
    context.font = 'bold 18px Arial, sans-serif'
    context.fillText(value, x, y + 44, optionColumnWidth - 16)
    context.fillStyle = COLORS.muted
    context.font = '14px Arial, sans-serif'
    context.fillText('Sin costo', x, y + 65)
  }
  context.strokeStyle = COLORS.line
  context.beginPath()
  context.moveTo(left, y + 80)
  context.lineTo(right, y + 80)
  context.stroke()
  y += 96

  for (const row of details.inventoryRows) {
    const rowHeight = row.unitPrice === null ? 142 : 124
    context.fillStyle = COLORS.item
    context.fillRect(left, y, contentWidth, rowHeight)
    context.strokeStyle = COLORS.border
    context.strokeRect(left, y, contentWidth, rowHeight)

    context.fillStyle = COLORS.ink
    context.font = 'bold 18px Arial, sans-serif'
    context.textAlign = 'left'
    context.fillText(`${inventoryLabels[row.kind] || 'Artículo'} · ${row.name}`, left + 18, y + 30, contentWidth - 190)
    context.fillStyle = COLORS.muted
    context.font = '16px Arial, sans-serif'
    context.textAlign = 'right'
    context.fillText(row.location === 'center' ? 'centro' : 'puntas', right - 18, y + 30)

    const columns = [left + 18, left + contentWidth / 3 + 6, left + (contentWidth * 2) / 3 + 6]
    const pairCount = row.quantity / 2
    const pairLabel = pairCount === 1 ? 'par' : 'pares'
    const quantity = row.location === 'tips' ? `${row.quantity} unidades (${pairCount} ${pairLabel})` : `${row.quantity} unidades`
    const headings = ['Cantidad', 'Por pieza', 'Subtotal']
    const values = [quantity, row.unitPrice === null ? '—' : formatPrice(row.unitPrice), row.subtotal === null ? '—' : formatPrice(row.subtotal)]
    context.textAlign = 'left'
    context.font = '15px Arial, sans-serif'
    context.fillStyle = COLORS.muted
    headings.forEach((heading, index) => context.fillText(heading, columns[index], y + 64))
    context.font = '17px Arial, sans-serif'
    context.fillStyle = COLORS.ink
    values.forEach((value, index) => context.fillText(value, columns[index], y + 91, contentWidth / 3 - 28))

    if (row.unitPrice === null) {
      context.fillStyle = COLORS.muted
      context.font = '14px Arial, sans-serif'
      context.fillText('Sin precio de catálogo', left + 18, y + 122)
    }
    y += rowHeight + 14
  }

  context.strokeStyle = COLORS.line
  context.beginPath()
  context.moveTo(left, y + 4)
  context.lineTo(right, y + 4)
  context.stroke()
  context.fillStyle = COLORS.ink
  context.textAlign = 'left'
  context.font = 'bold 22px Arial, sans-serif'
  context.fillText('Total', left, y + 42)
  context.textAlign = 'right'
  context.fillText(formatPrice(details.total), right, y + 42)
}

export async function createDesignPng(svgElement, priceDetails) {
  if (!svgElement) throw new Error('No hay una vista previa para compartir.')
  if (!priceDetails || !Array.isArray(priceDetails.inventoryRows)) throw new Error('No hay detalle del precio para compartir.')
  const clone = svgElement.cloneNode(true)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(PNG_WIDTH))
  clone.setAttribute('height', String(PREVIEW_HEIGHT))
  await inlinePieceImages(clone)
  const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  background.setAttribute('width', '100%')
  background.setAttribute('height', '100%')
  background.setAttribute('fill', '#fffdf8')
  clone.insertBefore(background, clone.firstChild)
  const svgBlob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' })
  const objectUrl = URL.createObjectURL(svgBlob)
  try {
    const image = new Image()
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error('No se pudo generar la imagen del diseño.'))
      image.src = objectUrl
    })
    const canvas = document.createElement('canvas')
    canvas.width = PNG_WIDTH
    canvas.height = PREVIEW_HEIGHT + 58 + 96 + 80 + 62 + 96 + priceDetails.inventoryRows.reduce((height, row) => height + (row.unitPrice === null ? 142 : 124) + 14, 0)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Este navegador no permite generar imágenes.')
    context.fillStyle = COLORS.paper
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, PREVIEW_HEIGHT)
    drawPriceDetails(context, priceDetails, PREVIEW_HEIGHT + 28)
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(new File([blob], 'mi-manilla-personalizada.png', { type: 'image/png' })) : reject(new Error('No se pudo exportar la imagen del diseño.')), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function downloadDesignPng(file) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
