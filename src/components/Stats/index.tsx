/**
 * 统计页
 *
 * 上半部分左侧是「阅读月历」：每天的数字 + 当天读得最久的两本书封面拼贴；
 * 点击日期在下方「时间线」查看当天每次阅读的起止时间、时长、翻页与进度区间。
 * 右侧保留原有的「阅读节律」24 小时环（缩小为侧栏卡），仍支持 7 天 / 30 天 /
 * 季度 / 年度四档滚动窗口。
 *
 * 数据口径：
 *   - 月历总时长取 oread.stats.daily.v1；封面拼贴取每本书统计里的 dailySeconds
 *   - 时间线取 oread.stats.sessions.v1（每次打开阅读器一条会话，保留 366 天）
 *   - 节律环数据取 oread.stats.hourly.v1；旧数据没有小时 / 会话维度时不回填
 */

import { useEffect, useMemo, useState } from 'react'
import type { BookMetaLite } from '../../core/Book'
import { listBooks } from '../../core/Storage'
import {
  loadAllStats,
  loadDailyStats,
  loadHourlyStats,
} from '../../core/readingStats'
import { loadReadingSessions, sessionsForDay } from '../../core/readingSessions'
import {
  isSameMonth,
  pickDefaultDay,
  shiftMonth,
} from '../../core/readingCalendar'
import {
  RHYTHM_RANGES,
  summarizeReadingRhythm,
  type RhythmRange,
} from '../../core/readingRhythm'
import DayTimeline from './DayTimeline'
import ReadingCalendar from './ReadingCalendar'
import ReadingRhythmCard from './ReadingRhythmCard'

export default function Stats() {
  /** 挂载时固定「今天」，同一次打开统计页内翻月 / 切范围不会跨日漂移 */
  const [now] = useState(() => Date.now())
  /** 进入统计页时现读一次；从阅读页回来会重新挂载，拿到刚落盘的统计 */
  const [data] = useState(() => ({
    daily: loadDailyStats(),
    hourly: loadHourlyStats(),
    bookStats: loadAllStats(),
    sessions: loadReadingSessions(),
  }))
  const { daily, hourly, bookStats, sessions } = data

  const [cursor, setCursor] = useState(() => {
    const d = new Date(now)
    return { year: d.getFullYear(), month: d.getMonth() }
  })
  const [selectedDay, setSelectedDay] = useState(() => {
    const d = new Date(now)
    return pickDefaultDay(data.daily, d.getFullYear(), d.getMonth(), now)
  })
  const [range, setRange] = useState<RhythmRange>('30d')

  const summary = useMemo(
    () => summarizeReadingRhythm(hourly, range, now),
    [hourly, range, now],
  )

  /** 统计里出现过的书 hash：只给这些书创建封面 object URL，避免全库位图驻留 */
  const referencedHashes = useMemo(() => {
    const hashes = new Set<string>(Object.keys(bookStats))
    for (const session of sessions) hashes.add(session.hash)
    return hashes
  }, [bookStats, sessions])

  /**
   * 书籍元数据 + 封面 object URL（按 hash 创建一次）：
   * listBooks 异步回来后在回调里创建，卸载 / 依赖变化时统一 revoke。
   */
  const [library, setLibrary] = useState<{
    booksByHash: Map<string, BookMetaLite>
    coverUrls: Record<string, string>
  }>(() => ({ booksByHash: new Map(), coverUrls: {} }))
  const { booksByHash, coverUrls } = library

  useEffect(() => {
    let cancelled = false
    const created: string[] = []
    listBooks()
      .then(list => {
        if (cancelled) return
        const byHash = new Map(list.map(book => [book.hash, book] as const))
        const urls: Record<string, string> = {}
        for (const hash of referencedHashes) {
          const cover = byHash.get(hash)?.cover
          if (!cover) continue
          const url = URL.createObjectURL(cover)
          urls[hash] = url
          created.push(url)
        }
        setLibrary({ booksByHash: byHash, coverUrls: urls })
      })
      .catch(err => console.warn('读取书籍列表失败：', err))
    return () => {
      cancelled = true
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [referencedHashes])

  const selectedSessions = useMemo(
    () => sessionsForDay(sessions, selectedDay),
    [sessions, selectedDay],
  )

  const changeMonth = (delta: number) => {
    if (delta > 0 && isSameMonth(cursor.year, cursor.month, now)) return
    const next = shiftMonth(cursor.year, cursor.month, delta)
    setCursor(next)
    setSelectedDay(pickDefaultDay(daily, next.year, next.month, now))
  }

  return (
    <div className="stats-page" role="region" aria-label="统计">
      <header className="stats-head">
        <h1>统计</h1>
      </header>

      <div className="stats-layout">
        <div className="stats-main">
          <ReadingCalendar
            year={cursor.year}
            month={cursor.month}
            now={now}
            daily={daily}
            bookStats={bookStats}
            booksByHash={booksByHash}
            coverUrls={coverUrls}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onShiftMonth={changeMonth}
          />
          <DayTimeline
            day={selectedDay}
            dailySeconds={daily[selectedDay] ?? 0}
            sessions={selectedSessions}
            booksByHash={booksByHash}
            coverUrls={coverUrls}
          />
        </div>

        <aside className="stats-side" aria-label="阅读节律">
          <div className="stats-side-head">
            <h2>阅读节律</h2>
            <p>最近常在什么时段读</p>
          </div>
          <div className="stats-seg" role="group" aria-label="统计范围">
            {RHYTHM_RANGES.map(option => (
              <button
                key={option.value}
                type="button"
                className={option.value === range ? 'active' : ''}
                aria-pressed={option.value === range}
                onClick={() => setRange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <ReadingRhythmCard summary={summary} />
          {!summary.hasData && (
            <p className="stats-hint">
              阅读时长会按小时记录，读一会儿后这里会出现你的阅读作息。
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
