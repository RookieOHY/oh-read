/**
 * 侧边栏图标样式 —— 全局偏好，不按书。
 *
 * 设置页「外观 → 侧边栏图标」里二选一，存 localStorage 的
 * oread.sidebarIconStyle.v1：
 * - linear  经典线性：原来的细线图标，不带圆盘；
 * - crafted 手作徽章：粗圆线 + 纸白填充 + 产品紫点缀，外套 26px 陶面圆盘。
 * 只有侧边栏导航用这套切换，页面里的其余图标仍保持经典线性。
 */

export type SidebarIconStyle = 'linear' | 'crafted'

export interface SidebarIconStyleOption {
  id: SidebarIconStyle
  label: string
}

export const SIDEBAR_ICON_STYLE_STORAGE_KEY = 'oread.sidebarIconStyle.v1'

export const DEFAULT_SIDEBAR_ICON_STYLE: SidebarIconStyle = 'crafted'

export const SIDEBAR_ICON_STYLE_OPTIONS: readonly SidebarIconStyleOption[] = [
  { id: 'linear', label: '经典线性' },
  { id: 'crafted', label: '手作徽章' },
]

export function normalizeSidebarIconStyle(input: unknown): SidebarIconStyle {
  return SIDEBAR_ICON_STYLE_OPTIONS.some(option => option.id === input)
    ? (input as SidebarIconStyle)
    : DEFAULT_SIDEBAR_ICON_STYLE
}

export function loadSidebarIconStyle(): SidebarIconStyle {
  try {
    return normalizeSidebarIconStyle(localStorage.getItem(SIDEBAR_ICON_STYLE_STORAGE_KEY))
  } catch {
    return DEFAULT_SIDEBAR_ICON_STYLE
  }
}

export function saveSidebarIconStyle(style: SidebarIconStyle): void {
  try {
    localStorage.setItem(SIDEBAR_ICON_STYLE_STORAGE_KEY, style)
  } catch (err) {
    // 存储异常不应打断浏览
    console.warn('侧边栏图标样式保存失败：', err)
  }
}
