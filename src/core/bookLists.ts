/**
 * 书单（Book Lists）数据模型与持久化。
 *
 * 书单是「书架 → 分组」的轻量引用集合：只存书籍 id，不复制书籍本体。
 * 数据键 oread.bookLists.v1 走 localStorage（与置顶、进度一致；书籍文件才进 IndexedDB）。
 *
 * 所有变更函数都是纯函数：不修改入参，返回新数组；
 * 没有实际变化时返回原数组引用，调用方据此跳过保存与重渲染。
 */

export interface BookList {
  /** 书单 id（稳定，不随重命名变化） */
  id: string
  /** 书单名称（已 trim、压缩空白、长度受限） */
  name: string
  /** 书籍 id（BookRecord.id），保持加入顺序、去重 */
  bookIds: string[]
  createdAt: number
  updatedAt: number
}

export const BOOK_LISTS_STORAGE_KEY = 'oread.bookLists.v1'

/** 书单名长度上限（按字符计） */
export const BOOK_LIST_NAME_MAX = 40

/** 文件夹透明度偏好（0 = 完全不透明，90 = 很透） */
export const BOOK_LIST_FOLDER_STORAGE_KEY = 'oread.bookListFolder.v1'
export const DEFAULT_FOLDER_TRANSPARENCY = 45
export const MAX_FOLDER_TRANSPARENCY = 90

