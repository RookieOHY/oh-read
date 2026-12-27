/**
 * 阅读页正文样式（深色外观 + 自定义排版）。
 *
 * 背景：EPUB 自带的 CSS 几乎都写死「白底黑字」，书架是深色时正文还是一片白；
 * 同时出版社的字号/行距/缩进并不总是适合屏幕阅读（Moby-Dick 实测 16px /
 * 1.33 行高 / 零缩进，明显偏挤）。
 *
 * 做法：foliate 渲染正文用的是 sandbox iframe，每章都会在 <head> 里插两个
 * <style>（一个在书的 CSS 前、一个在后）。官方入口是 `renderer.setStyles()`，
 * 单字符串形式写的是**后面那个**，因此我们的规则晚于书的 CSS，再加 !important
 * 就能压过书里写死的背景/文字色与排版。setStyles 会把样式存起来，换章时自动复用
 * （见 paginator.js 的 #goTo → onLoad → setStyles），所以只需要在每次 load 时调用。
 *
 * 样式内部自带 @media (prefers-color-scheme: dark)，系统切换外观时无需重新注入；
 * iframe 之外的页边底色由 styles.css 里的 `foliate-view::part(filter)` 兜底（paginator 在 foliate-view 的 closed shadow 里，part 通过 exportparts 暴露在 view 上）。
 *
 * 排版规则只在「不跟随书籍排版」时注入；跟随书籍时只保留深色外观。
 */

import type { ReaderTypography } from './typography'
import { buildPageThemeCss, type PageTheme } from './pageTheme'
import lxgwWenkaiCss from './lxgwWenkaiScreenCss'

/** 注入到每章文档 <head> 末尾的样式（仅深色外观生效） */
export const READER_CONTENT_CSS = `
@media (prefers-color-scheme: dark) {
  html, body {
    background: #1d1d1f !important;
    color: #f5f5f7 !important;
  }
}
`

/**
 * 字体栈：系统自带、覆盖中英文，不额外打包字体文件。
 * 例外是霞鹜文楷：中文系统没有自带，需随应用分发（见下方 wenkaiFontFaces）。
 */
const FONT_STACKS: Record<Exclude<ReaderTypography['fontFamily'], 'book'>, string> = {
  serif:
    '"Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", "Times New Roman", serif',
  sans: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  kai: '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif',
  wenkai:
    '"LXGW WenKai Screen", "LXGW WenKai", "霞鹜文楷", "Kaiti SC", serif',
}

/** 霞鹜文楷屏幕阅读版的公开资源目录（public/fonts 下，随应用离线分发） */
const WENKAI_FONT_BASE = '/fonts/lxgw-wenkai-screen/'

let wenkaiFacesCache: { base: string; css: string } | null = null

/**
 * 生成霞鹜文楷的 @font-face 声明。
 *
 * 字体按 unicode-range 切成 97 个 woff2 分片：浏览器只下载当前章节实际用到的
 * 字形分片，而不是一上来就吞掉整套字体；@font-face 只在用户选中该字体时注入，
 * 其他字体不会产生任何字体下载。
 *
 * 章节正文在 blob iframe 里，CSS 里的相对路径会按 blob URL 解析而失效，
 * 因此这里把分片地址补成基于当前页面 origin 的绝对地址。
 */
function wenkaiFontFaces(): string {
  const base =
    typeof window !== 'undefined'
      ? new URL(WENKAI_FONT_BASE, window.location.href).href
      : WENKAI_FONT_BASE
  if (wenkaiFacesCache?.base === base) return wenkaiFacesCache.css
  const css = lxgwWenkaiCss.split("url('./files/").join(`url('${base}files/`)
  wenkaiFacesCache = { base, css }
  return css
}

/**
 * 生成排版覆盖 CSS。
 * @param typography 用户排版偏好；null / followBook 时只返回深色外观
 * @param options.scrolled 滚动流（TXT）：上下留白用 body padding 补
 * @param options.pageTheme 页主题（纸张 / 类纸）：注入透明的纸面底与墨色，
 *   默认主题返回空串（保持不变）
 */
export function buildReaderCss(
  typography?: ReaderTypography | null,
  options: { scrolled?: boolean; pageTheme?: PageTheme | null } = {},
): string {
  const themeCss = buildPageThemeCss(options.pageTheme)
  const writingModeCss =
    typography?.writingMode === 'vertical'
      ? `
html, body {
  writing-mode: vertical-rl !important;
  text-orientation: mixed !important;
}
`
      : typography?.writingMode === 'horizontal'
        ? `
html, body {
  writing-mode: horizontal-tb !important;
}
`
        : ''

  if (!typography || typography.followBook) {
    return `${READER_CONTENT_CSS}${writingModeCss}${themeCss}`
  }

  const { fontSize, lineHeight, textIndent, paragraphSpacing, fontFamily } = typography
  const fontRule =
    fontFamily === 'book'
      ? ''
      : `
body, p, li, div, dd, blockquote, td, h1, h2, h3, h4, h5, h6 {
  font-family: ${FONT_STACKS[fontFamily]} !important;
}
`
  const fontFaces = fontFamily === 'wenkai' ? `${wenkaiFontFaces()}\n` : ''

  // 滚动流没有「上下边距」这个 renderer 属性，用 body 内边距补；
  // 分页流的上下留白由 paginator 的 margin 属性负责（见 ReaderView 的 applyTypography）
  const scrollPadding = options.scrolled
    ? `
body {
  padding-top: ${typography.margin}px !important;
  padding-bottom: ${typography.margin}px !important;
}
`
    : ''

  // 中文：首行缩进 2em + 两端对齐（微信读书 / 纸书习惯）
  // 西文：不缩进，靠段距分段，开断词
  const isZh = typography.language === 'zh'
  const hyphenation = isZh
    ? ''
    : `
body, p, li, div, dd, blockquote, td {
  hyphens: auto !important;
  -webkit-hyphens: auto !important;
}
`

  return `${READER_CONTENT_CSS}${writingModeCss}${themeCss}
${fontFaces}${fontRule}
html {
  font-size: ${fontSize}px !important;
}
body {
  font-size: ${fontSize}px !important;
  line-height: ${lineHeight} !important;
  text-align: justify !important;
}
/* font-size/line-height 要落到段落上：出版社经常在 p/div 上写死 px 值 */
body, p, li, div, dd, blockquote, td, pre {
  font-size: ${fontSize}px !important;
  line-height: ${lineHeight} !important;
}
body, p, li, div, dd, blockquote, td {
  text-align: justify !important;
}
p {
  text-indent: ${textIndent}em !important;
  margin: 0 0 ${paragraphSpacing}em 0 !important;
}
${scrollPadding}${hyphenation}`
}

/** foliate renderer 的最小接口（只用到 setStyles，避免把整个 vendor 类型拉进来） */
interface MaybeStyledRenderer {
  setStyles?: (styles: string) => void
}

/**
 * 把外观/排版样式交给 foliate。
 * 每章 load 后调用一次：重复调用是幂等的（只是重写同一段 CSS）。
 */
export function applyReaderTheme(
  renderer: MaybeStyledRenderer | null | undefined,
  typography?: ReaderTypography | null,
  options: { scrolled?: boolean; pageTheme?: PageTheme | null } = {},
): void {
  renderer?.setStyles?.(buildReaderCss(typography, options))
}

/** 当前是否注入了排版覆盖（跟随书籍时不需要重新分页） */
export function hasTypographyOverrides(typography?: ReaderTypography | null): boolean {
  return Boolean(typography && !typography.followBook)
}
