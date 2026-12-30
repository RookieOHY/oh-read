import { describe, expect, it } from 'vitest'
import {
  DAY_COVER_COUNT,
  WEEKDAY_LABELS,
  buildMonthCalendar,
  formatCompactDuration,
  formatDayTitle,
  formatProgressRange,
  formatSessionTimeRange,
  isSameMonth,
  pickDefaultDay,
  shiftMonth,
  topBooksForDay,
  weekdayLabelForDay,
} from './readingCalendar'
import type { BookReadingStats } from './readingStats'

const NOW = new Date(2026, 11, 30, 15, 0, 0).getTime() // 2026-12-30 周三

function bookStats(dailySeconds: Record<string, number>): BookReadingStats {
  return { totalSeconds: 100, lastReadAt: NOW, dailySeconds }
}

describe('月历网格', () => {
  it('周一开头、固定 6 行 42 格', () => {
    expect(WEEKDAY_LABELS).toEqual(['一', '二', '三', '四', '五', '六', '日'])
    const calendar = buildMonthCalendar({
      year: 2026,
      month: 11, // 12 月
      now: NOW,
      daily: {},
      bookStats: {},
    })
    expect(calendar.weeks).toHaveLength(6)
    expect(calendar.weeks.every(week => week.length === 7)).toBe(true)
    // 2026-12-01 是周二：第 0 行周一为 11-30，周二为 12-01
    expect(calendar.weeks[0][0]).toMatchObject({ day: '2026-11-30', inMonth: false })
    expect(calendar.weeks[0][1]).toMatchObject({ day: '2026-12-01', inMonth: true, date: 1 })
    // 12-30 周三：第 4 行第 2 列
    expect(calendar.weeks[4][2]).toMatchObject({
      day: '2026-12-30',
      inMonth: true,
      isToday: true,
      isFuture: false,
    })
    expect(calendar.weeks[4][3].isFuture).toBe(true)
  })

  it('汇总本月总时长、活跃天数与最后有记录的日子', () => {
    const calendar = buildMonthCalendar({
      year: 2026,
      month: 11,
      now: NOW,
      daily: {
        '2026-12-01': 60,
        '2026-12-29': 120,
        '2026-11-30': 999, // 上月，不计入
        '2026-12-31': 30, // 未来（daily 有值）仍按 daily 计入？日期在本月内
      },
      bookStats: {},
    })
    expect(calendar.totalSeconds).toBe(60 + 120 + 30)
    expect(calendar.activeDays).toBe(3)
    expect(calendar.latestActiveDay).toBe('2026-12-31')
  })

  it('当天封面拼贴取读得最久的前 2 本，相邻月不拼贴', () => {
    const stats = {
      a: bookStats({ '2026-12-30': 30 }),
      b: bookStats({ '2026-12-30': 120 }),
      c: bookStats({ '2026-12-30': 60 }),
      d: bookStats({ '2026-12-30': 120 }), // 同秒按 hash 排序
      old: bookStats({ '2026-11-30': 500 }),
    }
    expect(DAY_COVER_COUNT).toBe(2)
    expect(topBooksForDay(stats, '2026-12-30')).toEqual([
      { hash: 'b', seconds: 120 },
      { hash: 'd', seconds: 120 },
    ])
    const calendar = buildMonthCalendar({
      year: 2026,
      month: 11,
      now: NOW,
      daily: { '2026-12-30': 330, '2026-11-30': 500 },
      bookStats: stats,
    })
    const cell = calendar.weeks.flat().find(c => c.day === '2026-12-30')
    expect(cell?.books.map(book => book.hash)).toEqual(['b', 'd'])
    const outside = calendar.weeks[0][0]
    expect(outside).toMatchObject({ day: '2026-11-30', inMonth: false, seconds: 0, books: [] })
  })

  it('本月没有任何记录时 latestActiveDay 为 null', () => {
    const calendar = buildMonthCalendar({
      year: 2026,
      month: 10,
      now: NOW,
      daily: {},
      bookStats: {},
    })
    expect(calendar.latestActiveDay).toBeNull()
    expect(calendar.totalSeconds).toBe(0)
    expect(calendar.activeDays).toBe(0)
  })
})

describe('月份切换与默认选中日', () => {
  it('shiftMonth 跨年正确', () => {
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 })
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 })
  })

  it('isSameMonth 比较当前月', () => {
    expect(isSameMonth(2026, 11, NOW)).toBe(true)
    expect(isSameMonth(2026, 10, NOW)).toBe(false)
  })

  it('默认选中今天 / 最后有记录的一天 / 过去月 1 号', () => {
    expect(pickDefaultDay({ '2026-12-30': 60 }, 2026, 11, NOW)).toBe('2026-12-30')
    expect(
      pickDefaultDay({ '2026-12-03': 60, '2026-12-20': 60 }, 2026, 11, NOW),
    ).toBe('2026-12-20')
    expect(pickDefaultDay({}, 2026, 11, NOW)).toBe('2026-12-30')
    expect(pickDefaultDay({}, 2026, 10, NOW)).toBe('2026-11-01')
    expect(
      pickDefaultDay({ '2026-11-05': 60, '2026-11-18': 60 }, 2026, 10, NOW),
    ).toBe('2026-11-18')
  })
})

describe('时间线与格式化文案', () => {
  it('日期标题与星期', () => {
    expect(formatDayTitle('2026-12-30')).toBe('12月30日')
    expect(weekdayLabelForDay('2026-12-30')).toBe('周三')
    expect(weekdayLabelForDay('2026-12-27')).toBe('周日')
  })

  it('会话起止时间按本地 HH:mm；同一分钟只显示一个时间', () => {
    const start = new Date(2026, 11, 30, 13, 20).getTime()
    const end = new Date(2026, 11, 30, 14, 1).getTime()
    expect(formatSessionTimeRange(start, end)).toBe('13:20–14:01')
    expect(formatSessionTimeRange(start, start)).toBe('13:20')
    expect(formatSessionTimeRange(start, start + 25_000)).toBe('13:20')
  })

  it('进度区间：起止不同显示箭头，相同 / 单边显示一个百分比', () => {
    expect(formatProgressRange(0.12, 0.18)).toBe('进度 12% → 18%')
    expect(formatProgressRange(0.12, 0.121)).toBe('进度 12%')
    expect(formatProgressRange(undefined, 0.18)).toBe('进度 18%')
    expect(formatProgressRange(0.12, undefined)).toBe('进度 12%')
    expect(formatProgressRange(undefined, undefined)).toBeNull()
    expect(formatProgressRange(0, 1)).toBe('进度 0% → 100%')
  })

  it('紧凑时长：不足 1 分 / 分钟 / 小时', () => {
    expect(formatCompactDuration(0)).toBe('')
    expect(formatCompactDuration(20)).toBe('<1分')
    expect(formatCompactDuration(38 * 60)).toBe('38分')
    expect(formatCompactDuration(60 * 60)).toBe('1时')
    expect(formatCompactDuration(72 * 60)).toBe('1时12分')
  })
})
