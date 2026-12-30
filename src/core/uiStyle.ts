/**
 * 界面风格 —— 全局偏好，不按书。
 *
 * 设置页「外观 → 界面风格」里切换，存 localStorage：
 * - oread.uiStyle.v1：pixel 像素风（默认）/ classic 经典系统风
 * - oread.pixelPalette.v1：像素风配色 pine 松绿（默认）/ plum 紫墨
 *
 * 样式通过 <html data-ui-style data-ui-palette> 生效（见 pixel.css），
 * 组件本身只用 CSS 变量与语义类名，不需要到处判断风格。
 */

export type UiStyle = 'pixel' | 'classic'
export type PixelPalette = 'pine' | 'plum'

export interface UiStyleOption {
  id: UiStyle
  label: string
}

export interface PixelPaletteOption {
  id: PixelPalette
  label: string
  hint: string
}

export const UI_STYLE_STORAGE_KEY = 'oread.uiStyle.v1'
export const PIXEL_PALETTE_STORAGE_KEY = 'oread.pixelPalette.v1'

export const DEFAULT_UI_STYLE: UiStyle = 'pixel'
export const DEFAULT_PIXEL_PALETTE: PixelPalette = 'pine'

export const UI_STYLE_OPTIONS: readonly UiStyleOption[] = [
  { id: 'pixel', label: '像素' },
  { id: 'classic', label: '经典' },
]

export const PIXEL_PALETTE_OPTIONS: readonly PixelPaletteOption[] = [
  { id: 'pine', label: '松绿', hint: '深松绿 + 琥珀橙 + 奶油纸' },
  { id: 'plum', label: '紫墨', hint: '深梅紫 + 产品紫 + 奶油纸' },
]

export function normalizeUiStyle(input: unknown): UiStyle {
  return UI_STYLE_OPTIONS.some(option => option.id === input)
    ? (input as UiStyle)
    : DEFAULT_UI_STYLE
}

export function normalizePixelPalette(input: unknown): PixelPalette {
  return PIXEL_PALETTE_OPTIONS.some(option => option.id === input)
    ? (input as PixelPalette)
    : DEFAULT_PIXEL_PALETTE
}

export function loadUiStyle(): UiStyle {
  try {
    return normalizeUiStyle(localStorage.getItem(UI_STYLE_STORAGE_KEY))
  } catch {
    return DEFAULT_UI_STYLE
  }
}

export function saveUiStyle(style: UiStyle): void {
  try {
    localStorage.setItem(UI_STYLE_STORAGE_KEY, style)
  } catch (err) {
    console.warn('界面风格保存失败：', err)
  }
}

export function loadPixelPalette(): PixelPalette {
  try {
    return normalizePixelPalette(localStorage.getItem(PIXEL_PALETTE_STORAGE_KEY))
  } catch {
    return DEFAULT_PIXEL_PALETTE
  }
}

export function savePixelPalette(palette: PixelPalette): void {
  try {
    localStorage.setItem(PIXEL_PALETTE_STORAGE_KEY, palette)
  } catch (err) {
    console.warn('像素配色保存失败：', err)
  }
}

/** 把风格写到 <html> 上，CSS 只认这两个 data 属性 */
export function applyUiStyle(style: UiStyle, palette: PixelPalette = DEFAULT_PIXEL_PALETTE): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.uiStyle = style
  root.dataset.uiPalette = palette
}
