import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./lib/supabase', () => ({
  hasSupabase: false,
  supabase: null,
  loadProducts: vi.fn().mockResolvedValue(null),
  loadCategories: vi.fn().mockResolvedValue(null),
  loadDesignerOptions: vi.fn().mockResolvedValue(null),
}))

import App from './App'
import { CATEGORIES, PRODUCTS } from './data/catalog'
import { loadCategories, loadProducts } from './lib/supabase'

beforeEach(() => {
  loadProducts.mockResolvedValue(null)
  loadCategories.mockResolvedValue(null)
  window.history.replaceState(null, '', '/')
  const values = new Map()
  vi.stubGlobal('localStorage', { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value), clear: () => values.clear() })
  localStorage.clear()
  vi.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

describe('storefront flow', () => {
  it('shows the catalog and keeps WhatsApp contact available', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: /manillas con historia/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /contactar a poder oculto por whatsapp/i })).toHaveAttribute('href', expect.stringContaining('wa.me/573214411674'))
  })

  it('uses a recognizable shopping cart icon in the header', () => {
    render(<App />)
    const cartButton = screen.getByRole('button', { name: /abrir carrito/i })
    expect(cartButton.querySelector('svg')).toHaveAttribute('viewBox', '0 0 24 24')
  })

  it('promotes Colombian bracelets with the four collection photos', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: /tejido con los colores de nuestra tierra/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /ver manillas colombianas/i })).toHaveAttribute('href', '/?categoria=colombiana#catalogo')
    expect(screen.getByRole('img', { name: /corazón con la bandera de colombia/i })).toHaveAttribute('src', '/colombia/colombia-heart.jpeg')
    expect(within(screen.getByRole('region', { name: /tejido con los colores de nuestra tierra/i })).getAllByRole('img')).toHaveLength(4)
  })

  it('lists every Colombian bracelet individually at COP 20,000 with live inventory', async () => {
    loadProducts.mockResolvedValue([{ id: 'remote-1', name: 'Producto del inventario remoto', description: 'Producto de prueba', price: 12000, images: ['/products/1.1.jpeg'] }])
    render(<App />)
    await screen.findByRole('heading', { name: 'Producto del inventario remoto' })
    const colombianProducts = PRODUCTS.filter((product) => product.id.startsWith('colombia-'))
    expect(colombianProducts).toHaveLength(4)
    colombianProducts.forEach((product) => {
      const title = screen.getByRole('heading', { name: product.name })
      expect(within(title.closest('article')).getByText(/20\.000/)).toBeInTheDocument()
      expect(product.price).toBe(20000)
    })
  })

  it('shows every selected charm and metal bead in the custom bracelet cart summary', async () => {
    const user = userEvent.setup()
    render(<App />)
    const stoneButton = await screen.findByRole('button', { name: /howlita/i })
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(stoneButton)
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar dije Corazón/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(screen.getByRole('button', { name: /Agregar bola metálica Plata/ }))
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    const cart = screen.getByRole('dialog', { name: 'Carrito' })
    expect(within(cart).getByText(/dijes Corazón, Corazón · bolas metálicas Plata, Plata/)).toBeInTheDocument()
  })

  it('shows end pairs in the custom cart and WhatsApp order details', async () => {
    const user = userEvent.setup()
    render(<App />)
    const stoneButton = await screen.findByRole('button', { name: /howlita/i })
    for (let index = 0; index < 3; index += 1) await user.click(stoneButton)
    await user.click(within(screen.getByRole('group', { name: 'dije Corazón' })).getByRole('button', { name: /agregar a los extremos/i }))
    await user.click(screen.getByRole('button', { name: /agregar mi diseño al carrito/i }))
    const cart = screen.getByRole('dialog', { name: 'Carrito' })
    expect(within(cart).getByText(/par en las puntas: par de corazón/i)).toBeInTheDocument()
    await user.click(within(cart).getByRole('button', { name: /continuar por whatsapp/i }))
    await waitFor(() => expect(window.open).toHaveBeenCalled())
    const message = new URL(window.open.mock.calls[0][0]).searchParams.get('text')
    expect(message).toContain('pares en las puntas: par de Corazón')
  })

  it('displays and sends previously saved singular accessory fields', async () => {
    const user = userEvent.setup()
    localStorage.setItem('poder-oculto-cart', JSON.stringify([{
      cartId: 'legacy-custom', type: 'custom', name: 'Manilla personalizada', price: 28000, quantity: 1,
      configuration: { stones: [], thread: 'Rojo', weave: 'Trenzado', charm: 'corazon', charmName: 'Corazón', metal: 'plata', metalName: 'Plata' },
    }]))
    render(<App />)
    await user.click(screen.getByRole('button', { name: /abrir carrito/i }))
    const cart = screen.getByRole('dialog', { name: 'Carrito' })
    expect(within(cart).getByText(/dije Corazón · bola metálica Plata/)).toBeInTheDocument()
    await user.click(within(cart).getByRole('button', { name: /continuar por whatsapp/i }))
    await waitFor(() => expect(window.open).toHaveBeenCalledWith(expect.stringContaining('wa.me/573214411674'), '_blank', 'noopener,noreferrer'))
    const message = new URL(window.open.mock.calls[0][0]).searchParams.get('text')
    expect(message).toContain('dije Corazón')
    expect(message).toContain('bola Plata')
  })

  it('continues to WhatsApp with the cart details without asking for customer information', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: /agregar/i })[0])
    expect(screen.getByRole('dialog', { name: 'Carrito' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Celular')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /continuar por whatsapp/i }))
    await waitFor(() => expect(window.open).toHaveBeenCalledWith(expect.stringContaining('wa.me/573214411674'), '_blank', 'noopener,noreferrer'))
    const message = new URL(window.open.mock.calls[0][0]).searchParams.get('text')
    expect(message).toContain('Raíz carmesí × 1')
    expect(message).toContain('20.000')
    expect(message).not.toContain('celular')
    expect(await screen.findByText(/whatsapp se abrió con los detalles/i)).toBeInTheDocument()
    expect(localStorage.getItem('poder-oculto-cart')).toBe('[]')
  })
})

