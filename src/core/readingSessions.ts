/**
 * 分次阅读会话日志 —— 给统计页「当天时间线」提供真实起止时间、翻页数与进度区间
 *
 * 每次打开阅读器（useReadingClock 启用）对应一条会话：
 *   - startedAt / endedAt 是第一次与最后一次真正计入阅读的时间（不含挂机 / 失焦）
 *   - seconds 是活跃阅读秒数（中间的失焦暂停不计入）
 *   - pages 来自本次会话的向前翻页计数
 *   - startOverall / endOverall 是会话首末的全书进度比例（0–1，可缺省）
 *
 * 存 localStorage 的 oread.stats.sessions.v1（数组，按 startedAt 升序），
 * 保留 366 天；旧版本没有会话日志的日期只在月历里显示总时长，时间线不伪造记录。
 */

import {
  SESSIONS_RETENTION_DAYS,
  SESSIONS_STATS_KEY,
  localDateKey,
} from './readingStats'

export interface ReadingSessionRecord {
  /** 会话标识：打开阅读器时的时间戳，用于原地更新同一次会话 */
  id: number
  /** 书籍内容指纹（关联书籍元数据与封面） */
  hash: string
  /** 第一次计入阅读的时间戳 */
  startedAt: number
  /** 最后一次计入阅读的结束时间戳 */
  endedAt: number
  /** 本次会话活跃阅读秒数 */
  seconds: number
  /** 本次会话向前翻页次数 */
  pages: number
  /** 会话开始 / 结束时的全书进度（0–1） */
  startOverall?: number
  endOverall?: number
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function normalizeOverall(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : undefined
}

export function normalizeReadingSession(value: unknown): ReadingSessionRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const o = value as Record<string, unknown>
  if (
    !(typeof o.id === 'number' && Number.isFinite(o.id) && o.id > 0) ||
    typeof o.hash !== 'string' ||
    !o.hash ||
    !isFiniteNonNegative(o.startedAt) ||
    !isFiniteNonNegative(o.endedAt) ||
    o.endedAt < o.startedAt ||
    !isFiniteNonNegative(o.seconds) ||
    !isFiniteNonNegative(o.pages)
  ) {
    return null
  }
  const session: ReadingSessionRecord = {
    id: o.id,
    hash: o.hash,
    startedAt: o.startedAt,
    endedAt: o.endedAt,
    seconds: o.seconds,
    pages: o.pages,
  }
  const startOverall = normalizeOverall(o.startOverall)
  const endOverall = normalizeOverall(o.endOverall)
  if (startOverall !== undefined) session.startOverall = startOverall
  if (endOverall !== undefined) session.endOverall = endOverall
  return session
}

function sortSessions(sessions: ReadingSessionRecord[]): ReadingSessionRecord[] {
  return sessions.sort((a, b) => a.startedAt - b.startedAt || a.id - b.id)
}

/** 读取全部会话日志（坏条目跳过） */
export function loadReadingSessions(): ReadingSessionRecord[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STATS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const sessions: ReadingSessionRecord[] = []
    for (const item of parsed) {
      const session = normalizeReadingSession(item)
      if (session) sessions.push(session)
    }
    return sortSessions(sessions)
  } catch {
    return []
  }
}

export function saveReadingSessions(sessions: readonly ReadingSessionRecord[]): void {
  try {
    localStorage.setItem(SESSIONS_STATS_KEY, JSON.stringify(sessions))
  } catch (err) {
    console.warn('阅读会话保存失败：', err)
  }
}

export function clearReadingSessions(): void {
  try {
    localStorage.removeItem(SESSIONS_STATS_KEY)
  } catch {
    // 忽略
  }
}

function pruneSessions(
  sessions: ReadingSessionRecord[],
  now: number,
): ReadingSessionRecord[] {
  const today = new Date(now)
  const cutoff = localDateKey(
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (SESSIONS_RETENTION_DAYS - 1),
    ).getTime(),
  )
  return sessions.filter(session => localDateKey(session.startedAt) >= cutoff)
}

/**
 * 写入一次会话快照：同 id 覆盖（刷新 / 暂停时持续更新），否则追加。
 * 写入时顺带裁剪超出保留期的旧记录。
 */
export function upsertReadingSession(
  input: ReadingSessionRecord,
  now: number = Date.now(),
): void {
  const session = normalizeReadingSession(input)
  if (!session) return
  const sessions = loadReadingSessions()
  const index = sessions.findIndex(item => item.id === session.id)
  if (index >= 0) sessions[index] = session
  else sessions.push(session)
  const pruned = pruneSessions(sessions, now)
  saveReadingSessions(sortSessions(pruned))
}

/** 某一天的会话（按开始时间升序）；跨午夜会话归属开始那天 */
export function sessionsForDay(
  sessions: readonly ReadingSessionRecord[],
  day: string,
): ReadingSessionRecord[] {
  return sessions
    .filter(session => localDateKey(session.startedAt) === day)
    .sort((a, b) => a.startedAt - b.startedAt || a.id - b.id)
}
