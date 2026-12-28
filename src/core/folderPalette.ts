/**
 * 书单文件夹的配色：按书单 id 稳定随机取一套（同一书单永远同色，
 * 增删其它书单 / 刷新页面都不会变色），借鉴参考图里的橙、紫、银白、
 * 深色玻璃、玫红、天蓝等色彩。文件夹的轮廓与玻璃质感仍由 .bl-folder-* 决定，
 * 这里只提供渐变的两个端点色与文字颜色。
 */

export interface FolderPalette {
  id: string
  /** 玻璃渐变两端（"r, g, b" 三元组，写进 --bl-tint-from / --bl-tint-to） */
  from: string
  to: string
}

export const FOLDER_PALETTES: FolderPalette[] = [
  { id: 'orange', from: '246, 137, 58', to: '255, 190, 146' },
  { id: 'violet', from: '150, 82, 240', to: '198, 128, 255' },
  { id: 'silver', from: '246, 248, 252', to: '203, 210, 222' },
  { id: 'dusk', from: '62, 62, 76', to: '22, 22, 29' },
  { id: 'rose', from: '242, 100, 158', to: '255, 172, 206' },
  { id: 'sky', from: '64, 148, 244', to: '146, 210, 255' },
  { id: 'mint', from: '36, 176, 148', to: '138, 228, 200' },
  { id: 'amber', from: '238, 172, 58', to: '255, 224, 150' },
  { id: 'coral', from: '230, 92, 86', to: '255, 154, 142' },
  { id: 'indigo', from: '86, 104, 226', to: '156, 168, 255' },
  { id: 'lemon', from: '242, 208, 84', to: '255, 240, 164' },
  { id: 'teal', from: '28, 132, 148', to: '110, 204, 214' },
]

/**
 * 与 styles.css 里的 --bl-folder-max 保持一致（亮 / 暗色各一组）：
 * 文字颜色要按「玻璃叠在当前主题底色上的实际颜色」来选，才能深浅都读得清。
 */
export const FOLDER_MAX_ALPHA_LIGHT = 0.92
export const FOLDER_MAX_ALPHA_DARK = 0.5

/** FNV-1a 32-bit 稳定散列 → 调色板下标 */
export function folderPaletteIndex(id: string): number {
  let hash = 2166136261
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % FOLDER_PALETTES.length
}

export function folderPaletteFor(id: string): FolderPalette {
  return FOLDER_PALETTES[folderPaletteIndex(id)]
}

/** "r, g, b" → [r, g, b] */
export function parseRgbTriplet(triplet: string): [number, number, number] {
  const parts = triplet.split(',').map(part => Number(part.trim()))
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0,
  ]
}

function toLinear(channel: number): number {
  const s = Math.min(255, Math.max(0, channel)) / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

/** WCAG 相对亮度 */
export function relativeLuminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function contrastRatio(a: number, b: number): number {
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  return (hi + 0.05) / (lo + 0.05)
}

export interface FolderInk {
  /** "r, g, b"（写进 --bl-ink，配合 color: rgb(var(--bl-ink))） */
  ink: string
  /** text-shadow，用于白字加深边 / 深字提亮边 */
  shadow: string
}

const DARK_INK = '34, 30, 26'
const LIGHT_INK = '255, 255, 255'
const DARK_INK_SHADOW = '0 1px 1px rgba(255, 255, 255, 0.35)'
const LIGHT_INK_SHADOW = '0 1px 2px rgba(0, 0, 0, 0.45)'

/**
 * 按「玻璃实际叠在当前主题底色上的颜色」挑对比度更高的墨色：
 * 默认透明度（~45%）下玻璃偏淡，用暖墨色；调低透明度（更不透明）或暗色主题时
 * 深色玻璃会自动换成白字，保证整条滑杆范围内书名都可读。
 */
export function folderInkFor(
  palette: FolderPalette,
  transparency: number,
  dark: boolean,
): FolderInk {
  const max = dark ? FOLDER_MAX_ALPHA_DARK : FOLDER_MAX_ALPHA_LIGHT
  const clamped = Math.min(90, Math.max(0, transparency))
  const alpha = Math.min(1, Math.max(0, (max * (100 - clamped)) / 100))
  const base: [number, number, number] = dark ? [29, 29, 31] : [255, 255, 255]
  const [r, g, b] = parseRgbTriplet(palette.from)
  const mixed: [number, number, number] = [
    r * alpha + base[0] * (1 - alpha),
    g * alpha + base[1] * (1 - alpha),
    b * alpha + base[2] * (1 - alpha),
  ]
  const bgLum = relativeLuminance(mixed)
  const darkContrast = contrastRatio(relativeLuminance(parseRgbTriplet(DARK_INK)), bgLum)
  const lightContrast = contrastRatio(relativeLuminance(parseRgbTriplet(LIGHT_INK)), bgLum)
  return darkContrast >= lightContrast
    ? { ink: DARK_INK, shadow: DARK_INK_SHADOW }
    : { ink: LIGHT_INK, shadow: LIGHT_INK_SHADOW }
}