describe('category filter', () => {
  it('shows a pill per category plus "Todas", defaulting to "Todas"', async () => {
    render(<App />)
    const filters = screen.getByRole('group', { name: /filtrar por categoría/i })
    expect(within(filters).getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true')
    CATEGORIES.forEach((category) => expect(within(filters).getByRole('button', { name: category.nombre })).toBeInTheDocument())
  })

  it('filters the catalog by category when a pill is clicked and updates the URL', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Colombiana' }))
    expect(screen.getByRole('button', { name: 'Colombiana' })).toHaveAttribute('aria-pressed', 'true')
    PRODUCTS.filter((product) => product.categoryId === 'colombiana').forEach((product) => expect(screen.getByRole('heading', { name: product.name })).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Raíz carmesí' })).not.toBeInTheDocument()
    expect(window.location.search).toBe('?categoria=colombiana')
    await user.click(screen.getByRole('button', { name: 'Todas' }))
    expect(window.location.search).toBe('')
    expect(screen.getByRole('heading', { name: 'Raíz carmesí' })).toBeInTheDocument()
  })

  it('reads the initial category from the ?categoria= URL parameter', () => {
    window.history.replaceState(null, '', '/?categoria=colombiana')
    render(<App />)
    expect(screen.getByRole('button', { name: 'Colombiana' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: 'Raíz carmesí' })).not.toBeInTheDocument()
  })

  it('falls back to "Todas" when the URL has an unknown category id', () => {
    window.history.replaceState(null, '', '/?categoria=inexistente')
    render(<App />)
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Raíz carmesí' })).toBeInTheDocument()
  })

  it('combines the category filter with the text search', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Clásica' }))
    await user.type(screen.getByLabelText(/buscar manillas/i), 'corazón tricolor')
    expect(screen.queryByRole('heading', { name: 'Raíz carmesí' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Corazón tricolor' })).not.toBeInTheDocument()
    expect(screen.getByText(/no encontramos piezas/i)).toBeInTheDocument()
  })
})
