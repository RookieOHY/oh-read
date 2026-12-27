/**
 * 阅读节律汇总测试
 *
 * 关注：
 *   1. 7 天 / 30 天 / 季度（90 天）/ 年度（365 天）的滚动窗口边界（含今天）
 *   2. 峰值按累计秒数取最大，并列时取天数多者，再并列取较早小时
 *   3. 时段划分与 HH:00 文案
 *   4. 空数据 / 未来日期 / 窗口外数据不计入
 */

import { describe, expect, it, vi } from 'vitest'
import {
  formatClockHour,
  periodOfHour,
  rhythmRangeDays,
  summarizeReadingRhythm,
} from './readingRhythm'
import type { HourlyReadingStats } from './readingStats'

class MemoryStorage {
  private map = new Map<string, string>()
  get length(): number {
    return this.map.size
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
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

// 汇总函数本身不读 localStorage，但 import 的模块里可能间接依赖，稳妥 stub
vi.stubGlobal('localStorage', new MemoryStorage())

/** 用 小时 → 秒 的映射构造一天的 24 桶 */
function buckets(byHour: Record<number, number>): number[] {
  const arr = new Array<number>(24).fill(0)
  for (const [hour, seconds] of Object.entries(byHour)) arr[Number(hour)] = seconds
  return arr
}

const NOW = new Date(2026, 11, 28, 12, 0, 0).getTime()

describe('periodOfHour / formatClockHour', () => {
  it('五个时段的边界小时', () => {
    expect(periodOfHour(4)).toBe('夜里')
    expect(periodOfHour(5)).toBe('清晨')
    expect(periodOfHour(8)).toBe('清晨')
    expect(periodOfHour(9)).toBe('上午')
    expect(periodOfHour(11)).toBe('上午')
    expect(periodOfHour(12)).toBe('午后')
    expect(periodOfHour(17)).toBe('午后')
    expect(periodOfHour(18)).toBe('傍晚')
    expect(periodOfHour(20)).toBe('傍晚')
    expect(periodOfHour(21)).toBe('夜里')
    expect(periodOfHour(22)).toBe('夜里')
    expect(periodOfHour(23)).toBe('夜里')
    expect(periodOfHour(0)).toBe('夜里')
  })

  it('超出 0–23 的小时归一后取时段', () => {
    expect(periodOfHour(28)).toBe('夜里')
    expect(periodOfHour(-2)).toBe('夜里')
    expect(periodOfHour(-8)).toBe('午后')
  })

  it('HH:00 补零', () => {
    expect(formatClockHour(0)).toBe('00:00')
    expect(formatClockHour(5)).toBe('05:00')
    expect(formatClockHour(22)).toBe('22:00')
    expect(formatClockHour(23)).toBe('23:00')
  })
})

describe('rhythmRangeDays', () => {
  it('四档窗口天数', () => {
    expect(rhythmRangeDays('7d')).toBe(7)
    expect(rhythmRangeDays('30d')).toBe(30)
    expect(rhythmRangeDays('quarter')).toBe(90)
    expect(rhythmRangeDays('year')).toBe(365)
  })
})

describe('summarizeReadingRhythm 窗口', () => {
  const hourly: HourlyReadingStats = {
    '2025-12-28': buckets({ 22: 1000 }), // 365 天窗口之外，但在 366 天保留期内
    '2025-12-29': buckets({ 22: 1 }), // 年度窗口最早一天
    '2026-09-29': buckets({ 22: 10 }), // 季度窗口之外
    '2026-09-30': buckets({ 22: 100 }), // 季度窗口最早一天
    '2026-11-28': buckets({ 22: 1000 }), // 30 天窗口之外
    '2026-11-29': buckets({ 22: 1000 }), // 30 天窗口最早一天
    '2026-12-21': buckets({ 22: 1000 }), // 7 天窗口之外
    '2026-12-22': buckets({ 22: 1000 }), // 7 天窗口最早一天
    '2026-12-28': buckets({ 21: 2000, 22: 2000 }), // 今天
    '2026-12-29': buckets({ 22: 99_999 }), // 未来日期不计
  }

  it('7 天：含今天与前 6 天，不含更早与未来', () => {
    const summary = summarizeReadingRhythm(hourly, '7d', NOW)
    expect(summary.windowDays).toBe(7)
    expect(summary.totalSeconds).toBe(5000)
    expect(summary.activeDays).toBe(2)
  })

  it('30 天：含今天与前 29 天', () => {
    const summary = summarizeReadingRhythm(hourly, '30d', NOW)
    expect(summary.windowDays).toBe(30)
    expect(summary.totalSeconds).toBe(7000)
    expect(summary.activeDays).toBe(4)
  })

  it('季度：滚动 90 天', () => {
    const summary = summarizeReadingRhythm(hourly, 'quarter', NOW)
    expect(summary.windowDays).toBe(90)
    expect(summary.totalSeconds).toBe(8100)
  })

  it('年度：滚动 365 天，366 天前的数据不计', () => {
    const summary = summarizeReadingRhythm(hourly, 'year', NOW)
    expect(summary.windowDays).toBe(365)
    expect(summary.totalSeconds).toBe(8111)
  })
})

describe('summarizeReadingRhythm 峰值与强度', () => {
  it('峰值取累计秒数最大的小时，并给出时段与 HH:00', () => {
    const hourly: HourlyReadingStats = {
      '2026-12-26': buckets({ 8: 300, 22: 600 }),
      '2026-12-27': buckets({ 8: 300, 22: 600 }),
      '2026-12-28': buckets({ 21: 700 }),
    }
    const summary = summarizeReadingRhythm(hourly, '7d', NOW)
    // 22 点 1200 秒 > 21 点 700 秒 > 8 点 600 秒
    expect(summary.peakHour).toBe(22)
    expect(summary.peakPeriod).toBe('夜里')
    expect(summary.peakTime).toBe('22:00')
    expect(summary.hours[22].ratio).toBe(1)
    expect(summary.hours[8].ratio).toBe(0.5)
    expect(summary.hours[21].ratio).toBeCloseTo(700 / 1200)
    expect(summary.hours[0].ratio).toBe(0)
    expect(summary.hours.reduce((sum, h) => sum + h.seconds, 0)).toBe(summary.totalSeconds)
  })

  it('秒数并列时取有阅读天数更多的小时', () => {
    const hourly: HourlyReadingStats = {
      '2026-12-27': buckets({ 22: 600 }),
      '2026-12-26': buckets({ 8: 300 }),
      '2026-12-25': buckets({ 8: 300 }),
    }
    const summary = summarizeReadingRhythm(hourly, '7d', NOW)
    expect(summary.hours[8].seconds).toBe(summary.hours[22].seconds)
    expect(summary.hours[8].days).toBe(2)
    expect(summary.hours[22].days).toBe(1)
    expect(summary.peakHour).toBe(8)
    expect(summary.peakPeriod).toBe('清晨')
  })

  it('秒数与天数都并列时取较早的小时', () => {
    const hourly: HourlyReadingStats = { '2026-12-27': buckets({ 23: 600, 8: 600, 22: 600 }) }
    const summary = summarizeReadingRhythm(hourly, '7d', NOW)
    expect(summary.peakHour).toBe(8)
  })

  it('小时字段 days 表示窗口内有阅读的天数', () => {
    const hourly: HourlyReadingStats = {
      '2026-12-25': buckets({ 22: 100 }),
      '2026-12-26': buckets({ 22: 200 }),
      '2026-12-27': buckets({ 8: 100 }),
    }
    const summary = summarizeReadingRhythm(hourly, '7d', NOW)
    expect(summary.hours[22].days).toBe(2)
    expect(summary.hours[8].days).toBe(1)
    expect(summary.activeDays).toBe(3)
  })
})

describe('summarizeReadingRhythm 空数据', () => {
  it('窗口内没有任何数据时返回空态，不编造峰值', () => {
    const summary = summarizeReadingRhythm({}, '30d', NOW)
    expect(summary.hasData).toBe(false)
    expect(summary.totalSeconds).toBe(0)
    expect(summary.activeDays).toBe(0)
    expect(summary.peakHour).toBeNull()
    expect(summary.peakPeriod).toBeNull()
    expect(summary.peakTime).toBeNull()
    expect(summary.hours).toHaveLength(24)
    expect(summary.hours.every(h => h.seconds === 0 && h.days === 0 && h.ratio === 0)).toBe(true)
  })

  it('只有窗口外的数据也算空态', () => {
    const summary = summarizeReadingRhythm({ '2020-01-01': buckets({ 22: 100 }) }, '30d', NOW)
    expect(summary.hasData).toBe(false)
    expect(summary.peakHour).toBeNull()
  })
})
