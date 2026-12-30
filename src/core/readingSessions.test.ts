import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSIONS_STATS_KEY, localDateKey } from './readingStats'
import {
  clearReadingSessions,
  loadReadingSessions,
  normalizeReadingSession,
  saveReadingSessions,
  sessionsForDay,
  upsertReadingSession,
  type ReadingSessionRecord,
} from './readingSessions'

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

const DAY = new Date(2026, 11, 30, 10, 0, 0).getTime()

function session(patch: Partial<ReadingSessionRecord> = {}): ReadingSessionRecord {
  return {
    id: 1000,
    hash: 'hash-a',
    startedAt: DAY,
    endedAt: DAY + 60_000,
    seconds: 60,
    pages: 3,
    ...patch,
  }
}

describe('会话日志清洗', () => {
  it('保留合法记录与可选进度', () => {
    expect(normalizeReadingSession(session({ startOverall: 0.1, endOverall: 0.2 }))).toEqual(
      session({ startOverall: 0.1, endOverall: 0.2 }),
    )
    expect(normalizeReadingSession(session())).toEqual(session())
  })

  it('坏数据 / 非法字段直接丢弃，越界进度静默忽略', () => {
    expect(normalizeReadingSession(null)).toBeNull()
    expect(normalizeReadingSession([])).toBeNull()
    expect(normalizeReadingSession(session({ id: 0 }))).toBeNull()
    expect(normalizeReadingSession(session({ hash: '' }))).toBeNull()
    expect(normalizeReadingSession(session({ endedAt: DAY - 1 }))).toBeNull()
    expect(normalizeReadingSession(session({ seconds: -1 }))).toBeNull()
    expect(normalizeReadingSession(session({ pages: '3' as unknown as number }))).toBeNull()
    expect(normalizeReadingSession(session({ startOverall: 1.5, endOverall: -0.1 }))).toEqual(
      session(),
    )
  })
})

describe('会话日志存取', () => {
  it('不存在或坏 JSON 时返回空数组', () => {
    expect(loadReadingSessions()).toEqual([])
    localStorage.setItem(SESSIONS_STATS_KEY, '{bad')
    expect(loadReadingSessions()).toEqual([])
    localStorage.setItem(SESSIONS_STATS_KEY, '{}')
    expect(loadReadingSessions()).toEqual([])
  })

  it('按开始时间升序读取并跳过坏条目', () => {
    localStorage.setItem(
      SESSIONS_STATS_KEY,
      JSON.stringify([
        session({ id: 2, startedAt: DAY + 120_000, endedAt: DAY + 180_000 }),
        { bad: true },
        session({ id: 1 }),
      ]),
    )
    expect(loadReadingSessions().map(item => item.id)).toEqual([1, 2])
  })

  it('保存后可读回，clear 清空', () => {
    saveReadingSessions([session()])
    expect(loadReadingSessions()).toEqual([session()])
    clearReadingSessions()
    expect(loadReadingSessions()).toEqual([])
  })
})

describe('upsertReadingSession', () => {
  it('同 id 覆盖更新（会话持续增长时原地刷新）', () => {
    upsertReadingSession(session(), DAY)
    upsertReadingSession(
      session({
        endedAt: DAY + 300_000,
        seconds: 260,
        pages: 12,
        startOverall: 0.1,
        endOverall: 0.15,
      }),
      DAY,
    )
    expect(loadReadingSessions()).toEqual([
      session({
        endedAt: DAY + 300_000,
        seconds: 260,
        pages: 12,
        startOverall: 0.1,
        endOverall: 0.15,
      }),
    ])
  })

  it('不同 id 追加并按开始时间排序；非法输入忽略', () => {
    upsertReadingSession(session({ id: 2, startedAt: DAY + 600_000, endedAt: DAY + 660_000 }), DAY)
    upsertReadingSession(session({ id: 1 }), DAY)
    upsertReadingSession(session({ id: 0 }), DAY)
    expect(loadReadingSessions().map(item => item.id)).toEqual([1, 2])
  })

  it('写入时裁剪超过 366 天的旧会话', () => {
    const old = new Date(2024, 0, 1, 10).getTime()
    upsertReadingSession(
      session({ id: 1, startedAt: old, endedAt: old + 60_000 }),
      DAY,
    )
    upsertReadingSession(session({ id: 2 }), DAY)
    expect(loadReadingSessions().map(item => item.id)).toEqual([2])
  })
})

describe('sessionsForDay', () => {
  it('按开始日期过滤并按时间升序', () => {
    const nextDay = new Date(2026, 11, 31, 9).getTime()
    const sessions = [
      session({ id: 3, startedAt: nextDay, endedAt: nextDay + 60_000 }),
      session({ id: 2, startedAt: DAY + 60_000, endedAt: DAY + 120_000 }),
      session({ id: 1 }),
    ]
    expect(sessionsForDay(sessions, localDateKey(DAY)).map(item => item.id)).toEqual([1, 2])
  })
})
