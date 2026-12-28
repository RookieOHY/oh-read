/**
 * 随记「手帐配色」—— 设置页里为手帐的三个位置分别选颜色，全局记忆。
 *
 * 三个位置：
 *   - cover      书壳（书本外轮廓的渐变与投影）
 *   - pageNumber 页码（大号页码 01，同时带动随记小标题 / 笔记竖线等同色点缀）
 *   - date       日期（摘抄条目里的日期）
 *
 * 每个颜色选项提供「亮色 / 暗色」两套取值：组件把两套都作为 CSS 自定义属性内联到
 * `.notes-page` 上，由 styles.css 里的 @media (prefers-color-scheme: dark) 挑选，
 * 无需在 JS 里监听系统明暗变化。
 */

export type NotebookPaletteRole = 'cover' | 'pageNumber' | 'date'

export type NotebookColorId =
  | 'purple'
  | 'rust'
  | 'amber'
  | 'pine'
  | 'indigo'
  | 'graphite'
  | 'rose'

export interface NotebookColorOption {
  id: NotebookColorId
  label: string
  /** 设置页里的圆形色块 */
  swatch: string
  /** 书壳渐变两端与投影（亮色） */
  coverLight: { a: string; b: string; edge: string }
  /** 书壳渐变两端与投影（暗色） */
  coverDark: { a: string; b: string; edge: string }
  /** 页码 / 同色点缀文字（亮 / 暗） */
  accentLight: string
  accentDark: string
  /** 日期文字（亮 / 暗） */
  dateLight: string
  dateDark: string
  /** 同色系的淡线（笔记竖线、扉页分隔点）（亮 / 暗） */
  lineLight: string
  lineDark: string
}

