import { describe, expect, it } from 'vitest'
import { BRACELET_POSITION_GAP, repositionBraceletElement } from './braceletLayout'

describe('bracelet layout', () => {
  it('allows neighboring pieces to move closer while keeping a small minimum gap', () => {
    const result = repositionBraceletElement([
      { key: 'first', position: 0.4 },
      { key: 'second', position: 0.7 },
    ], 'first', 0.699)
    const gap = result[1].position - result[0].position

    expect(gap).toBeCloseTo(BRACELET_POSITION_GAP)
    expect(gap).toBeLessThan(0.075)
  })

  it('moves a piece across neighbors and maintains spacing within track bounds', () => {
    const result = repositionBraceletElement([
      { key: 'left', position: 0.5 },
      { key: 'middle', position: 0.5 },
      { key: 'right', position: 0.5 },
    ], 'right', 0)
    expect(result.map((item) => item.key)).toEqual(['right', 'left', 'middle'])
    expect(result[0].position).toBe(0)
    expect(result[1].position - result[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP)
    expect(result[2].position - result[1].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP - 1e-10)
    expect(result.every((item) => item.position >= 0 && item.position <= 1)).toBe(true)
  })

  it('clamps a drag to leave room for every piece and leaves unknown keys unchanged', () => {
    const elements = [{ key: 'a', position: 0.2 }, { key: 'b', position: 0.8 }]
    const movedToEnd = repositionBraceletElement(elements, 'a', 1)
    expect(movedToEnd[1].position).toBe(1)
    expect(movedToEnd[1].position - movedToEnd[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP - 1e-10)
    expect(repositionBraceletElement(elements, 'missing', 0.4)).toEqual(elements)
  })

  it('lets a piece cross its single neighbor', () => {
    const result = repositionBraceletElement([{ key: 'left', position: 0.2 }, { key: 'right', position: 0.8 }], 'left', 0.9)
    expect(result.map((element) => element.key)).toEqual(['right', 'left'])
    expect(result[1].position - result[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP)
  })

  it('lets a piece cross a neighbor during a continuous drag in either direction', () => {
    let elements = [{ key: 'bola', position: 0.3 }, { key: 'dije', position: 0.7 }]
    for (let target = 0.3; target < 0.7; target += 0.01) {
      elements = repositionBraceletElement(elements, 'bola', target)
    }
    expect(elements.find((item) => item.key === 'dije').position).toBeCloseTo(0.7)

    elements = repositionBraceletElement(elements, 'bola', 0.7)
    for (let target = 0.71; target < 1; target += 0.01) {
      elements = repositionBraceletElement(elements, 'bola', target)
    }
    elements = repositionBraceletElement(elements, 'bola', 1)
    expect(elements.map((item) => item.key)).toEqual(['dije', 'bola'])
    expect(elements[1].position - elements[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP - 1e-10)

    for (let target = 1; target > 0.7; target -= 0.01) {
      elements = repositionBraceletElement(elements, 'bola', target)
    }
    elements = repositionBraceletElement(elements, 'bola', 0.6)
    expect(elements.map((item) => item.key)).toEqual(['bola', 'dije'])
    expect(elements.every((item) => item.position >= 0 && item.position <= 1)).toBe(true)
    expect(elements[1].position - elements[0].position).toBeGreaterThanOrEqual(BRACELET_POSITION_GAP - 1e-10)
  })

  it('allows a continuously dragged item to pass three neighbors in small pointer steps', () => {
    let elements = [
      { key: 'a', position: 0.15 },
      { key: 'b', position: 0.4 },
      { key: 'c', position: 0.65 },
      { key: 'd', position: 0.9 },
    ]
    for (let position = 0.65; position > 0; position -= 0.01) {
      elements = repositionBraceletElement(elements, 'd', position)
    }
    elements = repositionBraceletElement(elements, 'd', 0)
    expect(elements.map((element) => element.key)).toEqual(['d', 'a', 'b', 'c'])
    expect(elements.every((element) => element.position >= 0 && element.position <= 1)).toBe(true)
    expect(elements.slice(1).every((element, index) => element.position - elements[index].position >= BRACELET_POSITION_GAP - 1e-10)).toBe(true)
  })

  it('keeps each end cord spaced by pair identity independently from center pieces', () => {
    const center = repositionBraceletElement([{ key: 'stone-1', position: 0.5 }], 'stone-1', 0.5)
    let pairs = []
    for (let index = 0; index < 14; index += 1) {
      pairs = repositionBraceletElement([...pairs, { key: `pair-${index}`, position: 0.5 }], `pair-${index}`, 0.5)
    }
    expect(center).toEqual([{ key: 'stone-1', position: 0.5 }])
    expect(pairs).toHaveLength(14)
    expect(pairs.every((pair, index) => index === 0 || pair.position - pairs[index - 1].position >= BRACELET_POSITION_GAP - 1e-10)).toBe(true)
    expect(pairs.every((pair) => pair.position >= 0 && pair.position <= 1)).toBe(true)
  })
})
