import { describe, expect, it } from 'vitest'
import { braceletInventory, braceletPrice, cartTotal, formatPrice, makeOrderMessage, readCart, whatsappUrl } from './commerce'
import { CHARMS, CONFIG, METALS, PRODUCTS, STONES } from '../data/catalog'

describe('commerce helpers', () => {
  it('formats COP amounts without decimals', () => {
    expect(formatPrice(20000)).toContain('20.000')
    expect(formatPrice(undefined)).toContain('0')
  })

  it('adds base, selected stone, metal, and optional charm prices', () => {
    const charms = [{ id: 'corazon', price: 10000 }]
    expect(braceletPrice({ stones: [{ stoneId: 'howlita' }, { stoneId: 'ojo-tigre' }], metalId: 'plata', charmId: 'corazon' }, CONFIG, STONES, METALS, charms)).toBe(38000)
    expect(braceletPrice({ stones: [{ stoneId: 'missing' }], metalId: '' }, CONFIG, STONES, METALS, charms)).toBe(18000)
    expect(braceletPrice({ stones: [], metalId: '', charmId: 'corazon' }, CONFIG, STONES, METALS)).toBe(18000)
  })

  it('calculates cart total from item prices and quantities', () => {
    expect(cartTotal([{ price: 20000, quantity: 2 }, { price: 28000, quantity: 1 }])).toBe(68000)
    expect(cartTotal([])).toBe(0)
  })

  it('includes both kinds of items in the WhatsApp message', () => {
    const items = [
      { type: 'product', name: 'Raíz carmesí', price: 20000, quantity: 2 },
      { type: 'custom', name: 'Manilla personalizada', price: 28500, quantity: 1, configuration: { weave: 'Trenzado', thread: 'Rojo', stones: [{ name: 'Howlita' }, { name: 'Amatista' }], charmName: 'Corazón', metalName: 'Plata' } },
    ]
    const message = makeOrderMessage(items, 68500)
    expect(message).not.toContain('celular')
    expect(message).toContain('Raíz carmesí × 2')
    expect(message).toContain('Manilla personalizada × 1')
    expect(message).toContain('28.500')
    expect(message).toContain('Howlita, Amatista')
    expect(message).toContain('68.500')
  })

  it('encodes the WhatsApp destination and safely reads malformed cart storage', () => {
    expect(whatsappUrl('+57 321 441 1674', 'Hola mundo')).toContain('wa.me/573214411674?text=')
    expect(readCart({ getItem: () => '{not json' })).toEqual([])
    expect(readCart({ getItem: () => '[1]' })).toEqual([1])
    expect(readCart({ getItem: () => 'null' })).toEqual([])
  })

  it('sums repeated accessory instances and includes all selected names in the order message', () => {
    const charms = [{ id: 'heart', price: 1000 }]
    const metals = [{ id: 'silver', price: 250 }]
    const configuration = {
      stones: [{ stoneId: 'stone', name: 'Piedra' }],
      charms: [{ id: 'heart', name: 'Corazón' }, { id: 'heart', name: 'Corazón' }],
      metals: [{ id: 'silver', name: 'Plata' }, { id: 'silver', name: 'Plata' }],
    }
    expect(braceletPrice(configuration, { basePrice: 10000 }, [{ id: 'stone', price: 500 }], metals, charms)).toBe(13000)

    const message = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 13000, quantity: 1, configuration }], 13000)
    expect(message).toContain('dijes: Corazón, Corazón')
    expect(message).toContain('bolas metálicas: Plata, Plata')

    const singleMessage = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 10000, quantity: 1, configuration: {
      stones: [], charms: [{ id: 'heart', name: 'Corazón' }], metals: [{ id: 'silver', name: 'Plata' }],
    } }], 10000)
    expect(singleMessage).toContain('dije Corazón')
    expect(singleMessage).toContain('bola Plata')
    expect(singleMessage).not.toContain('dijes: Corazón')
    expect(singleMessage).not.toContain('bolas metálicas: Plata')
  })

  it('does not charge for unknown charm or metal catalog entries', () => {
    expect(braceletPrice({ stones: [], charms: [{ id: 'missing-charm' }], metals: [{ id: 'missing-metal' }] }, { basePrice: 10000 }, [], [], [])).toBe(10000)
  })

  it('uses legacy singular accessory fields when arrays are absent', () => {
    const message = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 28000, quantity: 1, configuration: {
      stones: [], weave: 'Trenzado', thread: 'Rojo', charm: 'heart', charmName: 'Corazón', metal: 'silver', metalName: 'Plata',
    } }], 28000)
    expect(message).toContain('dije Corazón')
    expect(message).toContain('bola Plata')
    expect(braceletPrice({ stones: [], charm: 'heart', metal: 'silver' }, { basePrice: 10000 }, [], [{ id: 'silver', price: 3000 }], [{ id: 'heart', price: 15000 }])).toBe(28000)
  })

  it('treats explicit empty accessory arrays as authoritative over legacy fields', () => {
    const configuration = { stones: [], charms: [], metals: [], charm: 'heart', charmName: 'Corazón', metal: 'silver', metalName: 'Plata' }
    expect(braceletPrice(configuration, { basePrice: 10000 }, [], [{ id: 'silver', price: 3000 }], [{ id: 'heart', price: 15000 }])).toBe(10000)
    const message = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 10000, quantity: 1, configuration }], 10000)
    expect(message).not.toContain('Corazón')
    expect(message).not.toContain('Plata')
  })

  it('provides all eleven priced products and image fallbacks', () => {
    expect(PRODUCTS).toHaveLength(11)
    expect(PRODUCTS.every((product) => product.price > 0 && product.images.length > 0)).toBe(true)
  })

  it('charges twice per end pair and names each pair in custom order details', () => {
    const configuration = {
      weave: 'Trenzado', thread: 'Rojo', stones: [], charms: [], metals: [],
      tipPairs: [
        { pairId: 'tip-1', kind: 'stone', catalogId: 'howlita', name: 'Howlita' },
        { pairId: 'tip-2', kind: 'charm', catalogId: 'corazon', name: 'Corazón' },
        { pairId: 'tip-3', kind: 'metal', catalogId: 'plata', name: 'Plata' },
        { pairId: 'tip-4', kind: 'stone', catalogId: 'unknown', name: 'Desconocida' },
      ],
    }
    const charms = [{ id: 'corazon', price: 10000 }]
    expect(braceletPrice(configuration, CONFIG, STONES, METALS, charms)).toBe(CONFIG.basePrice + 2 * (STONES.find((item) => item.id === 'howlita').price + 10000 + METALS.find((item) => item.id === 'plata').price))
    const message = makeOrderMessage([{ type: 'custom', name: 'Manilla personalizada', price: 99999, quantity: 1, configuration }], 99999)
    expect(message).toContain('pares en las puntas: par de Howlita, par de Corazón, par de Plata, par de Desconocida')
  })

  it('groups inventory by item kind, catalog ID, and location with physical pair quantities', () => {
    const inventory = braceletInventory({
      stones: [{ stoneId: 'howlita' }, { stoneId: 'howlita' }],
      charms: [{ id: 'corazon' }],
      metals: [],
      tipPairs: [
        { kind: 'stone', catalogId: 'howlita', name: 'Howlita' },
        { kind: 'stone', catalogId: 'howlita', name: 'Howlita' },
        { kind: 'charm', catalogId: 'corazon', name: 'Corazón' },
        { kind: 'stone', catalogId: 'unknown', name: 'Desconocida' },
      ],
    }, STONES, METALS, CHARMS)

    expect(inventory).toEqual(expect.arrayContaining([
      { kind: 'stone', catalogId: 'howlita', location: 'center', name: 'Howlita', quantity: 2, unitPrice: 2500, subtotal: 5000 },
      { kind: 'stone', catalogId: 'howlita', location: 'tips', name: 'Howlita', quantity: 4, unitPrice: 2500, subtotal: 10000 },
      { kind: 'charm', catalogId: 'corazon', location: 'center', name: 'Corazón', quantity: 1, unitPrice: 10000, subtotal: 10000 },
      { kind: 'charm', catalogId: 'corazon', location: 'tips', name: 'Corazón', quantity: 2, unitPrice: 10000, subtotal: 20000 },
      { kind: 'stone', catalogId: 'unknown', location: 'tips', name: 'Desconocida', quantity: 2, unitPrice: null, subtotal: null },
    ]))
    expect(braceletPrice({ tipPairs: [{ kind: 'stone', catalogId: 'unknown' }] }, CONFIG, STONES, METALS, CHARMS)).toBe(CONFIG.basePrice)
  })

  it('does not price inventory rows with an unsupported item kind', () => {
    const [metal] = METALS
    const inventory = braceletInventory({
      tipPairs: [{ kind: 'unknown', catalogId: metal.id, name: 'Unknown item' }],
    }, STONES, METALS, CHARMS)

    expect(inventory).toEqual([
      { kind: 'unknown', catalogId: metal.id, location: 'tips', name: 'Unknown item', quantity: 2, unitPrice: null, subtotal: null },
    ])
  })

  it('returns no inventory rows for an empty design', () => {
    expect(braceletInventory({ stones: [], charms: [], metals: [], tipPairs: [] }, STONES, METALS, CHARMS)).toEqual([])
  })
})
