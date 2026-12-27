/**
 * 阅读日票 —— 纯数据快照构建
 *
 * 只负责把「书 + 进度 + 阅读统计 + 当前时间」换算成票面文案，
 * 不碰 Canvas，方便单测；绘制见 components/Library/ticketCanvas.ts。
 *
 * 票面字段全部来自真实数据：
 *   - 编号 / 当日日期 / 星期：生成日票时的本地时间
 *   - 阅读起始日：首次记录阅读的日期（旧数据退回最近阅读时间）
 *   - 总阅读时长：本书累计活跃阅读时长
 *   - 本次 / 今日：最近一次阅读会话 / 按书记录的今日数据；旧数据未记录时显示「—」
 *   - 进度：全书比例；有 foliate 位置记录时附上「当前 / 总数 位置」
 *
 * 按要求不包含「剩余阅读进度」。
 */

import type { BookMetaLite } from './Book'
import { bookReadingStatus, type BookReadingStatus } from './libraryView'
import type { ReadingProgress } from './progress'
import { localDateKey, type BookReadingStats } from './readingStats'

export type DailyTicketTheme = 'mono' | 'color'

/** 日票画布的逻辑尺寸（与参考图一致的竖版票券比例） */
export const TICKET_WIDTH = 996
export const TICKET_HEIGHT = 1500

export interface DailyTicketSnapshot {
  /** 票面右上角编号，例如 D12282026 */
  serial: string
  /** MM.DD.YYYY */
  dateLabel: string
  /** 周一 … 周日 */
  weekdayLabel: string
  /** MM.DD.YYYY；没有阅读记录时为 — */
  startDateLabel: string
  status: BookReadingStatus
  statusLabel: '未开始' | '在读' | '已完成'
  title: string
  author: string
  /** 0–1，钳制后的全书进度 */
  progressRatio: number
  /** 0–100 的整数百分比 */
  progressPercent: number
  /** 「88 / 511」；没有位置记录时为 null */
  locationLabel: string | null
  totalTimeLabel: string
  sessionTimeLabel: string
  sessionPagesLabel: string
  todayTimeLabel: string
  todayPagesLabel: string
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const
const STATUS_LABELS: Record<BookReadingStatus, DailyTicketSnapshot['statusLabel']> = {
  unread: '未开始',
  reading: '在读',
  finished: '已完成',
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 票面日期：MM.DD.YYYY（本地时区） */
export function formatTicketDate(ms?: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—'
  const d = new Date(ms)
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}.${d.getFullYear()}`
}

/** 中文星期：周一 … 周日 */
export function formatTicketWeekday(ms: number): string {
  return WEEKDAYS[new Date(ms).getDay()]
}

/** 票面编号：D + 月日四位 + 年份四位，例如 D12282026 */
export function ticketSerial(now: number): string {
  const d = new Date(now)
  return `D${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${d.getFullYear()}`
}

/**
 * 紧凑中文时长：
 *   0 → 0 分钟；<60 秒 → N 秒；<60 分 → N 分钟；
 *   <24 小时 → N 小时 M 分；≥24 小时 → N 天 M 小时
 */
export function formatTicketDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.floor(seconds)
  if (total === 0) return '0 分钟'
  if (total < 60) return `${total} 秒`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const rem = minutes % 60
    return rem ? `${hours} 小时 ${rem} 分` : `${hours} 小时`
  }
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours ? `${days} 天 ${remHours} 小时` : `${days} 天`
}

/** 页数：未记录显示 — */
export function formatTicketPages(count?: number | null): string {
  if (count == null || !Number.isFinite(count) || count < 0) return '—'
  return `${Math.floor(count)} 页`
}

function clampProgress(value?: number): number {
  if (value == null || !Number.isFinite(value) || value <= 0) return 0
  return Math.min(1, value)
}

/** 取第一个有效（正数）的时间戳；0 视为「没有记录」 */
function firstTimestamp(...values: Array<number | null | undefined>): number | null {
  for (const value of values) {
    if (value != null && Number.isFinite(value) && value > 0) return value
  }
  return null
}

/** 构建票面所需的数据快照 */
export function buildDailyTicket(
  book: Pick<BookMetaLite, 'title' | 'author'>,
  progress: ReadingProgress | null | undefined,
  stats: BookReadingStats | null | undefined,
  now: number = Date.now(),
): DailyTicketSnapshot {
  const ratio = clampProgress(progress?.overall)
  const percent = Math.round(ratio * 100)
  const status = bookReadingStatus(progress?.overall)
  const today = localDateKey(now)
  const firstReadAt = firstTimestamp(stats?.firstReadAt, stats?.lastReadAt, progress?.updatedAt)

  const location = progress?.location
  const hasLocation =
    location != null &&
    Number.isFinite(location.current) &&
    Number.isFinite(location.total) &&
    location.total > 0
  const locationLabel = hasLocation
    ? `${Math.max(0, Math.floor(location.current))} / ${Math.floor(location.total)}`
    : null

  const title = book.title.trim() || '未命名书籍'
  const author = book.author.trim() || '未知作者'

  return {
    serial: ticketSerial(now),
    dateLabel: formatTicketDate(now),
    weekdayLabel: formatTicketWeekday(now),
    startDateLabel: formatTicketDate(firstReadAt),
    status,
    statusLabel: STATUS_LABELS[status],
    title,
    author,
    progressRatio: ratio,
    progressPercent: percent,
    locationLabel,
    totalTimeLabel:
      stats == null ? '—' : formatTicketDuration(stats.totalSeconds),
    sessionTimeLabel:
      stats?.session == null ? '—' : formatTicketDuration(stats.session.seconds),
    sessionPagesLabel:
      stats?.session == null ? '—' : formatTicketPages(stats.session.pages),
    todayTimeLabel:
      stats?.dailySeconds == null
        ? '—'
        : formatTicketDuration(stats.dailySeconds[today] ?? 0),
    todayPagesLabel:
      stats?.dailyPages == null
        ? '—'
        : formatTicketPages(stats.dailyPages[today] ?? 0),
  }
}