/** 生成书单 id：优先随机 UUID，退化到时间戳 + 随机串 */
function newListId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }
  return `list-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** 规范化书单名：去首尾空白、压缩连续空白、截断到上限 */
export function normalizeBookListName(input: string): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, BOOK_LIST_NAME_MAX)
}

/** 去重并剔除空 id */
function normalizeBookIds(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    const id = raw.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

/**
 * 清洗外部数据（localStorage / 备份导入）：
 * 丢弃结构不合法的项，补齐时间戳，同名或重复 id 只保留第一条。
 */
export function normalizeBookLists(input: unknown): BookList[] {
  if (!Array.isArray(input)) return []
  const seenListIds = new Set<string>()
  const result: BookList[] = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!id || seenListIds.has(id)) continue
    const name = typeof item.name === 'string' ? normalizeBookListName(item.name) : ''
    if (!name) continue
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0
    const updatedAt =
      typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
        ? item.updatedAt
        : createdAt
    seenListIds.add(id)
    result.push({
      id,
      name,
      bookIds: normalizeBookIds(item.bookIds),
      createdAt,
      updatedAt,
    })
  }
  return result
}

/** 读取书单列表（坏数据回退为空数组） */
export function loadBookLists(): BookList[] {
  try {
    const raw = localStorage.getItem(BOOK_LISTS_STORAGE_KEY)
    if (!raw) return []
    return normalizeBookLists(JSON.parse(raw))
  } catch {
    return []
  }
}

/** 写入书单列表（存储异常不打断浏览） */
export function saveBookLists(lists: readonly BookList[]): void {
  try {
    localStorage.setItem(BOOK_LISTS_STORAGE_KEY, JSON.stringify(lists))
  } catch (err) {
    console.warn('书单保存失败：', err)
  }
}

/** 新建书单（排在最前）；名称为空时返回 null，不创建 */
export function createBookList(
  lists: readonly BookList[],
  name: string,
  bookIds: readonly string[] = [],
  now: number = Date.now(),
): { lists: BookList[]; list: BookList | null } {
  const cleanName = normalizeBookListName(name)
  if (!cleanName) return { lists: [...lists], list: null }
  const list: BookList = {
    id: newListId(),
    name: cleanName,
    bookIds: normalizeBookIds([...bookIds]),
    createdAt: now,
    updatedAt: now,
  }
  return { lists: [list, ...lists], list }
}

/** 重命名书单；找不到、名称为空或未变化时返回原引用 */
export function renameBookList(
  lists: readonly BookList[],
  id: string,
  name: string,
  now: number = Date.now(),
): BookList[] {
  const cleanName = normalizeBookListName(name)
  if (!cleanName) return [...lists]
  let changed = false
  const next = lists.map(list => {
    if (list.id !== id || list.name === cleanName) return list
    changed = true
    return { ...list, name: cleanName, updatedAt: now }
  })
  return changed ? next : [...lists]
}

/** 删除书单；找不到时返回原引用 */
export function deleteBookList(lists: readonly BookList[], id: string): BookList[] {
  const next = lists.filter(list => list.id !== id)
  return next.length === lists.length ? [...lists] : next
}

/** 向书单追加书籍（去重）；没有新增或找不到书单时返回原引用 */
export function addBooksToList(
  lists: readonly BookList[],
  id: string,
  bookIds: readonly string[],
  now: number = Date.now(),
): BookList[] {
  const additions = normalizeBookIds([...bookIds])
  if (additions.length === 0) return [...lists]
  let changed = false
  const next = lists.map(list => {
    if (list.id !== id) return list
    const existing = new Set(list.bookIds)
    const fresh = additions.filter(bookId => !existing.has(bookId))
    if (fresh.length === 0) return list
    changed = true
    return { ...list, bookIds: [...list.bookIds, ...fresh], updatedAt: now }
  })
  return changed ? next : [...lists]
}

/** 从书单移除书籍；没有命中或找不到书单时返回原引用 */
export function removeBooksFromList(
  lists: readonly BookList[],
  id: string,
  bookIds: readonly string[],
  now: number = Date.now(),
): BookList[] {
  const removals = new Set(bookIds)
  if (removals.size === 0) return [...lists]
  let changed = false
  const next = lists.map(list => {
    if (list.id !== id) return list
    const kept = list.bookIds.filter(bookId => !removals.has(bookId))
    if (kept.length === list.bookIds.length) return list
    changed = true
    return { ...list, bookIds: kept, updatedAt: now }
  })
  return changed ? next : [...lists]
}

/** 整体设置书单内的书籍（批量“已选 / 未选”保存）；内容一致时返回原引用 */
export function setListBooks(
  lists: readonly BookList[],
  id: string,
  bookIds: readonly string[],
  now: number = Date.now(),
): BookList[] {
  const clean = normalizeBookIds([...bookIds])
  let changed = false
  const next = lists.map(list => {
    if (list.id !== id) return list
    if (
      list.bookIds.length === clean.length &&
      list.bookIds.every((bookId, index) => bookId === clean[index])
    ) {
      return list
    }
    changed = true
    return { ...list, bookIds: clean, updatedAt: now }
  })
  return changed ? next : [...lists]
}

/** 规范化文件夹透明度：整数，范围 0 ~ MAX_FOLDER_TRANSPARENCY，非法值回落默认 */
export function normalizeFolderTransparency(input: unknown): number {
  // 注意 Number(null) === 0：未保存过（getItem 返回 null）必须回落到默认值
  if (input == null) return DEFAULT_FOLDER_TRANSPARENCY
  if (typeof input === 'string' && input.trim() === '') return DEFAULT_FOLDER_TRANSPARENCY
  if (typeof input !== 'number' && typeof input !== 'string') return DEFAULT_FOLDER_TRANSPARENCY
  const value = typeof input === 'number' ? input : Number(input)
  if (!Number.isFinite(value)) return DEFAULT_FOLDER_TRANSPARENCY
  return Math.min(MAX_FOLDER_TRANSPARENCY, Math.max(0, Math.round(value)))
}

export function loadFolderTransparency(): number {
  try {
    return normalizeFolderTransparency(localStorage.getItem(BOOK_LIST_FOLDER_STORAGE_KEY))
  } catch {
    return DEFAULT_FOLDER_TRANSPARENCY
  }
}

export function saveFolderTransparency(value: number): void {
  try {
    localStorage.setItem(
      BOOK_LIST_FOLDER_STORAGE_KEY,
      String(normalizeFolderTransparency(value)),
    )
  } catch (err) {
    console.warn('书单文件夹透明度保存失败：', err)
  }
}

/**
 * 每个文件夹（书单）独立记录自己的透明度：{ [listId]: 0~90 }。
 *
 * 旧版本存的是单个数字（所有文件夹联动），读取时收进 `LEGACY_DEFAULT_KEY`，
 * 作为还没单独调过的文件夹的默认值；一旦拖动某个文件夹的滑杆，就只改它自己的条目。
 */
export type FolderTransparencyMap = Record<string, number>

/** 旧版全局透明度迁移后占用的保留键（不是真实书单 id） */
export const LEGACY_DEFAULT_KEY = '*'

/** 清洗透明度映射：只保留值为数字 / 数字字符串的条目并规范化范围 */
export function normalizeFolderTransparencyMap(input: unknown): FolderTransparencyMap {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out: FolderTransparencyMap = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const id = key.trim()
    if (!id) continue
    if (typeof value !== 'number' && typeof value !== 'string') continue
    const numeric = typeof value === 'number' ? value : value.trim() === '' ? NaN : Number(value)
    if (!Number.isFinite(numeric)) continue
    out[id] = normalizeFolderTransparency(numeric)
  }
  return out
}

/** 读取每个文件夹的透明度映射；兼容旧版存单个数字的情况 */
export function loadFolderTransparencyMap(): FolderTransparencyMap {
  try {
    const raw = localStorage.getItem(BOOK_LIST_FOLDER_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'number' || typeof parsed === 'string') {
      return { [LEGACY_DEFAULT_KEY]: normalizeFolderTransparency(parsed) }
    }
    return normalizeFolderTransparencyMap(parsed)
  } catch {
    return {}
  }
}

export function saveFolderTransparencyMap(map: FolderTransparencyMap): void {
  try {
    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, JSON.stringify(map))
  } catch (err) {
    console.warn('书单文件夹透明度保存失败：', err)
  }
}

/** 某个书单当前生效的透明度：自己的条目 → 旧版全局值 → 默认值 */
export function resolveFolderTransparency(
  map: FolderTransparencyMap,
  listId: string,
): number {
  const own = map[listId]
  if (own != null) return normalizeFolderTransparency(own)
  const legacy = map[LEGACY_DEFAULT_KEY]
  if (legacy != null) return normalizeFolderTransparency(legacy)
  return DEFAULT_FOLDER_TRANSPARENCY
}

/** 只修改指定书单的透明度（不联动其它文件夹）；值没变时返回原引用 */
export function setFolderTransparency(
  map: FolderTransparencyMap,
  listId: string,
  value: number,
): FolderTransparencyMap {
  const clean = normalizeFolderTransparency(value)
  if (resolveFolderTransparency(map, listId) === clean && map[listId] != null) return map
  return { ...map, [listId]: clean }
}

/** 删除书单时清掉它的透明度条目；不存在时返回原引用 */
export function removeFolderTransparency(
  map: FolderTransparencyMap,
  listId: string,
): FolderTransparencyMap {
  if (map[listId] == null) return map
  const next = { ...map }
  delete next[listId]
  return next
}
