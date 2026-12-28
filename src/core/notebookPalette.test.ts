import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_NOTEBOOK_PALETTE,
  loadNotebookPalette,
  NOTEBOOK_PALETTE_OPTIONS,
  NOTEBOOK_PALETTE_STORAGE_KEY,
  normalizeNotebookPalette,
  notebookColorOption,
  notebookPaletteCssVars,
  saveNotebookPalette,
  type NotebookPalette,
} from './notebookPalette'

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

describe('手帐配色选项', () => {
  it('提供 6 个以上的圆形色块选项，id 唯一且都有亮/暗两套颜色', () => {
    expect(NOTEBOOK_PALETTE_OPTIONS.length).toBeGreaterThanOrEqual(6)
    const ids = NOTEBOOK_PALETTE_OPTIONS.map(option => option.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const option of NOTEBOOK_PALETTE_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0)
      expect(option.swatch).toMatch(/^#[0-9a-f]{6}$/i)
      for (const value of [
        option.coverLight.a,
        option.coverLight.b,
        option.coverDark.a,
        option.coverDark.b,
        option.accentLight,
        option.accentDark,
        option.dateLight,
        option.dateDark,
        option.lineLight,
        option.lineDark,
      ]) {
        expect(value.length).toBeGreaterThan(0)
      }
    }
  })

  it('默认配色为产品紫', () => {
    expect(DEFAULT_NOTEBOOK_PALETTE).toEqual({
      cover: 'purple',
      pageNumber: 'purple',
      date: 'purple',
    })
    expect(notebookColorOption('purple').label).toBe('产品紫')
  })
})

describe('手帐配色读取与清洗', () => {
  it('三个位置各自缺失或非法时回落默认值，合法值保留', () => {
    expect(normalizeNotebookPalette(null)).toEqual(DEFAULT_NOTEBOOK_PALETTE)
    expect(normalizeNotebookPalette('purple')).toEqual(DEFAULT_NOTEBOOK_PALETTE)
    expect(
      normalizeNotebookPalette({ cover: 'rust', pageNumber: 'amber', date: 'nope' }),
    ).toEqual({
      cover: 'rust',
      pageNumber: 'amber',
      date: 'purple',
    })
  })

  it('保存后读回；坏数据回落默认', () => {
    const palette: NotebookPalette = { cover: 'indigo', pageNumber: 'pine', date: 'rose' }
    saveNotebookPalette(palette)
    expect(JSON.parse(localStorage.getItem(NOTEBOOK_PALETTE_STORAGE_KEY) ?? '{}')).toEqual(palette)
    expect(loadNotebookPalette()).toEqual(palette)

    localStorage.setItem(NOTEBOOK_PALETTE_STORAGE_KEY, '{bad')
    expect(loadNotebookPalette()).toEqual(DEFAULT_NOTEBOOK_PALETTE)
    localStorage.removeItem(NOTEBOOK_PALETTE_STORAGE_KEY)
    expect(loadNotebookPalette()).toEqual(DEFAULT_NOTEBOOK_PALETTE)
  })
})

describe('手帐配色 → CSS 变量', () => {
  it('三个位置各取各的颜色：书壳 / 页码 / 日期互不干扰', () => {
    const vars = notebookPaletteCssVars({
      cover: 'pine',
      pageNumber: 'amber',
      date: 'rose',
    })
    const pine = notebookColorOption('pine')
    const amber = notebookColorOption('amber')
    const rose = notebookColorOption('rose')

    expect(vars['--nb-cover-a-light']).toBe(pine.coverLight.a)
    expect(vars['--nb-cover-b-light']).toBe(pine.coverLight.b)
    expect(vars['--nb-cover-a-dark']).toBe(pine.coverDark.a)
    expect(vars['--nb-cover-b-dark']).toBe(pine.coverDark.b)

    expect(vars['--nb-page-mark-light']).toBe(amber.accentLight)
    expect(vars['--nb-page-mark-dark']).toBe(amber.accentDark)
    expect(vars['--nb-accent-light']).toBe(amber.accentLight)
    expect(vars['--nb-note-line-light']).toBe(amber.lineLight)

    expect(vars['--nb-date-light']).toBe(rose.dateLight)
    expect(vars['--nb-date-dark']).toBe(rose.dateDark)
  })

  it('默认（紫）与现有样式兼容', () => {
    const vars = notebookPaletteCssVars(DEFAULT_NOTEBOOK_PALETTE)
    expect(vars['--nb-cover-a-light']).toBe('#7a2fa8')
    expect(vars['--nb-cover-b-light']).toBe('#4c1d70')
    expect(vars['--nb-page-mark-light']).toBe('#7c5a99')
    expect(vars['--nb-date-light']).toBe('#7c5a99')
    expect(vars['--nb-cover-a-dark']).toBe('#7c4aa4')
  })
})
