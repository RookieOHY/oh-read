/**
 * 阅读时钟 Hook —— 把 ReadingClock 接到浏览器事件与 React 生命周期上
 *
 * 只在阅读页（ReaderView）里启用：
 *   - enabled 为 true（书籍打开完成）后开始计时，避免把加载书的时间算进去
 *   - 窗口可见且聚焦才算“在读”；失焦延迟 100ms 复核 document.hasFocus()，
 *     避免焦点进出章节 iframe 时误暂停
 *   - 窗口层（工具栏 / 抽屉 / 排版胶囊）用 capture 监听 pointerdown / keydown /
 *     wheel / touchstart；章节 iframe 内的活动由 ReaderView 调 noteActivity 上报
 *   - 心跳每 TICK_MS 结算一段，攒到 FLUSH_MS 或暂停 / 退出时写入 localStorage
 *
 * 返回稳定的 noteActivity 回调（内部经 ref 转发到当前 effect 的时钟），
 * 可以安全地放进 ReaderView 打开书籍 effect 的依赖数组。
 */

import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import {
  FLUSH_MS,
  ReadingClock,
  TICK_MS,
  loadBookStats,
  recordReading,
  splitSpanByDay,
  splitSpanByHour,
  type ReadingSpan,
} from '../../core/readingStats'
import { upsertReadingSession } from '../../core/readingSessions'

export interface ReadingClockHandle {
  /** 稳定的活动上报回调（供打开书籍 effect 依赖） */
  noteActivity: () => void
  /** 当前会话开始时间；未启用时为 0。翻页统计用它区分不同次阅读 */
  startedAtRef: MutableRefObject<number>
}

