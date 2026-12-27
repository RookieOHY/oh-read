/**
 * 删除服务 —— 软删除 + 撤销的完整管线
 *
 * 与 importService 对称：把"从书架移除一本书"的业务规则收口到这里。
 *
 * 关键顺序（曾出过数据损坏 bug，勿改）：
 *   先 getBook 拿完整记录（含文件本体）→ 取进度快照 → 再 deleteBook。
 *   若先删后取，getBook 必然返回 null，只能拿 BookMetaLite 拼一个空 Blob 兜底，
 *   撤销写回后书的文件本体就是 0 字节 —— 书彻底废了。
 *
 * 撤销时把完整记录与进度快照原样写回（进度按 hash 关联，删除时清掉的要补回来）。
 * 标注（高亮/书签/笔记）同理：删书时按 hash 整批清掉，撤销时写回快照。
 * 阅读时长统计同理：快照本书累计并清理，撤销时恢复；全局每日统计不回滚。
 */

import type { BookMetaLite, BookRecord } from '../core/Book'
import type { Annotation } from '../core/annotations'
import {
  addBook,
  clearAnnotations,
  clearTxtBook,
  deleteBook,
  getBook,
  listAnnotations,
  putAnnotation,
} from '../core/Storage'
import { clearProgress, loadProgress, saveProgress, type ReadingProgress } from '../core/progress'
import {
  clearBookStats,
  loadBookStats,
  saveBookStats,
  type BookReadingStats,
} from '../core/readingStats'

/** 一个待撤销的删除项：完整记录 + 删除前的进度、标注与阅读时长快照 */
export interface PendingDelete {
  record: BookRecord
  progress: ReadingProgress | null
  annotations: Annotation[]
  readingStats: BookReadingStats | null
}

/**
 * 删除一本书，返回暂存项供上层放进撤销窗口。
 * 记录不存在时抛错（上层会显示"删除失败"），不执行删除。
 */
export async function removeBook(book: BookMetaLite): Promise<PendingDelete> {
  // ① 先取完整记录（含 file Blob / 封面）——删除后就来不及了
  const record = await getBook(book.id)
  if (!record) throw new Error(`书籍不存在：${book.id}`)
  // ② 进度、标注与阅读时长快照（撤销时要恢复）
  const progress = loadProgress(book.hash)
  const annotations = await listAnnotations(book.hash)
  const readingStats = loadBookStats(book.hash)
  // ③ 真正删除 + 清理进度、标注、阅读统计与 TXT 章节缓存
  await deleteBook(book.id)
  clearProgress(book.hash)
  clearBookStats(book.hash)
  await clearAnnotations(book.hash)
  // TXT 的正文按章存在库里（几十 MB 级），不清理会永久残留；
  // 撤销删除后重开书会重新切分一次，换来的是不用在撤销窗口里常驻整本正文
  if (record.format === 'txt') await clearTxtBook(book.hash)
  return { record, progress, annotations, readingStats }
}

/**
 * 撤销删除：把暂存的记录、进度、标注与阅读时长写回库中。
 * 由上层负责清空暂存数组（这里只负责写回）。
 */
export async function restoreBooks(items: PendingDelete[]): Promise<void> {
  for (const { record, progress, annotations, readingStats } of items) {
    await addBook(record)
    if (progress) saveProgress(record.hash, progress)
    if (readingStats) saveBookStats(record.hash, readingStats)
    for (const annotation of annotations ?? []) await putAnnotation(annotation)
  }
}
