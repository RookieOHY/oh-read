import { describe, expect, it } from 'vitest'
import type { Annotation } from './annotations'
import type { BookReview } from './bookReviews'
import {
  collectNoteHighlights,
  countWrittenNotes,
  formatNoteClock,
  formatNoteDay,
  formatNoteLongDate,
  groupNoteHighlights,
  noteBookActivity,
  paginateNoteEntries,
} from './noteBook'

function annotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: 'a1',
    hash: 'book-a',
    kind: 'highlight',
    value: 'cfi',
    style: 'marker',
    color: 'yellow',
    note: '',
    excerpt: '原文',
    label: '第一章',
    createdAt: 100,
    updatedAt: 100,
    ...overrides,
  }
}

describe('随记手帐：数据整理', () => {
  it('只收纳划线，不把书签算进随记', () => {
    const bookmark = annotation({ id: 'b1', kind: 'bookmark', createdAt: 1 })
    const highlight = annotation({ id: 'h1', createdAt: 2 })
    expect(collectNoteHighlights([bookmark, highlight]).map(item => item.id)).toEqual(['h1'])
  })

  it('按划线时间从早到晚排序，同一时刻按 id 稳定兜底', () => {
    const input = [
      annotation({ id: 'c', createdAt: 300 }),
      annotation({ id: 'b', createdAt: 200 }),
      annotation({ id: 'a', createdAt: 200 }),
    ]
    expect(collectNoteHighlights(input).map(item => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('按书籍 hash 分组，并保持每组时间顺序', () => {
    const grouped = groupNoteHighlights([
      annotation({ id: 'b2', hash: 'book-b', createdAt: 300 }),
      annotation({ id: 'a2', hash: 'book-a', createdAt: 200 }),
      annotation({ id: 'a1', hash: 'book-a', createdAt: 100 }),
      annotation({ id: 'a-bookmark', hash: 'book-a', kind: 'bookmark', createdAt: 50 }),
    ])
    expect(Object.keys(grouped).sort()).toEqual(['book-a', 'book-b'])
    expect(grouped['book-a'].map(item => item.id)).toEqual(['a1', 'a2'])
    expect(grouped['book-b'].map(item => item.id)).toEqual(['b2'])
  })

  it('只统计真正写了内容的随记', () => {
    const highlights = [
      annotation({ id: 'a', note: '想法' }),
      annotation({ id: 'b', note: '   \n ' }),
      annotation({ id: 'c', note: '' }),
    ]
    expect(countWrittenNotes(highlights)).toBe(1)
  })

  it('最近活动时间取评论与划线变更时间的最大值', () => {
    const review: BookReview = { stars: 5, comment: '', updatedAt: 500 }
    const highlights = [
      annotation({ createdAt: 100, updatedAt: 900 }),
      annotation({ createdAt: 300, updatedAt: 300 }),
    ]
    expect(noteBookActivity(highlights, review)).toBe(900)
    expect(noteBookActivity([], review)).toBe(500)
    expect(noteBookActivity([], undefined)).toBe(0)
  })
})

describe('随记手帐：时间格式', () => {
  const ts = new Date(2025, 8, 14, 9, 5).getTime()

  it('按本地时区格式化日期与时刻', () => {
    expect(formatNoteDay(ts)).toBe('2025.09.14')
    expect(formatNoteClock(ts)).toBe('09:05')
    expect(formatNoteLongDate(ts)).toBe('2025年9月14日')
  })

  it('无效时间返回空串，不显示 1970 或 NaN', () => {
    expect(formatNoteDay(0)).toBe('')
    expect(formatNoteClock(Number.NaN)).toBe('')
    expect(formatNoteLongDate(-1)).toBe('')
  })
})

describe('随记手帐：按测量高度分页', () => {
  it('单页放不下时按顺序换页，并计入条目间距', () => {
    const pages = paginateNoteEntries(['a', 'b', 'c'], [100, 100, 80], 220, 20)
    expect(pages).toEqual([['a', 'b'], ['c']])
  })

  it('刚好等于可用高度时不提前换页', () => {
    expect(paginateNoteEntries(['a', 'b'], [100, 100], 220, 20)).toEqual([['a', 'b']])
  })

  it('单条高于整页时独占一页，其余条目继续排', () => {
    const pages = paginateNoteEntries(['big', 'small'], [500, 80], 300, 20)
    expect(pages).toEqual([['big'], ['small']])
  })

  it('测不到高度或不传页高时也不丢条目', () => {
    expect(paginateNoteEntries(['a', 'b'], [Number.NaN, -5], 100, 20)).toEqual([['a', 'b']])
    expect(paginateNoteEntries(['a', 'b'], [100, 100], 0, 20)).toEqual([['a', 'b']])
    expect(paginateNoteEntries([], [], 100, 20)).toEqual([])
  })
})
