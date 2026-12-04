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
    const png = new Blob(['png-bytes'], { type: 'image/png' })
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:svg'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')

    const result = await createDesignPng(svg)

    expect(result).toBeInstanceOf(File)
    expect(result.name).toBe('mi-manilla-personalizada.png')
    expect(result.type).toBe('image/png')
    expect(drawImage).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 1080, 810)
  })

  it('rejects when no preview SVG is available', async () => {
    await expect(createDesignPng(null)).rejects.toThrow('No hay una vista previa para compartir.')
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
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    const pieceBytes = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(pieceBytes) }))

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/personalizacion/piedras/howlita.svg')
    svg.appendChild(image)

    await createDesignPng(svg)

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
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 360 270')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/personalizacion/piedras/howlita.svg')
    svg.appendChild(image)

    await createDesignPng(svg)

    const [serializedBlob] = createObjectURL.mock.calls[0]
    const serialized = await readBlobAsText(serializedBlob)
    expect(serialized).toContain('href="/personalizacion/piedras/howlita.svg"')
  })
})