export const NOTEBOOK_PALETTE_OPTIONS: NotebookColorOption[] = [
  {
    id: 'purple',
    label: '产品紫',
    swatch: '#7a2fa8',
    coverLight: { a: '#7a2fa8', b: '#4c1d70', edge: 'rgba(44, 18, 64, 0.6)' },
    coverDark: { a: '#7c4aa4', b: '#452568', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#7c5a99',
    accentDark: '#b89ad6',
    dateLight: '#7c5a99',
    dateDark: '#b89ad6',
    lineLight: 'rgba(124, 90, 153, 0.34)',
    lineDark: 'rgba(184, 154, 214, 0.4)',
  },
  {
    id: 'rust',
    label: '赭红',
    swatch: '#a54b37',
    coverLight: { a: '#682f31', b: '#451b1d', edge: 'rgba(40, 17, 15, 0.58)' },
    coverDark: { a: '#4c2427', b: '#311517', edge: 'rgba(0, 0, 0, 0.62)' },
    accentLight: '#a54b37',
    accentDark: '#d78b76',
    dateLight: '#a54b37',
    dateDark: '#d78b76',
    lineLight: 'rgba(165, 75, 55, 0.36)',
    lineDark: 'rgba(215, 139, 118, 0.42)',
  },
  {
    id: 'amber',
    label: '琥珀',
    swatch: '#b28a3c',
    coverLight: { a: '#9a7434', b: '#5e4318', edge: 'rgba(56, 38, 10, 0.55)' },
    coverDark: { a: '#8d6a34', b: '#4b3416', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#94702f',
    accentDark: '#d8b06a',
    dateLight: '#94702f',
    dateDark: '#d8b06a',
    lineLight: 'rgba(148, 112, 47, 0.35)',
    lineDark: 'rgba(216, 176, 106, 0.4)',
  },
  {
    id: 'pine',
    label: '松绿',
    swatch: '#3c6b55',
    coverLight: { a: '#3c6b55', b: '#21402f', edge: 'rgba(18, 40, 30, 0.58)' },
    coverDark: { a: '#4d7d66', b: '#284835', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#4a7a62',
    accentDark: '#8fc4a8',
    dateLight: '#4a7a62',
    dateDark: '#8fc4a8',
    lineLight: 'rgba(74, 122, 98, 0.34)',
    lineDark: 'rgba(143, 196, 168, 0.4)',
  },
  {
    id: 'indigo',
    label: '靛蓝',
    swatch: '#3c5c94',
    coverLight: { a: '#3c5c94', b: '#1f3258', edge: 'rgba(16, 26, 52, 0.6)' },
    coverDark: { a: '#4a6ca8', b: '#283f6b', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#4d6e9e',
    accentDark: '#93b3e0',
    dateLight: '#4d6e9e',
    dateDark: '#93b3e0',
    lineLight: 'rgba(77, 110, 158, 0.34)',
    lineDark: 'rgba(147, 179, 224, 0.4)',
  },
  {
    id: 'graphite',
    label: '墨灰',
    swatch: '#4c4a48',
    coverLight: { a: '#4c4a48', b: '#2a2826', edge: 'rgba(20, 18, 16, 0.6)' },
    coverDark: { a: '#6a6662', b: '#3a3734', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#5f5a55',
    accentDark: '#c9c1b8',
    dateLight: '#5f5a55',
    dateDark: '#c9c1b8',
    lineLight: 'rgba(95, 90, 85, 0.34)',
    lineDark: 'rgba(201, 193, 184, 0.4)',
  },
  {
    id: 'rose',
    label: '莓红',
    swatch: '#9c3f5e',
    coverLight: { a: '#9c3f5e', b: '#5e2138', edge: 'rgba(60, 16, 32, 0.58)' },
    coverDark: { a: '#a95373', b: '#5a2b40', edge: 'rgba(0, 0, 0, 0.6)' },
    accentLight: '#9a4a68',
    accentDark: '#e59ab6',
    dateLight: '#9a4a68',
    dateDark: '#e59ab6',
    lineLight: 'rgba(154, 74, 104, 0.34)',
    lineDark: 'rgba(229, 154, 182, 0.4)',
  },
]

export interface NotebookPalette {
  cover: NotebookColorId
  pageNumber: NotebookColorId
  date: NotebookColorId
}

export const NOTEBOOK_PALETTE_STORAGE_KEY = 'oread.notebookPalette.v1'

export const DEFAULT_NOTEBOOK_PALETTE: NotebookPalette = {
  cover: 'purple',
  pageNumber: 'purple',
  date: 'purple',
}

const COLOR_IDS = new Set<string>(NOTEBOOK_PALETTE_OPTIONS.map(option => option.id))

function normalizeColorId(value: unknown, fallback: NotebookColorId): NotebookColorId {
  return typeof value === 'string' && COLOR_IDS.has(value)
    ? (value as NotebookColorId)
    : fallback
}

/** 清洗外部数据：每个位置缺失 / 未知的色名各回落对应默认值（产品紫） */
export function normalizeNotebookPalette(input: unknown): NotebookPalette {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  return {
    cover: normalizeColorId(raw.cover, DEFAULT_NOTEBOOK_PALETTE.cover),
    pageNumber: normalizeColorId(raw.pageNumber, DEFAULT_NOTEBOOK_PALETTE.pageNumber),
    date: normalizeColorId(raw.date, DEFAULT_NOTEBOOK_PALETTE.date),
  }
}

export function loadNotebookPalette(): NotebookPalette {
  try {
    const raw = localStorage.getItem(NOTEBOOK_PALETTE_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_NOTEBOOK_PALETTE }
    return normalizeNotebookPalette(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_NOTEBOOK_PALETTE }
  }
}

export function saveNotebookPalette(palette: NotebookPalette): void {
  try {
    localStorage.setItem(
      NOTEBOOK_PALETTE_STORAGE_KEY,
      JSON.stringify(normalizeNotebookPalette(palette)),
    )
  } catch (err) {
    console.warn('手帐配色保存失败：', err)
  }
}

const OPTION_BY_ID = new Map(NOTEBOOK_PALETTE_OPTIONS.map(option => [option.id, option]))

export function notebookColorOption(id: NotebookColorId): NotebookColorOption {
  return OPTION_BY_ID.get(id) ?? NOTEBOOK_PALETTE_OPTIONS[0]
}

/**
 * 把手帐配色转成 `.notes-page` 的内联 CSS 变量（亮 / 暗两套都写）。
 * cover 决定书壳渐变；pageNumber 决定页码 + 随记小标题 + 笔记竖线；date 决定日期。
 */
export function notebookPaletteCssVars(palette: NotebookPalette): Record<string, string> {
  const clean = normalizeNotebookPalette(palette)
  const cover = notebookColorOption(clean.cover)
  const page = notebookColorOption(clean.pageNumber)
  const date = notebookColorOption(clean.date)
  return {
    '--nb-cover-a-light': cover.coverLight.a,
    '--nb-cover-b-light': cover.coverLight.b,
    '--nb-cover-edge-light': cover.coverLight.edge,
    '--nb-cover-a-dark': cover.coverDark.a,
    '--nb-cover-b-dark': cover.coverDark.b,
    '--nb-cover-edge-dark': cover.coverDark.edge,
    '--nb-accent-light': page.accentLight,
    '--nb-accent-dark': page.accentDark,
    '--nb-page-mark-light': page.accentLight,
    '--nb-page-mark-dark': page.accentDark,
    '--nb-note-line-light': page.lineLight,
    '--nb-note-line-dark': page.lineDark,
    '--nb-date-light': date.dateLight,
    '--nb-date-dark': date.dateDark,
  }
}
