/**
 * 目录页码
 *
 * foliate 没有「全书共几页」的接口 —— 分页是渲染时按窗口宽高算出来的，
 * 只有真正读过的章节才知道自己有多少页。目录又必须在打开时一次性显示页码，
 * 所以这里做两档：
 *
 * 1. 书自带 pageList（EPUB3 的 page-list / NCX pageList）→ 直接用出版社的真实页码。
 *    这种书很少，但一旦有就是精确值。
 * 2. 没有 pageList → 按全书体量估页数，再用 foliate 的「章节起始比例」换算：
 *      page = floor(章节起始比例 × 全书页数) + 1
 *
 * 两个单位不能混：
 *   EPUB 的 section.size 是 zip 未压缩字节数 → 2500 字节/页
 *   TXT  的 section.size 是解码后的字符数   → 700 字/页
 * 这组常数让中文（UTF-8 三字节/字，一页约 700 字）与英文（一页约 1700 字符）
 * 都落在 2000~2500 字节/页 的量级上，所以同一套估算对两种语言都成立。
 *
 * 估算值只用于「定位感」：它保证单调递增、和真实页数同量级，
 * 不做分页精度承诺（页数随窗口尺寸变化，任何离线算法都做不到）。
 */

/** EPUB 每页字节数（未压缩体量，含标签） */
export const BYTES_PER_PAGE = 2500

/** TXT 每页字符数（中英混排的折中值） */
export const CHARS_PER_PAGE = 700

export type SizeUnit = 'bytes' | 'chars'

/**
 * 目录行右侧的页码。
 * estimated = true 表示「按全书体量估算」，界面要把它和书籍自带的真实页码区分开。
 */
export interface TocPage {
  page: string
  estimated: boolean
}

/** 估算全书页数（至少 1 页） */
export function estimateTotalPages(totalSize: number, unit: SizeUnit = 'bytes'): number {
  if (!Number.isFinite(totalSize) || totalSize <= 0) return 1
  const perPage = unit === 'chars' ? CHARS_PER_PAGE : BYTES_PER_PAGE
  return Math.max(1, Math.round(totalSize / perPage))
}

/** 全书比例 → 页码（1 起，夹在 [1, totalPages] 内） */
export function pageOfFraction(fraction: number, totalPages: number): number {
  const total = Number.isFinite(totalPages) ? Math.max(1, Math.round(totalPages)) : 1
  if (!Number.isFinite(fraction) || fraction <= 0) return 1
  const page = Math.floor(fraction * total) + 1
  return Math.min(total, Math.max(1, page))
}

/** href 去掉 #fragment —— pageList 与 TOC 的锚点片段不参与比较 */
export function baseHref(href: string | null | undefined): string {
  // 目录里的分组标题常常没有 href（纯分节名），这里必须容错：
  // 之前直接 href.indexOf 会让整棵阅读器组件树抛异常。
  if (!href) return ''
  const hash = href.indexOf('#')
  return hash >= 0 ? href.slice(0, hash) : href
}

/**
 * 把书籍自带的 pageList 变成 href → 页码 的索引。
 * 同一文件里可能有多个页码锚点（一页一个锚），取第一个（页码最小、最靠前）。
 * label 不是数字的条目（如 "Cover"）直接跳过。
 */
export function buildPageListIndex(
  pageList?: { label: string; href: string }[] | null,
): Map<string, number> {
  const index = new Map<string, number>()
  for (const item of pageList ?? []) {
    if (!item?.href) continue
    const page = Number.parseInt(String(item.label ?? '').trim(), 10)
    if (!Number.isFinite(page)) continue
    const key = baseHref(item.href)
    if (!index.has(key)) index.set(key, page)
  }
  return index
}

/** 当前阅读位置的页码（1 起）+ 全书页数 */
export interface PagePosition {
  page: number
  total: number
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/**
 * 真实页码锚点覆盖不到的地方要给一个「看起来合理」的总页数：
 * 最后一个锚点页码 + 按体量估算的剩余部分，且不小于体量估算值。
 */
function totalWithAnchors(
  anchors: ReadonlyMap<number, number>,
  fractions: readonly number[],
  fallback: number,
): number {
  let lastSection = -1
  let lastPage = 0
  for (const [section, page] of anchors) {
    if (section > lastSection) {
      lastSection = section
      lastPage = page
    }
  }
  if (lastSection < 0) return fallback
  const from = clamp01(fractions[lastSection] ?? 0)
  const tail = Math.max(1, Math.round((1 - from) * fallback))
  return Math.max(fallback, lastPage + tail)
}

/**
 * 阅读页页脚用的当前页码。
 *
 * 和目录页码是同一套算法，所以停在章节开头时，页脚显示的数字
 * 和目录里那一行的页码完全一致（用户会拿两者互相校验）。
 *
 * 两档：
 * 1. 书自带 pageList → 在已知页码锚点之间按全书比例线性插值（真实页码）
 * 2. 没有锚点 → 按全书比例估算（和目录一样）
 */
export function pageAtPosition(opts: {
  /** 当前章节下标（relocate 的 index） */
  sectionIndex: number
  /** 章内比例 0~1 */
  fraction: number
  /** 各章节起始的全书比例（foliate 的 getSectionFractions()） */
  fractions: readonly number[]
  /** 章节下标 → 真实起始页码（由 pageList 建出） */
  anchors: ReadonlyMap<number, number>
  /** 按体量估算的全书页数 */
  totalPages: number
}): PagePosition {
  const { sectionIndex, fractions, anchors } = opts
  const fallbackTotal = Number.isFinite(opts.totalPages)
    ? Math.max(1, Math.round(opts.totalPages))
    : 1
  const frac = clamp01(opts.fraction)
  const start = clamp01(fractions[sectionIndex] ?? 0)
  const end = clamp01(fractions[sectionIndex + 1] ?? 1)
  const overall = clamp01(start + (end - start) * frac)

  if (!anchors.size) {
    return { page: pageOfFraction(overall, fallbackTotal), total: fallbackTotal }
  }

  // 最近一个 ≤ 当前章节 的锚点，以及它的下一个
  let prev: number | null = null
  let next: number | null = null
  for (const key of anchors.keys()) {
    if (key <= sectionIndex && (prev === null || key > prev)) prev = key
    if (key > sectionIndex && (next === null || key < next)) next = key
  }

  const total = totalWithAnchors(anchors, fractions, fallbackTotal)
  if (prev === null) {
    // 还没读到第一个锚点（封面、目录前言之类）：退回估算
    return { page: pageOfFraction(overall, fallbackTotal), total }
  }

  const from = anchors.get(prev) ?? 1
  const fromFraction = clamp01(fractions[prev] ?? 0)

  if (next !== null) {
    const to = anchors.get(next) ?? from
    if (to > from) {
      const toFraction = clamp01(fractions[next] ?? 1)
      const span = toFraction - fromFraction
      const t = span > 0 ? clamp01((overall - fromFraction) / span) : 0
      return { page: Math.min(to, Math.max(from, from + Math.round(t * (to - from)))), total }
    }
    return { page: from, total }
  }

  // 最后一个锚点之后：按剩余体量线性推进
  const rest = 1 - fromFraction
  const tail = Math.max(1, Math.round(rest * fallbackTotal))
  const t = rest > 0 ? clamp01((overall - fromFraction) / rest) : 0
  return { page: Math.min(from + tail, from + Math.round(t * tail)), total }
}
