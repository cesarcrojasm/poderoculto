import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDesignPng } from './shareDesign'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

// jsdom's Blob has no .text()/.arrayBuffer(), so read it back via FileReader instead.
const readBlobAsText = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = reject
  reader.readAsText(blob)
})

describe('design image sharing', () => {
  it('renders the preview SVG as a high-resolution PNG file', async () => {
    class FakeImage {
      set src(value) { this.url = value; queueMicrotask(() => this.onload()) }
    }
    const drawImage = vi.fn()
    const fillRect = vi.fn()
    const fillText = vi.fn()
    const strokeRect = vi.fn()
    const context = { drawImage, fillRect, fillText, strokeRect, beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() }
    const png = new Blob(['png-bytes'], { type: 'image/png' })
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:svg'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')
    const originalCreateElement = document.createElement.bind(document)
    const canvases = []
    vi.spyOn(document, 'createElement').mockImplementation((tagName, options) => {
      const element = originalCreateElement(tagName, options)
      if (tagName === 'canvas') canvases.push(element)
      return element
    })

    const result = await createDesignPng(svg, {
      basePrice: 10000,
      weave: 'Trenzado',
      thread: 'Azul índigo',
      total: 16000,
      inventoryRows: [
        { kind: 'stone', name: 'Aventurina verde', location: 'center', quantity: 1, unitPrice: 2000, subtotal: 2000 },
        { kind: 'charm', name: 'Corazón', location: 'tips', quantity: 2, unitPrice: 2000, subtotal: 4000 },
      ],
    })

    expect(result).toBeInstanceOf(File)
    expect(result.name).toBe('mi-manilla-personalizada.png')
    expect(result.type).toBe('image/png')
    expect(drawImage).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 1080, 810)
    expect(canvases[0].height).toBeGreaterThan(810)
    expect(fillText).toHaveBeenCalledWith('Detalle del precio', expect.any(Number), expect.any(Number))
    expect(fillText).toHaveBeenCalledWith('Piedra · Aventurina verde', expect.any(Number), expect.any(Number), expect.any(Number))
    expect(fillText).toHaveBeenCalledWith('Dije · Corazón', expect.any(Number), expect.any(Number), expect.any(Number))
    expect(fillText).toHaveBeenCalledWith('2 unidades (1 par)', expect.any(Number), expect.any(Number), expect.any(Number))
    expect(fillText).toHaveBeenCalledWith('Total', expect.any(Number), expect.any(Number))
  })

  it('rejects when no preview SVG is available', async () => {
    await expect(createDesignPng(null, {})).rejects.toThrow('No hay una vista previa para compartir.')
  })

  it('requires price details so the exported image always contains its table', async () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    await expect(createDesignPng(svg)).rejects.toThrow('No hay detalle del precio para compartir.')
  })

  it('inlines piece <image> hrefs as data URIs so the browser does not drop them from the exported SVG', async () => {
    class FakeImage {
      set src(value) { this.url = value; queueMicrotask(() => this.onload()) }
    }
    const drawImage = vi.fn()
    const png = new Blob(['png-bytes'], { type: 'image/png' })
    const createObjectURL = vi.fn(() => 'blob:svg')
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = createObjectURL
      static revokeObjectURL = vi.fn()
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage, fillRect: vi.fn(), fillText: vi.fn(), strokeRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    const pieceBytes = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(pieceBytes) }))

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/personalizacion/piedras/howlita.svg')
    svg.appendChild(image)

    await createDesignPng(svg, { basePrice: 1, weave: '', thread: '', total: 1, inventoryRows: [] })

    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/personalizacion/piedras/howlita.svg'))
    const [serializedBlob] = createObjectURL.mock.calls[0]
    const serialized = await readBlobAsText(serializedBlob)
    expect(serialized).toContain('href="data:image/svg+xml;base64,')
    expect(serialized).not.toContain('href="/personalizacion/piedras/howlita.svg"')
  })

  it('keeps the original href when a piece image fails to fetch', async () => {
    class FakeImage {
      set src(value) { this.url = value; queueMicrotask(() => this.onload()) }
    }
    const drawImage = vi.fn()
    const png = new Blob(['png-bytes'], { type: 'image/png' })
    const createObjectURL = vi.fn(() => 'blob:svg')
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = createObjectURL
      static revokeObjectURL = vi.fn()
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage, fillRect: vi.fn(), fillText: vi.fn(), strokeRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/personalizacion/piedras/howlita.svg')
    svg.appendChild(image)

    await createDesignPng(svg, { basePrice: 1, weave: '', thread: '', total: 1, inventoryRows: [] })

    const [serializedBlob] = createObjectURL.mock.calls[0]
    const serialized = await readBlobAsText(serializedBlob)
    expect(serialized).toContain('href="/personalizacion/piedras/howlita.svg"')
  })
})
