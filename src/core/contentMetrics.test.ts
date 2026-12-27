import { describe, expect, it } from 'vitest'
import {
  estimateBinaryContentLength,
  estimateEpubContentLength,
  estimateTextContentLength,
} from './contentMetrics'

describe('estimateTextContentLength', () => {
  it('UTF-8 中文按约 3 字节一个字估算', () => {
    const sample = new TextEncoder().encode('中文测试'.repeat(64))
    expect(estimateTextContentLength(300_000, sample)).toBe(100_000)
  })

  it('西文按约 6 字节一个等效词估算', () => {
    const sample = new TextEncoder().encode('hello world '.repeat(32))
    expect(estimateTextContentLength(600_000, sample)).toBe(100_000)
  })

  it('GBK 中文按约 2 字节一个字估算', () => {
    const sample = new Uint8Array([0xc4, 0xe3, 0xba, 0xc3, 0xd6, 0xd0, 0xce, 0xc4])
    expect(estimateTextContentLength(200_000, sample)).toBe(100_000)
  })

  it('空文件与异常大小都有稳定下限', () => {
    expect(estimateTextContentLength(0, new Uint8Array())).toBe(1)
    expect(estimateTextContentLength(Number.NaN, new Uint8Array())).toBe(1)
  })
})

describe('estimateEpubContentLength', () => {
  it('优先取书脊文档的未压缩文本规模', () => {
    expect(estimateEpubContentLength(600_000, 120, 2_000_000)).toBe(100_000)
  })

  it('图册按书脊页数保底，避免 XHTML 很短时被算得太薄', () => {
    expect(estimateEpubContentLength(0, 100, 20_000_000)).toBe(30_000)
  })

  it('解析不到书脊文档时回落到文件大小', () => {
    expect(estimateEpubContentLength(0, 0, 1_000_000)).toBe(250_000)
  })
})

describe('estimateBinaryContentLength', () => {
  it('PDF 等文件按四分之一字节数兜底', () => {
    expect(estimateBinaryContentLength(1_000_000)).toBe(250_000)
  })
})