export function useReadingClock(
  hash: string,
  enabled: boolean,
  /** 当前全书进度（0–1）的实时引用，用于会话时间线的进度区间快照 */
  overallRef?: MutableRefObject<number | null>,
): ReadingClockHandle {
  const noteRef = useRef<() => void>(() => {})
  const noteActivity = useCallback(() => noteRef.current(), [])
  const startedAtRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      noteRef.current = () => {}
      startedAtRef.current = 0
      return
    }

    const clock = new ReadingClock()
    /** 本次打开阅读器的时间，作为会话标识；离开页面后日票显示为「本次」 */
    const sessionStartedAt = Date.now()
    startedAtRef.current = sessionStartedAt
    /** 会话开始时的进度快照（打开完成时 relocate 已给出） */
    const initialOverall = overallRef?.current ?? null
    /** 尚未落盘的累计时长（毫秒）与按天拆分 */
    let pendingMs = 0
    /** 本次会话累计时长（毫秒，随 flush 增长而不会清零） */
    let sessionMs = 0
    let pendingDays: Record<string, number> = {}
    /** 尚未落盘的按小时累计（日期 → 24 个小时桶的毫秒数） */
    let pendingHours: Record<string, number[]> = {}
    /** 本次会话第一次 / 最后一次真正计入阅读的时间（时间线真实起止） */
    let firstActiveAt: number | null = null
    let lastActiveAt: number | null = null
    /** 上一次落盘的会话签名：内容没变时不重复写 localStorage */
    let lastPersisted = ''

    /** 窗口当前是否可见且获得焦点（iframe 内的焦点也算在本 document 上） */
    const engaged = () =>
      document.visibilityState === 'visible' && document.hasFocus()

    const addSpan = (span: ReadingSpan | null) => {
      if (!span) return
      const ms = span.endMs - span.startMs
      if (!(ms > 0)) return
      pendingMs += ms
      sessionMs += ms
      if (firstActiveAt === null || span.startMs < firstActiveAt) firstActiveAt = span.startMs
      if (lastActiveAt === null || span.endMs > lastActiveAt) lastActiveAt = span.endMs
      for (const part of splitSpanByDay(span.startMs, span.endMs)) {
        pendingDays[part.day] = (pendingDays[part.day] ?? 0) + part.ms
      }
      for (const part of splitSpanByHour(span.startMs, span.endMs)) {
        const buckets = (pendingHours[part.day] ??= Array.from({ length: 24 }, () => 0))
        buckets[part.hour] += part.ms
      }
    }

    /**
     * 把本次会话快照写入会话日志（时间线用）：
     * 起止时间是首末活跃段，pages 取书籍统计里本次会话的翻页数，
     * 进度区间用打开时 / 当前的 overall 快照。
     */
    const persistSession = () => {
      if (!(sessionMs > 0) || firstActiveAt === null || lastActiveAt === null) return
      const bookStats = loadBookStats(hash)
      const pages =
        bookStats?.session && bookStats.session.startedAt === sessionStartedAt
          ? bookStats.session.pages
          : 0
      const currentOverall = overallRef?.current ?? null
      const startOverall = initialOverall ?? currentOverall
      const endOverall = currentOverall
      const signature = [
        firstActiveAt,
        lastActiveAt,
        sessionMs,
        pages,
        startOverall ?? '',
        endOverall ?? '',
      ].join('|')
      if (signature === lastPersisted) return
      lastPersisted = signature
      upsertReadingSession({
        id: sessionStartedAt,
        hash,
        startedAt: firstActiveAt,
        endedAt: lastActiveAt,
        seconds: Math.max(1, Math.round(sessionMs / 1000)),
        pages,
        ...(startOverall !== null ? { startOverall } : {}),
        ...(endOverall !== null ? { endOverall } : {}),
      })
    }

    const flush = () => {
      if (pendingMs > 0) {
        const ms = pendingMs
        const byDay = pendingDays
        const byHour = pendingHours
        pendingMs = 0
        pendingDays = {}
        pendingHours = {}
        recordReading(hash, ms, byDay, byHour, Date.now(), {
          startedAt: sessionStartedAt,
          elapsedMs: sessionMs,
        })
      }
      persistSession()
    }

    /** 暂停计时并把最后一段与内存里的累计立即落盘 */
    const pauseAndFlush = (now: number) => {
      addSpan(clock.pause(now))
      flush()
    }

    const onActivity = () => {
      const now = Date.now()
      if (!engaged()) return
      clock.noteActivity(now)
    }

    const onFocus = () => {
      if (engaged()) clock.resume(Date.now())
    }

    const onVisibility = () => {
      if (engaged()) clock.resume(Date.now())
      else pauseAndFlush(Date.now())
    }

    // blur 在焦点移进章节 iframe 时也会触发；延迟复核，仍在文档内就不暂停
    let blurTimer: number | undefined
    const onBlur = () => {
      if (blurTimer !== undefined) window.clearTimeout(blurTimer)
      blurTimer = window.setTimeout(() => {
        blurTimer = undefined
        if (!document.hasFocus()) pauseAndFlush(Date.now())
      }, 100)
    }

    const onTick = () => {
      const now = Date.now()
      if (!engaged()) {
        pauseAndFlush(now)
        return
      }
      addSpan(clock.tick(now))
      // 空闲超时自动暂停：把之前攒的几段先落盘
      if (!clock.isActive()) flush()
    }

    const onLeave = () => {
      addSpan(clock.pause(Date.now()))
      flush()
    }

    noteRef.current = () => {
      if (!engaged()) return
      clock.noteActivity(Date.now())
    }

    if (engaged()) clock.resume(Date.now())

    window.addEventListener('pointerdown', onActivity, { capture: true, passive: true })
    window.addEventListener('keydown', onActivity, { capture: true, passive: true })
    window.addEventListener('wheel', onActivity, { capture: true, passive: true })
    window.addEventListener('touchstart', onActivity, { capture: true, passive: true })
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('beforeunload', onLeave)
    const tickTimer = window.setInterval(onTick, TICK_MS)
    const flushTimer = window.setInterval(flush, FLUSH_MS)

    return () => {
      window.clearInterval(tickTimer)
      window.clearInterval(flushTimer)
      if (blurTimer !== undefined) window.clearTimeout(blurTimer)
      window.removeEventListener('pointerdown', onActivity, true)
      window.removeEventListener('keydown', onActivity, true)
      window.removeEventListener('wheel', onActivity, true)
      window.removeEventListener('touchstart', onActivity, true)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('beforeunload', onLeave)
      noteRef.current = () => {}
      startedAtRef.current = 0
      // 离开阅读页（按钮 / Esc / 菜单）时结算并落盘，与进度补写同一时机
      addSpan(clock.pause(Date.now()))
      flush()
    }
  }, [hash, enabled, overallRef])

  return useMemo(() => ({ noteActivity, startedAtRef }), [noteActivity])
}
