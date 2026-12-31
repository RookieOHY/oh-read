/**
 * 标注（马克笔 / 荧光笔 / 波浪线 / 直线 / 虚线 / 笔记）的状态、绘制与选区交互
 *
 * 交互参照微信读书的选中工具栏：
 *   选中文字 → 弹出「复制 / 高亮 / 波浪线 / 下划线 / 写想法 / AI问书」
 *   高亮展开马克笔 / 荧光笔，下划线展开直线 / 虚线
 *   点画笔 → 把选区落成一条标注并立刻画到书页上
 *   点「写想法」→ 落一条 note 标注（虚线 + 「注」字标记），再打开笔记面板
 *   点已有标注（含「注」字标记）→ 打开笔记面板（可写笔记 / 删除）
 *
 * foliate 侧的时序（见 view.js / paginator.js）：
 *   章节文档加载 → `create-overlayer` → view 建 Overlayer → 发 `create-overlay`
 *   → 我方逐条 addAnnotation → foliate 解析 CFI 拿回 Range → 发 `draw-annotation`
 *   → 我方按 style 选画法 → 用户点中标注 → 发 `show-annotation` → 打开笔记面板
 *
 * 内存优先：这里不持有任何 Range / DOM 引用（选区一确定就只留 CFI 字符串），
 * 绘制结果由 foliate 的 Overlayer 承载，随章节卸载一起销毁。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Annotation, AnnotationStyle } from '../../core/annotations'
import {
  createAnnotation,
  defaultColorForStyle,
  getHighlightColor,
  sortAnnotations,
  withNote,
} from '../../core/annotations'
import { deleteAnnotationRecord, listAnnotations, putAnnotation } from '../../core/Storage'
import {
  DEFAULT_NOTE_MARKER_STYLE,
  loadNoteMarkerStyle,
  type NoteMarkerStyle,
} from '../../core/noteMarkerStyle'
// @ts-expect-error —— foliate-js 为无类型纯 JS 库
import { Overlayer } from '../../vendor/foliate-js/overlayer.js'
import { drawNoteMarker } from './noteMarker'
import { clearSelectionOverlay, paintSelectionOverlay } from './selectionOverlay'

/** 选区 / 标注在**屏幕**上的包围盒（fixed 定位用） */
export interface ScreenRect {
  left: number
  top: number
  bottom: number
  width: number
}

/**
 * 浮层的锚点：指向选区的三角尖要指到哪、朝哪开。
 * `dir: 'up'` 表示弹层落在锚点**上方**（三角挂在弹层底边、尖朝下），`'down'` 反之。
 */
export interface Anchor {
  /** 屏幕坐标 x */
  x: number
  /** 屏幕坐标 y */
  y: number
  dir: 'up' | 'down'
}

/**
 * 选区的屏幕几何。
 *
 * 锚点取**首行 / 末行的中点**而不是包围盒中心：多行选区的包围盒中心
 * 可能落在某一行的空白处，三角会指偏。
 */
export interface SelectionGeometry {
  /** 包围盒（判断是否滚出视口、去重比较用） */
  box: ScreenRect
  /** 首行中点上方 12px —— 弹层放上方时的锚点 */
  start: { x: number; y: number }
  /** 末行中点下方 6px —— 弹层放下方时的锚点 */
  end: { x: number; y: number }
}

/** 刚选中、还没落成标注的一段原文 */
export interface PendingSelection {
  /** foliate CFI —— 落成标注只认它，不保留 Range */
  cfi: string
  /** 截下的原文（面板里当摘要 / 复制用） */
  text: string
  geometry: SelectionGeometry
}

/** 正在编辑笔记的标注 */
export interface EditingTarget {
  annotation: Annotation
  geometry: SelectionGeometry
  /** 从「写想法」进来：面板打开时直接把焦点放进输入框 */
  focusNote: boolean
}

/** foliate 章节文档 + 它的 overlayer（renderer.getContents() 的元素） */
interface ContentEntry {
  index: number
  doc: Document | null
  overlayer: { element: Element } | null
}

/** draw-annotation 事件详情 */
interface DrawDetail {
  draw: (func: unknown, options: Record<string, unknown>) => void
  annotation: Annotation
  doc?: Document
}

