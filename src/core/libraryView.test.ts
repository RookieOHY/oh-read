import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bookReadingStatus,
  filterBooksByStatus,
  isNewBook,
  loadLibraryView,
  normalizeLibraryView,
  saveLibraryView,
} from './libraryView'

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

describe('书架视图偏好', () => {
  it('默认封面网格，非法值回落 grid', () => {
    expect(loadLibraryView()).toBe('grid')
    expect(normalizeLibraryView('list')).toBe('list')
    expect(normalizeLibraryView('cards')).toBe('cards')
    expect(normalizeLibraryView('shelf')).toBe('shelf')
    expect(normalizeLibraryView('grid')).toBe('grid')
    expect(normalizeLibraryView('table')).toBe('grid')
    expect(normalizeLibraryView(null)).toBe('grid')
  })

  it('保存后可读回列表视图', () => {
    saveLibraryView('list')
    expect(loadLibraryView()).toBe('list')
    saveLibraryView('grid')
    expect(loadLibraryView()).toBe('grid')
    saveLibraryView('cards')
    expect(loadLibraryView()).toBe('cards')
    saveLibraryView('shelf')
    expect(loadLibraryView()).toBe('shelf')
  })
})

describe('阅读状态与筛选', () => {
  it('按进度阈值划分未读 / 在读 / 已读完', () => {
    expect(bookReadingStatus(undefined)).toBe('unread')
    expect(bookReadingStatus(0)).toBe('unread')
    expect(bookReadingStatus(0.001)).toBe('unread')
    expect(bookReadingStatus(0.002)).toBe('reading')
    expect(bookReadingStatus(0.5)).toBe('reading')
    expect(bookReadingStatus(0.998)).toBe('reading')
    expect(bookReadingStatus(0.999)).toBe('finished')
    expect(bookReadingStatus(NaN)).toBe('unread')
  })

  it('筛选保持原顺序，all 返回新数组', () => {
    const books = [{ hash: 'a' }, { hash: 'b' }, { hash: 'c' }, { hash: 'd' }]
    const progress = { a: 0, b: 0.4, c: 1, d: 0.999 }
    expect(filterBooksByStatus(books, progress, 'all')).toEqual(books)
    expect(filterBooksByStatus(books, progress, 'all')).not.toBe(books)
    expect(filterBooksByStatus(books, progress, 'unread')).toEqual([{ hash: 'a' }])
    expect(filterBooksByStatus(books, progress, 'reading')).toEqual([{ hash: 'b' }])
    expect(filterBooksByStatus(books, progress, 'finished')).toEqual([
      { hash: 'c' },
      { hash: 'd' },
    ])
  })
})

describe('isNewBook', () => {
  it('7 天内导入视为新增，超过或时间戳无效则不是', () => {
    const now = 1_000_000_000
    expect(isNewBook({ addedAt: now - 1000 }, now)).toBe(true)
    expect(isNewBook({ addedAt: now - 8 * 24 * 60 * 60 * 1000 }, now)).toBe(false)
    expect(isNewBook({ addedAt: 0 }, now)).toBe(false)
  })
})
