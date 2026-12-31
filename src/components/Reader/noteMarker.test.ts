/**
 * 「写想法」的「注」字标记绘制测试
 *
 * 覆盖：横 / 竖排锚点、四种样式的 SVG 结构、镂空蒙版 id 不重复，
 * 以及主流程传给「写想法」的是 note 样式而不是旧的下划线。
 */

import { describe, expect, it } from 'vitest'
import { defaultColorForStyle } from '../../core/annotations'
import { annotationDrawOptions, drawNoteAnnotation } from './useAnnotations'
import { drawNoteMarker, noteMarkerLayout, type MarkerRect } from './noteMarker'

const horizontalRects: MarkerRect[] = [
  { left: 20, top: 30, right: 180, bottom: 54, width: 160, height: 24 },
]

const multiLineRects: MarkerRect[] = [
  { left: 20, top: 30, right: 180, bottom: 54, width: 160, height: 24 },
  { left: 20, top: 60, right: 96, bottom: 84, width: 76, height: 24 },
]

const verticalRects: MarkerRect[] = [
  { left: 80, top: 20, right: 104, bottom: 170, width: 24, height: 150 },
]

describe('noteMarkerLayout', () => {
  it('横排贴在最后一个非空行盒的右侧、靠上，忽略零宽矩形', () => {
    const layout = noteMarkerLayout(
      [...multiLineRects, { left: 0, top: 90, right: 0, bottom: 90, width: 0, height: 0 }],
      'horizontal-tb',
    )
    expect(layout).not.toBeNull()
    expect(layout!.vertical).toBe(false)
    // 锚在第二行（最后一行）的右侧
    expect(layout!.left).toBeGreaterThan(96)
    expect(layout!.left).toBeLessThan(110)
    // 标记大部分落在行盒顶部附近
    expect(layout!.top).toBeLessThan(60)
    expect(layout!.top + layout!.side).toBeGreaterThan(60)
    // 外框边长是字号的 1.5 倍取整
    expect(layout!.side).toBe(Math.ceil(layout!.size * 1.5))
  })

  it('竖排贴在末字右下侧，并随行盒变宽而放大但有上限', () => {
    const layout = noteMarkerLayout(verticalRects, 'vertical-rl')
    expect(layout).not.toBeNull()
    expect(layout!.vertical).toBe(true)
    expect(layout!.left).toBeGreaterThan(104)
    expect(layout!.top).toBeLessThan(170)
    expect(layout!.top + layout!.side).toBeGreaterThan(170)
    expect(layout!.size).toBeGreaterThanOrEqual(9)
    expect(layout!.size).toBeLessThanOrEqual(15)

    const huge = noteMarkerLayout(
      [{ left: 0, top: 0, right: 80, bottom: 200, width: 80, height: 200 }],
      'vertical-rl',
    )
    expect(huge!.size).toBe(15)
  })

  it('空白 / 非法矩形返回 null', () => {
    expect(noteMarkerLayout([], 'horizontal-tb')).toBeNull()
    expect(
      noteMarkerLayout([{ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }]),
    ).toBeNull()
  })
})

