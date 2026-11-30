/**
 * 阅读页深色外观注入测试
 */

import { describe, it, expect, vi } from 'vitest'
import { READER_CONTENT_CSS, applyReaderTheme } from './readerTheme'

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
