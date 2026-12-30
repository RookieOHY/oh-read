/**
 * 阅读日历 —— 统计页月历网格与时间线文案的纯计算
 *
 * 口径：
 *   - 周一为一周起点（表头 一 二 三 四 五 六 日）
 *   - 月历固定 6 行（42 格），相邻月日期置灰占位，保证翻月时卡片高度稳定
 *   - 每天的阅读总秒数取全局每日统计；书封拼贴取当天「读得最久的前 2 本」
 *     （来自每本书统计里的 dailySeconds，旧数据没有按书拆分时不伪造）
 */

import {
  localDateKey,
  type BookReadingStats,
  type DailyReadingStats,
} from './readingStats'

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const
export const CALENDAR_WEEKS = 6
export const DAY_COVER_COUNT = 2

export interface DayBookShare {
  hash: string
  seconds: number
}

export interface CalendarDayCell {
  /** 本地日期 YYYY-MM-DD */
  day: string
  year: number
  month: number
  date: number
  inMonth: boolean
  isToday: boolean
  isFuture: boolean
  seconds: number
  /** 当天读得最久的前几本（秒数降序，至多 DAY_COVER_COUNT 本） */
  books: DayBookShare[]
}

export interface MonthCalendar {
  year: number
  month: number
  weeks: CalendarDayCell[][]
  totalSeconds: number
  activeDays: number
  /** 本月最后一个有阅读记录的日子；没有则为 null */
  latestActiveDay: string | null
}

function dateKey(year: number, month: number, date: number): string {
  return localDateKey(new Date(year, month, date, 12).getTime())
}

/** 取某天读得最久的前 limit 本书（秒数降序，同秒按 hash 稳定排序） */
export function topBooksForDay(
  bookStats: Record<string, BookReadingStats>,
  day: string,
  limit: number = DAY_COVER_COUNT,
): DayBookShare[] {
  if (!(limit > 0)) return []
  const shares: DayBookShare[] = []
  for (const [hash, stats] of Object.entries(bookStats)) {
    const seconds = stats.dailySeconds?.[day]
    if (!(typeof seconds === 'number') || !(seconds > 0)) continue
    shares.push({ hash, seconds })
  }
  shares.sort((a, b) => b.seconds - a.seconds || a.hash.localeCompare(b.hash))
  return shares.slice(0, limit)
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const d = new Date(year, month + delta, 1, 12)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export function buildMonthCalendar(options: {
  year: number
  month: number
  now: number
  daily: DailyReadingStats
  bookStats: Record<string, BookReadingStats>
  topBooks?: number
}): MonthCalendar {
  const { year, month, now, daily, bookStats } = options
  const limit = options.topBooks ?? DAY_COVER_COUNT
  const first = new Date(year, month, 1)
  // 周一 = 0 … 周日 = 6
  const offset = (first.getDay() + 6) % 7
  const todayKey = localDateKey(now)
  const cells: CalendarDayCell[] = []
  let totalSeconds = 0
  let activeDays = 0
  let latestActiveDay: string | null = null

  for (let i = 0; i < CALENDAR_WEEKS * 7; i++) {
    const d = new Date(year, month, 1 - offset + i, 12)
    const cellYear = d.getFullYear()
    const cellMonth = d.getMonth()
    const inMonth = cellMonth === month && cellYear === year
    const day = localDateKey(d.getTime())
    const seconds = inMonth ? (daily[day] ?? 0) : 0
    const books = inMonth && seconds > 0 ? topBooksForDay(bookStats, day, limit) : []
    if (inMonth) {
      totalSeconds += seconds
      if (seconds > 0) {
        activeDays += 1
        latestActiveDay = day
      }
    }
    cells.push({
      day,
      year: cellYear,
      month: cellMonth,
      date: d.getDate(),
      inMonth,
      isToday: day === todayKey,
      isFuture: day > todayKey,
      seconds,
      books,
    })
  }

  const weeks: CalendarDayCell[][] = []
  for (let row = 0; row < CALENDAR_WEEKS; row++) {
    weeks.push(cells.slice(row * 7, row * 7 + 7))
  }

  return { year, month, weeks, totalSeconds, activeDays, latestActiveDay }
}

/**
 * 切换月份 / 首次进入时默认选中的日期：
 *   - 今天在本月且有记录，选今天
 *   - 否则选本月最后一个有记录的日子
 *   - 本月没有记录时：本月（当前月）选今天，过去月选 1 号
 */
export function pickDefaultDay(
  daily: DailyReadingStats,
  year: number,
  month: number,
  now: number,
): string {
  const today = new Date(now)
  const todayKey = localDateKey(now)
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month
  if (isCurrentMonth && (daily[todayKey] ?? 0) > 0) return todayKey

  const daysInMonth = new Date(year, month + 1, 0).getDate()
  let latest: string | null = null
  for (let date = 1; date <= daysInMonth; date++) {
    const key = dateKey(year, month, date)
    if ((daily[key] ?? 0) > 0) latest = key
  }
  if (latest) return latest
  return isCurrentMonth ? todayKey : dateKey(year, month, 1)
}

/** 12月30日 */
export function formatDayTitle(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!(y && m && d)) return day
  return `${m}月${d}日`
}

/** 周一 / 周三 … */
export function weekdayLabelForDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!(y && m && d)) return ''
  const weekday = new Date(y, m - 1, d).getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][weekday] ?? ''
}

/** 本地 HH:mm */
export function formatClockTime(ms: number): string {
  const d = new Date(ms)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/** 会话起止时间：13:20–14:01；不足一分钟落在同一分钟时只显示一个时间 */
export function formatSessionTimeRange(startedAt: number, endedAt: number): string {
  const start = formatClockTime(startedAt)
  const end = formatClockTime(endedAt)
  if (endedAt > startedAt && end !== start) return `${start}–${end}`
  return start
}

/** 进度区间：12% → 18%；缺省或相同则只显示一个百分比 */
export function formatProgressRange(
  startOverall?: number,
  endOverall?: number,
): string | null {
  const valid = (v: number | undefined): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
  const start = valid(startOverall) ? Math.round(startOverall * 100) : null
  const end = valid(endOverall) ? Math.round(endOverall * 100) : null
  if (start === null && end === null) return null
  if (start !== null && end !== null && start !== end) return `进度 ${start}% → ${end}%`
  const single = end ?? start
  if (single === null) return null
  return `进度 ${single}%`
}

/** 紧凑时长：38分 / 1时12分（月历格与列表徽标用） */
export function formatCompactDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const totalMinutes = Math.floor(seconds / 60)
  if (totalMinutes < 1) return '<1分'
  if (totalMinutes < 60) return `${totalMinutes}分`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes ? `${hours}时${minutes}分` : `${hours}时`
}

export function isSameMonth(
  year: number,
  month: number,
  now: number,
): boolean {
  const d = new Date(now)
  return d.getFullYear() === year && d.getMonth() === month
}
