import { describe, expect, it } from 'vitest'
import {
  buildCoverBackdrop,
  DEFAULT_COVER_PALETTE,
  paletteFromImageData,
} from './coverPalette'

describe('paletteFromImageData', () => {
  it('从彩色封面中提取主色，并把底部压暗供白字使用', () => {
    const pixels = new Uint8ClampedArray([
      42, 156, 104, 255,
      45, 152, 100, 255,
      248, 249, 250, 255,
      8, 8, 8, 255,
    ])
    const palette = paletteFromImageData(pixels, 2, 2)
    expect(palette.top).not.toBe(DEFAULT_COVER_PALETTE.top)
    expect(palette.top).toMatch(/^rgb\(/)
    expect(palette.bottom).toMatch(/^rgb\(/)
  })

  it('全是白纸黑字时回落到品牌紫兜底', () => {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255,
      0, 0, 0, 255,
      240, 240, 240, 255,
      12, 12, 12, 255,
    ])
    expect(paletteFromImageData(pixels, 2, 2)).toEqual(DEFAULT_COVER_PALETTE)
  })
})

describe('buildCoverBackdrop', () => {
  it('三段颜色都进入背景渐变', () => {
    const bg = buildCoverBackdrop({
      top: 'rgb(1 2 3)',
      mid: 'rgb(4 5 6)',
      bottom: 'rgb(7 8 9)',
    })
    expect(bg).toContain('rgb(1 2 3)')
    expect(bg).toContain('rgb(4 5 6)')
    expect(bg).toContain('rgb(7 8 9)')
    expect(bg).toContain('radial-gradient')
    expect(bg).toContain('linear-gradient')
  })
})
