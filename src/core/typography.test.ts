/**
 * 阅读器排版偏好测试
 *
 * 关注三件事：
 *   1. 默认值（中文缩进/段距，西文不缩进）
 *   2. localStorage 的读写与脏数据收敛
 *   3. 页边距 → foliate gap 百分比的换算（分页/滚动两种流不同）
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  defaultTypography,
  detectTypographyLanguage,
  FONT_OPTIONS,
  FONT_SIZE_STEPS,
  gapPercent,
  loadTypography,
  maxInlineSize,
  normalizeTypography,
  saveTypography,
  stepFontSize,
  WRITING_MODE_OPTIONS,
} from './typography'

/** 内存版 localStorage（Node 自带的全局实现方法集不全，stub 掉更可控） */
class MemoryStorage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value)
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  clear(): void {
    this.map.clear()
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

describe('defaultTypography', () => {
  it('中文：18px / 1.6 / 2em 缩进 / 0.4em 段距', () => {
    const zh = defaultTypography('zh')
    expect(zh.fontSize).toBe(18)
    expect(zh.lineHeight).toBe(1.6)
    expect(zh.textIndent).toBe(2)
    expect(zh.paragraphSpacing).toBe(0.4)
    expect(zh.writingMode).toBe('auto')
  })

  it('西文：16px / 1.4 / 不缩进 / 0.6em 段距', () => {
    const en = defaultTypography('en')
    expect(en.fontSize).toBe(16)
    expect(en.lineHeight).toBe(1.4)
    expect(en.textIndent).toBe(0)
    expect(en.paragraphSpacing).toBe(0.6)
    expect(en.writingMode).toBe('auto')
  })

  it('默认跟随书籍排版（出版社 CSS 优先）', () => {
    expect(defaultTypography('zh').followBook).toBe(true)
    expect(defaultTypography('en').followBook).toBe(true)
  })
})

describe('normalizeTypography', () => {
  it('越界值收敛到合法区间', () => {
    const t = normalizeTypography({
      language: 'zh',
      fontSize: 999,
      lineHeight: 0.1,
      margin: -20,
      textIndent: 99,
      paragraphSpacing: -1,
    })
    expect(t.fontSize).toBe(48)
    expect(t.lineHeight).toBe(1.4)
    expect(t.margin).toBe(16)
    expect(t.textIndent).toBe(4)
    expect(t.paragraphSpacing).toBe(0)
  })

  it('行距与页边距吸附到最近的预设档位', () => {
    expect(normalizeTypography({ language: 'zh', lineHeight: 1.72 }).lineHeight).toBe(1.8)
    expect(normalizeTypography({ language: 'zh', margin: 40 }).margin).toBe(32)
    expect(normalizeTypography({ language: 'zh', margin: 41 }).margin).toBe(48)
  })

  it('未知字体回落到默认值', () => {
    // @ts-expect-error —— 模拟 localStorage 被手改
    expect(normalizeTypography({ language: 'zh', fontFamily: 'comic' }).fontFamily).toBe('book')
  })

  it('内置霞鹜文楷是合法字体选项', () => {
    expect(normalizeTypography({ language: 'zh', fontFamily: 'wenkai' }).fontFamily).toBe('wenkai')
    expect(FONT_OPTIONS.some(option => option.value === 'wenkai' && option.label === '霞鹜文楷')).toBe(true)
  })

  it('文字方向只接受自动 / 横排 / 竖排', () => {
    expect(normalizeTypography({ language: 'zh', writingMode: 'vertical' }).writingMode).toBe('vertical')
    expect(normalizeTypography({ language: 'zh', writingMode: 'horizontal' }).writingMode).toBe('horizontal')
    // @ts-expect-error —— 模拟 localStorage 被手改
    expect(normalizeTypography({ language: 'zh', writingMode: 'sideways' }).writingMode).toBe('auto')
    expect(WRITING_MODE_OPTIONS.map(option => option.value)).toEqual(['auto', 'horizontal', 'vertical'])
  })
})

describe('loadTypography / saveTypography', () => {
  it('没有记录时返回语言默认值', () => {
    expect(loadTypography('en')).toEqual(defaultTypography('en'))
  })

  it('按语言分别记忆，互不覆盖', () => {
    saveTypography({
      ...defaultTypography('zh'),
      fontSize: 22,
      writingMode: 'vertical',
      followBook: false,
    })
    saveTypography({ ...defaultTypography('en'), fontSize: 14, followBook: false })

    expect(loadTypography('zh').fontSize).toBe(22)
    expect(loadTypography('zh').writingMode).toBe('vertical')
    expect(loadTypography('en').fontSize).toBe(14)
    expect(loadTypography('en').writingMode).toBe('auto')
  })

  it('坏数据不抛错，回落到默认值', () => {
    localStorage.setItem('oread.typography.v1', '{not json')
    expect(loadTypography('zh')).toEqual(defaultTypography('zh'))
  })
})

describe('stepFontSize', () => {
  it('在七档之间前后移动', () => {
    expect(stepFontSize(18, 1)).toBe(20)
    expect(stepFontSize(18, -1)).toBe(16)
  })

  it('到达两端后保持不动', () => {
    expect(stepFontSize(FONT_SIZE_STEPS[0], -1)).toBe(FONT_SIZE_STEPS[0])
    expect(stepFontSize(FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1], 1)).toBe(
      FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1],
    )
  })

  it('落在档位之间的值也能找到相邻档位', () => {
    expect(stepFontSize(19, 1)).toBe(20)
    expect(stepFontSize(19, -1)).toBe(18)
  })
})

describe('detectTypographyLanguage', () => {
  it('zh / zh-Hans / zh-TW 都算中文', () => {
    expect(detectTypographyLanguage('zh')).toBe('zh')
    expect(detectTypographyLanguage('zh-Hans')).toBe('zh')
    expect(detectTypographyLanguage('zh-TW')).toBe('zh')
  })

  it('其它语言算西文；TXT 固定按中文', () => {
    expect(detectTypographyLanguage('en')).toBe('en')
    expect(detectTypographyLanguage('fr-FR')).toBe('en')
    expect(detectTypographyLanguage('en', true)).toBe('zh')
  })

  it('缺失元数据时按中文处理（目标读者以中文书为主）', () => {
    expect(detectTypographyLanguage(undefined)).toBe('zh')
    expect(detectTypographyLanguage('')).toBe('zh')
  })
})

describe('maxInlineSize', () => {
  it('中文约 40 字一行，西文约 34em（≈68 字符）', () => {
    expect(maxInlineSize(18, 'zh')).toBe(720)
    expect(maxInlineSize(16, 'en')).toBe(544)
  })
})

describe('gapPercent', () => {
  it('160px 窗口 + 16px 留白 → 16/(160+16) ≈ 9.09%', () => {
    expect(gapPercent(16, 160)).toBeCloseTo(9.09, 2)
  })

  it('留白随窗口变化：480px 宽同样 16px → 3.23%', () => {
    expect(gapPercent(16, 480)).toBeCloseTo(3.23, 2)
  })

  it('零留白为 0，且不会超过 20%', () => {
    expect(gapPercent(0, 600)).toBe(0)
    expect(gapPercent(500, 320)).toBe(20)
  })
})
