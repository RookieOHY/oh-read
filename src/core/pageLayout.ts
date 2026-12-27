/**
 * 分页版式（单页 / 双页）—— 全局偏好，不按书、不按语言。
 *
 * 参照：
 *   - 微信读书：「双栏阅读 / 上下滚动阅读」二选一，双栏用 CSS columns
 *   - Readest：maxColumnCount 默认 2，实际栏数 = min(2, ceil(width / maxInlineSize))，
 *     滚动模式恒为单栏；不强制竖屏
 *
 * oread 的「自动」即 foliate 原本的行为（横屏且够宽才双栏），
 * 「单页 / 双页」是显式覆盖 —— 双页在竖屏窗口里也能生效。
 */

export type PageLayout = 'auto' | 'single' | 'double'

/** 弹出层里的三档按钮 */
export const PAGE_LAYOUT_OPTIONS: { value: PageLayout; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'single', label: '单页' },
  { value: 'double', label: '双页' },
]

const STORAGE_KEY = 'oread.pageLayout.v1'

export function normalizePageLayout(input: unknown): PageLayout {
  return input === 'single' || input === 'double' ? input : 'auto'
}

export function loadPageLayout(): PageLayout {
  try {
    return normalizePageLayout(localStorage.getItem(STORAGE_KEY))
  } catch {
    return 'auto'
  }
}

export function savePageLayout(layout: PageLayout): void {
  try {
    localStorage.setItem(STORAGE_KEY, layout)
  } catch (err) {
    // 存储异常不应打断阅读
    console.warn('分页版式保存失败：', err)
  }
}

/**
 * 强制双页时收窄版心。
 *
 * foliate 的栏数 = min(栏数上限, ceil(宽度 / max-inline-size))，
 * 光把栏数上限改成 2 不够：窗口比 max-inline-size 窄时仍然只分一栏。
 * 把版心压到分页主轴尺寸的 75% 以内，ceil 至少为 2，竖屏也能并排两页。
 * 横排的主轴是容器宽度，竖排（foliate 按高度分页）的主轴是容器高度。
 * 单页/自动不改变版心。
 */
export function maxInlineForLayout(
  layout: PageLayout,
  maxInline: number,
  containerFlowSize: number,
): number {
  if (layout !== 'double') return maxInline
  const clamped = Math.floor(Math.max(1, containerFlowSize) * 0.75)
  return Math.min(maxInline, Math.max(160, clamped))
}
