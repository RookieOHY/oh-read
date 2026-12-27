/**
 * 标注线型的绘制参数测试
 *
 * 直线 / 波浪线在竖排下依赖 foliate 的 writingMode 分支；漏传时会按横排画，
 * 表现为线条没有贴在竖排文字右侧或完全错位。
 */

import { describe, expect, it } from 'vitest'
// @ts-expect-error —— foliate-js vendor 无类型
import { Overlayer } from '../../vendor/foliate-js/overlayer.js'
import { annotationDrawOptions } from './useAnnotations'

const verticalRect = [
  { left: 80, top: 20, right: 96, bottom: 180, width: 16, height: 160 },
] as DOMRect[]

describe('annotationDrawOptions', () => {
  it('竖排直线与波浪线都携带 writingMode，马克笔不需要', () => {
    expect(annotationDrawOptions('underline', '#7a2fa8', 'vertical-rl')).toEqual({
      color: '#7a2fa8',
      width: 2,
      writingMode: 'vertical-rl',
    })
    expect(annotationDrawOptions('squiggly', '#7a2fa8', 'vertical-rl')).toMatchObject({
      writingMode: 'vertical-rl',
    })
    expect(annotationDrawOptions('marker', '#ffd60a', 'vertical-rl')).toEqual({
      color: '#ffd60a',
    })
  })
})

describe('foliate 竖排线型', () => {
  it('直线画在竖排行盒右侧', () => {
    const g = Overlayer.underline(
      verticalRect,
      annotationDrawOptions('underline', '#7a2fa8', 'vertical-rl'),
    ) as SVGGElement
    const line = g.querySelector('rect')
    expect(line?.getAttribute('x')).toBe('94')
    expect(line?.getAttribute('y')).toBe('20')
    expect(line?.getAttribute('height')).toBe('160')
    expect(line?.getAttribute('width')).toBe('2')
  })

  it('波浪线沿竖排行盒右侧向下起伏', () => {
    const g = Overlayer.squiggly(
      verticalRect,
      annotationDrawOptions('squiggly', '#7a2fa8', 'vertical-rl'),
    ) as SVGGElement
    const path = g.querySelector('path')?.getAttribute('d')
    expect(path).toMatch(/^M96 20l3 [\d.]+l-3 [\d.]+/)
  })
})
