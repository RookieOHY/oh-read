/**
 * 阅读月历卡 —— 统计页主视图
 *
 * - 周一起始、固定 6 行 42 格（相邻月日期置灰），翻月时卡片高度稳定
 * - 每格右上角日期数字，当天读得最久的前 2 本书做封面拼贴；旧数据没有按书拆分时
 *   退化成紧凑时长小药丸
 * - 今天用产品紫圆点标记；选中日期淡紫底 + 品牌紫描边
 * - 点格子选中日期，下方时间线随之联动；本月有记录时才允许往后翻
 */

import { useMemo } from 'react'
import type { BookMetaLite } from '../../core/Book'
import { formatReadingTime } from '../../core/format'
import {
  DAY_COVER_COUNT,
  WEEKDAY_LABELS,
  buildMonthCalendar,
  formatCompactDuration,
  isSameMonth,
  type CalendarDayCell,
} from '../../core/readingCalendar'
import type { BookReadingStats, DailyReadingStats } from '../../core/readingStats'
import { Icon } from '../Icons'
import StatsCover from './StatsCover'

export default function ReadingCalendar({
  year,
  month,
  now,
  daily,
  bookStats,
  booksByHash,
  coverUrls,
  selectedDay,
  onSelectDay,
  onShiftMonth,
}: {
  year: number
  month: number
  now: number
  daily: DailyReadingStats
  bookStats: Record<string, BookReadingStats>
  booksByHash: Map<string, BookMetaLite>
  coverUrls: Record<string, string>
  selectedDay: string
  onSelectDay: (day: string) => void
  onShiftMonth: (delta: number) => void
}) {
  const calendar = useMemo(
    () => buildMonthCalendar({ year, month, now, daily, bookStats, topBooks: DAY_COVER_COUNT }),
    [year, month, now, daily, bookStats],
  )
  const canGoNext = !isSameMonth(year, month, now)
  const summary = calendar.activeDays
    ? `共 ${calendar.activeDays} 天 · ${formatReadingTime(calendar.totalSeconds)}`
    : '本月暂无阅读'

  const renderCell = (cell: CalendarDayCell) => {
    if (!cell.inMonth) {
      return (
        <div key={cell.day} className="stats-day outside" aria-hidden="true">
          <span className="stats-day-num">{cell.date}</span>
        </div>
      )
    }
    const hasReading = cell.seconds > 0
    const selected = cell.day === selectedDay
    const label = hasReading
      ? `${cell.date}日，阅读 ${formatReadingTime(cell.seconds)}${
          cell.books.length ? `，读了 ${cell.books.length} 本书` : ''
        }`
      : `${cell.date}日，无阅读记录`
    return (
      <button
        key={cell.day}
        type="button"
        className={`stats-day${cell.isToday ? ' today' : ''}${
          selected ? ' selected' : ''
        }${hasReading ? ' has-reading' : ''}`}
        aria-pressed={selected}
        aria-label={label}
        title={hasReading ? `阅读 ${formatReadingTime(cell.seconds)}` : undefined}
        onClick={() => onSelectDay(cell.day)}
      >
        <span className="stats-day-num">{cell.date}</span>
        {cell.books.length > 0 ? (
          <span className="stats-day-covers" aria-hidden="true">
            {cell.books.slice(0, DAY_COVER_COUNT).map(book => {
              const meta = booksByHash.get(book.hash)
              return (
                <StatsCover
                  key={book.hash}
                  hash={book.hash}
                  title={meta?.title ?? '书'}
                  url={coverUrls[book.hash]}
                  className="stats-day-cover"
                />
              )
            })}
          </span>
        ) : hasReading ? (
          <span className="stats-day-minutes" aria-hidden="true">
            {formatCompactDuration(cell.seconds)}
          </span>
        ) : null}
      </button>
    )
  }

  return (
    <section className="stats-calendar-card" aria-label="阅读月历">
      <header className="stats-calendar-head">
        <button
          type="button"
          className="stats-month-btn"
          aria-label="上个月"
          title="上个月"
          onClick={() => onShiftMonth(-1)}
        >
          <Icon name="chevronLeft" size={17} />
        </button>
        <div className="stats-month-title">
          <h2>
            {year}年{month + 1}月
          </h2>
          <span>{summary}</span>
        </div>
        <button
          type="button"
          className="stats-month-btn"
          aria-label="下个月"
          title="下个月"
          disabled={!canGoNext}
          onClick={() => onShiftMonth(1)}
        >
          <Icon name="chevron" size={17} />
        </button>
      </header>

      <div className="stats-weekdays" aria-hidden="true">
        {WEEKDAY_LABELS.map(label => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className="stats-calendar-grid" role="group" aria-label={`${year}年${month + 1}月`}>
        {calendar.weeks.flat().map(renderCell)}
      </div>
    </section>
  )
}
