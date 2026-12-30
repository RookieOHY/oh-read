/**
 * 卡片视图「已读」章印样式 —— 全局偏好，不按书。
 *
 * 已读完的书在卡片底部状态行显示一枚「读毕」章印；设置页「外观 → 已读章印」
 * 里从预设里选一枚，存 localStorage 的 oread.stampStyle.v1。
 * 样式本身由 styles.css 的 .feature-card-stamp[data-style=...] 提供，
 * 设置页的样章直接复用同一套 class，保证所见即所得。
 */

export type StampStyleId =
  | 'ivory-vertical'
  | 'ivory-horizontal'
  | 'ivory-round'
  | 'vermilion-vertical'
  | 'vermilion-horizontal'
  | 'vermilion-solid'

export interface StampStyleOption {
  id: StampStyleId
  label: string
}

export const STAMP_STYLE_STORAGE_KEY = 'oread.stampStyle.v1'

export const DEFAULT_STAMP_STYLE: StampStyleId = 'ivory-vertical'

export const STAMP_STYLE_OPTIONS: readonly StampStyleOption[] = [
  { id: 'ivory-vertical', label: '暖白竖排' },
  { id: 'ivory-horizontal', label: '暖白横排' },
  { id: 'ivory-round', label: '暖白圆章' },
  { id: 'vermilion-vertical', label: '朱砂竖排' },
  { id: 'vermilion-horizontal', label: '朱砂横排' },
  { id: 'vermilion-solid', label: '朱砂实底' },
]

export function normalizeStampStyle(input: unknown): StampStyleId {
  return STAMP_STYLE_OPTIONS.some(option => option.id === input)
    ? (input as StampStyleId)
    : DEFAULT_STAMP_STYLE
}

export function loadStampStyle(): StampStyleId {
  try {
    return normalizeStampStyle(localStorage.getItem(STAMP_STYLE_STORAGE_KEY))
  } catch {
    return DEFAULT_STAMP_STYLE
  }
}

export function saveStampStyle(style: StampStyleId): void {
  try {
    localStorage.setItem(STAMP_STYLE_STORAGE_KEY, style)
  } catch (err) {
    // 存储异常不应打断浏览
    console.warn('已读章印样式保存失败：', err)
  }
}

/** 章印日期行：2026.12.30（非法时间返回空串，不渲染日期行） */
export function formatStampDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return ''
  const date = new Date(ts)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}
