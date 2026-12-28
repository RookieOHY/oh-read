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

/** 书单文件夹透明度：全局偏好（设置页「外观 → 书单文件夹」里选档位；0 = 不透明，越大越透） */
export const BOOK_LIST_FOLDER_STORAGE_KEY = 'oread.bookListFolder.v1'
export const DEFAULT_FOLDER_TRANSPARENCY = 45
export const MAX_FOLDER_TRANSPARENCY = 70

/** 设置页的离散档位（默认值 45 即「适中」，与旧滑杆默认一致） */
export const FOLDER_TRANSPARENCY_STEPS: readonly { value: number; label: string }[] = [
  { value: 0, label: '不透明' },
  { value: 25, label: '微透' },
  { value: 45, label: '适中' },
  { value: 70, label: '通透' },
]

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

/** 吸附到最近的预设档位，保证设置页永远有一个选项处于选中态 */
export function snapFolderTransparency(value: unknown): number {
  const clean = normalizeFolderTransparency(value)
  let best = FOLDER_TRANSPARENCY_STEPS[0].value
  for (const step of FOLDER_TRANSPARENCY_STEPS) {
    if (Math.abs(step.value - clean) < Math.abs(best - clean)) best = step.value
  }
  return best
}

/**
 * 读取全局文件夹透明度。
 *
 * 兼容旧数据：这里历史上存过单个数字，也存过「按书单 id 的映射」
 * （{ "*": 45, "list-1": 75 }）。现在只保留一个全局值：优先取 "*"，
 * 否则取映射里的第一个有效数字，再吸附到最近的档位。
 */
export function loadFolderTransparency(): number {
  try {
    const raw = localStorage.getItem(BOOK_LIST_FOLDER_STORAGE_KEY)
    if (raw == null || raw.trim() === '') return DEFAULT_FOLDER_TRANSPARENCY
    let parsed: unknown = raw
    try {
      parsed = JSON.parse(raw)
    } catch {
      // 旧版可能直接存了纯数字字符串
    }
    let value: unknown = parsed
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const map = parsed as Record<string, unknown>
      value =
        map['*'] ??
        Object.values(map).find(
          entry => typeof entry === 'number' || typeof entry === 'string',
        )
    }
    return snapFolderTransparency(
      typeof value === 'number' || typeof value === 'string'
        ? value
        : DEFAULT_FOLDER_TRANSPARENCY,
    )
  } catch {
    return DEFAULT_FOLDER_TRANSPARENCY
  }
}

export function saveFolderTransparency(value: number): void {
  try {
    localStorage.setItem(
      BOOK_LIST_FOLDER_STORAGE_KEY,
      String(snapFolderTransparency(value)),
    )
  } catch (err) {
    console.warn('书单文件夹透明度保存失败：', err)
  }
}

/**
 * 书单文件夹样式（设置页「外观 → 书单文件夹 → 样式」里选，全局记忆）：
 *   - archive 档案紫（默认）：视频同款版式的竖版产品紫档案夹（#7a2fa8 → #4c1d70），白色书页滑出 / 翻面
 *   - glass   磨砂玻璃：带书封扇形的半透明玻璃文件夹（旧样式，保留可切换）
 */
export type FolderStyle = 'archive' | 'glass'

export const FOLDER_STYLE_STORAGE_KEY = 'oread.bookListStyle.v1'
export const DEFAULT_FOLDER_STYLE: FolderStyle = 'archive'

export const FOLDER_STYLE_OPTIONS: readonly { value: FolderStyle; label: string }[] = [
  { value: 'archive', label: '档案紫' },
  { value: 'glass', label: '磨砂玻璃' },
]

/** 规范化文件夹样式：未知 / 非法值一律回落默认（档案紫） */
export function normalizeFolderStyle(input: unknown): FolderStyle {
  let value: unknown = input
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === 'glass' || trimmed === 'archive') return trimmed
    try {
      value = JSON.parse(trimmed)
    } catch {
      // 不合法 JSON 走默认
      return DEFAULT_FOLDER_STYLE
    }
    if (value === 'glass' || value === 'archive') return value
  }
  if (value && typeof value === 'object' && 'style' in value) {
    const style = (value as { style?: unknown }).style
    if (style === 'glass' || style === 'archive') return style
  }
  return DEFAULT_FOLDER_STYLE
}

/** 读取全局文件夹样式；没存过或坏数据 → 档案紫 */
export function loadFolderStyle(): FolderStyle {
  try {
    const raw = localStorage.getItem(FOLDER_STYLE_STORAGE_KEY)
    if (raw == null) return DEFAULT_FOLDER_STYLE
    let parsed: unknown = raw
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
    return normalizeFolderStyle(parsed)
  } catch {
    return DEFAULT_FOLDER_STYLE
  }
}

/** 写入全局文件夹样式（存 JSON 字符串，便于备份与旧数据兼容判断） */
export function saveFolderStyle(style: FolderStyle): void {
  try {
    localStorage.setItem(FOLDER_STYLE_STORAGE_KEY, JSON.stringify(normalizeFolderStyle(style)))
  } catch (err) {
    console.warn('书单文件夹样式保存失败：', err)
  }
}
