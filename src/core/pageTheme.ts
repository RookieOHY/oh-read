/**
 * 阅读页「页主题」—— 全局轻量偏好，走 localStorage。
 *
 * 三种取值：
 *   - default：现有外观（跟随系统明暗，书页保持书籍/系统底色）
 *   - paper  ：纸张（米白薄纸 + 细纤维 + 背面字迹微微透出）
 *   - kraft  ：类纸（牛皮纸 + 粗纤维 + 更克制的透字）
 *
 * 页主题只改变「纸面观感」，与排版无关：
 *   - 章节 iframe 内的纸面样式由 buildPageThemeCss 生成并交给 foliate.setStyles
 *   - 纸张纹理、透字层、顶栏配色在 styles.css 中按 data-page-theme 生效
 *   - 透字层（真实文字的镜像）由 core/pageShowthrough.ts 生成
 */

export type PageTheme = 'default' | 'paper' | 'kraft'

/** 存储键（oread.* 前缀，随 JSON 备份自动带走） */
export const PAGE_THEME_STORAGE_KEY = 'oread.pageTheme.v1'

/** 胶囊弹出层里的选项（顺序即展示顺序） */
export const PAGE_THEME_OPTIONS: {
  value: PageTheme
  label: string
  hint: string
}[] = [
  { value: 'default', label: '默认', hint: '跟随系统' },
  { value: 'paper', label: '纸张', hint: '米白薄纸 · 透字' },
  { value: 'kraft', label: '类纸', hint: '牛皮纸 · 粗纤维' },
]

/** 任意输入收敛到合法主题（未知值回落 default） */
export function normalizePageTheme(input: unknown): PageTheme {
  return input === 'paper' || input === 'kraft' ? input : 'default'
}

export function loadPageTheme(): PageTheme {
  try {
    return normalizePageTheme(localStorage.getItem(PAGE_THEME_STORAGE_KEY))
  } catch {
    return 'default'
  }
}

export function savePageTheme(theme: PageTheme): void {
  try {
    localStorage.setItem(PAGE_THEME_STORAGE_KEY, normalizePageTheme(theme))
  } catch (err) {
    // 存储异常不应打断阅读
    console.warn('页主题偏好保存失败：', err)
  }
}

/**
 * 注入章节 iframe 的纸面样式。
 *
 * - 背景：html/body 透明，让舞台（.reader-stage）上的纸张纹理透上来；
 *   同时压掉书籍自带的底色（social 书很多写死白底）。
 * - 墨色：统一成与纸色协调的暖墨色，并压过深色外观的 `#f5f5f7`（主题显式生效，
 *   不受系统深色影响）。
 *
 * 默认主题不返回任何规则（保持现有行为）。
 */
const PAGE_THEME_IFRAME_CSS: Record<Exclude<PageTheme, 'default'>, string> = {
  paper: `
html, body {
  background: transparent !important;
  color: #37302a !important;
}
body, body * {
  color: #37302a !important;
}
`,
  kraft: `
html, body {
  background: transparent !important;
  color: #2f2214 !important;
}
body, body * {
  color: #2f2214 !important;
}
`,
}

export function buildPageThemeCss(theme?: PageTheme | null): string {
  if (theme === 'paper' || theme === 'kraft') return PAGE_THEME_IFRAME_CSS[theme]
  return ''
}
