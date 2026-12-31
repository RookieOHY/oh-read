/**
 * 标注数据模型 —— 正文标注 / 书签 / 挂在标注上的笔记
 *
 * 形态（已定）：
 *   - 标注：选中一段原文 → 存一个 CFI 位置 + 画笔样式（马克笔 / 荧光笔 / 波浪线 / 直线 / 虚线）
 *   - 笔记：不独立存在，挂在某个标注上（note 字段）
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
 *   真正取色在绘制时做（见 useAnnotations 的 draw-annotation 处理）。
 */

/** 标注类型：正文标注（可带笔记）与书签（纯位置） */
export type AnnotationKind = 'highlight' | 'bookmark'

/**
 * 正文画笔样式：
 *   marker   —— 半透明色块（Overlayer.highlight）
 *   highlighter —— 手绘荧光笔：窄于行盒的随手色带（Overlayer.highlighter）
 *   squiggly —— 波浪下划线（Overlayer.squiggly）
 *   underline —— 直线下划线（Overlayer.underline）
 *   dashed   —— 虚线下划线（Overlayer.dashed）
 *   note     —— 「写想法」的虚线 + 「注」字标记（见 Reader/noteMarker.ts）
 */
export type AnnotationStyle =
  | 'marker'
  | 'highlighter'
  | 'squiggly'
  | 'underline'
  | 'dashed'
  | 'note'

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
  /** 画笔样式；书签不使用 */
  style: AnnotationStyle
  /** 颜色；书签为 null（书签不涂色，用图标区分） */
  color: HighlightColorId | null
  /** 挂在标注上的笔记正文；没有则为空串 */
  note: string
  /** 建标注/书签时截下的原文（列表里当摘要显示，跳转失败时也有上下文） */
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
  { id: 'purple', label: '紫色', light: '#7A2FA8', dark: '#AD69D3' },
  { id: 'red', label: '红色', light: '#FF3B30', dark: '#FF453A' },
]

/** 按 id 取色板项（未知 id 回落到黄色，坏数据不炸 UI） */
export function getHighlightColor(id: string | null | undefined): HighlightColor {
  return HIGHLIGHT_COLORS.find(c => c.id === id) ?? HIGHLIGHT_COLORS[0]
}

/** 各画笔的默认颜色：两种高亮用黄，线条类与「注」字标记用品牌紫 */
export function defaultColorForStyle(style: AnnotationStyle): HighlightColorId {
  return style === 'marker' || style === 'highlighter' ? 'yellow' : 'purple'
}

/** 建一条新标注（时间戳由这里统一打，调用方不用关心） */
export function createAnnotation(input: {
  hash: string
  kind: AnnotationKind
  value: string
  style?: AnnotationStyle
  color?: HighlightColorId | null
  excerpt?: string
  label?: string
  now?: number
}): Annotation {
  const now = input.now ?? Date.now()
  const style = input.style ?? 'marker'
  return {
    id: crypto.randomUUID(),
    hash: input.hash,
    kind: input.kind,
    value: input.value,
    style,
    color:
      input.kind === 'bookmark'
        ? null
        : (input.color ?? defaultColorForStyle(style)),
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