/** show-annotation 事件详情（用户点中了已画好的标注） */
interface ShowDetail {
  value: string
  range: Range
}

/** 只声明我们真正会用到的那部分 foliate API，其余一概不碰 */
interface FoliateViewLike {
  /** open() 之后才有值；redraw 用它判断 foliate 是否已就绪 */
  book?: unknown
  renderer: { getContents(): ContentEntry[] } | null
  getCFI(index: number, range: Range): string
  addAnnotation(annotation: Annotation): Promise<unknown>
  deleteAnnotation(annotation: { value: string }): unknown
  addEventListener(type: 'load', listener: (e: CustomEvent<{ doc: Document }>) => void): void
  addEventListener(type: 'create-overlay', listener: (e: CustomEvent<{ index: number }>) => void): void
  addEventListener(type: 'draw-annotation', listener: (e: CustomEvent<DrawDetail>) => void): void
  addEventListener(type: 'show-annotation', listener: (e: CustomEvent<ShowDetail>) => void): void
}

/** 系统是否深色（色板明暗两套，画之前按当前外观选） */
function prefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * 取 iframe 的 CSS transform 缩放系数。
 *
 * foliate 的分页用 transform 平移/缩放章节 iframe（Readest 在
 * `getRangeRectInWebview` 里也专门处理了这一点）：iframe 内的
 * `getBoundingClientRect()` 是**未缩放**的局部坐标，直接加 iframe 的
 * 屏幕位置会偏。拿不到 matrix（`none` / 无 transform）就按 1 算。
 */
function frameScale(frame: HTMLElement | null): { sx: number; sy: number } {
  if (!frame) return { sx: 1, sy: 1 }
  const matrix = getComputedStyle(frame).transform
  const match = matrix.match(/matrix\((.+)\)/)
  const parts = match?.[1].split(/\s*,\s*/).map(parseFloat) ?? []
  const [sx, , , sy] = parts
  return { sx: Number.isFinite(sx) ? sx : 1, sy: Number.isFinite(sy) ? sy : 1 }
}

/**
 * 把 iframe 内的 Range 换算成屏幕坐标，并给出首行 / 末行锚点。
 * 章节是 sandbox iframe（allow-same-origin），frameElement 能直接拿到；
 * 拿不到时退化到 overlayer 元素（它和 iframe 同属一个容器，矩形一致）。
 */
function selectionGeometry(view: FoliateViewLike, range: Range): SelectionGeometry | null {
  const box = range.getBoundingClientRect()
  if (!box.width && !box.height) return null
  const doc = range.startContainer.ownerDocument
  const frame = doc?.defaultView?.frameElement as HTMLElement | null
  const base =
    frame?.getBoundingClientRect() ??
    view.renderer
      ?.getContents()
      .find(entry => entry.doc === doc)
      ?.overlayer?.element?.getBoundingClientRect() ??
    null
  const originTop = base?.top ?? 0
  const originLeft = base?.left ?? 0
  const { sx, sy } = frameScale(frame)

  // 首行 / 末行的中点：多行选区用包围盒中心会指到行间空白上。
  // 要去掉零宽矩形：分页在列边界常塞一个 width=0 的 rect，
  // 拿它当首行会把三角尖算到窗口最左边（面板也会被夹到左边缘）。
  const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0)
  const first = rects[0]
  const last = rects[rects.length - 1]
  if (!first || !last) return null
  const toScreen = (r: DOMRect) => ({
    left: originLeft + sx * r.left,
    top: originTop + sy * r.top,
    bottom: originTop + sy * r.bottom,
    width: sx * r.width,
  })
  const firstScreen = toScreen(first)
  const lastScreen = toScreen(last)

  return {
    box: {
      left: originLeft + sx * box.left,
      top: originTop + sy * box.top,
      bottom: originTop + sy * box.bottom,
      width: sx * box.width,
    },
    start: { x: firstScreen.left + firstScreen.width / 2, y: firstScreen.top - 12 },
    end: { x: lastScreen.left + lastScreen.width / 2, y: lastScreen.bottom + 6 },
  }
}

