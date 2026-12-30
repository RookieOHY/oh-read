/**
 * 当天阅读时间线 —— 选中日期下方的分次会话列表
 *
 * 每条记录来自 core/readingSessions 的会话日志：
 *   真实起止时间（13:20–14:01）+ 封面 + 书名 + 阅读时长 / 翻页数 / 进度区间。
 * 旧版本只保存总时长、没有会话日志的日期只显示总时长提示，不伪造起止时间。
 */

import type { BookMetaLite } from '../../core/Book'
import { formatReadingTime } from '../../core/format'
import {
  formatDayTitle,
  formatProgressRange,
  formatSessionTimeRange,
  weekdayLabelForDay,
} from '../../core/readingCalendar'
import type { ReadingSessionRecord } from '../../core/readingSessions'
import StatsCover from './StatsCover'

export default function DayTimeline({
  day,
  dailySeconds,
  sessions,
  booksByHash,
  coverUrls,
}: {
  day: string
  dailySeconds: number
  sessions: ReadingSessionRecord[]
  booksByHash: Map<string, BookMetaLite>
  coverUrls: Record<string, string>
}) {
  const sessionSeconds = sessions.reduce((sum, session) => sum + session.seconds, 0)
  const totalSeconds = dailySeconds > 0 ? dailySeconds : sessionSeconds
  const bookCount = new Set(sessions.map(session => session.hash)).size
  const summary = sessions.length
    ? `${sessions.length} 次阅读${bookCount > 0 ? ` · ${bookCount} 本书` : ''}`
    : totalSeconds > 0
      ? '只有总时长记录'
      : '没有阅读记录'

  return (
    <section className="stats-timeline-card" aria-label={`${formatDayTitle(day)}阅读时间线`}>
      <header className="stats-timeline-head">
        <div>
          <h2>
            {formatDayTitle(day)}
            <span className="stats-timeline-weekday">{weekdayLabelForDay(day)}</span>
          </h2>
          <p className="stats-timeline-summary">{summary}</p>
        </div>
        {totalSeconds > 0 && (
          <span className="stats-timeline-total">{formatReadingTime(totalSeconds)}</span>
        )}
      </header>

      {sessions.length > 0 ? (
        <ol className="stats-session-list">
          {sessions.map(session => {
            const book = booksByHash.get(session.hash)
            const title = book?.title ?? '已移除的书籍'
            const progress = formatProgressRange(session.startOverall, session.endOverall)
            return (
              <li key={session.id} className="stats-session">
                <span className="stats-session-time">
                  {formatSessionTimeRange(session.startedAt, session.endedAt)}
                </span>
                <StatsCover
                  hash={session.hash}
                  title={title}
                  url={coverUrls[session.hash]}
                  className="stats-session-cover"
                />
                <div className="stats-session-main">
                  <strong className="stats-session-title" title={title}>
                    {title}
                  </strong>
                  <div className="stats-session-meta">
                    <span>阅读 {formatReadingTime(session.seconds)}</span>
                    <span>翻页 {session.pages} 次</span>
                    {progress && <span>{progress}</span>}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      ) : totalSeconds > 0 ? (
        <p className="stats-timeline-note">
          这一天有 {formatReadingTime(totalSeconds)} 的阅读记录，但旧版本只保存了总时长，
          没有分次明细；之后再读就会记下起止时间。
        </p>
      ) : (
        <p className="stats-timeline-note">这一天没有阅读记录。</p>
      )}
    </section>
  )
}