describe('drawNoteMarker', () => {
  it('小字样式只有一个「注」字，不带外框', () => {
    const g = drawNoteMarker(horizontalRects, {
      color: '#7a2fa8',
      writingMode: 'horizontal-tb',
      noteStyle: 'glyph',
    })
    expect(g.getAttribute('data-hit-area')).toBe('true')
    expect(g.getAttribute('data-note-marker')).toBe('glyph')
    expect(g.querySelectorAll('text')).toHaveLength(1)
    expect(g.querySelectorAll('rect')).toHaveLength(0)
    expect(g.querySelector('text')?.textContent).toBe('注')
    expect(g.querySelector('text')?.getAttribute('fill')).toBe('#7a2fa8')
  })

  it('方框 / 圆章分别是描边矩形 / 描边圆 + 「注」', () => {
    const box = drawNoteMarker(horizontalRects, { color: '#7a2fa8', noteStyle: 'box' })
    expect(box.querySelectorAll('rect')).toHaveLength(1)
    expect(box.querySelector('rect')?.getAttribute('fill')).toBe('none')
    expect(box.querySelector('rect')?.getAttribute('stroke')).toBe('#7a2fa8')
    expect(box.querySelector('text')?.textContent).toBe('注')

    const round = drawNoteMarker(horizontalRects, { color: '#7a2fa8', noteStyle: 'round' })
    expect(round.querySelectorAll('circle')).toHaveLength(1)
    expect(round.querySelector('circle')?.getAttribute('fill')).toBe('none')
    expect(round.querySelector('circle')?.getAttribute('stroke')).toBe('#7a2fa8')
    expect(round.querySelector('text')?.textContent).toBe('注')
  })

  it('墨印用蒙版镂空出「注」，每次 id 唯一', () => {
    const a = drawNoteMarker(horizontalRects, { color: '#7a2fa8', noteStyle: 'ink' })
    const b = drawNoteMarker(horizontalRects, { color: '#7a2fa8', noteStyle: 'ink' })
    const rectA = a.querySelector('rect[mask]')
    expect(rectA?.getAttribute('fill')).toBe('#7a2fa8')
    const idA = a.querySelector('mask')?.getAttribute('id')
    const idB = b.querySelector('mask')?.getAttribute('id')
    expect(idA).toBeTruthy()
    expect(idB).toBeTruthy()
    expect(idA).not.toBe(idB)
    expect(rectA?.getAttribute('mask')).toBe(`url(#${idA})`)
    // 蒙版里白底黑字（黑字 = 挖空）
    const mask = a.querySelector('mask')
    expect(mask?.querySelector('rect')?.getAttribute('fill')).toBe('#fff')
    expect(mask?.querySelector('text')?.getAttribute('fill')).toBe('#000')
    expect(mask?.querySelector('text')?.textContent).toBe('注')
  })

  it('未知样式按默认方框画，空矩形也能返回可挂载的空组', () => {
    const fallback = drawNoteMarker(horizontalRects, { noteStyle: 'nope' as never })
    expect(fallback.getAttribute('data-note-marker')).toBe('box')
    const empty = drawNoteMarker([], {})
    expect(empty.getAttribute('data-hit-area')).toBe('true')
    expect(empty.children).toHaveLength(0)
  })
})

describe('写想法入口的数据约定', () => {
  it('note 样式同时画虚线下划线和「注」字标记', () => {
    const horizontal = drawNoteAnnotation(horizontalRects as unknown as DOMRectList, {
      color: '#7a2fa8',
      writingMode: 'horizontal-tb',
      noteStyle: 'box',
    })
    const hLine = horizontal.querySelector('line')
    expect(hLine?.getAttribute('x1')).toBe('20')
    expect(hLine?.getAttribute('x2')).toBe('180')
    expect(hLine?.getAttribute('y1')).toBe('53')
    expect(horizontal.querySelector('g[data-hit-area]')?.getAttribute('data-note-marker')).toBe(
      'box',
    )
    expect(horizontal.querySelector('text')?.textContent).toBe('注')

    const vertical = drawNoteAnnotation(verticalRects as unknown as DOMRectList, {
      color: '#7a2fa8',
      writingMode: 'vertical-rl',
      noteStyle: 'round',
    })
    const vLine = vertical.querySelector('line')
    expect(vLine?.getAttribute('x1')).toBe('103')
    expect(vLine?.getAttribute('y1')).toBe('20')
    expect(vLine?.getAttribute('y2')).toBe('170')
    expect(vertical.querySelector('circle')).not.toBeNull()
  })

  it('note 样式默认用品牌紫，并把当前标记样式传给画法', () => {
    expect(defaultColorForStyle('note')).toBe('purple')
    expect(annotationDrawOptions('note', '#7a2fa8', 'vertical-rl', 'round')).toEqual({
      color: '#7a2fa8',
      writingMode: 'vertical-rl',
      noteStyle: 'round',
    })
    expect(annotationDrawOptions('note', '#7a2fa8', 'horizontal-tb')).toMatchObject({
      noteStyle: 'box',
    })
  })
})
