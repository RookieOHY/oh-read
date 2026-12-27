import { describe, expect, it } from 'vitest'
import { bookSpineSeed, resolveContentLength, spineGeometry } from './spineGeometry'

describe('resolveContentLength', () => {
  it('优先使用导入时保存的等效字数', () => {
    expect(resolveContentLength({ contentLength: 320_000, fileSize: 9_000_000 })).toBe(320_000)
  })

  it('旧记录回落到文件大小，非法值使用普通单本默认值', () => {
    expect(resolveContentLength({ fileSize: 2_000_000 })).toBe(500_000)
    expect(resolveContentLength({ contentLength: Number.NaN, fileSize: 0 })).toBe(50_000)
  })
})

describe('spineGeometry', () => {
  const seed = 12345

  it('内容越多，书脊越厚、越高', () => {
    const short = spineGeometry(seed, 30_000)
    const medium = spineGeometry(seed, 300_000)
    const long = spineGeometry(seed, 2_000_000)
    expect(short.width).toBeLessThan(medium.width)
    expect(medium.width).toBeLessThan(long.width)
    expect(short.height).toBeLessThan(medium.height)
    expect(medium.height).toBeLessThan(long.height)
  })

  it('厚度与高度有上下限，超大合集不会撑破书架', () => {
    const tiny = spineGeometry(seed, 1)
    const huge = spineGeometry(seed, 50_000_000)
    expect(tiny.width).toBeGreaterThanOrEqual(30)
    expect(tiny.height).toBeGreaterThanOrEqual(154)
    expect(huge.width).toBeLessThanOrEqual(66)
    expect(huge.height).toBeLessThanOrEqual(200)
  })

  it('相同 hash 的书籍种子始终稳定', () => {
    expect(bookSpineSeed('same-book')).toBe(bookSpineSeed('same-book'))
    expect(bookSpineSeed('same-book')).not.toBe(bookSpineSeed('other-book'))
  })
})
