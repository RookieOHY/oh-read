/**
 * 标注线型的绘制参数测试
 *
 * 直线 / 虚线 / 波浪线 / 荧光笔在竖排下依赖 foliate 的 writingMode 分支；
 * 漏传时会按横排画，表现为线条没有贴在竖排文字右侧或完全错位。
 */

import { describe, expect, it } from 'vitest'
// @ts-expect-error —— foliate-js vendor 无类型
import { Overlayer } from '../../vendor/foliate-js/overlayer.js'
import { annotationDrawOptions } from './useAnnotations'

const verticalRect = [
  { left: 80, top: 20, right: 96, bottom: 180, width: 16, height: 160 },
] as DOMRect[]

const horizontalRect = [
  { left: 20, top: 30, right: 180, bottom: 50, width: 160, height: 20 },
] as DOMRect[]

describe('annotationDrawOptions', () => {
  it('竖排线条与荧光笔都携带 writingMode，马克笔不需要', () => {
    expect(annotationDrawOptions('underline', '#7a2fa8', 'vertical-rl')).toEqual({
      color: '#7a2fa8',
      width: 2,
      writingMode: 'vertical-rl',
    })
    expect(annotationDrawOptions('squiggly', '#7a2fa8', 'vertical-rl')).toMatchObject({
      writingMode: 'vertical-rl',
    })
    expect(annotationDrawOptions('dashed', '#7a2fa8', 'vertical-rl')).toEqual({
      color: '#7a2fa8',
      width: 2,
      writingMode: 'vertical-rl',
    })
    expect(annotationDrawOptions('highlighter', '#ffd60a', 'vertical-rl')).toEqual({
      color: '#ffd60a',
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

  it('虚线沿竖排行盒右侧向下画，短划间距随线宽变化', () => {
    const g = Overlayer.dashed(
      verticalRect,
      annotationDrawOptions('dashed', '#7a2fa8', 'vertical-rl'),
    ) as SVGGElement
    const line = g.querySelector('line')
    expect(line?.getAttribute('x1')).toBe('95')
    expect(line?.getAttribute('x2')).toBe('95')
    expect(line?.getAttribute('y1')).toBe('20')
    expect(line?.getAttribute('y2')).toBe('180')
    expect(g.getAttribute('stroke-dasharray')).toBe('5.2 6.4')
    expect(g.getAttribute('stroke-linecap')).toBe('round')
  })

  it('横排虚线贴在行盒底边', () => {
    const g = Overlayer.dashed(
      horizontalRect,
      annotationDrawOptions('dashed', '#7a2fa8', 'horizontal-tb'),
    ) as SVGGElement
    const line = g.querySelector('line')
    expect(line?.getAttribute('x1')).toBe('20')
    expect(line?.getAttribute('x2')).toBe('180')
    expect(line?.getAttribute('y1')).toBe('49')
    expect(line?.getAttribute('y2')).toBe('49')
  })
})

/** 取出 path 中成对的坐标（本文件的画法只由 M / Q / Z 组成） */
function pathPoints(d: string): { x: number; y: number }[] {
  expect(d).not.toMatch(/NaN|undefined/)
  const values = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
  expect(values.length % 2).toBe(0)
  const points: { x: number; y: number }[] = []
  for (let i = 0; i < values.length; i += 2) points.push({ x: values[i], y: values[i + 1] })
  return points
}

describe('foliate 手绘荧光笔', () => {
  it('横排是两道窄于行盒的随手笔触，不铺满整条行盒', () => {
    const g = Overlayer.highlighter(
      horizontalRect,
      annotationDrawOptions('highlighter', '#ffd60a', 'horizontal-tb'),
    ) as SVGGElement
    const paths = Array.from(g.querySelectorAll('path'))
    expect(paths).toHaveLength(2)
    expect(g.getAttribute('fill')).toBe('#ffd60a')
    expect(g.style.opacity).toContain('--overlayer-highlighter-opacity')
    expect(paths[1].getAttribute('fill-opacity')).toBe('0.45')
    for (const path of paths) {
      const points = pathPoints(path.getAttribute('d') ?? '')
      const top = Math.min(...points.map(point => point.y))
      const bottom = Math.max(...points.map(point => point.y))
      expect(top).toBeGreaterThan(30)
      expect(bottom).toBeLessThanOrEqual(50)
      expect(bottom - top).toBeLessThan(20 * 0.6)
    }
  })

  it('竖排把笔触转到行盒左侧到右侧的窄带里', () => {
    const g = Overlayer.highlighter(
      verticalRect,
      annotationDrawOptions('highlighter', '#ffd60a', 'vertical-rl'),
    ) as SVGGElement
    for (const path of Array.from(g.querySelectorAll('path'))) {
      const points = pathPoints(path.getAttribute('d') ?? '')
      const left = Math.min(...points.map(point => point.x))
      const right = Math.max(...points.map(point => point.x))
      expect(left).toBeGreaterThanOrEqual(80)
      expect(right).toBeLessThanOrEqual(96)
      expect(right - left).toBeLessThan(16 * 0.6)
    }
  })

  it('同一选区重画结果稳定，不会每次闪动', () => {
    const draw = () => {
      const g = Overlayer.highlighter(
        horizontalRect,
        annotationDrawOptions('highlighter', '#ffd60a', 'horizontal-tb'),
      ) as SVGGElement
      return Array.from(g.querySelectorAll('path')).map(path => path.getAttribute('d'))
    }
    expect(draw()).toEqual(draw())
  })
})
