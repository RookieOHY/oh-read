/**
 * 阅读时长统计测试
 *
 * 关注：
 *   1. 心跳状态机：累计、空闲暂停、睡眠/跳变丢弃、暂停与恢复
 *   2. 跨午夜按本地日期拆分
 *   3. localStorage 存取容错、删除清理、全量读取
 *   4. recordReading 合并累计（至少记 1 秒）与每日汇总
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DAILY_STATS_KEY,
  HOURLY_STATS_KEY,
  IDLE_MS,
  MAX_GAP_MS,
  ReadingClock,
  clearBookStats,
  loadAllStats,
  loadBookStats,
  loadDailyStats,
  loadHourlyStats,
  localDateKey,
  recordPageTurn,
  recordReading,
  saveBookStats,
  saveDailyStats,
  saveHourlyStats,
  splitSpanByDay,
  splitSpanByHour,
  weeklyReading,
  type BookReadingStats,
} from './readingStats'

/**
 * Node 22+ 自带一个全局 localStorage（方法集不全），
 * 与 jsdom/浏览器差异会让测试敏感 —— 按项目约定 stub 掉。
 */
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

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

describe('ReadingClock', () => {
  it('激活后按 tick 间隔累计时间段', () => {
    const clock = new ReadingClock()
    expect(clock.isActive()).toBe(false)
    expect(clock.tick(10_000)).toBeNull()

    clock.resume(0)
    expect(clock.isActive()).toBe(true)
    expect(clock.tick(10_000)).toEqual({ startMs: 0, endMs: 10_000 })
    expect(clock.tick(20_000)).toEqual({ startMs: 10_000, endMs: 20_000 })
  })

  it('连续空闲超过 IDLE_MS 后自动暂停，有活动再恢复', () => {
    const clock = new ReadingClock()
    clock.resume(0)
    // 每 10 秒一次心跳，但完全没有操作；到 5 分钟仍算在读
    for (let t = 10_000; t <= IDLE_MS; t += 10_000) {
      expect(clock.tick(t)).not.toBeNull()
    }
    expect(clock.isActive()).toBe(true)

    // 超过 5 分钟无操作：暂停，并丢弃当前未结算的小段
    expect(clock.tick(IDLE_MS + 10_000)).toBeNull()
    expect(clock.isActive()).toBe(false)
    expect(clock.tick(IDLE_MS + 20_000)).toBeNull()

    // 有活动立刻恢复，空闲时间不计入
    clock.noteActivity(IDLE_MS + 30_000)
    expect(clock.isActive()).toBe(true)
    expect(clock.tick(IDLE_MS + 40_000)).toEqual({
      startMs: IDLE_MS + 30_000,
      endMs: IDLE_MS + 40_000,
    })
  })

  it('活动会刷新空闲计时', () => {
    const clock = new ReadingClock()
    clock.resume(0)
    clock.tick(10_000)
    clock.noteActivity(250_000)
    // 距上次 tick 已 240 秒（> MAX_GAP）这一段丢弃；活动时间已刷新，不会判空闲
    expect(clock.tick(250_000)).toBeNull()
    clock.noteActivity(260_000)
    expect(clock.tick(270_000)).toEqual({ startMs: 250_000, endMs: 270_000 })
    expect(clock.isActive()).toBe(true)
  })

  it('tick 间隔超过 MAX_GAP_MS 视为睡眠/时间跳变，丢弃这一段', () => {
    const clock = new ReadingClock()
    clock.resume(0)
    // 70 秒没心跳（超过 MAX_GAP_MS，但还没到空闲超时）
    expect(clock.tick(MAX_GAP_MS + 10_000)).toBeNull()
    // 基准已挪到 now，后续正常心跳恢复累计
    expect(clock.tick(MAX_GAP_MS + 20_000)).toEqual({
      startMs: MAX_GAP_MS + 10_000,
      endMs: MAX_GAP_MS + 20_000,
    })
  })

  it('时间回退不累计并重置基准', () => {
    const clock = new ReadingClock()
    clock.resume(1000)
    expect(clock.tick(500)).toBeNull()
    expect(clock.tick(1500)).toEqual({ startMs: 500, endMs: 1500 })
  })

  it('pause 结算最后一段并停止；恢复后不补齐暂停期间', () => {
    const clock = new ReadingClock()
    clock.resume(0)
    expect(clock.tick(10_000)).not.toBeNull()
    expect(clock.pause(25_000)).toEqual({ startMs: 10_000, endMs: 25_000 })
    expect(clock.isActive()).toBe(false)
    expect(clock.pause(30_000)).toBeNull()
    expect(clock.tick(40_000)).toBeNull()

    clock.resume(50_000)
    expect(clock.tick(60_000)).toEqual({ startMs: 50_000, endMs: 60_000 })
  })

  it('重复 resume 不重置基准', () => {
    const clock = new ReadingClock()
    clock.resume(0)
    clock.tick(10_000)
    clock.resume(15_000)
    expect(clock.tick(20_000)).toEqual({ startMs: 10_000, endMs: 20_000 })
  })
})

