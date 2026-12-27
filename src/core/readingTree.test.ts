/**
 * 读树核心逻辑测试
 *
 * 重点守住三件事：
 *   1. 一片叶子 = 一本读完过的书，读完后回翻不能掉叶子；
 *   2. 叶子顺序按首次读完时间增长，新书只追加，已有叶子不挪位；
 *   3. 摆位 / 颜色稳定、落在画布内，旧版已读完进度能补上完成印记。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookMetaLite } from './Book'
import {
  LEAF_SLOTS,
  TREE_BRANCHES,
  TREE_VIEWBOX,
  backfillCompletionStamps,
  collectFinishedBooks,
  leafPlacement,
  nearestTreePoint,
  smoothBranchPath,
} from './readingTree'
import { loadProgress, saveProgress } from './progress'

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

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

function liteBook(id: string, hash: string, addedAt = 0): BookMetaLite {
  return {
    id,
    hash,
    title: id,
    author: '',
    format: 'txt',
    cover: null,
    fileName: `${id}.txt`,
    addedAt,
  }
}

describe('collectFinishedBooks', () => {
  it('只收读完过的书，并按首次读完时间从早到晚分配叶子序号', () => {
    const books = [
      liteBook('reading', 'h-reading'),
      liteBook('legacy-finished', 'h-legacy'),
      liteBook('marked-reread', 'h-marked'),
      liteBook('finished', 'h-finished'),
      liteBook('no-progress', 'h-none'),
    ]
    const entries = collectFinishedBooks(
      books,
      {
        'h-reading': { overall: 0.5, updatedAt: 999 },
        // 旧数据没有 finishedAt，但 overall 已经越过读完阈值
        'h-legacy': { overall: 0.999, updatedAt: 200 },
        // 读完后回翻到 20%：finishedAt 让它仍然留在树上
        'h-marked': { overall: 0.2, updatedAt: 500, finishedAt: 100 },
        'h-finished': { overall: 1, updatedAt: 400, finishedAt: 300 },
      },
    )
    expect(entries.map(entry => entry.book.id)).toEqual([
      'marked-reread',
      'legacy-finished',
      'finished',
    ])
    expect(entries.map(entry => entry.finishedAt)).toEqual([100, 200, 300])
    expect(entries.map(entry => entry.leafIndex)).toEqual([0, 1, 2])
  })

  it('没有合法完成时间时用 now 兜底，不会产生 NaN 排序', () => {
    const entries = collectFinishedBooks(
      [liteBook('a', 'h-a')],
      { 'h-a': { overall: 1, updatedAt: 0 } },
      777,
    )
    expect(entries[0].finishedAt).toBe(777)
  })

  it('相同读完时间按导入时间与 id 稳定排序', () => {
    const entries = collectFinishedBooks(
      [liteBook('b', 'h-b', 20), liteBook('c', 'h-c', 10), liteBook('a', 'h-a', 20)],
      {
        'h-a': { overall: 1, updatedAt: 5, finishedAt: 100 },
        'h-b': { overall: 1, updatedAt: 5, finishedAt: 100 },
        'h-c': { overall: 1, updatedAt: 5, finishedAt: 100 },
      },
    )
    expect(entries.map(entry => entry.book.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('backfillCompletionStamps', () => {
  it('给旧版已读完进度补上 finishedAt（沿用原 updatedAt），不动未读完的进度', () => {
    // 直接写 raw：旧版本没有 finishedAt
    localStorage.setItem(
      'oread.progress.h-old',
      JSON.stringify({ index: 9, fraction: 1, overall: 0.999, updatedAt: 1234 }),
    )
    localStorage.setItem(
      'oread.progress.h-reading',
      JSON.stringify({ index: 2, fraction: 0.2, overall: 0.2, updatedAt: 2222 }),
    )

    backfillCompletionStamps(9000)

    expect(loadProgress('h-old')?.finishedAt).toBe(1234)
    expect(loadProgress('h-reading')?.finishedAt).toBeUndefined()
  })
})

describe('读树摆位', () => {
  it('同一本书的摆位可复现，且都在 6 档绿色范围内', () => {
    const first = leafPlacement(7, 'book-hash')
    const second = leafPlacement(7, 'book-hash')
    expect(first).toEqual(second)
    expect(first.tone).toBeGreaterThanOrEqual(0)
    expect(first.tone).toBeLessThanOrEqual(5)
    expect(first.scale).toBeGreaterThanOrEqual(0.88)
    expect(first.scale).toBeLessThanOrEqual(1.07)
  })

  it('前 48 片叶子各自占据一个固定叶位，不重叠', () => {
    const points = new Set<string>()
    for (let index = 0; index < LEAF_SLOTS.length; index++) {
      const placement = leafPlacement(index, `hash-${index}`)
      points.add(`${placement.x},${placement.y}`)
    }
    expect(points.size).toBe(LEAF_SLOTS.length)
  })

  it('第 49 片起仍在画布内，长出的新叶不会让旧叶挪位', () => {
    const oldLeaf = leafPlacement(0, 'first-book')
    for (let index = LEAF_SLOTS.length; index < LEAF_SLOTS.length + 60; index++) {
      const placement = leafPlacement(index, `hash-${index}`)
      expect(placement.x).toBeGreaterThanOrEqual(18)
      expect(placement.x).toBeLessThanOrEqual(TREE_VIEWBOX.width - 18)
      expect(placement.y).toBeGreaterThanOrEqual(18)
      expect(placement.y).toBeLessThanOrEqual(474)
      expect(Number.isFinite(placement.angle)).toBe(true)
      // 叶位恰好落在枝条上时不需要画嫩枝；其余叶位必须带一小段细枝
      expect(typeof placement.stemPath).toBe('string')
    }
    expect(leafPlacement(0, 'first-book')).toEqual(oldLeaf)
  })

  it('主枝平滑路径、最近枝点和默认细枝路径均可生成', () => {
    expect(TREE_BRANCHES.length).toBeGreaterThan(8)
    const path = smoothBranchPath(TREE_BRANCHES[0].points)
    expect(path.startsWith('M ')).toBe(true)
    expect(path).toContain('C ')
    const attach = nearestTreePoint(369, 62)
    expect(attach.x).toBeCloseTo(369, 0)
    expect(attach.y).toBeCloseTo(64, 0)
    expect(leafPlacement(0).stemPath).toContain('Q')
  })
})

describe('读树数据与进度写入联动', () => {
  it('saveProgress 自动留下完成印记，collectFinishedBooks 能直接识别', () => {
    saveProgress('h-live', { index: 10, fraction: 1, overall: 0.999, updatedAt: 10 })
    const progress = loadProgress('h-live')
    expect(progress?.finishedAt).toBeTypeOf('number')
    const entries = collectFinishedBooks([liteBook('live', 'h-live')], { 'h-live': progress! })
    expect(entries).toHaveLength(1)
    expect(entries[0].book.id).toBe('live')
  })
})
