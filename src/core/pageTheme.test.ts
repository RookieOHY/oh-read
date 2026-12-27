import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildPageThemeCss,
  loadPageTheme,
  normalizePageTheme,
  PAGE_THEME_OPTIONS,
  PAGE_THEME_STORAGE_KEY,
  savePageTheme,
} from './pageTheme'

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

describe('页主题偏好', () => {
  it('三档选项：默认 / 纸张 / 类纸', () => {
    expect(PAGE_THEME_OPTIONS.map(o => o.value)).toEqual(['default', 'paper', 'kraft'])
    expect(PAGE_THEME_OPTIONS.map(o => o.label)).toEqual(['默认', '纸张', '类纸'])
  })

  it('非法值回落 default，合法值原样返回', () => {
    expect(normalizePageTheme('paper')).toBe('paper')
    expect(normalizePageTheme('kraft')).toBe('kraft')
    expect(normalizePageTheme('default')).toBe('default')
    expect(normalizePageTheme('paperish')).toBe('default')
    expect(normalizePageTheme(null)).toBe('default')
    expect(normalizePageTheme(42)).toBe('default')
  })

  it('保存后读回；未保存时默认 default', () => {
    expect(loadPageTheme()).toBe('default')
    savePageTheme('paper')
    expect(localStorage.getItem(PAGE_THEME_STORAGE_KEY)).toBe('paper')
    expect(loadPageTheme()).toBe('paper')
    savePageTheme('kraft')
    expect(loadPageTheme()).toBe('kraft')
  })
})

describe('章节 iframe 的纸面样式', () => {
  it('默认主题不注入任何规则（保持原有外观）', () => {
    expect(buildPageThemeCss('default')).toBe('')
    expect(buildPageThemeCss(undefined)).toBe('')
    expect(buildPageThemeCss(null)).toBe('')
  })

  it('纸张 / 类纸都把 html、body 背景设为透明并统一墨色（带 !important）', () => {
    const paper = buildPageThemeCss('paper')
    expect(paper).toMatch(/html,\s*body\s*\{[^}]*background:\s*transparent\s*!important/)
    expect(paper).toMatch(/html,\s*body\s*\{[^}]*color:\s*#37302a\s*!important/)
    expect(paper).toContain('body, body *')
    expect(paper).toContain('color: #37302a !important')

    const kraft = buildPageThemeCss('kraft')
    expect(kraft).toMatch(/html,\s*body\s*\{[^}]*background:\s*transparent\s*!important/)
    expect(kraft).toMatch(/html,\s*body\s*\{[^}]*color:\s*#2f2214\s*!important/)
    expect(kraft).toContain('body, body *')
    expect(kraft).toContain('color: #2f2214 !important')

    // 两个主题的墨色不同，互不串用
    expect(paper).not.toContain('#2f2214')
    expect(kraft).not.toContain('#37302a')
  })
})
