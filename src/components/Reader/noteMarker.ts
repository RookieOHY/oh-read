/**
 * 笔记标注的「注」字标记绘制
 *
 * 「写想法」保留原有虚线下划线来标示标注范围，另在选区行末画一枚「注」：
 *   - 横排贴在选区末字右上角，竖排贴在末字右下方，不盖住后一个字；
 *   - 尺寸跟着行盒高度走，字号放大时标记也同步变大；
 *   - 颜色仍由标注的 color 取（默认品牌紫，明暗两套）；
 *   - 四种样式只换外框，字形始终是同一个「注」。
 *
 * 返回的 SVG 组带 data-hit-area，overlayer 的命中测试会把它也算进去，
 * 这样点「注」本身也能打开笔记面板。
 */

import { normalizeNoteMarkerStyle, type NoteMarkerStyle } from '../../core/noteMarkerStyle'

export const NOTE_MARKER_GLYPH = '注'

const SVG_NS = 'http://www.w3.org/2000/svg'
const GLYPH_FONT = '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "STSong", serif'

/** 只依赖矩形几何，方便单测传普通对象 */
export interface MarkerRect {
  left: number
  top: number
  right: number
  bottom: number
  width?: number
  height?: number
}

export interface NoteMarkerLayout {
  vertical: boolean
  /** 「注」的字号 */
  size: number
  /** 外框边长（没有外框的 glyph 也保留这个基准值） */
  side: number
  /** 标记外框左上角 */
  left: number
  top: number
  /** 标记几何中心（文字与外框共用） */
  cx: number
  cy: number
  /** 文字基线 */
  baseline: number
}

export interface NoteMarkerDrawOptions {
  color?: string
  writingMode?: string
  noteStyle?: NoteMarkerStyle | string
}

let maskSeq = 0

function isVerticalWriting(writingMode: string | undefined): boolean {
  return writingMode === 'vertical-rl' || writingMode === 'vertical-lr'
}

function usableRects(rects: ArrayLike<MarkerRect>): MarkerRect[] {
  const out: MarkerRect[] = []
  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i]
    if (!rect) continue
    const width = rect.width ?? rect.right - rect.left
    const height = rect.height ?? rect.bottom - rect.top
    if (
      !Number.isFinite(rect.left) ||
      !Number.isFinite(rect.top) ||
      !Number.isFinite(rect.right) ||
      !Number.isFinite(rect.bottom) ||
      width <= 0 ||
      height <= 0
    ) {
      continue
    }
    out.push(rect)
  }
  return out
}

/**
 * 以选区的最后一个非空行盒为锚点算标记位置。
 * 字号取行盒横截面的 0.38 倍并夹在 9–15px：正文 18px 时标记约 11px，
 * 外框约 17px，既能读清「注」又不会抢正文。
 */
export function noteMarkerLayout(
  rects: ArrayLike<MarkerRect>,
  writingMode?: string,
): NoteMarkerLayout | null {
  const list = usableRects(rects)
  const last = list[list.length - 1]
  if (!last) return null

  const vertical = isVerticalWriting(writingMode)
  const cross = vertical
    ? (last.width ?? last.right - last.left)
    : (last.height ?? last.bottom - last.top)
  const size = Math.min(15, Math.max(9, cross * 0.38))
  const side = Math.ceil(size * 1.5)
  const gap = Math.max(1.5, size * 0.12)

  let left: number
  let top: number
  if (vertical) {
    // 竖排：贴在末字右侧、靠下；顺着列方向收尾，不压住下一字。
    left = last.right + gap
    top = last.bottom - side * 0.72
  } else {
    // 横排：贴在末字右上角，像上标一样落在行盒顶部。
    left = last.right + gap
    top = last.top - side * 0.28
  }
  const cx = left + side / 2
  const cy = top + side / 2
  return {
    vertical,
    size,
    side,
    left,
    top,
    cx,
    cy,
    // 汉字方块字视觉中心略低于基线，0.36em 让「注」在外框里居中。
    baseline: cy + size * 0.36,
  }
}

function svgEl(tag: string): SVGElement {
  return document.createElementNS(SVG_NS, tag)
}

