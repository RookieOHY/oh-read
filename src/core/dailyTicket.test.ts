import { describe, expect, it } from 'vitest'
import {
  buildDailyTicket,
  formatTicketDate,
  formatTicketDuration,
  formatTicketPages,
  formatTicketWeekday,
  ticketSerial,
} from './dailyTicket'
import type { ReadingProgress } from './progress'
import type { BookReadingStats } from './readingStats'

const NOW = new Date(2026, 7, 29, 12, 0, 0).getTime()
const START = new Date(2026, 7, 21, 9, 30, 0).getTime()
const BOOK = { title: 'Heart the Lover', author: 'Lily King' }

function makeProgress(overall: number): ReadingProgress {
  return {
    index: 2,
    fraction: 0.4,
    overall,
    updatedAt: NOW,
    location: { current: 88, total: 511 },
  }
}

describe('阅读日票文案', () => {
  it('编号、日期、星期与中文时长格式', () => {
    expect(ticketSerial(NOW)).toBe('D08292026')
    expect(formatTicketDate(NOW)).toBe('08.29.2026')
    expect(formatTicketWeekday(NOW)).toBe('周六')
    expect(formatTicketDate(null)).toBe('—')
    expect(formatTicketDate(0)).toBe('—')
    expect(formatTicketDuration(0)).toBe('0 分钟')
    expect(formatTicketDuration(42)).toBe('42 秒')
    expect(formatTicketDuration(53 * 60)).toBe('53 分钟')
    expect(formatTicketDuration(4 * 3600 + 57 * 60)).toBe('4 小时 57 分')
    expect(formatTicketDuration(5 * 3600)).toBe('5 小时')
    expect(formatTicketDuration(50 * 3600)).toBe('2 天 2 小时')
    expect(formatTicketDuration(null)).toBe('—')
    expect(formatTicketPages(0)).toBe('0 页')
    expect(formatTicketPages(10)).toBe('10 页')
    expect(formatTicketPages(null)).toBe('—')
  })

  it('用真实进度与统计构建在读书籍的日票', () => {
    const stats: BookReadingStats = {
      totalSeconds: 53 * 60,
      lastReadAt: NOW - 3600_000,
      firstReadAt: START,
      dailySeconds: { '2026-08-29': 32 * 60 },
      dailyPages: { '2026-08-29': 10 },
      session: { startedAt: NOW - 1800_000, seconds: 29 * 60, pages: 0 },
    }
    const ticket = buildDailyTicket(BOOK, makeProgress(0.17), stats, NOW)
    expect(ticket).toEqual({
      serial: 'D08292026',
      dateLabel: '08.29.2026',
      weekdayLabel: '周六',
      startDateLabel: '08.21.2026',
      status: 'reading',
      statusLabel: '在读',
      title: 'Heart the Lover',
      author: 'Lily King',
      progressRatio: 0.17,
      progressPercent: 17,
      locationLabel: '88 / 511',
      totalTimeLabel: '53 分钟',
      sessionTimeLabel: '29 分钟',
      sessionPagesLabel: '0 页',
      todayTimeLabel: '32 分钟',
      todayPagesLabel: '10 页',
    })
  })

  it('已读完显示「已完成」，进度钳制在 0–1', () => {
    const ticket = buildDailyTicket(
      { title: '读完的书', author: '' },
      makeProgress(1.4),
      null,
      NOW,
    )
    expect(ticket.status).toBe('finished')
    expect(ticket.statusLabel).toBe('已完成')
    expect(ticket.progressRatio).toBe(1)
    expect(ticket.progressPercent).toBe(100)
    expect(ticket.author).toBe('未知作者')
  })

  it('旧统计缺少分日 / 会话字段时显示「—」，起始日退回最近阅读或进度时间', () => {
    const legacy: BookReadingStats = {
      totalSeconds: 1800,
      lastReadAt: START,
    }
    const ticket = buildDailyTicket(
      { title: '旧统计', author: '作者' },
      { index: 0, fraction: 0, overall: 0.5, updatedAt: NOW },
      legacy,
      NOW,
    )
    expect(ticket.startDateLabel).toBe('08.21.2026')
    expect(ticket.totalTimeLabel).toBe('30 分钟')
    expect(ticket.sessionTimeLabel).toBe('—')
    expect(ticket.sessionPagesLabel).toBe('—')
    expect(ticket.todayTimeLabel).toBe('—')
    expect(ticket.todayPagesLabel).toBe('—')
    expect(ticket.locationLabel).toBeNull()
  })

  it('没有阅读记录的未读书籍不编造时长与起始日', () => {
    const ticket = buildDailyTicket(BOOK, null, null, NOW)
    expect(ticket.status).toBe('unread')
    expect(ticket.statusLabel).toBe('未开始')
    expect(ticket.progressPercent).toBe(0)
    expect(ticket.startDateLabel).toBe('—')
    expect(ticket.totalTimeLabel).toBe('—')
    expect(ticket.todayPagesLabel).toBe('—')
  })

  it('有统计但没有今日记录时，今日值为 0 而不是缺失', () => {
    const stats: BookReadingStats = {
      totalSeconds: 60,
      lastReadAt: START,
      firstReadAt: START,
      dailySeconds: { '2026-08-21': 60 },
      dailyPages: { '2026-08-21': 2 },
      session: { startedAt: START, seconds: 60, pages: 2 },
    }
    const ticket = buildDailyTicket(BOOK, { index: 0, fraction: 0, overall: 0.1, updatedAt: START }, stats, NOW)
    expect(ticket.todayTimeLabel).toBe('0 分钟')
    expect(ticket.todayPagesLabel).toBe('0 页')
  })
})
