import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BraceletDesigner from './BraceletDesigner'
import { loadDesignerOptions } from '../lib/supabase'
import { makeOrderMessage } from '../lib/commerce'
import { BRACELET_POSITION_GAP } from '../lib/braceletLayout'
import { createDesignPng, downloadDesignPng } from '../lib/shareDesign'
import { CHARMS, CONFIG, METALS, THREADS, WEAVES } from '../data/catalog'

vi.mock('../lib/shareDesign', () => ({ createDesignPng: vi.fn(), downloadDesignPng: vi.fn() }))
vi.mock('../lib/supabase', () => ({ loadDesignerOptions: vi.fn().mockResolvedValue(null) }))

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
beforeEach(() => { createDesignPng.mockReset(); downloadDesignPng.mockReset(); loadDesignerOptions.mockReset().mockResolvedValue(null) })
const endChoice = (kind, name) => within(screen.getByRole('group', { name: `${kind} ${name}` })).getByRole('button', { name: /agregar a los extremos/i })

describe('bracelet designer', () => {
  it('hides itemized inventory and reset control for the empty base-price design', () => {
    render(<BraceletDesigner onAdd={vi.fn()} />)
    expect(screen.getByText(/18\.000/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Inventario del diseño' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar todo' })).not.toBeInTheDocument()
  })

  it('shows grouped center and tip inventory with base, weave, thread, subtotals, and total', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(endChoice('piedra', 'Howlita'))
    await user.click(screen.getByRole('button', { name: 'Trenzado' }))
    await user.click(screen.getByRole('button', { name: 'Azul noche' }))

    const inventory = screen.getByRole('region', { name: 'Inventario del diseño' })
    expect(within(inventory).getByText('Base')).toBeInTheDocument()
    expect(within(inventory).getByText('Trenzado')).toBeInTheDocument()
    expect(within(inventory).queryByText('Macramé clásico')).not.toBeInTheDocument()
    expect(within(inventory).getByText(/Azul noche/)).toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Howlita, centro, 2 unidades.*2\.500.*5\.000/i })).toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Howlita, puntas, 2 unidades \(1 par\).*2\.500.*5\.000/i })).toBeInTheDocument()
    expect(within(inventory).getByText('Total').parentElement).toHaveTextContent('28.000')
  })

  it('shows unknown catalog prices without changing the existing total', async () => {
    let resolveOptions
    loadDesignerOptions.mockReturnValue(new Promise((resolve) => { resolveOptions = resolve }))
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(endChoice('piedra', 'Howlita'))

    await act(async () => resolveOptions({ config: CONFIG, stones: [], threads: THREADS, weaves: WEAVES, charms: CHARMS, metals: METALS }))

    const inventory = screen.getByRole('region', { name: 'Inventario del diseño' })
    const unknownRow = within(inventory).getByRole('listitem', { name: /Piedra howlita, puntas, 2 unidades \(1 par\), precio por pieza desconocido, subtotal desconocido/i })
    expect(unknownRow).toHaveTextContent('Sin precio de catálogo')
    expect(unknownRow).toHaveTextContent('—')
    expect(within(inventory).getByText('Total').parentElement).toHaveTextContent('18.000')
  })

  it('removes all center charms with the same catalog selection from its price-detail row', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const charmButton = screen.getByRole('button', { name: /Agregar dije Corazón/ })
    await user.click(charmButton)
    await user.click(charmButton)
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))

    const inventory = screen.getByRole('region', { name: 'Inventario del diseño' })
    expect(within(inventory).getByRole('listitem', { name: /Dije Corazón, centro, 2 unidades/i })).toBeInTheDocument()
    await user.click(within(inventory).getByRole('button', { name: 'Quitar todos los dijes Corazón del centro' }))

    expect(within(inventory).queryByRole('listitem', { name: /Dije Corazón, centro/i })).not.toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Bola metálica Plata, centro/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /dije \d: corazón, mover o quitar/i })).not.toBeInTheDocument()
    expect(within(inventory).getByText('Total').parentElement).toHaveTextContent('22.000')
  })

  it('removes a charm pair from the tips while preserving a center charm', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(endChoice('dije', 'Corazón'))
    await user.click(endChoice('dije', 'Corazón'))

    const inventory = screen.getByRole('region', { name: 'Inventario del diseño' })
    const tipRow = within(inventory).getByRole('listitem', { name: /Dije Corazón, puntas, 4 unidades \(2 pares\)/i })
    await user.click(within(tipRow).getByRole('button', { name: 'Quitar todos los pares de dijes Corazón de las puntas' }))

    expect(within(inventory).queryByRole('listitem', { name: /Dije Corazón, puntas/i })).not.toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Dije Corazón, centro, 1 unidades/i })).toBeInTheDocument()
    expect(within(inventory).getByText('Total').parentElement).toHaveTextContent('28.000')
    expect(screen.getAllByRole('button', { name: /dije \d: corazón, mover o quitar/i })).toHaveLength(1)
  })

  it('removes all matching center stones and metal beads from their price-detail rows', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(screen.getByRole('button', { name: /amatista/i }))
    const metalButton = screen.getByRole('button', { name: /Agregar bola metálica Plata/ })
    await user.click(metalButton)
    await user.click(metalButton)

    const inventory = screen.getByRole('region', { name: 'Inventario del diseño' })
    const stoneRow = within(inventory).getByRole('listitem', { name: /Piedra Howlita, centro, 2 unidades/i })
    await user.click(within(stoneRow).getByRole('button', { name: 'Quitar todas las piedras Howlita del centro' }))

    expect(within(inventory).queryByRole('listitem', { name: /Piedra Howlita, centro/i })).not.toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Piedra Amatista, centro, 1 unidades/i })).toBeInTheDocument()
    const metalRow = within(inventory).getByRole('listitem', { name: /Bola metálica Plata, centro, 2 unidades/i })
    await user.click(within(metalRow).getByRole('button', { name: 'Quitar todas las bolas metálicas Plata del centro' }))

    expect(within(inventory).queryByRole('listitem', { name: /Bola metálica Plata, centro/i })).not.toBeInTheDocument()
    expect(within(inventory).getByRole('listitem', { name: /Piedra Amatista, centro, 1 unidades/i })).toBeInTheDocument()
    expect(within(inventory).getByText('Total').parentElement).toHaveTextContent('22.000')
  })

  it('renders one solid-color tail per side without decorative black dots or gradients', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Azul noche' }))
    const svg = screen.getByRole('group', { name: /manilla con/i })
    const physicalPaths = [...svg.querySelectorAll('path:not([data-drop-zone])')]

    expect(svg.querySelectorAll('linearGradient, radialGradient')).toHaveLength(0)
    expect(svg.querySelectorAll('path[d^="M165 44"], path[d^="M195 44"]')).toHaveLength(2)
    expect(svg.querySelectorAll('path[d^="M165 51"], path[d^="M195 51"]')).toHaveLength(0)
    expect(svg.querySelectorAll('path[d^="M165 48"], path[d^="M195 48"]')).toHaveLength(2)
    expect(svg.querySelectorAll('path[d^="M164 54"], path[d^="M196 54"]')).toHaveLength(0)
    expect(svg.querySelectorAll('g[aria-hidden="true"], circle[fill="#080807"], circle[fill="#171615"]')).toHaveLength(0)
    expect(physicalPaths.every((path) => path.getAttribute('stroke') === '#263b70')).toBe(true)
    expect(svg.querySelector('path[d^="M165 43"]')).toHaveAttribute('fill', '#263b70')
  })

  it('uses a fixed shared size for stones, charms, and metal beads in the center and tips', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(endChoice('piedra', 'Howlita'))
    await user.click(endChoice('piedra', 'Howlita'))

    const preview = screen.getByRole('group', { name: /1 piedra, 1 dije, 1 bola metálica, 2 pares en las puntas/i })
    const images = [...preview.querySelectorAll('.preview-element image')]
    const sizes = images.map((image) => Number(image.getAttribute('width')))

    expect(images).toHaveLength(7)
    expect(new Set(sizes).size).toBe(1)
    expect(sizes[0]).toBe(20)
  })

  it('adds centered stones, charm, and metal and calculates the configured price', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    const preview = screen.getByRole('group', { name: /Manilla con 3 piedras, 1 dije, 1 bola metálica/ })
    const previewImages = [...preview.querySelectorAll('image')].map((image) => image.getAttribute('href'))
    expect(screen.getByRole('button', { name: /Agregar dije Corazón por.*10\.000/ })).toBeInTheDocument()
    expect(document.querySelector('.price-pill')).toHaveAttribute('aria-live', 'polite')
    expect(previewImages).toContain('/personalizacion/dijes/corazon.svg')
    expect(previewImages).toContain('/personalizacion/bolas/plata.svg')
    const metalBead = screen.getByRole('button', { name: /bola metálica 1: plata/i })
    expect(metalBead.querySelector('circle[fill="#eee7d8"]')).not.toBeInTheDocument()
    expect(metalBead.querySelector('circle[fill="transparent"]')).toBeInTheDocument()
    expect(screen.getAllByText(/39\.500/)).toHaveLength(2)
    expect(screen.queryByText('· incluido')).not.toBeInTheDocument()
    expect(screen.getByText(/Haz tu propia edición limitada: una sola unidad, hecha exactamente como la soñaste\./)).toBeInTheDocument()
    expect(screen.getByText(/flechas izquierda\/derecha.*Enter o espacio.*Suprimir o Retroceso/)).toBeInTheDocument()
    expect(screen.queryByText(/La base incluye el tejido y el dije/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
      stones: expect.arrayContaining([expect.objectContaining({ name: 'Howlita', position: 0.5 })]),
      charms: [expect.objectContaining({ id: 'corazon', position: 0.5, name: 'Corazón', image: '/personalizacion/dijes/corazon.svg' })],
      metals: [expect.objectContaining({ id: 'plata', position: 0.5, name: 'Plata', image: '/personalizacion/bolas/plata.svg' })],
    }), 39500)
    expect(onAdd.mock.calls[0][0].stones).toHaveLength(3)
    expect(onAdd.mock.calls[0][0].stones.every((stone) => stone.position === 0.5)).toBe(true)
  })

  it('edits and removes a stone from the preview editor', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    const stone = screen.getByRole('button', { name: /piedra 1: howlita/i })
    expect(stone.querySelector('image')).toHaveAttribute('href', '/personalizacion/piedras/howlita.svg')
    expect(stone.querySelectorAll('circle')).toHaveLength(1)
    expect(stone.querySelector('circle')).toHaveAttribute('fill', 'transparent')
    await user.click(stone)
    expect(screen.getByText('Editar piedra seleccionada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar color piedra seleccionada' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Tipo de piedra seleccionada'), 'amatista')
    expect(screen.getByRole('button', { name: /piedra 1: amatista/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /piedra 1: amatista/i }))
    await user.click(screen.getByRole('button', { name: 'Quitar piedra' }))
    expect(screen.queryByRole('button', { name: /piedra 1:/i })).not.toBeInTheDocument()
  })

  it('opens the piece editor from a real pointerdown+pointerup tap, without relying on a synthetic click event', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    const svg = screen.getByRole('group', { name: /Manilla con 1 piedra/ })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const stone = screen.getByRole('button', { name: /piedra 1: howlita/i })
    fireEvent(stone, new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 208 }))
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 180, clientY: 208 }))
    expect(screen.getByText('Editar piedra seleccionada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar piedra' })).toBeInTheDocument()
  })

  it('removes each accessory instance independently while retaining its picker', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const charmPicker = screen.getByRole('button', { name: /Agregar dije Corazón/ })
    const metalPicker = screen.getByRole('button', { name: /Agregar bola metálica Plata/ })
    await user.click(charmPicker)
    await user.click(charmPicker)
    await user.click(metalPicker)
    await user.click(screen.getByRole('button', { name: /dije 2: corazón, mover o quitar/i }))
    expect(screen.getByRole('group', { name: 'Editar dije seleccionado' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar dije' }))
    expect(screen.getAllByRole('button', { name: /dije \d: corazón, mover o quitar/i })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /bola metálica 1: plata, mover o quitar/i }))
    expect(screen.getByRole('group', { name: 'Editar bola metálica seleccionada' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar bola metálica' }))
    expect(screen.queryByRole('button', { name: /bola metálica \d: plata, mover o quitar/i })).not.toBeInTheDocument()
    expect(charmPicker).toBeInTheDocument()
    expect(metalPicker).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /compartir mi diseño/i })).toBeInTheDocument()
  })

  it('keeps piece sizes fixed while moving stones on a bracelet with tip pieces', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    await user.click(screen.getByRole('button', { name: /amatista/i }))
    await user.click(screen.getByRole('button', { name: /cuarzo rosa/i }))
    await user.click(endChoice('piedra', 'Howlita'))
    const svg = screen.getByRole('group', { name: /Manilla con 3 piedras/ })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const initialImageSizes = [...svg.querySelectorAll('.preview-element image')].map((image) => Number(image.getAttribute('width')))
    fireEvent(screen.getByRole('button', { name: /piedra 3: cuarzo rosa/i }), new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 208 }))
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 90, clientY: 180 }))
    const imageSizesWhileDragging = [...svg.querySelectorAll('.preview-element image')].map((image) => Number(image.getAttribute('width')))
    expect(imageSizesWhileDragging).toEqual(initialImageSizes)
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 90, clientY: 180 }))
    expect([...svg.querySelectorAll('.preview-element image')].map((image) => Number(image.getAttribute('width')))).toEqual(initialImageSizes)
    const movedStone = screen.getByRole('button', { name: /cuarzo rosa, mover o editar/i }).querySelector('circle')
    expect(Math.abs(Number(movedStone.getAttribute('cx')) - 90)).toBeLessThan(6)
    expect(Math.abs(Number(movedStone.getAttribute('cy')) - 180)).toBeLessThan(6)
    const placedImages = [...svg.querySelectorAll('.preview-element image')].map((image) => ({
      x: Number(image.getAttribute('x')) + Number(image.getAttribute('width')) / 2,
      y: Number(image.getAttribute('y')) + Number(image.getAttribute('height')) / 2,
      size: Number(image.getAttribute('width')),
    }))
    for (let first = 0; first < placedImages.length; first += 1) {
      for (let second = first + 1; second < placedImages.length; second += 1) {
        const a = placedImages[first]
        const b = placedImages[second]
        expect((a.size + b.size) / 2 - 1).toBeLessThan(Math.hypot(a.x - b.x, a.y - b.y))
      }
    }
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    const design = onAdd.mock.calls[0][0]
    expect(design.stones.map((stone) => stone.instanceId)).toEqual(['stone-3', 'stone-1', 'stone-2'])
    expect(design.stones.map((stone) => stone.name)).toEqual(['Cuarzo rosa', 'Howlita', 'Amatista'])
    expect(design.stones[1].position - design.stones[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP)
    const message = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 30000, quantity: 1, configuration: design }], 30000)
    expect(message.indexOf('Cuarzo rosa, Howlita, Amatista')).toBeGreaterThan(-1)
  })

  it('keeps center and tip piece sizes fixed while dragging a metal bead past another', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    const metalPicker = screen.getByRole('button', { name: /Agregar bola metálica Plata/ })
    await user.click(metalPicker)
    await user.click(metalPicker)
    await user.click(endChoice('piedra', 'Howlita'))

    const svg = screen.getByRole('group', { name: /1 piedra, 2 bolas metálicas, 1 par en las puntas/i })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const getImageSizes = () => [...svg.querySelectorAll('.preview-element image')].map((image) => Number(image.getAttribute('width')))
    const initialImageSizes = getImageSizes()
    const secondMetal = screen.getByRole('button', { name: /bola metálica 2: plata, mover o quitar/i })
    fireEvent(secondMetal, new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 207 }))
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 90, clientY: 180 }))
    expect(getImageSizes()).toEqual(initialImageSizes)
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 90, clientY: 180 }))
    expect(getImageSizes()).toEqual(initialImageSizes)
  })

  it('treats vertical pointer movement as a drag rather than a tap', () => {
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    fireEvent.click(stoneButton)
    const svg = screen.getByRole('group', { name: /manilla con 1 piedra/i })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const stone = screen.getByRole('button', { name: /howlita, mover o editar/i })
    fireEvent(stone, new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 207 }))
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 180, clientY: 190 }))
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 180, clientY: 190 }))
    expect(screen.queryByText('Editar piedra seleccionada')).not.toBeInTheDocument()
  })

  it('moves a focused bracelet piece with the keyboard', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(stoneButton)
    const stone = screen.getByRole('button', { name: /piedra 1: howlita/i })
    stone.focus()
    await user.keyboard('{ARROWRIGHT}')
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    expect(onAdd.mock.calls[0][0].stones.find((item) => item.instanceId === 'stone-1').position).toBeGreaterThan(0.5)
  })

  it('shares a PNG through the native share sheet when supported', async () => {
    const user = userEvent.setup()
    const image = new File(['png'], 'bracelet.png', { type: 'image/png' })
    createDesignPng.mockResolvedValue(image)
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { canShare: vi.fn().mockReturnValue(true), share })
    render(<BraceletDesigner onAdd={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Compartir mi diseño' })).toBeInTheDocument()
    await user.click(endChoice('piedra', 'Howlita'))
    await user.click(screen.getByRole('button', { name: /compartir mi diseño/i }))
    expect(createDesignPng.mock.calls[0][0].querySelectorAll('.preview-tip-pair')).toHaveLength(2)
    expect(createDesignPng.mock.calls[0][1]).toEqual(expect.objectContaining({
      basePrice: CONFIG.basePrice,
      weave: WEAVES[0],
      thread: THREADS[0].name,
      inventoryRows: expect.arrayContaining([expect.objectContaining({ kind: 'stone', location: 'tips', quantity: 2 })]),
    }))
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      files: [image],
      title: 'Mi manilla personalizada',
      text: 'Hola, quiero esta manilla personalizada. Adjunto la imagen con el diseño y el detalle del precio.',
    }))
    expect(await screen.findByText(/diseño compartido/i)).toHaveAttribute('role', 'status')
  })

  it('downloads the design image and opens WhatsApp when image sharing is unavailable', async () => {
    const user = userEvent.setup()
    const image = new File(['png'], 'bracelet.png', { type: 'image/png' })
    createDesignPng.mockResolvedValue(image)
    vi.stubGlobal('navigator', {})
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /compartir mi diseño/i }))
    expect(downloadDesignPng).toHaveBeenCalledWith(image)
    expect(open).toHaveBeenCalledWith(expect.stringContaining('wa.me/573214411674'), '_blank', 'noopener,noreferrer')
    expect(decodeURIComponent(open.mock.calls[0][0].split('?text=')[1])).toBe('Hola, quiero esta manilla personalizada. Adjunto la imagen con el diseño y el detalle del precio.')
    expect(await screen.findByText(/adjunta la imagen/i)).toHaveAttribute('role', 'status')
  })

  it('adds repeated charms and metal beads as distinct center instances and preserves their details', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    await user.click(screen.getByRole('button', { name: /amatista/i }))
    await user.click(screen.getByRole('button', { name: /cuarzo rosa/i }))
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))

    const design = onAdd.mock.calls[0][0]
    expect(design.charms).toHaveLength(2)
    expect(design.metals).toHaveLength(2)
    expect(new Set(design.charms.map((item) => item.instanceId)).size).toBe(2)
    expect(new Set(design.metals.map((item) => item.instanceId)).size).toBe(2)
    expect(design.charms.every((item) => item.name === 'Corazón' && item.image && item.position === 0.5)).toBe(true)
    expect(design.metals.every((item) => item.name === 'Plata' && item.image && item.position === 0.5)).toBe(true)
    expect(screen.getAllByRole('button', { name: /dije \d: corazón, mover o quitar/i })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /bola metálica \d: plata, mover o quitar/i })).toHaveLength(2)
  })

  it('moves accessory instances on the shared track by pointer', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(screen.getByRole('button', { name: /howlita/i }))
    await user.click(screen.getByRole('button', { name: /amatista/i }))
    await user.click(screen.getByRole('button', { name: /cuarzo rosa/i }))
    const svg = screen.getByRole('group', { name: /Manilla con 3 piedras/ })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const charm = screen.getByRole('button', { name: /dije 1: corazón, mover o quitar/i })
    fireEvent(charm, new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 208 }))
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 208 }))
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 300, clientY: 208 }))
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    expect(onAdd.mock.calls[0][0].charms[0].position).toBeGreaterThan(0.5)
  })

  it('keeps the stone minimum and maximum independent of accessory selections', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    expect(screen.queryByRole('button', { name: /agrega 3 piedras más/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /agregar mi diseño al carrito/i })).not.toBeInTheDocument()
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    for (let index = 0; index < 10; index += 1) await user.click(stoneButton)
    expect(screen.getByRole('button', { name: /agregar mi diseño al carrito/i })).toBeEnabled()
    expect(stoneButton).toBeDisabled()
    expect(screen.getAllByRole('button', { name: /piedra \d+: howlita/i })).toHaveLength(10)
  })

  it('moves an accessory across neighboring pieces and removes it with the keyboard', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(stoneButton)

    const charm = screen.getByRole('button', { name: /dije 1: corazón, mover o quitar/i })
    charm.focus()
    await user.keyboard('{ARROWRIGHT}')
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    expect(onAdd.mock.calls[0][0].charms.find((item) => item.instanceId === 'charm-1').position).toBeGreaterThan(0.5)

    screen.getByRole('button', { name: /dije 1: corazón, mover o quitar/i }).focus()
    await user.keyboard('{DELETE}')
    expect(screen.queryByRole('button', { name: /dije \d: corazón, mover o quitar/i })).not.toBeInTheDocument()
  })

  it('reports an impossible configured stone minimum above the track capacity', async () => {
    loadDesignerOptions.mockResolvedValueOnce({
      config: { basePrice: 18000, minStones: 15, maxStones: 15 },
      stones: [], threads: [{ name: 'Rojo', color: '#9b2928' }], weaves: ['Macramé clásico'], charms: [], metals: [],
    })
    render(<BraceletDesigner onAdd={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/mínimo de 15 piedras supera el límite de 14/i)
    expect(screen.getByRole('button', { name: /revisar configuración de piedras/i })).toBeDisabled()
  })

  it('blocks all new center pieces at 14 and announces the capacity accessibly', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    for (let index = 0; index < 10; index += 1) await user.click(stoneButton)
    for (let index = 0; index < 2; index += 1) {
      await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
      await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    }
    expect(screen.getByText(/máximo de 14 piezas/i)).toHaveAttribute('role', 'status')
    expect(screen.getByText(/centro 14\/14/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Agregar dije Corazón/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Agregar bola metálica Plata/ })).toBeDisabled()
    expect(stoneButton).toBeDisabled()
    expect(screen.getAllByRole('button', { name: /piedra \d+: howlita/i })).toHaveLength(10)
    const preview = screen.getByRole('group', { name: /10 piedras, 2 dijes, 2 bolas metálicas/ })
    const images = [...preview.querySelectorAll('image')]
    expect(images).toHaveLength(14)
    expect(images.every((image) => Number(image.getAttribute('y')) >= 0 && Number(image.getAttribute('y')) + Number(image.getAttribute('height')) <= 270)).toBe(true)
    expect(images.every((image) => Number(image.getAttribute('width')) > 0 && Number(image.getAttribute('height')) > 0)).toBe(true)
    expect(preview.querySelectorAll('.preview-element[role="button"]')).toHaveLength(14)
  })

  it('adds a symmetric end pair without using center capacity and doubles its price', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    for (let index = 0; index < 3; index += 1) await user.click(stoneButton)
    const endButton = endChoice('piedra', 'Howlita')
    endButton.focus()
    await user.keyboard('{ENTER}')

    expect(screen.getByRole('group', { name: /1 par en las puntas/ })).toBeInTheDocument()
    const mirroredTips = screen.getAllByRole('button', { name: /howlita, par de extremos/i })
    expect(mirroredTips).toHaveLength(2)
    expect(Number(mirroredTips[0].querySelector('circle').getAttribute('cx')) + Number(mirroredTips[1].querySelector('circle').getAttribute('cx'))).toBe(360)
    expect(mirroredTips[0].querySelector('circle').getAttribute('cy')).toBe(mirroredTips[1].querySelector('circle').getAttribute('cy'))
    expect(Number(mirroredTips[0].querySelector('circle').getAttribute('cx'))).toBeLessThan(60)
    expect(Number(mirroredTips[0].querySelector('circle').getAttribute('cy'))).toBeLessThan(120)
    expect(screen.getByText(/centro 3\/14/)).toBeInTheDocument()
    expect(screen.getAllByText(/30\.500/)).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    expect(onAdd.mock.calls[0][0].tipPairs).toEqual([expect.objectContaining({ pairId: expect.any(String), kind: 'stone', catalogId: 'howlita', name: 'Howlita', position: 0.9 })])
    expect(onAdd.mock.calls[0][1]).toBe(30500)
  })

  it('changes, moves, and removes a tip pair through either keyboard representation', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<BraceletDesigner onAdd={onAdd} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    for (let index = 0; index < 3; index += 1) await user.click(stoneButton)
    await user.click(endChoice('piedra', 'Howlita'))
    await user.click(endChoice('piedra', 'Howlita'))
    const leftTip = screen.getAllByRole('button', { name: /howlita, par de extremos.*izquierda/i })[0]
    leftTip.focus()
    await user.keyboard('{ARROWRIGHT}')
    expect(screen.getByRole('status')).toHaveTextContent(/Par de extremos en la punta izquierda: posición \d+% entre el nudo central y la punta/)
    await user.keyboard('{ENTER}')
    const movedTips = screen.getAllByRole('button', { name: /howlita, par de extremos/i })
    expect(movedTips.some((tip) => tip.classList.contains('is-selected'))).toBe(true)
    expect(Number(movedTips[0].querySelector('circle').getAttribute('cx')) + Number(movedTips[1].querySelector('circle').getAttribute('cx'))).toBe(360)
    expect(movedTips[0].querySelector('circle').getAttribute('cy')).toBe(movedTips[1].querySelector('circle').getAttribute('cy'))
    await user.selectOptions(screen.getByLabelText('Artículo del par seleccionado'), 'stone:amatista')
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))

    const pairs = onAdd.mock.calls[0][0].tipPairs
    const pair = pairs.find((item) => item.catalogId === 'amatista')
    expect(pair).toEqual(expect.objectContaining({ kind: 'stone', catalogId: 'amatista', name: 'Amatista' }))
    expect(pair.position).toBeGreaterThan(0.5)
    expect(pairs).toHaveLength(2)
    const sortedPositions = pairs.map((item) => item.position).sort((a, b) => a - b)
    expect(sortedPositions[1] - sortedPositions[0]).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP)
    expect(screen.getAllByRole('button', { name: /amatista, par de extremos/i })).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /amatista, par de extremos.*derecha/i }))
    await user.click(screen.getByRole('button', { name: /quitar par de extremos/i }))
    expect(screen.getAllByRole('button', { name: /par de extremos.*izquierda/i })).toHaveLength(1)
  })

  it('moves an end pair by pointer from one side while preserving its mirror', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await user.click(endChoice('piedra', 'Howlita'))
    const svg = screen.getByRole('group', { name: /manilla con/i })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const leftTip = screen.getByRole('button', { name: /howlita, par de extremos.*izquierda/i })
    fireEvent(leftTip, new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 83 }))
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 43, clientY: 125 }))
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: 43, clientY: 125 }))
    const mirroredTips = screen.getAllByRole('button', { name: /howlita, par de extremos/i })
    const leftCircle = mirroredTips[0].querySelector('circle')
    const rightCircle = mirroredTips[1].querySelector('circle')
    const leftX = Number(leftCircle.getAttribute('cx'))
    const rightX = Number(rightCircle.getAttribute('cx'))
    expect(leftX).toBeLessThan(60)
    expect(Number(leftCircle.getAttribute('cy'))).toBeLessThan(150)
    expect(leftX + rightX).toBe(360)
    expect(leftCircle.getAttribute('cy')).toBe(rightCircle.getAttribute('cy'))
    expect(mirroredTips[0].querySelector('circle').getAttribute('cy')).toBe(mirroredTips[1].querySelector('circle').getAttribute('cy'))
  })

  it('centers mirrored tip items on both segments and endpoints of the visible cord', async () => {
    render(<BraceletDesigner onAdd={vi.fn()} />)
    await userEvent.setup().click(endChoice('piedra', 'Howlita'))
    const svg = screen.getByRole('group', { name: /manilla con/i })
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0, toJSON: () => ({}) })
    const cordPoints = [{ x: 107.112, y: 38.816 }, { x: 73, y: 48 }, { x: 45.5, y: 72 }, { x: 27, y: 105 }]

    for (const expected of cordPoints) {
      const leftTip = screen.getByRole('button', { name: /howlita, par de extremos.*izquierda/i })
      const currentPosition = leftTip.querySelector('circle')
      fireEvent(leftTip, new MouseEvent('pointerdown', { bubbles: true, clientX: Number(currentPosition.getAttribute('cx')), clientY: Number(currentPosition.getAttribute('cy')) }))
      fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: expected.x, clientY: expected.y }))
      fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: expected.x, clientY: expected.y }))

      const mirroredTips = screen.getAllByRole('button', { name: /howlita, par de extremos/i })
      const leftPosition = mirroredTips[0].querySelector('circle')
      const rightPosition = mirroredTips[1].querySelector('circle')
      expect(Number(leftPosition.getAttribute('cx'))).toBeCloseTo(expected.x, 0)
      expect(Number(leftPosition.getAttribute('cy'))).toBeCloseTo(expected.y, 0)
      expect(Number(rightPosition.getAttribute('cx'))).toBeCloseTo(360 - expected.x, 0)
      expect(Number(rightPosition.getAttribute('cy'))).toBeCloseTo(expected.y, 0)
    }
  })

  it('keeps end-pair placement available at center capacity and blocks pair 15 accessibly', async () => {
    const user = userEvent.setup()
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const stoneButton = screen.getByRole('button', { name: /howlita/i })
    for (let index = 0; index < 10; index += 1) await user.click(stoneButton)
    for (let index = 0; index < 2; index += 1) {
      await user.click(endChoice('dije', 'Corazón'))
      await user.click(endChoice('bola metálica', 'Plata'))
    }
    expect(stoneButton).toBeDisabled()
    expect(endChoice('piedra', 'Howlita')).toBeEnabled()
    for (let index = 0; index < 14; index += 1) await user.click(endChoice('piedra', 'Howlita'))
    expect(screen.getByText(/máximo de 14 pares/i)).toHaveAttribute('role', 'status')
    expect(endChoice('piedra', 'Howlita')).toBeDisabled()
    expect(screen.getByText(/centro 10\/14/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /par de extremos/i })).toHaveLength(28)
    const leftTips = screen.getAllByRole('button', { name: /howlita, par de extremos, punta izquierda/i })
    const leftTipSizes = leftTips.map((tip) => Number(tip.querySelector('image').getAttribute('width')))
    expect(new Set(leftTipSizes)).toEqual(new Set([20]))
  })

  it('uses coordinates on the visible tip curve to resolve catalog drops', () => {
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const dragHandle = document.querySelector('.catalog-drag-handle[title="Arrastra Howlita para elegir destino"]')
    const leftTarget = document.querySelector('[data-drop-zone="left-end"]')
    const svg = screen.getByRole('group', { name: /manilla con/i })
    const previousDescriptor = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
    const elementFromPoint = vi.fn((x, y) => x === 73 && y === 48 ? leftTarget : svg)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementFromPoint })
    const dispatchPointer = (type, target, clientX, clientY) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, button: { value: 0 }, clientX: { value: clientX }, clientY: { value: clientY } })
      fireEvent(target, event)
    }

    try {
      dispatchPointer('pointerdown', dragHandle, 0, 0)
      dispatchPointer('pointermove', svg, 73, 48)
      expect(leftTarget).toHaveAttribute('stroke', '#b28d4f')
      dispatchPointer('pointerup', svg, 73, 48)
      expect(elementFromPoint).toHaveBeenCalledWith(73, 48)
      expect(screen.getAllByRole('button', { name: /howlita, par de extremos/i })).toHaveLength(2)
    } finally {
      if (previousDescriptor) Object.defineProperty(document, 'elementFromPoint', previousDescriptor)
      else delete document.elementFromPoint
    }
  })

  it('accepts mouse and touch pointer drops on center or an end but ignores invalid releases', () => {
    render(<BraceletDesigner onAdd={vi.fn()} />)
    const dragHandle = document.querySelector('.catalog-drag-handle[title="Arrastra Howlita para elegir destino"]')
    const leftTarget = document.querySelector('[data-drop-zone="left-end"]')
    const rightTarget = document.querySelector('[data-drop-zone="right-end"]')
    const centerTarget = document.querySelector('[data-drop-zone="center"]')
    const svg = screen.getByRole('group', { name: /manilla con/i })
    const knot = svg.querySelector('path[d^="M165 43"]')
    const dispatchPointer = (type, target, pointerType, clientX, clientY) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperties(event, {
        pointerId: { value: 1 }, pointerType: { value: pointerType }, button: { value: 0 },
        clientX: { value: clientX }, clientY: { value: clientY },
      })
      fireEvent(target, event)
    }
    const pointerDown = (pointerType = 'mouse') => dispatchPointer('pointerdown', dragHandle, pointerType, 0, 0)
    const pointerMove = (target, pointerType = 'mouse') => dispatchPointer('pointermove', target, pointerType, 100, 100)
    const pointerUp = (target, pointerType = 'mouse') => dispatchPointer('pointerup', target, pointerType, 100, 100)

    pointerDown()
    pointerMove(leftTarget)
    expect(leftTarget).toHaveAttribute('stroke', '#b28d4f')
    pointerUp(svg)
    expect(screen.queryByRole('button', { name: /par de extremos/i })).not.toBeInTheDocument()
    pointerDown()
    pointerMove(svg)
    pointerUp(svg)
    expect(screen.queryByRole('button', { name: /par de extremos/i })).not.toBeInTheDocument()
    pointerDown()
    pointerMove(knot)
    pointerUp(knot)
    expect(screen.queryByRole('button', { name: /par de extremos/i })).not.toBeInTheDocument()
    pointerDown()
    pointerMove(centerTarget)
    expect(centerTarget).toHaveAttribute('stroke', '#b28d4f')
    pointerUp(centerTarget)
    expect(screen.getAllByRole('button', { name: /piedra 1: howlita/i })).toHaveLength(1)
    pointerDown('touch')
    pointerMove(leftTarget, 'touch')
    expect(leftTarget).toHaveAttribute('stroke', '#b28d4f')
    pointerUp(leftTarget, 'touch')
    expect(screen.getAllByRole('button', { name: /howlita, par de extremos/i })).toHaveLength(2)

    const stoneChoice = document.querySelector('.catalog-choice[aria-label="piedra Howlita"] .catalog-center-choice')
    for (let index = 0; index < 9; index += 1) fireEvent.click(stoneChoice)
    expect(screen.getAllByRole('button', { name: /piedra \d+: howlita/i })).toHaveLength(10)
    pointerDown()
    pointerMove(centerTarget)
    expect(centerTarget).toHaveAttribute('stroke', 'transparent')
    pointerUp(centerTarget)
    expect(screen.getAllByRole('button', { name: /piedra \d+: howlita/i })).toHaveLength(10)
    pointerDown('touch')
    pointerMove(rightTarget, 'touch')
    expect(rightTarget).toHaveAttribute('stroke', '#b28d4f')
    pointerUp(rightTarget, 'touch')
    expect(screen.getAllByRole('button', { name: /howlita, par de extremos/i })).toHaveLength(4)
  })
})
