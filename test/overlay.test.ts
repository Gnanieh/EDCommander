import { describe, expect, it } from 'vitest'
import { BLOCK_IDS, BLOCKS, PRESETS, presetOf, sanitizeLayout } from '../src/shared/overlay'

const preset = (name: string) => PRESETS.find((p) => p.name === name)!.blocks

describe('overlay blocks and presets', () => {
  it('lists the blocks in the default order', () => {
    expect(BLOCK_IDS).toEqual(['warnings', 'compass', 'fuel', 'cargo', 'mining', 'legal', 'jump', 'route', 'mission', 'sample', 'bio', 'unbanked'])
    expect(BLOCKS.jump).toBe('Next jump')
    expect(BLOCKS.mining).toBe('Mining')
  })

  it('has Default with every block, and the other presets as agreed', () => {
    expect(preset('Default')).toEqual(BLOCK_IDS)
    expect(preset('Exploring')).toEqual(['warnings', 'compass', 'fuel', 'jump', 'route', 'sample', 'bio', 'unbanked'])
    expect(preset('Combat')).toEqual(['warnings', 'fuel', 'legal', 'mission', 'unbanked'])
    expect(preset('Mining')).toEqual(['warnings', 'cargo', 'mining', 'fuel', 'mission', 'legal'])
  })

  it('keeps every preset valid: known blocks, each once', () => {
    for (const p of PRESETS) expect(sanitizeLayout(p.blocks)).toEqual(p.blocks)
  })
})

describe('sanitizeLayout', () => {
  it('gives the default when nothing is saved or the value is not a list', () => {
    for (const v of [undefined, null, 'fuel', 3, { 0: 'fuel' }]) expect(sanitizeLayout(v)).toEqual(BLOCK_IDS)
  })

  it('returns a copy, so changing it leaves the default alone', () => {
    const a = sanitizeLayout(undefined)
    a.pop()
    expect(sanitizeLayout(undefined)).toHaveLength(12)
    expect(preset('Default')).toHaveLength(12)
  })

  it('leaves a layout saved before the mining block as it was', () => {
    const saved = [
      ['warnings', 'compass', 'fuel', 'cargo', 'legal', 'jump', 'route', 'mission', 'sample', 'bio', 'unbanked'],
      ['warnings', 'cargo', 'fuel', 'mission', 'legal']
    ]
    for (const x of saved) expect(sanitizeLayout(x)).toEqual(x)
  })

  it('keeps the order and drops unknown ids, non-strings and repeats', () => {
    expect(sanitizeLayout(['unbanked', 'fuel', 'shields', 7, null, { id: 'cargo' }, 'fuel', 'FUEL', 'legal'])).toEqual(['unbanked', 'fuel', 'legal'])
  })

  it('does not take object keys such as toString or __proto__ as blocks', () => {
    expect(sanitizeLayout(['toString', '__proto__', 'constructor', 'bio'])).toEqual(['bio'])
  })

  it('keeps an empty list: every block hidden', () => {
    expect(sanitizeLayout([])).toEqual([])
  })
})

describe('presetOf', () => {
  it('names the preset that matches exactly', () => {
    for (const p of PRESETS) expect(presetOf(p.blocks)).toBe(p.name)
  })

  it('finds none when the order, a block or the length differs', () => {
    expect(presetOf(['fuel', 'warnings', 'legal', 'mission', 'unbanked'])).toBeUndefined()
    expect(presetOf(['warnings', 'fuel', 'legal', 'mission'])).toBeUndefined()
    expect(presetOf([...preset('Combat'), 'bio'])).toBeUndefined()
    expect(presetOf([])).toBeUndefined()
  })
})
