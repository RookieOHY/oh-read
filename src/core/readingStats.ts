/**
 * 阅读时长统计 —— 活跃心跳计时 + localStorage 存取
 *
 * 只统计「真正在读」的时间，不是打开阅读页到退出的时间差：
 *   - 窗口可见且聚焦时才计时（由 useReadingClock 判定）
 *   - 心跳每 TICK_MS 结算一次；用户 5 分钟没有任何操作视为挂机，自动暂停
 *   - 单次心跳间隔超过 MAX_GAP_MS 说明系统睡眠或时间跳变，丢弃这一段
 *   - 每 FLUSH_MS 落盘一次，暂停 / 退出阅读时立即落盘，崩溃最多丢约半分钟
 *
 * 数据关联键与进度 / 标注同源：书籍内容指纹 hash。
 *   oread.stats.<hash>      → BookReadingStats（每本书累计）
 *   oread.stats.daily.v1    → 本地日期 YYYY-MM-DD → 秒（全局每日汇总）
 *
 * 数据量很小（每本书约 60 字节、每天约 25 字节），沿用轻量数据走
 * localStorage 的约定；纯逻辑（ReadingClock / 跨日拆分）与存取分开，
 * 方便单测（见 readingStats.test.ts）。
 */

/** 心跳间隔：也是崩溃时最多丢失的时间粒度 */
export const TICK_MS = 10_000
/** 空闲超时：这么久没有任何活动就暂停计时（挂机 / 离开） */
export const IDLE_MS = 300_000
/** 单次 tick 间隔超过它视为睡眠 / 时间跳变，丢弃这一段 */
export const MAX_GAP_MS = 60_000
/** 定期把内存累计写入 localStorage 的间隔 */
export const FLUSH_MS = 30_000

const BOOK_KEY_PREFIX = 'oread.stats.'
export const DAILY_STATS_KEY = 'oread.stats.daily.v1'
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

/** 单本书的阅读统计 */
export interface BookReadingStats {
  /** 累计阅读秒数 */
  totalSeconds: number
  /** 最后阅读时间戳（毫秒） */
  lastReadAt: number
}

/** 一段被确认计入的阅读时间（[startMs, endMs)） */
export interface ReadingSpan {
  startMs: number
  endMs: number
}

/** 每日统计：本地日期 YYYY-MM-DD → 阅读秒数 */
export type DailyReadingStats = Record<string, number>

/** 本周某一天的阅读数据（用于书架统计小卡片） */
export interface WeeklyReadingDay {
  /** 本地日期 YYYY-MM-DD */
  day: string
  /** 0 = 周一 … 6 = 周日 */
  weekday: number
  seconds: number
  isToday: boolean
  isFuture: boolean
}

export interface WeeklyReading {
  /** 本周一 00:00 至今天累计阅读秒数 */
  totalSeconds: number
  /** 上一周（完整 7 天）累计阅读秒数，用于对比 */
  previousWeekSeconds: number
  /** 周一至周日 7 天的数据（未来日期 seconds 固定为 0） */
  days: WeeklyReadingDay[]
}

/**
 * 汇总本周（周一为一周起点）与上一周的阅读时长。
 *
 * 未来日期在 days 里占位但不计入 total；上一周取完整 7 天。
 * 与 recordReading 的每日统计共用本地日期键，跨时区/夏令时按本地日历计算。
 */
export function weeklyReading(
  daily: DailyReadingStats,
  now: number = Date.now(),
): WeeklyReading {
  const today = new Date(now)
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const mondayOffset = (startOfToday.getDay() + 6) % 7
  const weekStart = new Date(startOfToday)
  weekStart.setDate(startOfToday.getDate() - mondayOffset)
  const prevStart = new Date(weekStart)
  prevStart.setDate(weekStart.getDate() - 7)

  const startOfTomorrow = new Date(startOfToday)
  startOfTomorrow.setDate(startOfToday.getDate() + 1)

  const days: WeeklyReadingDay[] = []
  let totalSeconds = 0
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart)
    d.setDate(weekStart.getDate() + i)
    const day = localDateKey(d.getTime())
    const isFuture = d.getTime() >= startOfTomorrow.getTime()
    const isToday = d.getTime() === startOfToday.getTime()
    const seconds = isFuture ? 0 : (daily[day] ?? 0)
    if (!isFuture) totalSeconds += seconds
    days.push({ day, weekday: i, seconds, isToday, isFuture })
  }

  let previousWeekSeconds = 0
  for (let i = 0; i < 7; i++) {
    const d = new Date(prevStart)
    d.setDate(prevStart.getDate() + i)
    previousWeekSeconds += daily[localDateKey(d.getTime())] ?? 0
  }

  return { totalSeconds, previousWeekSeconds, days }
}