function glyphText(layout: NoteMarkerLayout, fill: string): SVGTextElement {
  const text = svgEl('text') as SVGTextElement
  text.setAttribute('x', String(layout.cx))
  text.setAttribute('y', String(layout.baseline))
  text.setAttribute('text-anchor', 'middle')
  text.setAttribute('font-family', GLYPH_FONT)
  text.setAttribute('font-size', String(layout.size))
  text.setAttribute('font-weight', '700')
  text.setAttribute('fill', fill)
  // 竖排书页的 SVG 会继承 vertical-rl；「注」字本身始终横着写。
  text.style.writingMode = 'horizontal-tb'
  text.textContent = NOTE_MARKER_GLYPH
  return text
}

function frameShape(style: NoteMarkerStyle, layout: NoteMarkerLayout, color: string): SVGElement {
  const strokeWidth = Math.max(1.2, layout.size * 0.11)
  const inset = strokeWidth / 2
  if (style === 'round') {
    const circle = svgEl('circle')
    circle.setAttribute('cx', String(layout.cx))
    circle.setAttribute('cy', String(layout.cy))
    circle.setAttribute('r', String(layout.side / 2 - inset))
    circle.setAttribute('fill', 'none')
    circle.setAttribute('stroke', color)
    circle.setAttribute('stroke-width', String(strokeWidth))
    return circle
  }
  const rect = svgEl('rect')
  rect.setAttribute('x', String(layout.left + inset))
  rect.setAttribute('y', String(layout.top + inset))
  rect.setAttribute('width', String(layout.side - strokeWidth))
  rect.setAttribute('height', String(layout.side - strokeWidth))
  rect.setAttribute('rx', String(layout.side * 0.16))
  rect.setAttribute('fill', 'none')
  rect.setAttribute('stroke', color)
  rect.setAttribute('stroke-width', String(strokeWidth))
  return rect
}

/**
 * foliate 的 draw-annotation 回调：画一枚「注」字标记。
 * 参数与 Overlayer 的其余画法一致（rects + options），可直接传给 draw()。
 */
export function drawNoteMarker(
  rects: ArrayLike<MarkerRect>,
  options: NoteMarkerDrawOptions = {},
): SVGGElement {
  const { color = '#7a2fa8', writingMode, noteStyle } = options
  const style = normalizeNoteMarkerStyle(noteStyle)
  const layout = noteMarkerLayout(rects, writingMode)
  const g = svgEl('g') as SVGGElement
  g.setAttribute('data-hit-area', 'true')
  g.setAttribute('data-note-marker', style)
  if (!layout) return g

  if (style === 'glyph') {
    g.append(glyphText(layout, color))
    return g
  }
  if (style === 'ink') {
    const maskId = `oread-note-mask-${++maskSeq}`
    const defs = svgEl('defs')
    const mask = svgEl('mask')
    mask.setAttribute('id', maskId)
    mask.setAttribute('maskUnits', 'userSpaceOnUse')
    mask.setAttribute('x', String(layout.left))
    mask.setAttribute('y', String(layout.top))
    mask.setAttribute('width', String(layout.side))
    mask.setAttribute('height', String(layout.side))

    const bg = svgEl('rect')
    bg.setAttribute('x', String(layout.left))
    bg.setAttribute('y', String(layout.top))
    bg.setAttribute('width', String(layout.side))
    bg.setAttribute('height', String(layout.side))
    bg.setAttribute('fill', '#fff')
    // 白底上的黑字在 mask 里是挖空，露出书页本身的底色。
    const cutout = glyphText(layout, '#000')
    mask.append(bg, cutout)
    defs.append(mask)

    const rect = svgEl('rect')
    rect.setAttribute('x', String(layout.left))
    rect.setAttribute('y', String(layout.top))
    rect.setAttribute('width', String(layout.side))
    rect.setAttribute('height', String(layout.side))
    rect.setAttribute('rx', String(layout.side * 0.16))
    rect.setAttribute('fill', color)
    rect.setAttribute('mask', `url(#${maskId})`)
    g.append(defs, rect)
    return g
  }

  g.append(frameShape(style, layout, color), glyphText(layout, color))
  return g
}
