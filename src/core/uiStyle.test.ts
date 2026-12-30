import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyUiStyle,
  DEFAULT_PIXEL_PALETTE,
  DEFAULT_UI_STYLE,
  loadPixelPalette,
  loadUiStyle,
  normalizePixelPalette,
  normalizeUiStyle,
  PIXEL_PALETTE_OPTIONS,
  PIXEL_PALETTE_STORAGE_KEY,
  savePixelPalette,
  saveUiStyle,
  UI_STYLE_OPTIONS,
  UI_STYLE_STORAGE_KEY,
  type PixelPalette,
  type UiStyle,
} from './uiStyle'

class MemoryStorage {
  private map = new Map<string, string>()
  get length(): number {
    return this.map.size
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value)
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  clear(): void {
    this.map.clear()
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
  delete document.documentElement.dataset.uiStyle
  delete document.documentElement.dataset.uiPalette
})

describe('界面风格选项', () => {
  it('像素 / 经典两档，id 唯一', () => {
    expect(UI_STYLE_OPTIONS.map(option => option.id)).toEqual(['pixel', 'classic'])
  })

  it('像素配色两档：松绿 / 紫墨', () => {
    expect(PIXEL_PALETTE_OPTIONS.map(option => option.id)).toEqual(['pine', 'plum'])
    for (const option of PIXEL_PALETTE_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0)
    }
  })

  it('默认是像素风 + 松绿', () => {
    expect(DEFAULT_UI_STYLE).toBe('pixel')
    expect(DEFAULT_PIXEL_PALETTE).toBe('pine')
  })
})

describe('界面风格读取与清洗', () => {
  it('合法值保留，非法值回落默认', () => {
    expect(normalizeUiStyle('classic')).toBe('classic')
    expect(normalizeUiStyle('pixel')).toBe('pixel')
    expect(normalizeUiStyle('neon')).toBe(DEFAULT_UI_STYLE)
    expect(normalizeUiStyle(null)).toBe(DEFAULT_UI_STYLE)
    expect(normalizePixelPalette('plum')).toBe('plum')
    expect(normalizePixelPalette('neon')).toBe(DEFAULT_PIXEL_PALETTE)
  })

  it('保存后读回；坏数据回落默认', () => {
    const style: UiStyle = 'classic'
    saveUiStyle(style)
    expect(localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBe(style)
    expect(loadUiStyle()).toBe(style)

    const palette: PixelPalette = 'plum'
    savePixelPalette(palette)
    expect(localStorage.getItem(PIXEL_PALETTE_STORAGE_KEY)).toBe(palette)
    expect(loadPixelPalette()).toBe(palette)

    localStorage.setItem(UI_STYLE_STORAGE_KEY, '{bad')
    localStorage.removeItem(PIXEL_PALETTE_STORAGE_KEY)
    expect(loadUiStyle()).toBe(DEFAULT_UI_STYLE)
    expect(loadPixelPalette()).toBe(DEFAULT_PIXEL_PALETTE)
  })

  it('localStorage 抛错时仍返回默认', () => {
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadUiStyle()).toBe(DEFAULT_UI_STYLE)
    expect(loadPixelPalette()).toBe(DEFAULT_PIXEL_PALETTE)
    spy.mockRestore()
  })

  it('applyUiStyle 写到 html 的 data 属性', () => {
    applyUiStyle('pixel', 'plum')
    expect(document.documentElement.dataset.uiStyle).toBe('pixel')
    expect(document.documentElement.dataset.uiPalette).toBe('plum')
    applyUiStyle('classic')
    expect(document.documentElement.dataset.uiStyle).toBe('classic')
    expect(document.documentElement.dataset.uiPalette).toBe(DEFAULT_PIXEL_PALETTE)
  })
})