describe('跨午夜拆分', () => {
  it('localDateKey 输出本地日期 YYYY-MM-DD', () => {
    expect(localDateKey(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05')
    expect(localDateKey(new Date(2026, 11, 27, 0, 0, 1).getTime())).toBe('2026-12-27')
  })

  it('同一段跨午夜拆成两天', () => {
    const start = new Date(2026, 11, 26, 23, 59, 50).getTime()
    const end = start + 20_000
    expect(splitSpanByDay(start, end)).toEqual([
      { day: '2026-12-26', ms: 10_000 },
      { day: '2026-12-27', ms: 10_000 },
    ])
  })

  it('同一天不拆分', () => {
    const start = new Date(2026, 11, 26, 10, 0, 0).getTime()
    expect(splitSpanByDay(start, start + 30_000)).toEqual([
      { day: '2026-12-26', ms: 30_000 },
    ])
  })

  it('跨越多个午夜也能逐天拆分', () => {
    const start = new Date(2026, 11, 30, 23, 59, 55).getTime()
    const end = new Date(2027, 0, 1, 0, 0, 5).getTime()
    expect(splitSpanByDay(start, end)).toEqual([
      { day: '2026-12-30', ms: 5_000 },
      { day: '2026-12-31', ms: 86_400_000 },
      { day: '2027-01-01', ms: 5_000 },
    ])
  })

  it('非法区间返回空数组', () => {
    expect(splitSpanByDay(100, 100)).toEqual([])
    expect(splitSpanByDay(200, 100)).toEqual([])
  })
})

describe('本周阅读汇总', () => {
  it('周一为一周起点，汇总本周与上一周并标记今天', () => {
    const now = new Date(2026, 11, 27, 12, 0, 0).getTime() // 2026-12-27 周日
    const stats = weeklyReading(
      {
        '2026-12-21': 100,
        '2026-12-27': 200,
        '2026-12-20': 50,
        '2026-12-14': 70,
      },
      now,
    )
    expect(stats.totalSeconds).toBe(300)
    expect(stats.previousWeekSeconds).toBe(120)
    expect(stats.days).toHaveLength(7)
    expect(stats.days[0]).toMatchObject({ day: '2026-12-21', weekday: 0, seconds: 100 })
    expect(stats.days[6]).toMatchObject({
      day: '2026-12-27',
      weekday: 6,
      seconds: 200,
      isToday: true,
      isFuture: false,
    })
  })

  it('未来日期占位为 0 且不计入本周总时长', () => {
    const now = new Date(2026, 11, 23, 9, 0, 0).getTime() // 周三
    const stats = weeklyReading({ '2026-12-21': 30, '2026-12-26': 99 }, now)
    expect(stats.totalSeconds).toBe(30)
    expect(stats.days[1]).toMatchObject({ day: '2026-12-22', isToday: false })
    expect(stats.days[2]).toMatchObject({ day: '2026-12-23', isToday: true })
    expect(stats.days[5]).toMatchObject({ day: '2026-12-26', seconds: 0, isFuture: true })
    expect(stats.days[6]).toMatchObject({ day: '2026-12-27', isFuture: true })
  })
})

describe('书籍统计存取', () => {
  it('保存后能读回；不存在时返回 null', () => {
    expect(loadBookStats('hash-a')).toBeNull()
    const stats: BookReadingStats = { totalSeconds: 123, lastReadAt: 456 }
    saveBookStats('hash-a', stats)
    expect(loadBookStats('hash-a')).toEqual(stats)
  })

  it('读取时保留合法的新增字段，丢弃坏字段而不拖垮旧字段', () => {
    localStorage.setItem(
      'oread.stats.hash-a',
      JSON.stringify({
        totalSeconds: 100,
        lastReadAt: 200,
        firstReadAt: 50,
        dailySeconds: { '2026-12-27': 60, bad: 5, '2026-12-28': -3 },
        dailyPages: { '2026-12-27': 3, '2026-12-28': -1 },
        session: { startedAt: 10, seconds: 20, pages: 2 },
      }),
    )
    expect(loadBookStats('hash-a')).toEqual({
      totalSeconds: 100,
      lastReadAt: 200,
      firstReadAt: 50,
      dailySeconds: { '2026-12-27': 60 },
      dailyPages: { '2026-12-27': 3 },
      session: { startedAt: 10, seconds: 20, pages: 2 },
    })
  })

  it('坏 JSON / 字段不合法时返回 null 而不是崩', () => {
    localStorage.setItem('oread.stats.bad-json', '{')
    localStorage.setItem('oread.stats.bad-shape', JSON.stringify({ totalSeconds: -1 }))
    localStorage.setItem(
      'oread.stats.bad-type',
      JSON.stringify({ totalSeconds: '12', lastReadAt: 0 }),
    )
    expect(loadBookStats('bad-json')).toBeNull()
    expect(loadBookStats('bad-shape')).toBeNull()
    expect(loadBookStats('bad-type')).toBeNull()
  })

  it('clearBookStats 只清除指定书的统计', () => {
    saveBookStats('hash-a', { totalSeconds: 10, lastReadAt: 1 })
    saveBookStats('hash-b', { totalSeconds: 20, lastReadAt: 2 })
    clearBookStats('hash-a')
    expect(loadBookStats('hash-a')).toBeNull()
    expect(loadBookStats('hash-b')).toEqual({ totalSeconds: 20, lastReadAt: 2 })
  })

  it('loadAllStats 按 hash 汇总，忽略每日 / 小时 / 会话键与坏数据', () => {
    saveBookStats('hash-a', { totalSeconds: 10, lastReadAt: 1 })
    saveBookStats('hash-b', { totalSeconds: 20, lastReadAt: 2 })
    saveDailyStats({ '2026-12-27': 99 })
    saveHourlyStats({ '2026-12-27': Array.from({ length: 24 }, () => 0).map((_, i) => (i === 9 ? 60 : 0)) })
    localStorage.setItem(
      'oread.stats.sessions.v1',
      JSON.stringify([{ id: 1, hash: 'hash-a', startedAt: 1, endedAt: 2, seconds: 1, pages: 0 }]),
    )
    localStorage.setItem('oread.stats.corrupt', 'not-json')
    expect(loadAllStats()).toEqual({
      'hash-a': { totalSeconds: 10, lastReadAt: 1 },
      'hash-b': { totalSeconds: 20, lastReadAt: 2 },
    })
  })
})

describe('每日统计存取', () => {
  it('保存后能读回', () => {
    expect(loadDailyStats()).toEqual({})
    saveDailyStats({ '2026-12-26': 60, '2026-12-27': 120 })
    expect(loadDailyStats()).toEqual({ '2026-12-26': 60, '2026-12-27': 120 })
  })

  it('过滤坏日期、非正数与非对象', () => {
    localStorage.setItem(
      DAILY_STATS_KEY,
      JSON.stringify({
        '2026-12-27': 30,
        'not-a-date': 50,
        '2026-12-28': -2,
        '2026-12-29': '10',
        '2026-12-30': 0,
      }),
    )
    expect(loadDailyStats()).toEqual({ '2026-12-27': 30 })

    localStorage.setItem(DAILY_STATS_KEY, '[]')
    expect(loadDailyStats()).toEqual({})
    localStorage.setItem(DAILY_STATS_KEY, '{bad')
    expect(loadDailyStats()).toEqual({})
  })
})

describe('recordReading', () => {
  it('写入书籍累计与每日汇总，lastReadAt 用传入时间', () => {
    recordReading('hash-a', 30_000, { '2026-12-27': 30_000 }, {}, 1_700_000_000_000)
    expect(loadBookStats('hash-a')).toEqual({
      totalSeconds: 30,
      lastReadAt: 1_700_000_000_000,
      firstReadAt: 1_700_000_000_000,
      dailySeconds: { '2026-12-27': 30 },
    })
    expect(loadDailyStats()).toEqual({ '2026-12-27': 30 })
  })

  it('多次累计在已有值上相加', () => {
    recordReading('hash-a', 30_000, { '2026-12-27': 30_000 }, {}, 100)
    recordReading('hash-a', 15_000, { '2026-12-27': 15_000, '2026-12-28': 1 }, {}, 200)
    expect(loadBookStats('hash-a')).toEqual({
      totalSeconds: 45,
      lastReadAt: 200,
      firstReadAt: 100,
      dailySeconds: { '2026-12-27': 45, '2026-12-28': 1 },
    })
    expect(loadDailyStats()).toEqual({ '2026-12-27': 45, '2026-12-28': 1 })
  })

  it('四舍五入且至少有 1 秒（不足 1 秒的短阅读也留下痕迹）', () => {
    recordReading('hash-a', 400, { '2026-12-27': 400 }, {}, 10)
    recordReading('hash-b', 29_600, { '2026-12-27': 29_800 }, {}, 20)
    expect(loadBookStats('hash-a')?.totalSeconds).toBe(1)
    expect(loadDailyStats()).toEqual({ '2026-12-27': 31 })
  })

  it('跨午夜拆分后的每日数据分别累加，书总时长取总毫秒', () => {
    const start = new Date(2026, 11, 26, 23, 59, 50).getTime()
    const end = start + 20_000
    const parts = splitSpanByDay(start, end)
    const byDay: Record<string, number> = {}
    for (const part of parts) byDay[part.day] = part.ms
    recordReading('hash-a', end - start, byDay, {}, 123)
    expect(loadBookStats('hash-a')?.totalSeconds).toBe(20)
    expect(loadDailyStats()).toEqual({ '2026-12-26': 10, '2026-12-27': 10 })
  })

  it('空 hash 或非正时长直接忽略', () => {
    recordReading('', 30_000, { '2026-12-27': 30_000 }, {}, 1)
    recordReading('hash-a', 0, { '2026-12-27': 0 }, {}, 1)
    expect(loadAllStats()).toEqual({})
    expect(loadDailyStats()).toEqual({})
  })

  it('无效日期键不写入每日统计', () => {
    recordReading('hash-a', 10_000, { bad: 10_000 }, {}, 1)
    expect(loadBookStats('hash-a')?.totalSeconds).toBe(10)
    expect(loadDailyStats()).toEqual({})
  })

  it('升级旧统计时把旧的 lastReadAt 迁移为近似起始日，之后不再改动', () => {
    localStorage.setItem('oread.stats.hash-a', JSON.stringify({ totalSeconds: 20, lastReadAt: 100 }))
    recordReading('hash-a', 10_000, { '2026-12-27': 10_000 }, {}, 500)
    recordReading('hash-a', 10_000, { '2026-12-28': 10_000 }, {}, 900)
    expect(loadBookStats('hash-a')).toMatchObject({
      totalSeconds: 40,
      firstReadAt: 100,
      dailySeconds: { '2026-12-27': 10, '2026-12-28': 10 },
    })
  })
})

describe('阅读会话与翻页统计', () => {
  const dayMs = new Date(2026, 11, 27, 12, 0, 0).getTime()
  const day = localDateKey(dayMs)

  it('同一会话内时长按时长覆盖更新，页数保留并累加', () => {
    recordReading('hash-a', 10_000, { [day]: 10_000 }, {}, dayMs, {
      startedAt: 500,
      elapsedMs: 10_000,
    })
    recordPageTurn('hash-a', 500, dayMs + 1000)
    recordReading('hash-a', 5_000, { [day]: 5_000 }, {}, dayMs + 2000, {
      startedAt: 500,
      elapsedMs: 15_000,
    })
    recordPageTurn('hash-a', 500, dayMs + 3000)
    expect(loadBookStats('hash-a')).toMatchObject({
      totalSeconds: 15,
      dailySeconds: { [day]: 15 },
      dailyPages: { [day]: 2 },
      session: { startedAt: 500, seconds: 15, pages: 2 },
    })
  })

  it('新的会话会替换「本次」页数，但按日的页数继续累计', () => {
    recordPageTurn('hash-a', 500, dayMs)
    recordPageTurn('hash-a', 900, dayMs + 1000)
    expect(loadBookStats('hash-a')).toMatchObject({
      dailyPages: { [day]: 2 },
      session: { startedAt: 900, pages: 1 },
    })
  })

  it('会话开始前或非法参数不记录翻页', () => {
    recordPageTurn('hash-a', 0, 1000)
    recordPageTurn('', 500, 1000)
    expect(loadBookStats('hash-a')).toBeNull()
    expect(loadAllStats()).toEqual({})
  })
})

describe('splitSpanByHour', () => {
  it('空区间与倒置区间返回空数组', () => {
    expect(splitSpanByHour(100, 100)).toEqual([])
    expect(splitSpanByHour(200, 100)).toEqual([])
  })

  it('按本地整点拆分，跨午夜的日期与小时都正确', () => {
    const start = new Date(2026, 11, 26, 23, 59, 50).getTime()
    const end = start + 20_000 // 23:59:50 → 次日 00:00:10
    expect(splitSpanByHour(start, end)).toEqual([
      { day: '2026-12-26', hour: 23, ms: 10_000 },
      { day: '2026-12-27', hour: 0, ms: 10_000 },
    ])
  })

  it('同一小时内完整保留，跨整点时按比例分到两个桶', () => {
    const start = new Date(2026, 11, 27, 21, 59, 55).getTime()
    const end = start + 30_000 // 21:59:55 → 22:00:25
    const parts = splitSpanByHour(start, end)
    expect(parts).toEqual([
      { day: '2026-12-27', hour: 21, ms: 5_000 },
      { day: '2026-12-27', hour: 22, ms: 25_000 },
    ])
    expect(parts.reduce((sum, part) => sum + part.ms, 0)).toBe(30_000)
  })

  it('多个小时的长区间按顺序拆分', () => {
    const start = new Date(2026, 11, 27, 22, 30, 0).getTime()
    const end = new Date(2026, 11, 28, 1, 15, 0).getTime()
    expect(splitSpanByHour(start, end).map(part => [part.day, part.hour, part.ms])).toEqual([
      ['2026-12-27', 22, 30 * 60_000],
      ['2026-12-27', 23, 60 * 60_000],
      ['2026-12-28', 0, 60 * 60_000],
      ['2026-12-28', 1, 15 * 60_000],
    ])
  })
})

describe('小时统计存取', () => {
  it('写入后原样读回，只保留 24 桶的有效日期', () => {
    const buckets = Array.from({ length: 24 }, () => 0)
    buckets[22] = 600
    buckets[23] = 300
    saveHourlyStats({ '2026-12-27': buckets })
    expect(loadHourlyStats()).toEqual({ '2026-12-27': buckets })
  })

  it('坏 JSON / 非对象 / 坏日期 / 长度不对 / 负值 / 全零都跳过', () => {
    localStorage.setItem(HOURLY_STATS_KEY, '{bad')
    expect(loadHourlyStats()).toEqual({})
    localStorage.setItem(HOURLY_STATS_KEY, '[]')
    expect(loadHourlyStats()).toEqual({})
    localStorage.setItem(
      HOURLY_STATS_KEY,
      JSON.stringify({
        '2026-12-27': [1, 2],
        'not-a-date': Array.from({ length: 24 }, () => 1),
        '2026-12-28': Array.from({ length: 24 }, (_, i) => (i === 0 ? -1 : 1)),
        '2026-12-29': Array.from({ length: 24 }, () => 0),
        '2026-12-30': Array.from({ length: 24 }, (_, i) => (i === 22 ? 90 : 0)),
      }),
    )
    expect(loadHourlyStats()).toEqual({
      '2026-12-30': Array.from({ length: 24 }, (_, i) => (i === 22 ? 90 : 0)),
    })
  })
})

describe('recordReading 的小时桶', () => {
  it('按天按小时累加；同一天多次写入在已有值上相加', () => {
    const first = Array.from({ length: 24 }, () => 0)
    first[22] = 15_000
    first[23] = 5_000
    recordReading('hash-a', 20_000, { '2026-12-27': 20_000 }, { '2026-12-27': first }, 100)
    const second = Array.from({ length: 24 }, () => 0)
    second[22] = 30_000
    recordReading('hash-a', 30_000, { '2026-12-27': 30_000 }, { '2026-12-27': second }, 200)
    const hourly = loadHourlyStats()
    expect(hourly['2026-12-27'][22]).toBe(45)
    expect(hourly['2026-12-27'][23]).toBe(5)
    expect(hourly['2026-12-27']).toHaveLength(24)
  })

  it('无效日期键与无效桶值忽略，但书与每日统计照常写入', () => {
    const buckets = Array.from({ length: 24 }, () => 0)
    buckets[8] = 10_000
    recordReading(
      'hash-a',
      10_000,
      { '2026-12-27': 10_000 },
      { bad: buckets, '2026-12-27': buckets },
      100,
    )
    expect(loadBookStats('hash-a')?.totalSeconds).toBe(10)
    expect(loadDailyStats()).toEqual({ '2026-12-27': 10 })
    expect(loadHourlyStats()['2026-12-27'][8]).toBe(10)
    expect(Object.keys(loadHourlyStats())).toEqual(['2026-12-27'])
  })

  it('超出保留期的日期会被清理（保留今天与最近 365 天）', () => {
    const now = new Date(2026, 11, 28, 12, 0, 0).getTime()
    const old = Array.from({ length: 24 }, () => 0)
    old[22] = 100
    const keepEdge = Array.from({ length: 24 }, () => 0)
    keepEdge[22] = 50
    const yesterday = Array.from({ length: 24 }, () => 0)
    yesterday[22] = 70
    // 保留 366 天：以 2026-12-28 为今天，最早保留 2025-12-28
    saveHourlyStats({
      '2025-12-27': old,
      '2025-12-28': keepEdge,
      '2026-12-27': yesterday,
    })
    const today = Array.from({ length: 24 }, () => 0)
    today[21] = 10_000
    recordReading('hash-a', 10_000, { '2026-12-28': 10_000 }, { '2026-12-28': today }, now)
    const hourly = loadHourlyStats()
    expect(hourly['2025-12-27']).toBeUndefined()
    expect(hourly['2025-12-28']).toBeDefined()
    expect(hourly['2026-12-27']).toBeDefined()
    expect(hourly['2026-12-28'][21]).toBe(10)
  })
})