/**
 * 活跃计时状态机（纯逻辑，时间由调用方传入，方便单测）。
 *
 * 生命周期：
 *   resume(now)      窗口可见且聚焦 → 开始计时
 *   noteActivity(now) 有操作活动 → 刷新空闲时间；若因空闲暂停则恢复计时
 *   tick(now)        心跳 → 返回上一 tick 到 now 之间应计入的时间段
 *   pause(now)       失焦 / 隐藏 / 退出阅读 → 结算最后一段并暂停
 *
 * 不活跃的区间（失焦、隐藏、空闲）不会进入返回的 span，"丢弃睡眠区间"
 * 与"空闲暂停"都在这里完成。
 */
export class ReadingClock {
  private active = false
  private lastTickMs = 0
  private lastActivityMs = 0

  /** 当前是否在计时（空闲超时后会变为 false） */
  isActive(): boolean {
    return this.active
  }

  /** 窗口可见且聚焦 / 进入阅读页：开始计时（已激活时不重复重置） */
  resume(now: number): void {
    if (this.active) return
    this.active = true
    this.lastTickMs = now
    this.lastActivityMs = now
  }

  /** 记录一次用户活动；若因空闲暂停则从此刻恢复计时 */
  noteActivity(now: number): void {
    if (!this.active) {
      this.active = true
      this.lastTickMs = now
      this.lastActivityMs = now
      return
    }
    if (now > this.lastActivityMs) this.lastActivityMs = now
  }

  /**
   * 心跳：返回本次应累计的时间段；没有可计入的区间时返回 null。
   * - 时间回退：重置基准，不累计
   * - 空闲超过 IDLE_MS：暂停计时并丢弃当前未结算的小段
   * - 间隔超过 MAX_GAP_MS：视为睡眠 / 时间跳变，丢弃这一段并重置基准
   */
  tick(now: number): ReadingSpan | null {
    if (!this.active) return null

    if (now < this.lastTickMs) {
      this.lastTickMs = now
      this.lastActivityMs = Math.min(this.lastActivityMs, now)
      return null
    }

    if (now - this.lastActivityMs > IDLE_MS) {
      this.active = false
      this.lastTickMs = now
      return null
    }

    const start = this.lastTickMs
    const delta = now - start
    if (delta > MAX_GAP_MS) {
      // 系统睡眠 / 定时器长时间被挂起：这一段不算，但把基准挪到 now，
      // 后续正常心跳仍可继续累计
      this.lastTickMs = now
      return null
    }
    if (delta <= 0) return null

    this.lastTickMs = now
    return { startMs: start, endMs: now }
  }

  /** 暂停计时并返回尚未结算的最后一段（若有） */
  pause(now: number): ReadingSpan | null {
    if (!this.active) return null
    const span = this.tick(now)
    this.active = false
    return span
  }
}

