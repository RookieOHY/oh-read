/**
 * 阅读节律 —— 24 小时环（「最近常在」）的纯计算
 *
 * 口径：
 *   - 窗口：含今天在内的滚动 N 个本地自然日（7 / 30 / 90 / 365）
 *   - 每个小时桶 = 窗口内该小时的累计阅读秒数（不是天数）
 *   - 峰值：秒数最大的小时；并列时取有阅读的天数更多者，再并列取较早的小时
 *   - 时段名按峰值小时归档（见 DAY_PERIOD_RANGES），用于「夜里 22:00」这类文案
 *
 * 只读 HourlyReadingStats，不碰 localStorage，方便单测。
 */

import { type HourlyReadingStats, localDateKey } from './readingStats'

export type RhythmRange = '7d' | '30d' | 'quarter' | 'year'

export interface RhythmRangeOption {
  value: RhythmRange
  label: string
  days: number
}

/** 四档窗口；「季度 / 年度」是滚动 90 / 365 天，与 7 天 / 30 天口径一致 */
export const RHYTHM_RANGES: readonly RhythmRangeOption[] = [
  { value: '7d', label: '7天', days: 7 },
  { value: '30d', label: '30天', days: 30 },
  { value: 'quarter', label: '季度', days: 90 },
  { value: 'year', label: '年度', days: 365 },
]

export type DayPeriod = '清晨' | '上午' | '午后' | '傍晚' | '夜里'

/** 一天里的五个时段（按钟点闭区间；夜里跨午夜） */
export const DAY_PERIOD_RANGES: readonly { period: DayPeriod; from: number; to: number }[] = [
  { period: '清晨', from: 5, to: 8 },
  { period: '上午', from: 9, to: 11 },
  { period: '午后', from: 12, to: 17 },
  { period: '傍晚', from: 18, to: 20 },
  { period: '夜里', from: 21, to: 4 },
]

export function rhythmRangeDays(range: RhythmRange): number {
  return RHYTHM_RANGES.find(option => option.value === range)?.days ?? 30
}

/** 把任意整数小时归一到 0–23 后给出时段名 */
export function periodOfHour(hour: number): DayPeriod {
  const h = ((Math.trunc(hour) % 24) + 24) % 24
  for (const { period, from, to } of DAY_PERIOD_RANGES) {
    if (from <= to ? h >= from && h <= to : h >= from || h <= to) return period
  }
  return '夜里'
}

/** HH:00 */
export function formatClockHour(hour: number): string {
  const h = ((Math.trunc(hour) % 24) + 24) % 24
  return `${String(h).padStart(2, '0')}:00`
}

/** 窗口里最近 N 天的本地日期键（升序，最后一个是今天） */
function recentDayKeys(now: number, days: number): string[] {
  const today = new Date(now)
  const keys: string[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    keys.push(localDateKey(d.getTime()))
  }
  return keys
}

export interface RhythmHourBucket {
  hour: number
  /** 窗口内该小时的累计阅读秒数 */
  seconds: number
  /** 窗口内该小时有阅读的天数（并列时用于决定峰值） */
  days: number
  /** seconds / 24 个桶里的最大值，0–1；用于环上色深 */
  ratio: number
}

export interface ReadingRhythmSummary {
  range: RhythmRange
  windowDays: number
  hours: RhythmHourBucket[]
  totalSeconds: number
  /** 窗口内有阅读的天数 */
  activeDays: number
  peakHour: number | null
  peakPeriod: DayPeriod | null
  /** 峰值小时的 HH:00 文案 */
  peakTime: string | null
  hasData: boolean
}

/**
 * 汇总窗口内的 24 小时分布与峰值。
 * 未来日期的数据、窗口外的数据都不计入。
 */
export function summarizeReadingRhythm(
  hourly: HourlyReadingStats,
  range: RhythmRange = '30d',
  now: number = Date.now(),
): ReadingRhythmSummary {
  const windowDays = rhythmRangeDays(range)
  const seconds = new Array<number>(24).fill(0)
  const readDays = new Array<number>(24).fill(0)
  let activeDays = 0

  for (const day of recentDayKeys(now, windowDays)) {
    const buckets = hourly[day]
    if (!buckets) continue
    let active = false
    for (let hour = 0; hour < 24; hour++) {
      const value = buckets[hour] ?? 0
      if (!(value > 0)) continue
      seconds[hour] += value
      readDays[hour] += 1
      active = true
    }
    if (active) activeDays += 1
  }

  let totalSeconds = 0
  let maxSeconds = 0
  for (const value of seconds) {
    totalSeconds += value
    if (value > maxSeconds) maxSeconds = value
  }

  let peakHour: number | null = null
  if (maxSeconds > 0) {
    for (let hour = 0; hour < 24; hour++) {
      if (seconds[hour] < maxSeconds) continue
      if (peakHour === null || readDays[hour] > readDays[peakHour]) peakHour = hour
    }
  }

  const hours: RhythmHourBucket[] = seconds.map((value, hour) => ({
    hour,
    seconds: value,
    days: readDays[hour],
    ratio: maxSeconds > 0 ? value / maxSeconds : 0,
  }))

  return {
    range,
    windowDays,
    hours,
    totalSeconds,
    activeDays,
    peakHour,
    peakPeriod: peakHour === null ? null : periodOfHour(peakHour),
    peakTime: peakHour === null ? null : formatClockHour(peakHour),
    hasData: totalSeconds > 0,
  }
}