/**
 * note 样式 = 原虚线下划线 + 「注」字标记。
 * 虚线保留标注范围，让读者知道这段话被标记过；标记只负责提示这里有一条想法。
 */
export function drawNoteAnnotation(
  rects: ArrayLike<DOMRect>,
  options: Record<string, unknown> = {},
): SVGGElement {
  const color = typeof options.color === 'string' ? options.color : '#7a2fa8'
  const writingMode =
    typeof options.writingMode === 'string' ? options.writingMode : undefined
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g') as SVGGElement
  g.append(
    Overlayer.dashed(rects, { color, width: 2, writingMode }),
    drawNoteMarker(rects, {
      color,
      writingMode,
      noteStyle: options.noteStyle as NoteMarkerStyle | undefined,
    }),
  )
  return g
}

/** 按标注样式选 foliate 的画法 */
function drawFuncFor(style: AnnotationStyle | undefined) {
  if (style === 'note') return drawNoteAnnotation
  if (style === 'squiggly') return Overlayer.squiggly
  if (style === 'underline') return Overlayer.underline
  if (style === 'dashed') return Overlayer.dashed
  if (style === 'highlighter') return Overlayer.highlighter
  return Overlayer.highlight
}

/**
 * 各画笔的绘制参数。
 * 荧光笔、线条类与「注」字标记都要把章节当前 writing-mode 交给画法决定方向；
 * 马克笔铺整条行盒，不需要方向。
 */
export function annotationDrawOptions(
  style: AnnotationStyle | undefined,
  color: string,
  writingMode?: string,
  noteStyle: NoteMarkerStyle = DEFAULT_NOTE_MARKER_STYLE,
): Record<string, unknown> {
  if (style === 'note') return { color, writingMode, noteStyle }
  if (style === 'marker' || style == null) return { color }
  if (style === 'highlighter') return { color, writingMode }
  return { color, width: 2, writingMode }
}

export interface UseAnnotationsOptions {
  getView: () => FoliateViewLike | null
  /** 当前章节名（建标注时记下来，列表里分组显示） */
  getCurrentLabel: () => string
}

