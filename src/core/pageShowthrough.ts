/**
 * 纸张主题的「透字」层：模拟薄纸背面油墨轻微透出来的效果。
 *
 * 做法：读取当前章节 iframe 中「当前可见页面」里的真实文字节点，
 * 按渲染后的行框（Range.getClientRects）取出行文本与坐标，
 * 在书页下面（iframe 背景透明）铺一层镜像的极淡文字。
 *
 * 只读、不修改章节 DOM，也不额外复制 iframe：每次翻页 / 重排后由
 * ReaderView 调 updateShowthrough 重建这一页的幽灵行（几十个 span，很小）。
 */

/** 可见窗口（iframe 自身坐标系） */
export interface VisibleWindow {
  left: number
  top: number
  right: number
  bottom: number
}

/** 矩形（用普通对象，避免依赖 DOMRect 的可构造性） */
export interface LineRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

/** 透字行：坐标为相对舞台（.reader-stage）的像素 */
export interface GhostLine extends LineRect {
  text: string
  fontFamily: string
  fontSize: string
  fontWeight: string
  fontStyle: string
  letterSpacing: string
  lineHeight: string
  /** 原文字方向：vertical-rl / vertical-lr 时幽灵字也竖排 */
  writingMode: string
}

/** 合并空白：透字只是质感，不需要保留换行与多余空格 */
export function normalizeGhostText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * 把同一文本节点的行框按行归并：水平排版按 top、竖排按 left，
 * 容差 1.5px；同一行的多个碎片（bidi / 行内换行）合并成一条包围盒。
 */
export function groupLineRects(rects: readonly LineRect[], vertical: boolean): LineRect[] {
  const groups: LineRect[] = []
  const tolerance = 1.5
  for (const r of rects) {
    if (r.width <= 0 && r.height <= 0) continue
    const last = groups[groups.length - 1]
    const coord = vertical ? r.left : r.top
    const lastCoord = last ? (vertical ? last.left : last.top) : NaN
    if (last && Math.abs(lastCoord - coord) <= tolerance) {
      last.left = Math.min(last.left, r.left)
      last.top = Math.min(last.top, r.top)
      last.right = Math.max(last.right, r.right)
      last.bottom = Math.max(last.bottom, r.bottom)
      last.width = last.right - last.left
      last.height = last.bottom - last.top
    } else {
      groups.push({ ...r })
    }
  }
  return groups
}

function intersects(r: LineRect, w: VisibleWindow): boolean {
  return r.right > w.left && r.left < w.right && r.bottom > w.top && r.top < w.bottom
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE'])

/**
 * 把多行文本节点按行框切成逐行文本片段。
 *
 * 用前缀 Range 的行坐标（水平按 top、竖排按 left）做二分：
 * 找到「前缀开始进入下一行」的最小偏移，即为本行结束位置。
 * 对空白折叠/换行符不敏感（最后统一 normalize）。
 */
function sliceTextByLines(
  doc: Document,
  node: Text,
  groups: readonly LineRect[],
  vertical: boolean,
): string[] {
  const text = node.data
  const range = doc.createRange()
  const coordOfPrefix = (end: number): number => {
    if (end <= 0) return -Infinity
    range.setStart(node, 0)
    range.setEnd(node, end)
    let max = -Infinity
    const rects = range.getClientRects()
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i]
      if (r.width === 0 && r.height === 0) continue
      const c = vertical ? r.left : r.top
      if (c > max) max = c
    }
    return max
  }
  const slices: string[] = []
  let start = 0
  for (let k = 0; k < groups.length; k++) {
    let end: number
    if (k === groups.length - 1) {
      end = text.length
    } else {
      const lineCoord = vertical ? groups[k].left : groups[k].top
      let lo = start
      let hi = text.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (coordOfPrefix(mid) > lineCoord + 1.5) hi = mid
        else lo = mid + 1
      }
      end = lo
    }
    slices.push(normalizeGhostText(text.slice(start, end)))
    start = end
  }
  return slices
}

