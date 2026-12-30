/**
 * 读完纪念邮票 —— 按书籍 hash 确定性生成一枚「藏书票」的版面。
 *
 * 同一本书永远得到同一枚邮票（图案 / 面值 / 印色 / 标签都不随刷新或排序变化），
 * 就像每本读完的书都值得被集邮册收录。纸张、齿孔与排版由 PostageStamp.tsx 的
 * inline SVG 负责，这里只产出纯数据，方便单测。
 */

export type StampMotifId =
  | 'globe'
  | 'sun'
  | 'bolt'
  | 'book'
  | 'moon'
  | 'feather'
  | 'compass'
  | 'mountain'

export interface PostageStampSpec {
  /** 中央图案 */
  motif: StampMotifId
  /** 右上角两位面值，如 "07" */
  denomination: string
  /** 右下角英文邮政标签 */
  label: string
  /** 印墨主色 */
  ink: string
}

/** 复古印刷的八种印色（在奶油纸面上对比度都够） */
export const STAMP_INKS = [
  '#2c5aa0', // cobalt
  '#c44a33', // vermilion
  '#2f7a5b', // bottle green
  '#b07a22', // ochre
  '#7b4a8a', // plum
  '#287a86', // teal
  '#7a5638', // sepia
  '#3b478f', // indigo
] as const

export const STAMP_MOTIFS: readonly StampMotifId[] = [
  'globe',
  'sun',
  'bolt',
  'book',
  'moon',
  'feather',
  'compass',
  'mountain',
]

export const STAMP_LABELS = [
  'ALL MAIL',
  'ARCHIVED',
  'EXPRESS',
  'FIRST DAY',
  'BOOK POST',
  'AIR MAIL',
  'REGISTERED',
  'POST FREE',
] as const

/** FNV-1a 32-bit：与书单配色一致的稳定散列 */
function fnv1a(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** mulberry32：由同一个 hash 派生多路独立选择 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.floor(random() * list.length) % list.length]
}

/** 由书籍 hash（或任意稳定种子）生成邮票版面 */
export function postageStampFor(seed: string): PostageStampSpec {
  const random = mulberry32(fnv1a(seed))
  const motif = pick(STAMP_MOTIFS, random)
  const ink = pick(STAMP_INKS, random)
  const label = pick(STAMP_LABELS, random)
  // 面值 02–99：避开 00 / 01，贴出来像正规发行的邮票
  const denomination = String(2 + Math.floor(random() * 98)).padStart(2, '0')
  return { motif, denomination, label, ink }
}
