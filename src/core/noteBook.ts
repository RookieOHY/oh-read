/**
 * 随记手帐的纯数据与排版工具
 *
 * 手帐只收录正文划线（highlight），书签不进入随记；每条划线的原文、时间、
 * 章节名与挂在它上面的随记都来自同一条 Annotation，不再复制一份数据。
 * 时间轴按「划线时间」（createdAt）从早到晚排列，同一时刻用 id 稳定兜底。
 */

import type { Annotation } from './annotations'
import type { BookReview } from './bookReviews'

/** 手帐条目之间的固定间距（与 styles.css 的 .nb-flow gap 保持一致） */
export const NOTE_ENTRY_GAP = 20

export function compareHighlights(a: Annotation, b: Annotation): number {
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id)
}

/** 取出一本书（或全部书）的划线并按时间排序，书签不参与随记 */
export function collectNoteHighlights(annotations: readonly Annotation[]): Annotation[] {
  return annotations.filter(item => item.kind === 'highlight').sort(compareHighlights)
}

/** 按书籍内容指纹分组；每个分组内部已按划线时间排序 */
export function groupNoteHighlights(
  annotations: readonly Annotation[],
): Record<string, Annotation[]> {
  const grouped: Record<string, Annotation[]> = {}
  for (const item of annotations) {
    if (item.kind !== 'highlight') continue
    ;(grouped[item.hash] ??= []).push(item)
  }
  for (const hash of Object.keys(grouped)) {
    grouped[hash].sort(compareHighlights)
  }
  return grouped
}

/** 写过随记的划线数（空白随记不算） */
export function countWrittenNotes(highlights: readonly Annotation[]): number {
  return highlights.reduce((count, item) => count + (item.note.trim() ? 1 : 0), 0)
}

/** 一本书的最近手帐活动时间：评论更新时间与划线 / 随记的最新变更时间 */
export function noteBookActivity(
  highlights: readonly Annotation[],
  review?: BookReview,
): number {
  let latest = review && Number.isFinite(review.updatedAt) ? review.updatedAt : 0
  for (const item of highlights) {
    if (item.kind !== 'highlight') continue
    if (Number.isFinite(item.createdAt)) latest = Math.max(latest, item.createdAt)
    if (Number.isFinite(item.updatedAt)) latest = Math.max(latest, item.updatedAt)
  }
  return latest
}

function validDate(ts: number): Date | null {
  if (!Number.isFinite(ts) || ts <= 0) return null
  const date = new Date(ts)
  return Number.isNaN(date.getTime()) ? null : date
}

/** 手帐里的短日期：YYYY.MM.DD（本地时区）；无效时间返回空串 */
export function formatNoteDay(ts: number): string {
  const date = validDate(ts)
  if (!date) return ''
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}.${mm}.${dd}`
}

/** 手帐里的时刻：HH:mm（本地时区）；无效时间返回空串 */
export function formatNoteClock(ts: number): string {
  const date = validDate(ts)
  if (!date) return ''
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/** 标题页上的完整日期：YYYY年M月D日（本地时区）；无效时间返回空串 */
export function formatNoteLongDate(ts: number): string {
  const date = validDate(ts)
  if (!date) return ''
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

/**
 * 按测量出的条目高度分页，条目不拆开、不丢失。
 *
 * heights[i] 对应 items[i]（单位 px）；availableHeight 是一页正文区的可用高度。
 * 单条比整页还高时独占一页，由页面正文区滚动兜底。测不到高度时也要保证
 * 条目仍全部落到某一页，所以非法高度按 0 处理、非法页高按不分页处理。
 */
export function paginateNoteEntries<T>(
  items: readonly T[],
  heights: readonly number[],
  availableHeight: number,
  gap: number = NOTE_ENTRY_GAP,
): T[][] {
  if (items.length === 0) return []
  const budget =
    Number.isFinite(availableHeight) && availableHeight > 0
      ? availableHeight
      : Number.POSITIVE_INFINITY
  const spacing = Number.isFinite(gap) && gap > 0 ? gap : 0
  const pages: T[][] = []
  let page: T[] = []
  let used = 0

  items.forEach((item, index) => {
    const raw = heights[index]
    const height = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0
    if (page.length === 0) {
      page = [item]
      used = height
      return
    }
    if (used + spacing + height > budget) {
      pages.push(page)
      page = [item]
      used = height
      return
    }
    page.push(item)
    used += spacing + height
  })

  if (page.length > 0) pages.push(page)
  return pages
}
