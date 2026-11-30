/**
 * 书架置顶存取 —— 基于 localStorage
 *
 * 置顶按书籍 id 记录（书架上的"位置"偏好，不是书籍内容的一部分），
 * 数据极小，与阅读进度一样走 localStorage。
 *
 * 关联键用 UUID id 而不是内容 hash：
 *   置顶表达的是"这本书在我书架上的位置"，删除后重新导入属于新副本，
 *   默认不该自动继承置顶状态。
 */

const KEY = 'oread.pinned.books'

/** 读取置顶的书籍 id 列表（坏数据回退为空数组） */
export function loadPinned(): string[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** 写入置顶列表（去重；存储异常不打断操作） */
export function savePinned(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set(ids)]))
  } catch (err) {
    console.warn('置顶状态保存失败：', err)
  }
}

/**
 * 置顶优先排序：置顶书籍移到最前，两组内部保持原有顺序。
 *
 * 用稳定的 Array.prototype.sort（现代引擎保证稳定），只比较"是否置顶"，
 * 因此未置顶/已置顶书籍之间的相对顺序都不会被打乱。
 */
export function sortPinnedFirst<T extends { id: string }>(
  books: readonly T[],
  pinnedIds: readonly string[],
): T[] {
  if (pinnedIds.length === 0) return [...books]
  const pinned = new Set(pinnedIds)
  return [...books].sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)))
}
