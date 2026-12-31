/**
 * 标注数据模型测试
 *
 * 覆盖三件容易出错的事：
 *   1. 书签不带颜色 / 高亮默认黄色 —— kind 决定字段，调用方不能绕过
 *   2. withNote / withColor 只在值真变时推进 updatedAt（否则列表每次渲染都跳顺序）
 *   3. isUsableAnnotation 挡掉坏记录（缺 CFI 的条目画不出来也跳不动）
 */

import { describe, it, expect } from 'vitest'
import {
  HIGHLIGHT_COLORS,
  createAnnotation,
  getHighlightColor,
  isUsableAnnotation,
  sortAnnotations,
  withColor,
  withNote,
} from './annotations'

const base = {
  hash: 'hash-1',
  value: 'epubcfi(/6/2!/1:0,/1:4)',
}

describe('createAnnotation', () => {
  it('高亮默认黄色、马克笔样式，带时间戳与空笔记', () => {
    const a = createAnnotation({ ...base, kind: 'highlight', now: 1000 })
    expect(a.style).toBe('marker')
    expect(a.color).toBe('yellow')
    expect(a.note).toBe('')
    expect(a.createdAt).toBe(1000)
    expect(a.updatedAt).toBe(1000)
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('线条类画笔默认用品牌紫，荧光笔默认用黄色，书签不涂色', () => {
    const squiggly = createAnnotation({ ...base, kind: 'highlight', style: 'squiggly', now: 1 })
    expect(squiggly.style).toBe('squiggly')
    expect(squiggly.color).toBe('purple')
    const dashed = createAnnotation({ ...base, kind: 'highlight', style: 'dashed', now: 1 })
    expect(dashed.color).toBe('purple')
    const note = createAnnotation({ ...base, kind: 'highlight', style: 'note', now: 1 })
    expect(note.style).toBe('note')
    expect(note.color).toBe('purple')
    const highlighter = createAnnotation({
      ...base,
      kind: 'highlight',
      style: 'highlighter',
      now: 1,
    })
    expect(highlighter.color).toBe('yellow')
    const bookmark = createAnnotation({ ...base, kind: 'bookmark', color: 'purple', now: 1 })
    expect(bookmark.color).toBeNull()
  })

  it('同一次 now 让 createdAt 与 updatedAt 相等', () => {
    const a = createAnnotation({ ...base, kind: 'highlight', now: 42 })
    expect(a.createdAt).toBe(a.updatedAt)
  })

  it('每次调用都是新 id', () => {
    const a = createAnnotation({ ...base, kind: 'highlight', now: 1 })
    const b = createAnnotation({ ...base, kind: 'highlight', now: 1 })
    expect(a.id).not.toBe(b.id)
  })
})

describe('withNote / withColor', () => {
  const ann = createAnnotation({ ...base, kind: 'highlight', now: 100 })

  it('内容没变时返回原对象，updatedAt 不推进', () => {
    const same = withNote(ann, '', 999)
    expect(same).toBe(ann)
    const sameColor = withColor(ann, 'yellow', 999)
    expect(sameColor).toBe(ann)
  })

  it('内容变了才推进 updatedAt', () => {
    const noted = withNote(ann, '这里要重读', 500)
    expect(noted.note).toBe('这里要重读')
    expect(noted.updatedAt).toBe(500)
    // createdAt 不动
    expect(noted.createdAt).toBe(100)

    const recolored = withColor(noted, 'pink', 600)
    expect(recolored.color).toBe('pink')
    expect(recolored.updatedAt).toBe(600)
    // 不改入参（React 状态更新依赖不可变）
    expect(ann.note).toBe('')
  })
})

describe('getHighlightColor', () => {
  it('未知 id 回落到黄色，坏数据不炸 UI', () => {
    expect(getHighlightColor('nope').id).toBe('yellow')
    expect(getHighlightColor(null).id).toBe('yellow')
    expect(getHighlightColor(undefined).id).toBe('yellow')
  })

  it('色板明暗两套都有值，且 id 唯一', () => {
    const ids = HIGHLIGHT_COLORS.map(c => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of HIGHLIGHT_COLORS) {
      expect(c.light).toMatch(/^#/)
      expect(c.dark).toMatch(/^#/)
    }
  })
})

describe('sortAnnotations', () => {
  it('最近更新的在前', () => {
    const list = [
      { updatedAt: 10 },
      { updatedAt: 30 },
      { updatedAt: 20 },
    ]
    expect(sortAnnotations(list).map(x => x.updatedAt)).toEqual([30, 20, 10])
  })

  it('稳定排序：同一时刻的相对顺序不被打乱', () => {
    const list = [
      { id: 'a', updatedAt: 5 },
      { id: 'b', updatedAt: 5 },
      { id: 'c', updatedAt: 5 },
    ]
    expect(sortAnnotations(list).map(x => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('不改入参', () => {
    const list = [{ updatedAt: 1 }, { updatedAt: 2 }]
    sortAnnotations(list)
    expect(list.map(x => x.updatedAt)).toEqual([1, 2])
  })
})

describe('isUsableAnnotation', () => {
  it('合法的高亮与书签都能过', () => {
    expect(isUsableAnnotation(createAnnotation({ ...base, kind: 'highlight' }))).toBe(true)
    expect(isUsableAnnotation(createAnnotation({ ...base, kind: 'bookmark' }))).toBe(true)
  })

  it('缺 CFI / hash / id 的记录直接丢弃', () => {
    const good = createAnnotation({ ...base, kind: 'highlight' })
    expect(isUsableAnnotation({ ...good, value: '' })).toBe(false)
    expect(isUsableAnnotation({ ...good, hash: '' })).toBe(false)
    expect(isUsableAnnotation({ ...good, id: undefined })).toBe(false)
  })

  it('kind 不在白名单的记录丢弃（旧版本/手改数据）', () => {
    const good = createAnnotation({ ...base, kind: 'highlight' })
    expect(isUsableAnnotation({ ...good, kind: 'note' })).toBe(false)
  })

  it('null / 非对象不炸', () => {
    expect(isUsableAnnotation(null)).toBe(false)
    expect(isUsableAnnotation('x')).toBe(false)
    expect(isUsableAnnotation(42)).toBe(false)
  })
})
