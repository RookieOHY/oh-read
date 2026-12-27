/**
 * 删除/撤销服务测试
 *
 * 重点覆盖曾造成数据损坏的 bug：必须先取完整记录再删除，
 * 撤销写回时 file Blob 与进度都要原样恢复。
 * 用 vi.mock 隔离 IndexedDB/localStorage，专注业务逻辑。
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { BookMetaLite, BookRecord } from '../core/Book'
import type { ReadingProgress } from '../core/progress'
import type { BookReadingStats } from '../core/readingStats'
import { createAnnotation } from '../core/annotations'

vi.mock('../core/Storage', () => ({
  getBook: vi.fn(),
  deleteBook: vi.fn(),
  addBook: vi.fn(),
  listAnnotations: vi.fn(),
  clearAnnotations: vi.fn(),
  clearTxtBook: vi.fn(),
  putAnnotation: vi.fn(),
}))
vi.mock('../core/progress', () => ({
  loadProgress: vi.fn(),
  saveProgress: vi.fn(),
  clearProgress: vi.fn(),
}))
vi.mock('../core/readingStats', () => ({
  loadBookStats: vi.fn(),
  saveBookStats: vi.fn(),
  clearBookStats: vi.fn(),
}))

import {
  getBook,
  deleteBook,
  addBook,
  listAnnotations,
  clearAnnotations,
  clearTxtBook,
  putAnnotation,
} from '../core/Storage'
import { loadProgress, saveProgress, clearProgress } from '../core/progress'
import { loadBookStats, saveBookStats, clearBookStats } from '../core/readingStats'
import { removeBook, restoreBooks } from './deleteService'

const FILE_BLOB = new Blob(['完整书籍内容'])
const RECORD: BookRecord = {
  id: 'book-1',
  hash: 'hash-1',
  title: '测试书',
  author: '作者',
  format: 'txt',
  cover: new Blob(['封面']),
  file: FILE_BLOB,
  fileName: '测试书.txt',
  addedAt: 1234,
}
const LITE: BookMetaLite = {
  id: RECORD.id,
  hash: RECORD.hash,
  title: RECORD.title,
  author: RECORD.author,
  format: RECORD.format,
  cover: RECORD.cover,
  fileName: RECORD.fileName,
  addedAt: RECORD.addedAt,
}
const PROGRESS: ReadingProgress = { index: 3, fraction: 0.5, overall: 0.42, updatedAt: 999 }
const READING_STATS: BookReadingStats = { totalSeconds: 3600, lastReadAt: 999 }
const ANNOTATIONS = [
  createAnnotation({ hash: 'hash-1', kind: 'highlight', value: 'epubcfi(/6/2!/1:0,/1:4)', now: 1 }),
  createAnnotation({ hash: 'hash-1', kind: 'bookmark', value: 'epubcfi(/6/4)', now: 2 }),
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getBook).mockResolvedValue(RECORD)
  vi.mocked(loadProgress).mockReturnValue(PROGRESS)
  vi.mocked(loadBookStats).mockReturnValue(READING_STATS)
  vi.mocked(listAnnotations).mockResolvedValue(ANNOTATIONS)
})

describe('removeBook', () => {
  it('先取完整记录再删除，返回含 file Blob 的暂存项', async () => {
    const pending = await removeBook(LITE)
    // 顺序：getBook 必须在 deleteBook 之前（否则拿到空壳 → 数据损坏）
    expect(getBook).toHaveBeenCalledWith('book-1')
    expect(deleteBook).toHaveBeenCalledWith('book-1')
    expect(vi.mocked(getBook).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deleteBook).mock.invocationCallOrder[0],
    )
    // 暂存的是完整记录，文件本体必须是原始 Blob（而不是空 Blob）
    expect(pending.record.file).toBe(FILE_BLOB)
    expect(pending.record).toEqual(RECORD)
  })

  it('TXT 书删除时清掉按章正文，EPUB 不碰 TXT 缓存', async () => {
    await removeBook(LITE) // LITE.format === 'txt'
    expect(clearTxtBook).toHaveBeenCalledWith('hash-1')

    // EPUB 的章节在文件里，没有独立的 TXT 正文记录
    vi.mocked(deleteBook).mockClear()
    vi.mocked(getBook).mockResolvedValue({ ...RECORD, format: 'epub' })
    await removeBook(LITE)
    expect(clearTxtBook).toHaveBeenCalledTimes(1)
  })

  it('删除时清理进度，但保留进度快照供撤销恢复', async () => {
    const pending = await removeBook(LITE)
    expect(clearProgress).toHaveBeenCalledWith('hash-1')
    expect(pending.progress).toEqual(PROGRESS)
  })

  it('删除时清理阅读时长统计，但保留快照供撤销恢复', async () => {
    const pending = await removeBook(LITE)
    expect(loadBookStats).toHaveBeenCalledWith('hash-1')
    expect(clearBookStats).toHaveBeenCalledWith('hash-1')
    expect(pending.readingStats).toEqual(READING_STATS)
    // 快照必须在清理之前取到
    expect(vi.mocked(loadBookStats).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(clearBookStats).mock.invocationCallOrder[0],
    )
  })

  it('记录不存在时抛错且不执行删除', async () => {
    vi.mocked(getBook).mockResolvedValue(null)
    await expect(removeBook(LITE)).rejects.toThrow('书籍不存在')
    expect(deleteBook).not.toHaveBeenCalled()
    // 记录都不存在，也不该去读/清标注与阅读统计
    expect(listAnnotations).not.toHaveBeenCalled()
    expect(clearAnnotations).not.toHaveBeenCalled()
    expect(loadBookStats).not.toHaveBeenCalled()
    expect(clearBookStats).not.toHaveBeenCalled()
  })

  it('删除时按 hash 整批清掉标注，但保留快照供撤销恢复', async () => {
    const pending = await removeBook(LITE)
    expect(listAnnotations).toHaveBeenCalledWith('hash-1')
    expect(clearAnnotations).toHaveBeenCalledWith('hash-1')
    expect(pending.annotations).toEqual(ANNOTATIONS)
    // 快照必须在清理之前取到
    expect(vi.mocked(listAnnotations).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(clearAnnotations).mock.invocationCallOrder[0],
    )
  })
})

describe('restoreBooks', () => {
  it('撤销后把完整记录与进度都写回', async () => {
    const pending = await removeBook(LITE)
    await restoreBooks([pending])
    expect(addBook).toHaveBeenCalledWith(RECORD)
    expect(saveProgress).toHaveBeenCalledWith('hash-1', PROGRESS)
  })

  it('撤销时把阅读时长快照写回', async () => {
    const pending = await removeBook(LITE)
    await restoreBooks([pending])
    expect(saveBookStats).toHaveBeenCalledWith('hash-1', READING_STATS)
  })

  it('撤销时把标注快照逐条写回（同 id 覆盖，不产生重复）', async () => {
    const pending = await removeBook(LITE)
    await restoreBooks([pending])
    expect(putAnnotation).toHaveBeenCalledTimes(ANNOTATIONS.length)
    expect(putAnnotation).toHaveBeenNthCalledWith(1, ANNOTATIONS[0])
    expect(putAnnotation).toHaveBeenNthCalledWith(2, ANNOTATIONS[1])
  })

  it('老版本暂存项没有标注/阅读统计字段时不炸（兼容旧撤销窗口）', async () => {
    const pending = await removeBook(LITE)
    await restoreBooks([{ ...pending, annotations: undefined as never, readingStats: undefined as never }])
    expect(addBook).toHaveBeenCalledWith(RECORD)
    expect(putAnnotation).not.toHaveBeenCalled()
    expect(saveBookStats).not.toHaveBeenCalled()
  })

  it('无进度/统计快照时不写回（新书撤销场景）', async () => {
    vi.mocked(loadProgress).mockReturnValue(null)
    vi.mocked(loadBookStats).mockReturnValue(null)
    const pending = await removeBook(LITE)
    await restoreBooks([pending])
    expect(addBook).toHaveBeenCalledWith(RECORD)
    expect(saveProgress).not.toHaveBeenCalled()
    expect(saveBookStats).not.toHaveBeenCalled()
  })

  it('批量撤销：多本书逐条恢复', async () => {
    const second = { ...RECORD, id: 'book-2', hash: 'hash-2' }
    vi.mocked(getBook).mockResolvedValueOnce(RECORD).mockResolvedValueOnce(second)
    const a = await removeBook(LITE)
    const b = await removeBook({ ...LITE, id: 'book-2', hash: 'hash-2' })
    await restoreBooks([a, b])
    expect(addBook).toHaveBeenCalledTimes(2)
    expect(addBook).toHaveBeenNthCalledWith(1, RECORD)
    expect(addBook).toHaveBeenNthCalledWith(2, second)
  })
})
