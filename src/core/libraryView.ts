/**
 * 书架显示偏好与筛选 —— 全局轻量偏好，走 localStorage。
 *
 * 封面网格是默认视图；列表用于快速定位；卡片突出封面与进度；书架用竖立书脊呈现藏书。
 * 筛选基于 progressMap（hash → 全书比例）派生出在读 / 已读完 / 未读。
 */

import { FINISHED_PROGRESS_THRESHOLD } from './progress'

export type LibraryView = 'grid' | 'list' | 'cards' | 'shelf'

export type LibraryFilter = 'all' | 'reading' | 'finished' | 'unread'

export type BookReadingStatus = 'unread' | 'reading' | 'finished'

const STORAGE_KEY = 'oread.libraryView.v1'

export function normalizeLibraryView(input: unknown): LibraryView {
  if (input === 'list' || input === 'cards' || input === 'shelf') return input
  return 'grid'
}

export function loadLibraryView(): LibraryView {
  try {
    return normalizeLibraryView(localStorage.getItem(STORAGE_KEY))
  } catch {
    return 'grid'
  }
}

export function saveLibraryView(view: LibraryView): void {
  try {
    localStorage.setItem(STORAGE_KEY, view)
  } catch (err) {
    // 存储异常不应打断浏览
    console.warn('书架视图偏好保存失败：', err)
  }
}

/** 新导入书籍展示「新增」字块的时间窗口（天） */
export const NEW_BOOK_DAYS = 7

/** 是否为最近新导入的书（按导入时间判断） */
export function isNewBook(book: { addedAt: number }, now: number = Date.now()): boolean {
  if (!Number.isFinite(book.addedAt) || book.addedAt <= 0) return false
  return now - book.addedAt < NEW_BOOK_DAYS * 24 * 60 * 60 * 1000
}

/** 粗粒度阅读状态：≤0.1% 视为未读，≥99.9% 视为已读完，其余为在读 */
export function bookReadingStatus(progress?: number): BookReadingStatus {
  if (progress == null || !Number.isFinite(progress) || progress <= 0.001) return 'unread'
  if (progress >= FINISHED_PROGRESS_THRESHOLD) return 'finished'
  return 'reading'
}

/** 按状态筛选书籍；all 原样返回（保持传入顺序） */
export function filterBooksByStatus<T extends { hash: string }>(
  books: readonly T[],
  progressMap: Record<string, number>,
  filter: LibraryFilter,
): T[] {
  if (filter === 'all') return [...books]
  return books.filter(book => bookReadingStatus(progressMap[book.hash]) === filter)
}
