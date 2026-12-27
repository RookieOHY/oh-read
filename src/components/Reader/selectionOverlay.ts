/**
 * 选区高亮自绘
 *
 * 原生 ::selection 会铺满整条行盒（line-height 的上下留白也算在内），
 * 行距调到 1.8 / 2.0 时紫色块能有两倍字高，选中两个字看起来像一格大色块。
 * 这里把原生高亮设为透明，再按行盒中线自绘一条约 1.16em 高的圆角色块：
 * 行距只影响色块之间的间隔，不再撑高色块本身。
 *
 * 覆盖层直接放进章节 iframe —— 坐标与正文同一坐标系，
 * 翻页（iframe 整体 transform）、缩放、滚动都跟着文档走，
 * 不必把父文档的矩阵再换算一次。
 *
 * 生命周期：readSelection 画，选区消失 / 收起工具栏 / 换章 / 卸载时清。
 */

const STYLE_ID = 'oread-selection-style'
const LAYER_CLASS = 'oread-selection-layer'
const RECT_CLASS = 'oread-selection-rect'
/** 加在 <html> 上时才隐藏原生高亮；清掉覆盖层即恢复浏览器默认选区 */
const TIGHT_CLASS = 'oread-tight-selection'

/**
 * 色块厚度 = 选中文字实际墨迹高度 × 1.04。
 *
 * 不能用固定的 1.16em：中文的方块字只占 em 框的 ~0.88，行距调大后
 * 「1.16em」看起来仍有三分之一是空白。这里用 canvas 量一次选中文字的
 * actualBoundingBox（含引号/下伸部），再留一点点呼吸感。
 * 量不到（老引擎 / 字体异常）时退回 em 估算。
 */
const INK_PADDING = 1.04
/** 墨迹再小也不低于这个厚度，避免全大写西文变成一条细线 */
const MIN_THICKNESS_EM = 0.85
const FALLBACK_THICKNESS_EM = 1.16

const STYLE = `
html.${TIGHT_CLASS} ::selection { background-color: transparent !important; }
html.${TIGHT_CLASS} ::-moz-selection { background-color: transparent !important; }
.${LAYER_CLASS} {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 2147483647;
}
.${RECT_CLASS} {
  position: absolute;
  border-radius: 3px;
  background: rgba(122, 47, 168, 0.24);
}
@media (prefers-color-scheme: dark) {
  .${RECT_CLASS} { background: rgba(173, 105, 211, 0.42); }
}
`

function ensureStyle(doc: Document): void {
  if (!doc.head || doc.getElementById(STYLE_ID)) return
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = STYLE
  doc.head.appendChild(style)
}

function getLayer(doc: Document): HTMLElement {
  const existing = doc.querySelector(`.${LAYER_CLASS}`)
  if (existing instanceof HTMLElement) return existing
  const layer = doc.createElement('div')
  layer.className = LAYER_CLASS
  doc.documentElement.appendChild(layer)
  return layer
}

/** 选中文本的容器元素（用来取字号与书写方向） */
function startElement(range: Range): Element | null {
  const node = range.startContainer
  return node.nodeType === Node.ELEMENT_NODE
    ? (node as Element)
    : node.parentElement
}

export interface ChipBox {
  left: number
  top: number
  width: number
  height: number
}

/**
 * 量选中文字的实际墨迹高度（CSS px）。
 * canvas 与正文同源、同字体，量的是包含引号上下伸部的真实包围盒。
 */
export function inkThickness(
  doc: Document,
  style: Pick<CSSStyleDeclaration, 'fontStyle' | 'fontWeight' | 'fontSize' | 'fontFamily'> | null,
  text: string,
): number {
  const fontSize = parseFloat(style?.fontSize ?? '') || 16
  const fallback = fontSize * FALLBACK_THICKNESS_EM
  if (!style) return fallback
  try {
    const canvas = doc.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return fallback
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    // 一行里取前几十个字就够覆盖高低笔画；全是空白时用「国」兜底
    const sample = text.replace(/\s+/g, ' ').trim().slice(0, 32) || '国'
    const metrics = ctx.measureText(sample)
    const ink = (metrics.actualBoundingBoxAscent || 0) + (metrics.actualBoundingBoxDescent || 0)
    // 量不出来（0 / 异常值）或字体没有该字符时退回 em 估算
    if (!(ink > fontSize * 0.5)) return fallback
    return Math.max(fontSize * MIN_THICKNESS_EM, Math.min(fallback, ink * INK_PADDING))
  } catch {
    return fallback
  }
}

/**
 * 一条行盒 → 自绘色块的几何（纯函数，便于单测）。
 *
 * 横排：收窄高度、在行盒里垂直居中；竖排：收窄宽度、水平居中。
 * `scrollX/Y` 把 iframe 视口坐标换算成文档坐标（分页流两者都是 0）。
 */
export function selectionChip(
  rect: { left: number; top: number; width: number; height: number },
  thickness: number,
  vertical: boolean,
  scrollX = 0,
  scrollY = 0,
): ChipBox {
  if (vertical) {
    const width = Math.min(rect.width, thickness)
    return {
      left: rect.left + scrollX + (rect.width - width) / 2,
      top: rect.top + scrollY,
      width,
      height: rect.height,
    }
  }
  const height = Math.min(rect.height, thickness)
  return {
    left: rect.left + scrollX,
    top: rect.top + scrollY + (rect.height - height) / 2,
    width: rect.width,
    height,
  }
}

/**
 * 按当前 Range 重画选区高亮。选区为空时调用方应该走 clear。
 * 同一段选区反复上报（滚动 / 窗口 resize）也直接重画，代价只是一次 rect 遍历。
 */
export function paintSelectionOverlay(doc: Document, range: Range): void {
  ensureStyle(doc)
  const layer = getLayer(doc)
  layer.textContent = ''

  const win = doc.defaultView
  if (!win) return
  const scrollX = win.scrollX || 0
  const scrollY = win.scrollY || 0

  const el = startElement(range)
  const computed = el ? win.getComputedStyle(el) : null
  // 竖排书：行盒是竖长条，要收窄的是宽度而不是高度
  const vertical = /^vertical/i.test(computed?.writingMode ?? '')
  const thickness = inkThickness(doc, computed, range.toString())

  for (const rect of Array.from(range.getClientRects())) {
    if (!rect.width || !rect.height) continue
    const chip = doc.createElement('div')
    chip.className = RECT_CLASS
    const box = selectionChip(rect, thickness, vertical, scrollX, scrollY)
    chip.style.left = `${box.left}px`
    chip.style.top = `${box.top}px`
    chip.style.width = `${box.width}px`
    chip.style.height = `${box.height}px`
    layer.appendChild(chip)
  }

  if (layer.childElementCount) doc.documentElement.classList.add(TIGHT_CLASS)
  else clearSelectionOverlay(doc)
}

/** 移除覆盖层并恢复原生选区（收起工具栏 / 选区消失 / 换章时调用） */
export function clearSelectionOverlay(doc: Document | null | undefined): void {
  if (!doc) return
  doc.documentElement?.classList.remove(TIGHT_CLASS)
  doc.querySelector(`.${LAYER_CLASS}`)?.remove()
}
