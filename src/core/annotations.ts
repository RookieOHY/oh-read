/**
 * 标注数据模型 —— 高亮 / 书签 / 挂在高亮上的笔记
 *
 * 形态（已定）：
 *   - 高亮：选中一段原文 → 存一个 CFI 位置 + 颜色
 *   - 笔记：不独立存在，挂在某个高亮上（note 字段）
 *   - 书签：记一个位置（当前页），不依赖选区
 *
 * 位置一律存 foliate 的 CFI 字符串：
 *   EPUB 走真实 CFI（`epubcfi(/6/6!/4/2/4[q1]/2,...)`），
 *   TXT 走 foliate 的 fake CFI（章节下标 + 章内偏移）。
 *   两条路都已实测往返成功 —— 换章、重开都能把 Range 找回来。
 *
 * 关联键用**内容指纹 hash**（与阅读进度同源）：
 *   同一本书删除重导、跨设备同步，内容不变 hash 不变，标注跟着走。
 *   这与置顶（按 UUID，位置偏好）刻意相反。
 *
 * 颜色存 id 不存色值：
 *   明暗两套色板要跟着系统外观走，存色值会把某个模式的颜色写死。
 *   真正取色在绘制时做（见 ReaderView 的 draw-annotation）。
 */

/** 标注类型：高亮（可带笔记）与书签（纯位置） */
export type AnnotationKind = 'highlight' | 'bookmark'

/** 高亮色板 id（Apple 备注那几支笔的颜色） */
export type HighlightColorId = 'yellow' | 'green' | 'blue' | 'pink' | 'purple' | 'red'

/** 一条标注记录（直接落 IndexedDB） */
export interface Annotation {
  /** 标注自身 id（uuid；同一条的改色/写笔记都改它） */
  id: string
  /** 书籍内容指纹 hash（查询与清理的主键） */
  hash: string
  kind: AnnotationKind
  /** foliate CFI —— 跳转与重绘都靠它 */
  value: string
  /** 高亮颜色；书签为 null（书签不涂色，用图标区分） */
  color: HighlightColorId | null
  /** 挂在高亮上的笔记正文；没有则为空串 */
  note: string
  /** 建高亮/书签时截下的原文（列表里当摘要显示，跳转失败时也有上下文） */
  excerpt: string
  /** 章节名（列表分组与显示用，取自 relocate 的 tocItem.label） */
  label: string
  createdAt: number
  updatedAt: number
}

/** 色板定义：明暗两套（Overlayer.highlight 只吃一个 color，取色时按外观选） */
export interface HighlightColor {
  id: HighlightColorId
  label: string
  light: string
  dark: string
}

/** 顺序即列表里的展示顺序 */
export const HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  { id: 'yellow', label: '黄色', light: '#FFD60A', dark: '#FFD60A' },
  { id: 'green', label: '绿色', light: '#34C759', dark: '#30D158' },
  { id: 'blue', label: '蓝色', light: '#007AFF', dark: '#0A84FF' },
  { id: 'pink', label: '粉色', light: '#FF2D55', dark: '#FF375F' },
  { id: 'purple', label: '紫色', light: '#AF52DE', dark: '#BF5AF2' },
  { id: 'red', label: '红色', light: '#FF3B30', dark: '#FF453A' },
]

/** 按 id 取色板项（未知 id 回落到黄色，坏数据不炸 UI） */
export function getHighlightColor(id: string | null | undefined): HighlightColor {
  return HIGHLIGHT_COLORS.find(c => c.id === id) ?? HIGHLIGHT_COLORS[0]
}

/**
 * 色块上那个 ✓ 用什么墨色（Readest 用 `text-base-content`，我们按亮度现算）。
 *
 * 六支笔都是亮色，但亮的程度差很多：黄/绿要黑勾，蓝/粉/紫/红要白勾。
 * 用相对亮度判，别写死某一支的颜色 —— 以后换色板不用回来改这里。
 * 对比度只需「看得见」，状态本身由 aria-pressed 承担，不依赖这个勾的对比度。
 */
export function highlightInk(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16)
  if (!Number.isFinite(n)) return '#ffffff'
  const channel = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const luminance =
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  return luminance > 0.4 ? '#1c1c1e' : '#ffffff'
}

/** 建一条新标注（时间戳由这里统一打，调用方不用关心） */
export function createAnnotation(input: {
  hash: string
  kind: AnnotationKind
  value: string
  color?: HighlightColorId | null
  excerpt?: string
  label?: string
  now?: number
}): Annotation {
  const now = input.now ?? Date.now()
  return {
    id: crypto.randomUUID(),
    hash: input.hash,
    kind: input.kind,
    value: input.value,
    color: input.kind === 'bookmark' ? null : (input.color ?? 'yellow'),
    note: '',
    excerpt: input.excerpt ?? '',
    label: input.label ?? '',
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * 写笔记：返回新对象（不改入参）。
 * updatedAt 只在内容真变了时才推进，避免列表每次渲染都跳顺序。
 */
export function withNote(annotation: Annotation, note: string, now = Date.now()): Annotation {
  if (annotation.note === note) return annotation
  return { ...annotation, note, updatedAt: now }
}

/** 改颜色：同样只在变化时推进 updatedAt */
export function withColor(
  annotation: Annotation,
  color: HighlightColorId,
  now = Date.now(),
): Annotation {
  if (annotation.color === color) return annotation
  return { ...annotation, color, updatedAt: now }
}

/**
 * 列表排序：最近更新的在前（写过笔记的会浮到顶部，方便回看）。
 * 稳定排序 —— 同一时刻（同一 now）的相对顺序不被打乱。
 */
export function sortAnnotations<T extends { updatedAt: number }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

/**
 * 坏数据兜底：IndexedDB 里的记录可能被旧版本写坏或手改过。
 * 缺关键字段（CFI / hash）的条目直接丢弃，不让它污染绘制与跳转。
 */
export function isUsableAnnotation(value: unknown): value is Annotation {
  if (!value || typeof value !== 'object') return false
  const a = value as Partial<Annotation>
  return (
    typeof a.id === 'string' &&
    a.id.length > 0 &&
    typeof a.hash === 'string' &&
    a.hash.length > 0 &&
    typeof a.value === 'string' &&
    a.value.length > 0 &&
    (a.kind === 'highlight' || a.kind === 'bookmark')
  )
}
