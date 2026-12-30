import { describe, expect, it } from 'vitest'
import {
  postageStampFor,
  STAMP_INKS,
  STAMP_LABELS,
  STAMP_MOTIFS,
  type StampMotifId,
} from './postageStamp'

describe('读完纪念邮票生成', () => {
  it('同一 hash 永远得到同一枚邮票', () => {
    expect(postageStampFor('wheelhash-1')).toEqual(postageStampFor('wheelhash-1'))
    expect(postageStampFor('abc')).not.toEqual(postageStampFor('abd'))
  })

  it('字段都在合法集合内，面值是两位数字 02–99', () => {
    for (let i = 0; i < 120; i++) {
      const spec = postageStampFor(`seed-${i}`)
      expect(STAMP_MOTIFS).toContain(spec.motif)
      expect(STAMP_INKS).toContain(spec.ink)
      expect(STAMP_LABELS).toContain(spec.label)
      expect(spec.denomination).toMatch(/^(0[2-9]|[1-9]\d)$/)
    }
  })

  it('跨多本书能出现多种图案与印色，不会全挤在同一款', () => {
    const motifs = new Set<StampMotifId>()
    const inks = new Set<string>()
    const labels = new Set<string>()
    for (let i = 0; i < 80; i++) {
      const spec = postageStampFor(`book-${i}`)
      motifs.add(spec.motif)
      inks.add(spec.ink)
      labels.add(spec.label)
    }
    expect(motifs.size).toBe(STAMP_MOTIFS.length)
    expect(inks.size).toBe(STAMP_INKS.length)
    expect(labels.size).toBe(STAMP_LABELS.length)
  })
})
