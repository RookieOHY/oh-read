/**
 * 阅读页深色外观注入测试
 */

import { describe, it, expect, vi } from 'vitest'
import { READER_CONTENT_CSS, applyReaderTheme, buildReaderCss } from './readerTheme'
import { defaultTypography, type ReaderTypography } from './typography'

const customTypography = (): ReaderTypography => ({
  ...defaultTypography('zh'),
  followBook: false,
  fontSize: 20,
  lineHeight: 1.8,
  margin: 40,
})

describe('READER_CONTENT_CSS', () => {
  it('只在系统深色时生效（浅色外观不碰书的原样式）', () => {
    expect(READER_CONTENT_CSS).toContain('@media (prefers-color-scheme: dark)')
  })

  it('压过书里写死的白底黑字：必须带 !important', () => {
    expect(READER_CONTENT_CSS).toMatch(/html,\s*body\s*\{[^}]*background:[^}]*!important/)
    expect(READER_CONTENT_CSS).toMatch(/html,\s*body\s*\{[^}]*color:[^}]*!important/)
  })

  it('深色值与书架窗口底色一致（--bg-window 暗色 #1d1d1f / --text-primary #f5f5f7）', () => {
    expect(READER_CONTENT_CSS).toContain('#1d1d1f')
    expect(READER_CONTENT_CSS).toContain('#f5f5f7')
  })
})

describe('applyReaderTheme', () => {
  it('把样式交给 renderer.setStyles', () => {
    const setStyles = vi.fn()
    applyReaderTheme({ setStyles })
    expect(setStyles).toHaveBeenCalledTimes(1)
    expect(setStyles).toHaveBeenCalledWith(READER_CONTENT_CSS)
  })

  it('重复调用幂等（每章 load 都会走一次）', () => {
    const setStyles = vi.fn()
    applyReaderTheme({ setStyles })
    applyReaderTheme({ setStyles })
    expect(setStyles).toHaveBeenCalledTimes(2)
    expect(setStyles.mock.calls[0][0]).toBe(setStyles.mock.calls[1][0])
  })

  it('renderer 缺失或没有 setStyles 时静默跳过（不抛错）', () => {
    expect(() => applyReaderTheme(null)).not.toThrow()
    expect(() => applyReaderTheme(undefined)).not.toThrow()
    expect(() => applyReaderTheme({})).not.toThrow()
  })
})

describe('buildReaderCss', () => {
  it('跟随书籍排版时只注入深色外观，不碰字号/行距/缩进', () => {
    const css = buildReaderCss(defaultTypography('zh'))
    expect(css).toBe(READER_CONTENT_CSS)
    expect(css).not.toContain('text-indent')
  })

  it('文字方向是显式布局，跟随书籍排版时也生效', () => {
    const vertical = buildReaderCss({ ...defaultTypography('zh'), writingMode: 'vertical' })
    expect(vertical).toContain('writing-mode: vertical-rl !important')
    expect(vertical).toContain('text-orientation: mixed !important')
    expect(vertical).not.toContain('text-indent')

    const horizontal = buildReaderCss({ ...defaultTypography('zh'), writingMode: 'horizontal' })
    expect(horizontal).toContain('writing-mode: horizontal-tb !important')
  })

  it('自定义排版注入字号、行高、缩进、段距与两端对齐', () => {
    const css = buildReaderCss(customTypography())
    expect(css).toContain('font-size: 20px !important')
    expect(css).toContain('line-height: 1.8 !important')
    expect(css).toContain('text-indent: 2em !important')
    expect(css).toContain('margin: 0 0 0.4em 0 !important')
    expect(css).toContain('text-align: justify !important')
    // 深色外观仍然保留
    expect(css).toContain('@media (prefers-color-scheme: dark)')
  })

  it('西文不缩进，并开启断词', () => {
    const css = buildReaderCss({
      ...defaultTypography('en'),
      followBook: false,
    })
    expect(css).toContain('text-indent: 0em !important')
    expect(css).toContain('hyphens: auto !important')
  })

  it('选定字体时压过出版社字体；跟随书籍时不写 font-family', () => {
    const serif = buildReaderCss({ ...customTypography(), fontFamily: 'serif' })
    expect(serif).toContain('font-family: "Songti SC"')
    expect(buildReaderCss(customTypography())).not.toContain('font-family: "Songti SC"')
    // 系统字体不注入 @font-face，避免无谓的字体下载
    expect(serif).not.toContain('@font-face')
  })

  it('霞鹜文楷注入分片 @font-face（绝对地址）并设置字体栈', () => {
    const css = buildReaderCss({ ...customTypography(), fontFamily: 'wenkai' })
    expect(css).toContain('@font-face')
    expect(css).toContain('font-family: "LXGW WenKai Screen"')
    expect(css).toContain("font-family: 'LXGW WenKai Screen'")
    expect(css).toContain('unicode-range:')
    expect(css).toContain('/fonts/lxgw-wenkai-screen/files/lxgwwenkaiscreen-subset-')
    // 相对路径在 blob iframe 里会失效，不能原样留下
    expect(css).not.toContain("url('./files/")
  })

  it('滚动流（TXT）用 body 内边距补上下留白，分页流交给 renderer margin', () => {
    const scrolled = buildReaderCss(customTypography(), { scrolled: true })
    expect(scrolled).toContain('padding-top: 40px !important')
    expect(scrolled).toContain('padding-bottom: 40px !important')

    const paginated = buildReaderCss(customTypography(), { scrolled: false })
    expect(paginated).not.toContain('padding-top')
  })
})

describe('页主题（纸张 / 类纸）注入', () => {
  it('默认主题不改变原有样式输出', () => {
    expect(buildReaderCss(defaultTypography('zh'), { pageTheme: 'default' })).toBe(
      READER_CONTENT_CSS,
    )
    expect(buildReaderCss(customTypography(), { pageTheme: 'default' })).not.toContain(
      'background: transparent !important',
    )
  })

  it('跟随书籍排版时页主题仍然生效（纸面透明 + 墨色）', () => {
    const paper = buildReaderCss(defaultTypography('zh'), { pageTheme: 'paper' })
    expect(paper.startsWith(READER_CONTENT_CSS)).toBe(true)
    expect(paper).toContain('background: transparent !important')
    expect(paper).toContain('color: #37302a !important')
    // 主题规则在深色外观之后，系统深色时也能压过 #f5f5f7
    expect(paper.indexOf('color: #37302a !important')).toBeGreaterThan(
      paper.indexOf('@media (prefers-color-scheme: dark)'),
    )
    // 跟随书籍不注入排版规则
    expect(paper).not.toContain('text-indent')

    const kraft = buildReaderCss(defaultTypography('zh'), { pageTheme: 'kraft' })
    expect(kraft).toContain('color: #2f2214 !important')
  })

  it('自定义排版 + 页主题：排版规则与纸面样式都在', () => {
    const css = buildReaderCss(customTypography(), { pageTheme: 'paper' })
    expect(css).toContain('font-size: 20px !important')
    expect(css).toContain('text-indent: 2em !important')
    expect(css).toContain('background: transparent !important')
    expect(css).toContain('color: #37302a !important')
  })

  it('applyReaderTheme 把页主题透传给 setStyles', () => {
    const setStyles = vi.fn()
    applyReaderTheme({ setStyles }, defaultTypography('zh'), { pageTheme: 'kraft' })
    expect(setStyles).toHaveBeenCalledTimes(1)
    expect(setStyles.mock.calls[0][0]).toContain('color: #2f2214 !important')
  })
})