/** 本地日期键：YYYY-MM-DD */
export function localDateKey(ms: number): string {
  const d = new Date(ms)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/**
 * 把一段时间按本地午夜拆成每天一段（跨午夜时分成两天）。
 * 返回按时间顺序排列、同一天已合并的 [{ day, ms }]。
 */
export function splitSpanByDay(startMs: number, endMs: number): Array<{ day: string; ms: number }> {
  if (!(endMs > startMs)) return []
  const out: Array<{ day: string; ms: number }> = []
  let cursor = startMs
  while (cursor < endMs) {
    const d = new Date(cursor)
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
    if (!(nextMidnight > cursor)) break
    const until = Math.min(endMs, nextMidnight)
    const day = localDateKey(cursor)
    const ms = until - cursor
    const last = out[out.length - 1]
    if (last && last.day === day) last.ms += ms
    else out.push({ day, ms })
    cursor = until
  }
  return out
}

function isValidBookStats(value: unknown): value is BookReadingStats {
  if (!value || typeof value !== 'object') return false
  const o = value as Record<string, unknown>
  return (
    typeof o.totalSeconds === 'number' &&
    Number.isFinite(o.totalSeconds) &&
    o.totalSeconds >= 0 &&
    typeof o.lastReadAt === 'number' &&
    Number.isFinite(o.lastReadAt) &&
    o.lastReadAt >= 0
  )
}

/** 读取某本书的阅读统计（没有记录或坏数据返回 null） */
export function loadBookStats(hash: string): BookReadingStats | null {
  try {
    const raw = localStorage.getItem(BOOK_KEY_PREFIX + hash)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isValidBookStats(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 写入某本书的阅读统计 */
export function saveBookStats(hash: string, stats: BookReadingStats): void {
  try {
    localStorage.setItem(BOOK_KEY_PREFIX + hash, JSON.stringify(stats))
  } catch (err) {
    // 存储满等异常不应打断阅读
    console.warn('阅读统计保存失败：', err)
  }
}

/** 清除某本书的阅读统计（删除书籍时顺带清理） */
export function clearBookStats(hash: string): void {
  try {
    localStorage.removeItem(BOOK_KEY_PREFIX + hash)
  } catch {
    // 忽略
  }
}

/** 读取全部书籍的阅读统计：hash → 统计 */
export function loadAllStats(): Record<string, BookReadingStats> {
  const result: Record<string, BookReadingStats> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(BOOK_KEY_PREFIX) || key === DAILY_STATS_KEY) continue
      try {
        const raw = localStorage.getItem(key)
        if (!raw) continue
        const parsed: unknown = JSON.parse(raw)
        if (!isValidBookStats(parsed)) continue
        const hash = key.slice(BOOK_KEY_PREFIX.length)
        if (hash) result[hash] = parsed
      } catch {
        // 忽略坏数据
      }
    }
  } catch {
    // localStorage 不可用时返回空表
  }
  return result
}

/** 读取每日阅读统计（坏条目跳过） */
/** 清空全部阅读统计（每本累计 + 每日汇总）；不影响书籍、进度与标注 */
export function clearAllStats(): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('oread.stats.')) keys.push(key)
    }
    for (const key of keys) localStorage.removeItem(key)
  } catch (err) {
    console.warn('清除阅读统计失败：', err)
  }
}

export function loadDailyStats(): DailyReadingStats {
  try {
    const raw = localStorage.getItem(DAILY_STATS_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: DailyReadingStats = {}
    for (const [day, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        DAY_KEY_RE.test(day) &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value > 0
      ) {
        result[day] = value
      }
    }
    return result
  } catch {
    return {}
  }
}

/** 写入每日阅读统计 */
export function saveDailyStats(stats: DailyReadingStats): void {
  try {
    localStorage.setItem(DAILY_STATS_KEY, JSON.stringify(stats))
  } catch (err) {
    console.warn('每日阅读统计保存失败：', err)
  }
}

/**
 * 把一段待落盘的累计写入存储：
 *   - 书籍累计秒数 = 已有值 + round(totalMs / 1000)（至少 1 秒）
 *   - 每日各桶 = 已有值 + round(该天 ms / 1000)
 * 读改写都在这里完成，调用方只维护内存 pending，避免频繁读 localStorage。
 */
export function recordReading(
  hash: string,
  totalMs: number,
  byDayMs: Record<string, number>,
  now: number = Date.now(),
): void {
  if (!hash || !(totalMs > 0)) return

  const prev = loadBookStats(hash)
  const added = Math.max(1, Math.round(totalMs / 1000))
  saveBookStats(hash, {
    totalSeconds: (prev?.totalSeconds ?? 0) + added,
    lastReadAt: now,
  })

  const daily = loadDailyStats()
  let changed = false
  for (const [day, ms] of Object.entries(byDayMs)) {
    if (!DAY_KEY_RE.test(day) || !(ms > 0)) continue
    const seconds = Math.max(1, Math.round(ms / 1000))
    daily[day] = (daily[day] ?? 0) + seconds
    changed = true
  }
  if (changed) saveDailyStats(daily)
}
