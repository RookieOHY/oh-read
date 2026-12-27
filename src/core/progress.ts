/**
 * 阅读进度存取 —— 基于 localStorage
 *
 * 进度模型（与 foliate-js 的 relocate 事件对应）：
 *   index    当前章节序号
 *   fraction 章内阅读比例（0~1）
 *   overall  全书阅读比例（0~1，用于恢复定位，见 ReaderView 的换算）
 *   updatedAt 最后阅读时间（书架"正在阅读"排序用）
 *
 * 关联键是书的**内容指纹 hash** 而不是 UUID id：
 *   同一本书删除后重新导入、或跨设备同步时，内容不变 hash 不变，
 *   进度就能找回；UUID 是副本身份，会随删除重导而变化。
 *
 * 为什么用 localStorage 而不是 IndexedDB：
 *   进度数据极小（每本书一条 JSON），localStorage 读写同步、简单可靠；
 *   书籍文件才走 IndexedDB。后续接云同步时只需替换本模块实现。
 */

/** 单本书的阅读进度 */
export interface ReadingProgress {
  /** 当前章节序号（relocate 事件提供） */
  index: number
  /** 章内阅读比例 0~1（relocate 事件提供） */
  fraction: number
  /** 全书阅读比例 0~1（由章节权重换算，恢复定位用它） */
  overall: number
  /** 最后阅读时间戳 */
  updatedAt: number
  /**
   * foliate 的整本书「位置」进度（约每 1500 字节一个位置，与字号/分页无关）。
   * 用于日票展示 `当前 / 总数`，旧章节进度记录没有这个字段。
   */
  location?: {
    current: number
    total: number
  }
  /**
   * 首次读完的时间戳。
   *
   * 它和 overall 承担不同语义：overall 回答「现在读到哪里」，finishedAt 回答
   * 「有没有读完过」。读树的一片叶子绑定的是后者——读完后回头重翻，overall
   * 会降到 99.9% 以下，但已经长出的叶子不能因此消失。
   */
  finishedAt?: number
}

const KEY_PREFIX = 'oread.progress.'
/** 与书架「已读完」状态共用同一条阈值 */
export const FINISHED_PROGRESS_THRESHOLD = 0.999

/** 合法时间戳（用于清洗旧数据里被手改坏的完成时间） */
function validTimestamp(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

/**
 * 给一次进度写入补上「读完印记」。
 *
 * 规则：
 *   - 写入自带合法 finishedAt（撤销恢复 / 快照）→ 原样使用
 *   - 之前已经读完过 → 延续旧印记，哪怕 overall 因回翻而下降
 *   - 这次首次越过 100% 阈值 → 记下 now
 *   - 尚未读完 → 不凭空添加字段，旧进度记录保持原样
 */
export function withCompletionStamp(
  progress: ReadingProgress,
  previous: ReadingProgress | null,
  now: number = Date.now(),
): ReadingProgress {
  const finishedAt =
    validTimestamp(progress.finishedAt) ??
    validTimestamp(previous?.finishedAt) ??
    (Number.isFinite(progress.overall) &&
    progress.overall >= FINISHED_PROGRESS_THRESHOLD
      ? now
      : undefined)
  if (finishedAt == null) {
    if (progress.finishedAt == null) return progress
    const next = { ...progress }
    delete next.finishedAt
    return next
  }
  return { ...progress, finishedAt }
}

/** 读取某本书的进度（没有记录时返回 null，表示从头开始读） */
export function loadProgress(hash: string): ReadingProgress | null {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + hash)
    return raw ? (JSON.parse(raw) as ReadingProgress) : null
  } catch {
    return null
  }
}

/** 写入某本书的进度 */
export function saveProgress(hash: string, progress: ReadingProgress): void {
  try {
    const previous = loadProgress(hash)
    localStorage.setItem(KEY_PREFIX + hash, JSON.stringify(withCompletionStamp(progress, previous)))
  } catch (err) {
    // 存储满等异常不应打断阅读
    console.warn('进度保存失败：', err)
  }
}

/** 清除某本书的进度（删除书籍时顺带清理） */
export function clearProgress(hash: string): void {
  try {
    localStorage.removeItem(KEY_PREFIX + hash)
  } catch {
    // 忽略
  }
}

/** 读取全部进度（"正在阅读"页排序用；MVP 先占位） */
export function loadAllProgress(): Array<ReadingProgress & { hash: string }> {
  const list: Array<ReadingProgress & { hash: string }> = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(KEY_PREFIX)) {
      try {
        const p = JSON.parse(localStorage.getItem(key) ?? '') as ReadingProgress
        list.push({ ...p, hash: key.slice(KEY_PREFIX.length) })
      } catch {
        // 忽略坏数据
      }
    }
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt)
}
