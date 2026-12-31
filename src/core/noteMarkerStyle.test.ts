import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_NOTE_MARKER_STYLE,
  loadNoteMarkerStyle,
  NOTE_MARKER_STYLE_OPTIONS,
  NOTE_MARKER_STYLE_STORAGE_KEY,
  normalizeNoteMarkerStyle,
  saveNoteMarkerStyle,
  type NoteMarkerStyle,
} from './noteMarkerStyle'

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

describe('写想法标记样式选项', () => {
  it('四档样式 id 唯一且都有中文名与说明', () => {
    expect(NOTE_MARKER_STYLE_OPTIONS).toHaveLength(4)
    const ids = NOTE_MARKER_STYLE_OPTIONS.map(option => option.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['glyph', 'box', 'round', 'ink'])
    for (const option of NOTE_MARKER_STYLE_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0)
      expect(option.hint.length).toBeGreaterThan(0)
    }
  })

  it('默认是方框', () => {
    expect(DEFAULT_NOTE_MARKER_STYLE).toBe('box')
  })
})

describe('写想法标记样式读取与清洗', () => {
  it('合法值保留，非法值回落默认', () => {
    for (const option of NOTE_MARKER_STYLE_OPTIONS) {
      expect(normalizeNoteMarkerStyle(option.id)).toBe(option.id)
    }
    expect(normalizeNoteMarkerStyle('underline')).toBe(DEFAULT_NOTE_MARKER_STYLE)
    expect(normalizeNoteMarkerStyle(null)).toBe(DEFAULT_NOTE_MARKER_STYLE)
    expect(normalizeNoteMarkerStyle(42)).toBe(DEFAULT_NOTE_MARKER_STYLE)
  })

  it('保存后读回；坏数据回落默认', () => {
    const style: NoteMarkerStyle = 'ink'
    saveNoteMarkerStyle(style)
    expect(localStorage.getItem(NOTE_MARKER_STYLE_STORAGE_KEY)).toBe(style)
    expect(loadNoteMarkerStyle()).toBe(style)

    localStorage.setItem(NOTE_MARKER_STYLE_STORAGE_KEY, '{bad')
    expect(loadNoteMarkerStyle()).toBe(DEFAULT_NOTE_MARKER_STYLE)
    localStorage.removeItem(NOTE_MARKER_STYLE_STORAGE_KEY)
    expect(loadNoteMarkerStyle()).toBe(DEFAULT_NOTE_MARKER_STYLE)
  })

  it('localStorage 抛错时仍返回默认', () => {
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadNoteMarkerStyle()).toBe(DEFAULT_NOTE_MARKER_STYLE)
    spy.mockRestore()
  })
})
