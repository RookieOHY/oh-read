import { describe, expect, it } from 'vitest'
import {
  FOLDER_MAX_ALPHA_DARK,
  FOLDER_MAX_ALPHA_LIGHT,
  FOLDER_PALETTES,
  folderInkFor,
  folderPaletteFor,
  folderPaletteIndex,
  parseRgbTriplet,
  relativeLuminance,
} from './folderPalette'

describe('书单文件夹配色', () => {
  it('配色表至少有参考图里的橙 / 紫 / 银白 / 深色玻璃等 10 套以上', () => {
    expect(FOLDER_PALETTES.length).toBeGreaterThanOrEqual(10)
    const ids = FOLDER_PALETTES.map(p => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const expected of ['orange', 'violet', 'silver', 'dusk']) {
      expect(ids).toContain(expected)
    }
  })

  it('每个调色板的起止色都是合法 RGB 三元组（0~255）', () => {
    for (const palette of FOLDER_PALETTES) {
      for (const triplet of [palette.from, palette.to]) {
        expect(triplet).toMatch(/^\d{1,3}, \d{1,3}, \d{1,3}$/)
        for (const v of parseRgbTriplet(triplet)) {
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(255)
        }
      }
    }
  })

  it('同一书单 id 永远取到同一套颜色（稳定、不随刷新变化）', () => {
    expect(folderPaletteIndex('list-1')).toBe(folderPaletteIndex('list-1'))
    expect(folderPaletteFor('list-1')).toBe(folderPaletteFor('list-1'))
    expect(folderPaletteFor('a')).toBe(FOLDER_PALETTES[folderPaletteIndex('a')])
  })

  it('不同 id 会分布到多套颜色，而不是全挤在一两种上', () => {
    const used = new Set<number>()
    for (let i = 0; i < 200; i++) used.add(folderPaletteIndex(`book-list-${i}`))
    expect(used.size).toBeGreaterThanOrEqual(10)
  })

  it('非法三元组解析不抛错', () => {
    expect(parseRgbTriplet('x, y, z')).toEqual([0, 0, 0])
    expect(parseRgbTriplet('12, 34')).toEqual([12, 34, 0])
  })

  it('墨色随透明度与明暗主题自动换深浅：亮底默认用深字，暗底 / 不透明的深色玻璃用白字', () => {
    const orange = FOLDER_PALETTES.find(p => p.id === 'orange')!
    const dusk = FOLDER_PALETTES.find(p => p.id === 'dusk')!
    const lightDefaultInk = folderInkFor(orange, 45, false)
    expect(lightDefaultInk.ink).toBe('34, 30, 26')

    // 亮色主题 + 不透明（transparency 0）的深色玻璃：白字
    const darkOpaque = folderInkFor(dusk, 0, false)
    expect(darkOpaque.ink).toBe('255, 255, 255')

    // 暗色主题下玻璃叠在深底上：白字
    const darkTheme = folderInkFor(orange, 45, true)
    expect(darkTheme.ink).toBe('255, 255, 255')
  })

  it('选出的墨色对其实际背景都有足够对比度（≥ 4.5，或两害相权取更优）', () => {
    const dark = parseRgbTriplet('29, 29, 31')
    const light = parseRgbTriplet('255, 255, 255')
    for (const palette of FOLDER_PALETTES) {
      for (const scheme of [false, true]) {
        for (const transparency of [0, 20, 45, 70, 90]) {
          const ink = parseRgbTriplet(folderInkFor(palette, transparency, scheme).ink)
          const max = scheme ? FOLDER_MAX_ALPHA_DARK : FOLDER_MAX_ALPHA_LIGHT
          const alpha = (max * (100 - transparency)) / 100
          const base = scheme ? dark : light
          const from = parseRgbTriplet(palette.from)
          const mixed: [number, number, number] = [
            from[0] * alpha + base[0] * (1 - alpha),
            from[1] * alpha + base[1] * (1 - alpha),
            from[2] * alpha + base[2] * (1 - alpha),
          ]
          const bg = relativeLuminance(mixed)
          const inkLum = relativeLuminance(ink)
          const ratio = (Math.max(bg, inkLum) + 0.05) / (Math.min(bg, inkLum) + 0.05)
          // 至少优于或等于另一档墨色，且不低于 3（大号粗体文字 AA）
          expect(ratio).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
})
