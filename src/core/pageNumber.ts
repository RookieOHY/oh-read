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
