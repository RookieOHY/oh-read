/**
 * 书架置顶存取 + 排序测试
 *
 * 用内存版 localStorage stub（vi.stubGlobal）代替环境自带实现，
 * 避免 Node 22 全局 localStorage 方法集不全导致的偶发失败。
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { loadPinned, savePinned, sortPinnedFirst } from './pins'

/** 与 Web Storage API 对齐的内存实现（测试专用） */
class MemoryStorage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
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

const books = [
  { id: 'a' },
  { id: 'b' },
  { id: 'c' },
  { id: 'd' },
]

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

describe('pins（置顶状态存取）', () => {
  it('未保存时返回空数组', () => {
    expect(loadPinned()).toEqual([])
  })

  it('保存后能读回', () => {
    savePinned(['a', 'c'])
    expect(loadPinned()).toEqual(['a', 'c'])
  })

  it('保存时去重', () => {
    savePinned(['a', 'a', 'b'])
    expect(loadPinned()).toEqual(['a', 'b'])
  })

  it('坏数据（非 JSON / 非字符串数组）回退为空数组', () => {
    localStorage.setItem('oread.pinned.books', '{broken')
    expect(loadPinned()).toEqual([])

    localStorage.setItem('oread.pinned.books', JSON.stringify([1, 'a', null]))
    expect(loadPinned()).toEqual(['a'])
  })
})

describe('sortPinnedFirst（置顶优先排序）', () => {
  it('置顶书籍移到最前，组内顺序保持不变', () => {
    expect(sortPinnedFirst(books, ['c', 'b']).map(b => b.id)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('没有置顶时返回顺序相同的副本', () => {
    const sorted = sortPinnedFirst(books, [])
    expect(sorted).not.toBe(books)
    expect(sorted.map(b => b.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('忽略已不存在的置顶 id', () => {
    expect(sortPinnedFirst(books, ['zzz']).map(b => b.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('不修改原数组', () => {
    const original = [...books]
    sortPinnedFirst(books, ['d'])
    expect(books).toEqual(original)
  })
})
