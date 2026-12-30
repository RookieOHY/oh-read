import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SIDEBAR_ICON_STYLE,
  loadSidebarIconStyle,
  normalizeSidebarIconStyle,
  saveSidebarIconStyle,
  SIDEBAR_ICON_STYLE_OPTIONS,
  SIDEBAR_ICON_STYLE_STORAGE_KEY,
  type SidebarIconStyle,
} from './sidebarIconStyle'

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

describe('侧边栏图标样式选项', () => {
  it('经典线性 / 手作徽章两档，id 唯一且都有中文名', () => {
    expect(SIDEBAR_ICON_STYLE_OPTIONS).toHaveLength(2)
    const ids = SIDEBAR_ICON_STYLE_OPTIONS.map(option => option.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['linear', 'crafted'])
    for (const option of SIDEBAR_ICON_STYLE_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0)
    }
  })

  it('默认是手作徽章', () => {
    expect(DEFAULT_SIDEBAR_ICON_STYLE).toBe('crafted')
  })
})

describe('侧边栏图标样式读取与清洗', () => {
  it('合法值保留，非法值回落默认', () => {
    expect(normalizeSidebarIconStyle('linear')).toBe('linear')
    expect(normalizeSidebarIconStyle('crafted')).toBe('crafted')
    expect(normalizeSidebarIconStyle('rounded')).toBe(DEFAULT_SIDEBAR_ICON_STYLE)
    expect(normalizeSidebarIconStyle(null)).toBe(DEFAULT_SIDEBAR_ICON_STYLE)
  })

  it('保存后读回；坏数据回落默认', () => {
    const style: SidebarIconStyle = 'linear'
    saveSidebarIconStyle(style)
    expect(localStorage.getItem(SIDEBAR_ICON_STYLE_STORAGE_KEY)).toBe(style)
    expect(loadSidebarIconStyle()).toBe(style)

    localStorage.setItem(SIDEBAR_ICON_STYLE_STORAGE_KEY, '{bad')
    expect(loadSidebarIconStyle()).toBe(DEFAULT_SIDEBAR_ICON_STYLE)
    localStorage.removeItem(SIDEBAR_ICON_STYLE_STORAGE_KEY)
    expect(loadSidebarIconStyle()).toBe(DEFAULT_SIDEBAR_ICON_STYLE)
  })

  it('localStorage 抛错时仍返回默认', () => {
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadSidebarIconStyle()).toBe(DEFAULT_SIDEBAR_ICON_STYLE)
    spy.mockRestore()
  })
})
