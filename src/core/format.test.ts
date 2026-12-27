/**
 * 展示格式化测试（大小 / 日期 / 进度 / 格式标签）
 */

import { describe, it, expect } from 'vitest'
import {
  formatBytes,
  formatDate,
  formatPercent,
  formatReadingTime,
  bookFormatLabel,
} from './format'

describe('formatBytes', () => {
  it('小于 1KB 用 B', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(896)).toBe('896 B')
  })

  it('KB / MB / GB 逐级换算，保留一位小数', () => {
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(161801)).toBe('158 KB')
    expect(formatBytes(1638959)).toBe('1.6 MB')
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.0 GB')
  })

  it('≥100 取整，避免出现 158.0000001', () => {
    expect(formatBytes(200 * 1024)).toBe('200 KB')
  })

  it('非法值回退「未知」', () => {
    expect(formatBytes(NaN)).toBe('未知')
    expect(formatBytes(-1)).toBe('未知')
  })
})

describe('formatDate', () => {
  it('输出 YYYY/MM/DD', () => {
    const ts = new Date(2026, 0, 5).getTime()
    expect(formatDate(ts)).toBe('2026/01/05')
  })

  it('非法值回退「未知」', () => {
    expect(formatDate(0)).toBe('未知')
    expect(formatDate(NaN)).toBe('未知')
  })
})

describe('formatPercent', () => {
  it('未读 / 已读', () => {
    expect(formatPercent(undefined)).toBe('未读')
    expect(formatPercent(0)).toBe('0%')
    expect(formatPercent(0.083)).toBe('8%')
    expect(formatPercent(1)).toBe('100%')
  })
})

describe('formatReadingTime', () => {
  it('未读 / 非法值显示「未读」', () => {
    expect(formatReadingTime(undefined)).toBe('未读')
    expect(formatReadingTime(0)).toBe('未读')
    expect(formatReadingTime(-5)).toBe('未读')
    expect(formatReadingTime(NaN)).toBe('未读')
  })

  it('不足一分钟', () => {
    expect(formatReadingTime(1)).toBe('不足 1 分钟')
    expect(formatReadingTime(59)).toBe('不足 1 分钟')
  })

  it('分钟级', () => {
    expect(formatReadingTime(60)).toBe('1 分钟')
    expect(formatReadingTime(3599)).toBe('59 分钟')
  })

  it('小时级：整小时省略分钟，否则带分钟', () => {
    expect(formatReadingTime(3600)).toBe('1 小时')
    expect(formatReadingTime(3660)).toBe('1 小时 1 分钟')
    expect(formatReadingTime(3 * 3600 + 20 * 60)).toBe('3 小时 20 分钟')
    expect(formatReadingTime(23 * 3600 + 59 * 60)).toBe('23 小时 59 分钟')
  })

  it('天级：整 24 小时省略小时', () => {
    expect(formatReadingTime(24 * 3600)).toBe('1 天')
    expect(formatReadingTime(24 * 3600 + 3600)).toBe('1 天 1 小时')
    expect(formatReadingTime(3 * 24 * 3600 + 5 * 3600)).toBe('3 天 5 小时')
  })
})

describe('bookFormatLabel', () => {
  it('按扩展名识别（CBZ 在模型里是 other，也要显示 CBZ）', () => {
    expect(bookFormatLabel('a.epub', 'epub')).toBe('EPUB')
    expect(bookFormatLabel('一念永恒.txt', 'txt')).toBe('TXT')
    expect(bookFormatLabel('comic.cbz', 'other')).toBe('CBZ')
    expect(bookFormatLabel('A.EPUB', 'epub')).toBe('EPUB')
  })

  it('未知扩展名兜底', () => {
    expect(bookFormatLabel('book.azw3', 'other')).toBe('其他')
  })
})
