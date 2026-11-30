/**
 * 目录页码估算测试
 */

import { describe, it, expect } from 'vitest'
import {
  BYTES_PER_PAGE,
  CHARS_PER_PAGE,
  estimateTotalPages,
  pageOfFraction,
  pageAtPosition,
  baseHref,
  buildPageListIndex,
} from './pageNumber'

describe('estimateTotalPages', () => {
  it('按字节估算（EPUB）：2.5MB → 1000 页', () => {
    expect(estimateTotalPages(BYTES_PER_PAGE * 1000)).toBe(1000)
  })

  it('按字符估算（TXT）：与字节用不同分母', () => {
    expect(estimateTotalPages(CHARS_PER_PAGE * 300, 'chars')).toBe(300)
    // 同样数值按字节算会小很多，确保单位没写反
    expect(estimateTotalPages(CHARS_PER_PAGE * 300, 'bytes')).toBeLessThan(300)
  })

  it('Moby-Dick 量级（约 1.2MB 正文）落在几百页', () => {
    const pages = estimateTotalPages(1_200_000)
    expect(pages).toBeGreaterThan(300)
    expect(pages).toBeLessThan(700)
  })

  it('非法输入返回 1 页而不是 NaN', () => {
    expect(estimateTotalPages(0)).toBe(1)
    expect(estimateTotalPages(-5)).toBe(1)
    expect(estimateTotalPages(Number.NaN)).toBe(1)
  })
})

describe('pageOfFraction', () => {
  it('书首是第 1 页', () => {
    expect(pageOfFraction(0, 400)).toBe(1)
  })

  it('比例换算后钳在最后一页', () => {
    expect(pageOfFraction(1, 400)).toBe(400)
    expect(pageOfFraction(1.5, 400)).toBe(400)
  })

  it('单调不减', () => {
    const pages = [0, 0.1, 0.25, 0.5, 0.75, 0.99].map(f => pageOfFraction(f, 500))
    for (let i = 1; i < pages.length; i++) expect(pages[i]).toBeGreaterThanOrEqual(pages[i - 1])
  })

  it('0~1 之外与非法值不抛错', () => {
    expect(pageOfFraction(-1, 100)).toBe(1)
    expect(pageOfFraction(Number.NaN, 100)).toBe(1)
    expect(pageOfFraction(0.5, Number.NaN)).toBe(1)
  })
})

describe('baseHref', () => {
  it('去掉 fragment', () => {
    expect(baseHref('text/ch1.xhtml#p3')).toBe('text/ch1.xhtml')
  })

  it('没有 fragment 时原样返回', () => {
    expect(baseHref('text/ch1.xhtml')).toBe('text/ch1.xhtml')
  })

  it('目录分组标题没有 href 时返回空串（不能抛异常）', () => {
    // 真实书籍的目录里「第四部」「附录」这类分节标题常常没有链接，
    // 之前这里直接 href.indexOf 会让整个阅读器崩掉
    expect(baseHref(null)).toBe('')
    expect(baseHref(undefined)).toBe('')
    expect(baseHref('')).toBe('')
  })
})

describe('buildPageListIndex', () => {
  it('href → 页码，同文件只取第一个锚点', () => {
    const map = buildPageListIndex([
      { label: '1', href: 'ch1.xhtml#p1' },
      { label: '2', href: 'ch1.xhtml#p2' },
      { label: '3', href: 'ch2.xhtml#p1' },
    ])
    expect(map.get('ch1.xhtml')).toBe(1)
    expect(map.get('ch2.xhtml')).toBe(3)
  })

  it('非数字 label（如 Cover）被跳过', () => {
    const map = buildPageListIndex([
      { label: 'Cover', href: 'cover.xhtml' },
      { label: '7', href: 'ch1.xhtml' },
    ])
    expect(map.has('cover.xhtml')).toBe(false)
    expect(map.get('ch1.xhtml')).toBe(7)
  })

  it('pageList 缺失时返回空索引', () => {
    expect(buildPageListIndex(undefined).size).toBe(0)
    expect(buildPageListIndex([]).size).toBe(0)
  })
})

describe('pageAtPosition', () => {
  const fractions = [0, 0.2, 0.5, 1]

  it('没有真实锚点时 = 目录用的同一套估算（章节开头与目录页码一致）', () => {
    const at = pageAtPosition({
      sectionIndex: 1,
      fraction: 0,
      fractions,
      anchors: new Map(),
      totalPages: 100,
    })
    expect(at).toEqual({ page: 21, total: 100 })
    expect(at.page).toBe(pageOfFraction(fractions[1], 100))
  })

  it('章内按比例推进，不会跳到下一章', () => {
    const at = pageAtPosition({
      sectionIndex: 1,
      fraction: 0.5,
      fractions,
      anchors: new Map(),
      totalPages: 100,
    })
    // 0.2 + (0.5-0.2)*0.5 = 0.35 → floor(0.35*100)+1 = 36，仍在第 2 章的页区间里
    expect(at.page).toBe(36)
    expect(at.page).toBeGreaterThan(21)
    expect(at.page).toBeLessThan(51)
  })

  it('真实锚点：两个锚点之间线性插值', () => {
    const anchors = new Map([
      [1, 50],
      [2, 200],
    ])
    const start = pageAtPosition({ sectionIndex: 1, fraction: 0, fractions, anchors, totalPages: 400 })
    expect(start.page).toBe(50)
    const mid = pageAtPosition({ sectionIndex: 1, fraction: 0.5, fractions, anchors, totalPages: 400 })
    expect(mid.page).toBe(125) // 0.2 → 0.35 是 0.2~0.5 的一半 → 50 + 0.5*(200-50)
    const end = pageAtPosition({ sectionIndex: 2, fraction: 0, fractions, anchors, totalPages: 400 })
    expect(end.page).toBe(200)
  })

  it('真实锚点：最后一个锚点之后按剩余体量推进，且不越过总量', () => {
    const anchors = new Map([[2, 200]])
    const at = pageAtPosition({ sectionIndex: 3, fraction: 0.5, fractions, anchors, totalPages: 400 })
    expect(at.page).toBeGreaterThan(200)
    expect(at.page).toBeLessThanOrEqual(at.total)
  })

  it('锚点之前的位置退回估算，不倒退到 0', () => {
    const anchors = new Map([[3, 300]])
    const at = pageAtPosition({ sectionIndex: 0, fraction: 0, fractions, anchors, totalPages: 400 })
    expect(at.page).toBe(1)
    expect(at.total).toBeGreaterThanOrEqual(300)
  })

  it('非法输入不会产生 NaN', () => {
    const at = pageAtPosition({
      sectionIndex: 1,
      fraction: Number.NaN,
      fractions,
      anchors: new Map(),
      totalPages: Number.NaN,
    })
    expect(Number.isFinite(at.page)).toBe(true)
    expect(at.total).toBeGreaterThanOrEqual(1)
  })
})