export function useAnnotations({ getView, getCurrentLabel }: UseAnnotationsOptions) {
  const [annotations, setAnnotationsState] = useState<Annotation[]>([])
  const [selection, setSelectionState] = useState<PendingSelection | null>(null)
  const [editing, setEditingState] = useState<EditingTarget | null>(null)

  /** 与 state 同步的镜像：事件回调与异步动作里读它，避免闭包拿到旧值 */
  const annotationsRef = useRef<Annotation[]>([])
  const selectionRef = useRef<PendingSelection | null>(null)
  const editingRef = useRef<EditingTarget | null>(null)
  const hashRef = useRef('')
  /** 还活着吗：detach 之后所有回调就地退出，不再 setState */
  const aliveRef = useRef(false)
  /** 选区来自哪一章的文档（结束编辑后把焦点还回去用） */
  const activeDocRef = useRef<Document | null>(null)
  /**
   * 当前章节文档上的选区监听。
   *
   * 只保留「当前这一章」：如果每换一章都往数组里 push，被翻过去的整章
   * Document（连同解码好的图片、样式）会因为这里的强引用一直留在内存里，
   * 翻几十章就攒下几十份死文档 —— 直接违背内存优先约束。
   */
  const boundDocRef = useRef<{ doc: Document; handler: () => void } | null>(null)
  const windowHandlerRef = useRef<{ type: string; fn: EventListener; capture: boolean } | null>(null)
  const detachRef = useRef<(() => void) | null>(null)

  const setSelection = useCallback((next: PendingSelection | null) => {
    if (selectionRef.current === next) return
    selectionRef.current = next
    setSelectionState(next)
  }, [])

  const setEditing = useCallback((next: EditingTarget | null) => {
    if (editingRef.current === next) return
    editingRef.current = next
    setEditingState(next)
  }, [])

  const setList = useCallback((list: Annotation[]) => {
    const sorted = sortAnnotations(list)
    annotationsRef.current = sorted
    setAnnotationsState(sorted)
  }, [])

  /** 关掉选区工具栏与笔记面板（点外面 / Esc / 跳走都走这里） */
  const dismiss = useCallback(() => {
    // 同时清掉书页里的原生选区：操作完（复制/落笔/关面板）不该还留着一块灰底
    const doc = activeDocRef.current
    clearSelectionOverlay(doc)
    doc?.getSelection()?.removeAllRanges()
    setSelection(null)
    setEditing(null)
  }, [setSelection, setEditing])

  /**
   * 把标注画到书页上。
   * 不传 list 就画当前全部 —— foliate 会先查 overlayer 在不在，
   * 不在的章节直接跳过，所以「全量重画」既安全又不需要按章分组。
   */
  const redraw = useCallback(
    async (list?: Annotation[]) => {
      const view = getView()
      if (!view) return
      /*
       * attach 早于 view.open()（必须如此，否则漏掉第一屏的 create-overlay），
       * 而标注列表从 IndexedDB 读得比 open() 快 —— 这时 foliate 的 book 还没挂上，
       * addAnnotation 会在 resolveCFI 处抛错。第一屏的补画由随后的 create-overlay
       * 兜底（它必然在 open 之后），所以这里直接跳过不丢东西。
       */
      if (!view.book) return
      const targets = list ?? annotationsRef.current
      if (!targets.length) return
      await Promise.allSettled(targets.map(annotation => view.addAnnotation(annotation)))
    },
    [getView],
  )

  const persist = useCallback(async (annotation: Annotation) => {
    try {
      await putAnnotation(annotation)
    } catch (err) {
      // 存储满等异常不该打断阅读（与进度/置顶同一策略）
      console.warn('标注保存失败：', err)
    }
  }, [])

  /** 把焦点还给选区所在的书页（键盘用户刚操作完工具栏） */
  const focusOrigin = useCallback(() => {
    activeDocRef.current?.defaultView?.focus()
  }, [])

  // -------------------------------------------------------------------------
  // 写操作
  // -------------------------------------------------------------------------

  /** 把当前选区落成一条标注 */
  const addMark = useCallback(
    async (style: AnnotationStyle, openNote = false): Promise<void> => {
      const pending = selectionRef.current
      const view = getView()
      if (!pending || !view) return
      let annotation: Annotation
      try {
        annotation = createAnnotation({
          hash: hashRef.current,
          kind: 'highlight',
          value: pending.cfi,
          style,
          color: defaultColorForStyle(style),
          excerpt: pending.text.slice(0, 160),
          label: getCurrentLabel(),
        })
      } catch (err) {
        // crypto.randomUUID 在极少数环境下不可用：别让一次点选变成未捕获异常
        console.warn('标注创建失败：', err)
        return
      }
      // 先落库再画：画失败最多是这一条暂时看不见，存失败才是真的丢了用户数据
      await persist(annotation)
      setList([...annotationsRef.current, annotation])
      // 收掉工具栏并清掉原生选区（否则会留一块灰底盖在刚画好的笔迹上）
      dismiss()
      // 「写想法」入口：落一条 note 标注，再把笔记面板顶上来并聚焦输入框
      if (openNote) setEditing({ annotation, geometry: pending.geometry, focusNote: true })
      try {
        await view.addAnnotation(annotation)
      } catch (err) {
        console.warn('标注绘制失败：', err)
      }
    },
    [getView, getCurrentLabel, persist, setList, dismiss, setEditing],
  )

  /** 写笔记：画面不变，只存数据与列表 */
  const setNote = useCallback(
    async (id: string, note: string) => {
      const current = annotationsRef.current.find(a => a.id === id)
      if (!current) return
      const next = withNote(current, note)
      if (next === current) return
      setList(annotationsRef.current.map(a => (a.id === id ? next : a)))
      await persist(next)
      const target = editingRef.current
      if (target?.annotation.id === id) setEditing({ ...target, annotation: next })
    },
    [persist, setList, setEditing],
  )

  /** 删除：列表、画面、存储三处一起清 */
  const remove = useCallback(
    async (id: string) => {
      const current = annotationsRef.current.find(a => a.id === id)
      if (!current) return
      setList(annotationsRef.current.filter(a => a.id !== id))
      const target = editingRef.current
      if (target?.annotation.id === id) setEditing(null)
      try {
        await getView()?.deleteAnnotation({ value: current.value })
      } catch (err) {
        console.warn('标注清除失败：', err)
      }
      try {
        await deleteAnnotationRecord(current.id)
      } catch (err) {
        console.warn('标注删除失败：', err)
      }
    },
    [getView, setList, setEditing],
  )

  // -------------------------------------------------------------------------
  // 选区识别
  // -------------------------------------------------------------------------

  const readSelection = useCallback(
    (view: FoliateViewLike, doc: Document) => {
      if (!aliveRef.current) return
      const sel = doc.getSelection()
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        clearSelectionOverlay(doc)
        setSelection(null)
        return
      }
      const range = sel.getRangeAt(0)
      const text = range.toString().replace(/\s+/g, ' ').trim()
      if (!text) {
        clearSelectionOverlay(doc)
        setSelection(null)
        return
      }
      const entry = view.renderer?.getContents().find(x => x.doc === doc)
      if (!entry) {
        clearSelectionOverlay(doc)
        setSelection(null)
        return
      }
      let cfi: string
      try {
        cfi = view.getCFI(entry.index, range)
      } catch {
        clearSelectionOverlay(doc)
        return
      }
      const geometry = selectionGeometry(view, range)
      if (!geometry) {
        clearSelectionOverlay(doc)
        return
      }
      /*
       * 选区不在当前可见页就收掉：
       * 分页后所有页并排放在同一个宽 iframe 里，其它页的 Range 依然有矩形
       * （只是 x 在视口外）。只查纵向会漏掉「左右翻页时残留的旧选区」，
       * 工具栏会贴着窗口左边缘出现，三角还指不到任何东西。
       */
      if (
        geometry.box.bottom < 0 ||
        geometry.box.top > window.innerHeight ||
        geometry.box.left + geometry.box.width < 0 ||
        geometry.box.left > window.innerWidth
      ) {
        clearSelectionOverlay(doc)
        setSelection(null)
        return
      }
      // 同一段选区、同一位置重复上报（pointerup 之后又 keyup）不重复渲染；
      // 位置变了（滚动）要更新，否则工具栏会留在原地错位
      const prev = selectionRef.current
      if (
        prev &&
        prev.cfi === cfi &&
        Math.abs(prev.geometry.box.top - geometry.box.top) < 1 &&
        Math.abs(prev.geometry.box.left - geometry.box.left) < 1
      ) {
        return
      }
      // 换到另一个章节的文档：把旧文档里的自绘高亮收掉，别留在上一屏
      if (activeDocRef.current && activeDocRef.current !== doc) {
        clearSelectionOverlay(activeDocRef.current)
      }
      activeDocRef.current = doc
      // 原生 ::selection 会铺满整条行盒，行距大时浮成一块大色块；
      // 这里换成按字高收窄的自绘高亮（见 selectionOverlay.ts）
      paintSelectionOverlay(doc, range)
      setSelection({ cfi, text, geometry })
    },
    [setSelection],
  )

  // -------------------------------------------------------------------------
  // 挂载 / 卸载
  // -------------------------------------------------------------------------

  const attach = useCallback(
    (view: FoliateViewLike, hash: string) => {
      detachRef.current?.()
      aliveRef.current = true
      hashRef.current = hash

      const onDraw = (e: CustomEvent<DrawDetail>) => {
        const { draw, annotation, doc: detailDoc } = e.detail
        if (!annotation) return
        const swatch = getHighlightColor(annotation.color)
        const color = prefersDark() ? swatch.dark : swatch.light
        const doc = detailDoc ?? view.renderer?.getContents()[0]?.doc
        const writingMode =
          doc?.body && doc.defaultView
            ? doc.defaultView.getComputedStyle(doc.body).writingMode
            : undefined
        const options = annotationDrawOptions(
          annotation.style,
          color,
          writingMode,
          loadNoteMarkerStyle(),
        )
        draw(drawFuncFor(annotation.style), options)
      }

      const onShow = (e: CustomEvent<ShowDetail>) => {
        if (!aliveRef.current) return
        const { value, range } = e.detail
        const found = annotationsRef.current.find(a => a.value === value)
        if (!found) return
        // 点标注 = 明确要编辑，先把选区工具栏收掉
        setSelection(null)
        const doc = range.startContainer.ownerDocument
        if (doc) activeDocRef.current = doc
        const geometry = selectionGeometry(view, range)
        if (geometry) setEditing({ annotation: found, geometry, focusNote: false })
      }

      // 每章的 overlayer 都是新建的空画布，已画好的标注要重来一遍
      const onCreateOverlay = () => {
        if (!aliveRef.current) return
        void redraw()
      }

      const onLoad = (e: CustomEvent<{ doc: Document }>) => {
        const doc = e.detail?.doc
        if (!doc || !aliveRef.current) return
        // 换章了：旧选区的坐标与笔记面板的锚点都已作废
        dismiss()
        // 摘掉上一章：监听 + 自绘覆盖层都清，别让强引用拖住已销毁的章节文档
        const prev = boundDocRef.current
        if (prev) {
          prev.doc.removeEventListener('pointerup', prev.handler)
          prev.doc.removeEventListener('keyup', prev.handler)
          prev.doc.removeEventListener('wheel', prev.handler)
          clearSelectionOverlay(prev.doc)
          if (activeDocRef.current === prev.doc) activeDocRef.current = null
          boundDocRef.current = null
        }
        const handler = () => readSelection(view, doc)
        doc.addEventListener('pointerup', handler)
        doc.addEventListener('keyup', handler)
        // 滚动会挪动选区：重新取一次，滚出视口就由 readSelection 收掉
        doc.addEventListener('wheel', handler, { passive: true })
        boundDocRef.current = { doc, handler }
      }

      view.addEventListener('load', onLoad)
      view.addEventListener('create-overlay', onCreateOverlay)
      view.addEventListener('draw-annotation', onDraw)
      view.addEventListener('show-annotation', onShow)

      // 点在工具栏/面板之外 → 收起（章节 iframe 里的点击不经过 window，由上面的
      // pointerup / wheel 各自处理；这里只管书页之外的区域）
      const onPointerDown = (event: Event) => {
        const target = event.target
        if (target instanceof Element && target.closest('[data-annot-ui]')) return
        dismiss()
      }
      window.addEventListener('pointerdown', onPointerDown, true)
      windowHandlerRef.current = { type: 'pointerdown', fn: onPointerDown, capture: true }

      // 系统切外观：明暗色板要跟着换，全量重画一次
      const media = window.matchMedia?.('(prefers-color-scheme: dark)')
      const onSchemeChange = () => void redraw()
      media?.addEventListener('change', onSchemeChange)

      detachRef.current = () => {
        aliveRef.current = false
        const bound = boundDocRef.current
        if (bound) {
          bound.doc.removeEventListener('pointerup', bound.handler)
          bound.doc.removeEventListener('keyup', bound.handler)
          bound.doc.removeEventListener('wheel', bound.handler)
          clearSelectionOverlay(bound.doc)
        }
        boundDocRef.current = null
        const w = windowHandlerRef.current
        if (w) window.removeEventListener(w.type, w.fn, w.capture)
        windowHandlerRef.current = null
        media?.removeEventListener('change', onSchemeChange)
        clearSelectionOverlay(activeDocRef.current)
        activeDocRef.current = null
      }

      // 本书的标注读出来后立刻补画（attach 时章节可能已经画过一遍空画布）
      void listAnnotations(hash)
        .then(list => {
          if (!aliveRef.current || hashRef.current !== hash) return
          setList(list)
          void redraw(list)
        })
        .catch(err => console.warn('标注读取失败：', err))
    },
    [dismiss, readSelection, redraw, setEditing, setList, setSelection],
  )

  const detach = useCallback(() => {
    detachRef.current?.()
    detachRef.current = null
    aliveRef.current = false
    setSelection(null)
    setEditing(null)
  }, [setSelection, setEditing])

  // 组件整体卸载时兜底（正常路径是 ReaderView 的打开 effect 先 detach）
  useEffect(() => () => detachRef.current?.(), [])

  return {
    annotations,
    selection,
    editing,
    attach,
    detach,
    addMark,
    setNote,
    remove,
    dismiss,
    focusOrigin,
  }
}
