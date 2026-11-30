/**
 * 阅读页正文跟随系统外观（深色模式）。
 *
 * 背景：EPUB 自带的 CSS 几乎都写死「白底黑字」，书架是深色时正文还是一片白。
 *
 * 做法：foliate 渲染正文用的是 sandbox iframe，每章都会在 <head> 里插两个
 * <style>（一个在书的 CSS 前、一个在后）。官方入口是 `renderer.setStyles()`，
 * 单字符串形式写的是**后面那个**，因此我们的规则晚于书的 CSS，再加 !important
 * 就能压过书里写死的背景/文字色。setStyles 会把样式存起来，换章时自动复用
 * （见 paginator.js 的 #goTo → onLoad → setStyles），所以只需要在每次 load 时调用。
 *
 * 样式内部自带 @media (prefers-color-scheme: dark)，系统切换外观时无需重新注入；
 * iframe 之外的页边底色由 styles.css 里的 `foliate-paginator::part(filter)` 兜底。
 */

/** 注入到每章文档 <head> 末尾的样式（仅深色外观生效） */
export const READER_CONTENT_CSS = `
@media (prefers-color-scheme: dark) {
  html, body {
    background: #1d1d1f !important;
    color: #f5f5f7 !important;
  }
}
`

/** foliate renderer 的最小接口（只用到 setStyles，避免把整个 vendor 类型拉进来） */
interface MaybeStyledRenderer {
  setStyles?: (styles: string) => void
}

/**
 * 把外观样式交给 foliate。
 * 每章 load 后调用一次：重复调用是幂等的（只是重写同一段 CSS）。
 */
export function applyReaderTheme(renderer: MaybeStyledRenderer | null | undefined): void {
  renderer?.setStyles?.(READER_CONTENT_CSS)
}
