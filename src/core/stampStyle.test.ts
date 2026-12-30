import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_STAMP_STYLE,
  formatStampDate,
  loadStampStyle,
  normalizeStampStyle,
  saveStampStyle,
  STAMP_STYLE_OPTIONS,
  STAMP_STYLE_STORAGE_KEY,
  type StampStyleId,
} from './stampStyle'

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
})

describe('已读章印样式选项', () => {
  it('暖白 / 朱砂共 6 种样式，id 唯一且都有中文名', () => {
    expect(STAMP_STYLE_OPTIONS).toHaveLength(6)
    const ids = STAMP_STYLE_OPTIONS.map(option => option.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual([
      'ivory-vertical',
      'ivory-horizontal',
      'ivory-round',
      'vermilion-vertical',
      'vermilion-horizontal',
      'vermilion-solid',
    ])
    for (const option of STAMP_STYLE_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0)
    }
  })

  it('默认是暖白竖排', () => {
    expect(DEFAULT_STAMP_STYLE).toBe('ivory-vertical')
  })
})

describe('已读章印样式读取与清洗', () => {
  it('合法值保留，非法值回落默认', () => {
    expect(normalizeStampStyle('vermilion-round')).toBe(DEFAULT_STAMP_STYLE)
    expect(normalizeStampStyle(null)).toBe(DEFAULT_STAMP_STYLE)
    expect(normalizeStampStyle('ivory-round')).toBe('ivory-round')
  })

  it('保存后读回；坏数据回落默认', () => {
    const style: StampStyleId = 'vermilion-horizontal'
    saveStampStyle(style)
    expect(localStorage.getItem(STAMP_STYLE_STORAGE_KEY)).toBe(style)
    expect(loadStampStyle()).toBe(style)

    localStorage.setItem(STAMP_STYLE_STORAGE_KEY, '{bad')
    expect(loadStampStyle()).toBe(DEFAULT_STAMP_STYLE)
    localStorage.removeItem(STAMP_STYLE_STORAGE_KEY)
    expect(loadStampStyle()).toBe(DEFAULT_STAMP_STYLE)
  })

  it('localStorage 抛错时读取回落默认、保存不抛错', () => {
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadStampStyle()).toBe(DEFAULT_STAMP_STYLE)
    getSpy.mockRestore()

    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => saveStampStyle('vermilion-solid')).not.toThrow()
    expect(warn).toHaveBeenCalled()
    setSpy.mockRestore()
    warn.mockRestore()
  })
})

describe('章印日期格式', () => {
  it('格式化为 YYYY.MM.DD（本地日期，补零）', () => {
    const ts = new Date(2026, 0, 5, 12, 30).getTime()
    expect(formatStampDate(ts)).toBe('2026.01.05')
    expect(formatStampDate(new Date(2026, 11, 30, 0, 0).getTime())).toBe('2026.12.30')
  })

  it('非法或缺失时间返回空串', () => {
    expect(formatStampDate(0)).toBe('')
    expect(formatStampDate(-1)).toBe('')
    expect(formatStampDate(Number.NaN)).toBe('')
    expect(formatStampDate(Number.POSITIVE_INFINITY)).toBe('')
  })
})
