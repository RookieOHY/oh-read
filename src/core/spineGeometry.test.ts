import { describe, expect, it } from 'vitest'
import {
  bookSpineSeed,
  resolveContentLength,
  spineFootprint,
  spineGeometry,
  spinePose,
} from './spineGeometry'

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
    expect(tiny.width).toBeGreaterThanOrEqual(22)
    expect(tiny.height).toBeGreaterThanOrEqual(154)
    expect(huge.width).toBeLessThanOrEqual(46)
    expect(huge.height).toBeLessThanOrEqual(200)
  })

  it('相同 hash 的书籍种子始终稳定', () => {
    expect(bookSpineSeed('same-book')).toBe(bookSpineSeed('same-book'))
    expect(bookSpineSeed('same-book')).not.toBe(bookSpineSeed('other-book'))
  })
})

describe('spinePose', () => {
  it('同一本书的姿态与间隙稳定，不随渲染次数变化', () => {
    expect(spinePose(123456)).toEqual(spinePose(123456))
  })

  it('多数书直立，同时会生成轻靠、横放与不同间隙', () => {
    const poses = Array.from({ length: 5000 }, (_, seed) => spinePose(seed))
    const kinds = new Set(poses.map(pose => pose.kind))
    const gaps = new Set(poses.map(pose => pose.gap))
    expect(kinds).toEqual(new Set(['upright', 'lean-left', 'lean-right', 'fallen']))
    expect(gaps).toEqual(new Set([0, 3, 8, 12, 16, 24]))
    expect(poses.filter(pose => pose.kind === 'upright').length).toBeGreaterThan(1000)
    expect(poses.filter(pose => pose.kind === 'fallen').length).toBeLessThan(700)
    expect(poses.every(pose => Math.abs(pose.angle) >= 3 && Math.abs(pose.angle) <= 6 || pose.angle === 0)).toBe(true)
  })
})

describe('spineFootprint', () => {
  const geometry = { width: 30, height: 180 }

  it('向左靠时为左侧留出完整斜边', () => {
    const footprint = spineFootprint(geometry, { kind: 'lean-left', angle: -6, gap: 0 })
    const extent = geometry.width * Math.cos(Math.PI / 30) + geometry.height * Math.sin(Math.PI / 30)
    expect(footprint.itemWidth).toBe(Math.ceil(extent) + 6)
    expect(footprint.transformOrigin).toBe('right bottom')
    expect(footprint.frameLeft).toBe(footprint.itemWidth - 3 - geometry.width)
  })

  it('向右靠与直立都以左边为旋转锚点', () => {
    expect(spineFootprint(geometry, { kind: 'lean-right', angle: 6, gap: 0 })).toMatchObject({
      frameLeft: 3,
      transformOrigin: 'left bottom',
      rotation: 6,
    })
    expect(spineFootprint(geometry, { kind: 'upright', angle: 0, gap: 0 })).toMatchObject({
      itemWidth: 36,
      frameLeft: 3,
      rotation: 0,
    })
  })

  it('横放书占用自身高度对应的横向宽度', () => {
    expect(spineFootprint(geometry, { kind: 'fallen', angle: 0, gap: 12 })).toEqual({
      itemWidth: 186,
      frameLeft: 183,
      transformOrigin: 'left bottom',
      rotation: -90,
    })
  })
})
