/**
 * 读完书籍评分存取测试
 *
 * 用内存版 localStorage stub（vi.stubGlobal）代替环境实现，
 * 覆盖正常读写、更新、清洗与坏数据回退。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BOOK_REVIEWS_STORAGE_KEY,
  BOOK_REVIEW_COMMENT_MAX,
  loadBookReviews,
  normalizeBookReviews,
  normalizeReviewComment,
  normalizeStarRating,
  saveBookReviews,
  upsertBookReview,
} from './bookReviews'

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

describe('bookReviews（评分数据存取）', () => {
  it('未保存时返回空映射', () => {
    expect(loadBookReviews()).toEqual({})
  })

  it('保存后能读回，并保留多本书', () => {
    const reviews = upsertBookReview(
      upsertBookReview({}, 'book-a', 4, '  很喜欢  ', 100),
      'book-b',
      5,
      '',
      200,
    )
    saveBookReviews(reviews)
    expect(loadBookReviews()).toEqual({
      'book-a': { stars: 4, comment: '很喜欢', updatedAt: 100 },
      'book-b': { stars: 5, comment: '', updatedAt: 200 },
    })
  })

  it('再次提交会覆盖同一本书的评分，且不修改原映射', () => {
    const original = upsertBookReview({}, 'book-a', 2, '一般', 100)
    const next = upsertBookReview(original, 'book-a', 5, '读完改观了', 200)
    expect(original['book-a']).toEqual({ stars: 2, comment: '一般', updatedAt: 100 })
    expect(next['book-a']).toEqual({ stars: 5, comment: '读完改观了', updatedAt: 200 })
  })

  it('评论超长时截断到上限', () => {
    const long = '字'.repeat(BOOK_REVIEW_COMMENT_MAX + 20)
    const next = upsertBookReview({}, 'book-a', 3, long, 1)
    expect(next['book-a'].comment).toHaveLength(BOOK_REVIEW_COMMENT_MAX)
  })

  it('坏 JSON / 非对象回退为空映射', () => {
    localStorage.setItem(BOOK_REVIEWS_STORAGE_KEY, '{broken')
    expect(loadBookReviews()).toEqual({})
    expect(normalizeBookReviews(null)).toEqual({})
    expect(normalizeBookReviews([])).toEqual({})
    expect(normalizeBookReviews('nope')).toEqual({})
  })

  it('清洗条目：丢弃非法星级，补齐评论与时间戳', () => {
    const raw = {
      good: { stars: 5, comment: '  好书  ', updatedAt: 12 },
      noTime: { stars: 3, comment: 42 },
      zero: { stars: 0, comment: 'x' },
      tooMany: { stars: 6, comment: 'x' },
      decimal: { stars: 3.5, comment: 'x' },
      stringStar: { stars: '4', comment: 'x' },
      notObject: 'x',
      '   ': { stars: 4, comment: 'x' },
    }
    expect(normalizeBookReviews(raw)).toEqual({
      good: { stars: 5, comment: '好书', updatedAt: 12 },
      noTime: { stars: 3, comment: '', updatedAt: 0 },
    })
  })

  it('星级与评论的规范化函数拒绝非法输入', () => {
    expect(normalizeStarRating(1)).toBe(1)
    expect(normalizeStarRating(5)).toBe(5)
    expect(normalizeStarRating(0)).toBeNull()
    expect(normalizeStarRating(6)).toBeNull()
    expect(normalizeStarRating(2.5)).toBeNull()
    expect(normalizeStarRating('3')).toBeNull()
    expect(normalizeReviewComment('  hi  ')).toBe('hi')
    expect(normalizeReviewComment(null)).toBe('')
  })
})
