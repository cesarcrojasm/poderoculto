import { describe, expect, it } from 'vitest'
import { personalizationImage } from './personalizationImages'

describe('personalizationImage', () => {
  it('always prefers the photo uploaded in the admin panel, even for stones that also have a sample illustration', () => {
    expect(personalizationImage('piedras', 'jaspe-amarillo', 'Jaspe amarillo', 'https://example.com/real-photo.png'))
      .toBe('https://example.com/real-photo.png')
    expect(personalizationImage('bolas', 'plata', 'Plata', 'https://example.com/real-photo.png'))
      .toBe('https://example.com/real-photo.png')
  })

  it('falls back to the local sample illustration for known stones or metals with no uploaded photo', () => {
    expect(personalizationImage('piedras', 'jaspe-amarillo', 'Jaspe amarillo', null))
      .toBe('/personalizacion/piedras/jaspe-amarillo.svg')
    expect(personalizationImage('piedras', 'bead-17', 'Cuenta traslúcida', null))
      .toBe('/personalizacion/piedras/cuenta-translucida.svg')
    expect(personalizationImage('piedras', 'amatista', 'Amatista', null))
      .toBe('/personalizacion/piedras/amatista.svg')
    expect(personalizationImage('bolas', 'plata', 'Plata', null))
      .toBe('/personalizacion/bolas/plata.svg')
  })

  it('preserves uploaded images for unknown options and falls back when absent', () => {
    expect(personalizationImage('piedras', 'nueva-piedra', 'Nueva piedra', 'https://example.com/custom.webp'))
      .toBe('https://example.com/custom.webp')
    expect(personalizationImage('piedras', 'nueva-piedra', 'Nueva piedra', null))
      .toBe('/personalizacion/piedras/nueva-piedra.svg')
  })
})