/** 提取当前章节文档中落入可见窗口的文字行（保持阅读顺序） */
export function collectGhostLines(doc: Document, visible: VisibleWindow): GhostLine[] {
  const body = doc.body
  const win = doc.defaultView
  if (!body || !win) return []

  const lines: GhostLine[] = []
  const styleCache = new WeakMap<Element, CSSStyleDeclaration>()
  const range = doc.createRange()

  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = node as Text
      if (!text.data || !text.data.trim()) return NodeFilter.FILTER_REJECT
      const parent = text.parentElement
      if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let node = walker.nextNode() as Text | null
  while (node) {
    const parent = node.parentElement
    if (parent) {
      let style = styleCache.get(parent)
      if (!style) {
        style = win.getComputedStyle(parent)
        styleCache.set(parent, style)
      }
      if (style.display !== 'none' && style.visibility !== 'hidden') {
        const vertical = style.writingMode.startsWith('vertical')
        range.selectNodeContents(node)
        const rawRects: LineRect[] = []
        const clientRects = range.getClientRects()
        for (let i = 0; i < clientRects.length; i++) {
          const r = clientRects[i]
          if (r.width === 0 && r.height === 0) continue
          rawRects.push({
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          })
        }
        const groups = groupLineRects(rawRects, vertical)
        const visibleGroups = groups
          .map((rect, index) => ({ rect, index }))
          .filter(({ rect }) => intersects(rect, visible))
        if (visibleGroups.length > 0) {
          const font = {
            fontFamily: style.fontFamily,
            fontSize: style.fontSize,
            fontWeight: style.fontWeight,
            fontStyle: style.fontStyle,
            letterSpacing: style.letterSpacing,
            lineHeight: style.lineHeight,
            writingMode: vertical ? style.writingMode : 'horizontal-tb',
          }
          const slices =
            groups.length === 1
              ? [normalizeGhostText(node.data)]
              : sliceTextByLines(doc, node, groups, vertical)
          for (const { rect, index } of visibleGroups) {
            const text = slices[index]
            if (!text) continue
            lines.push({ ...rect, ...font, text })
          }
        }
      }
    }
    node = walker.nextNode() as Text | null
  }
  return lines
}

/**
 * 把当前页的透字层刷进 `.reader-ghost`。
 *
 * @param ghost 透字容器（舞台内、书页 iframe 之下）
 * @param stage 阅读舞台（含纸张纹理的容器）
 * @param doc   当前章节 iframe 的 document（可通过 renderer.getContents() 取）
 */
export function updateShowthrough(
  ghost: HTMLElement,
  stage: HTMLElement,
  doc: Document | null | undefined,
): void {
  if (!doc) {
    ghost.replaceChildren()
    return
  }
  const win = doc.defaultView
  const frame = win?.frameElement as HTMLElement | null
  if (!frame) {
    ghost.replaceChildren()
    return
  }
  const stageRect = stage.getBoundingClientRect()
  const frameRect = frame.getBoundingClientRect()
  if (stageRect.width <= 0 || frameRect.width <= 0) {
    ghost.replaceChildren()
    return
  }

  // 可见范围 = 舞台与分页器 #container 的交集（#container 才是真正裁切书页的区域）
  let visibleLeft = stageRect.left
  let visibleRight = stageRect.right
  let visibleTop = stageRect.top
  let visibleBottom = stageRect.bottom
  const root = frame.getRootNode() as ShadowRoot | Document
  const container = (root as ShadowRoot).querySelector?.('#container') as HTMLElement | null
  if (container) {
    const cr = container.getBoundingClientRect()
    visibleLeft = Math.max(visibleLeft, cr.left)
    visibleRight = Math.min(visibleRight, cr.right)
    visibleTop = Math.max(visibleTop, cr.top)
    visibleBottom = Math.min(visibleBottom, cr.bottom)
  }
  if (visibleRight <= visibleLeft || visibleBottom <= visibleTop) {
    ghost.replaceChildren()
    return
  }

  // iframe 视口原点在它自己的左上角；页面滚动由外层 #container 负责，
  // 因此 frameRect + iframe 内坐标 = 主文档坐标
  const windowRect: VisibleWindow = {
    left: visibleLeft - frameRect.left,
    right: visibleRight - frameRect.left,
    top: visibleTop - frameRect.top,
    bottom: visibleBottom - frameRect.top,
  }
  const lines = collectGhostLines(doc, windowRect)
  const offsetX = frameRect.left - stageRect.left
  const offsetY = frameRect.top - stageRect.top

  const out = ghost.ownerDocument.createDocumentFragment()
  for (const line of lines) {
    const span = ghost.ownerDocument.createElement('span')
    span.className = 'reader-ghost-line'
    span.textContent = line.text
    span.style.left = `${line.left + offsetX}px`
    span.style.top = `${line.top + offsetY}px`
    span.style.fontFamily = line.fontFamily
    span.style.fontSize = line.fontSize
    span.style.fontWeight = line.fontWeight
    span.style.fontStyle = line.fontStyle
    span.style.letterSpacing = line.letterSpacing
    span.style.lineHeight = line.lineHeight
    if (line.writingMode.startsWith('vertical')) span.style.writingMode = line.writingMode
    out.appendChild(span)
  }
  ghost.replaceChildren(out)
}
