/**
 * 标注（高亮 / 笔记）的状态、绘制与选区交互
 *
 * 三层职责：
 *   1. 持有本书的标注列表（IndexedDB 按内容 hash 读写，打开书时读一次）
 *   2. 接管 foliate 的注解事件，把列表画到书页上
 *   3. 识别选区 → 弹取色胶囊；点中已有高亮 → 弹编辑面板
 *
 * foliate 侧的时序（见 view.js / paginator.js）：
 *   章节文档加载 → `create-overlayer` → view 建 Overlayer → 发 `create-overlay`
 *   → 我方逐条 addAnnotation → foliate 解析 CFI 拿回 Range → 发 `draw-annotation`
 *   → 我方决定画法 → 用户点中高亮 → 发 `show-annotation` → 我方开编辑面板
 *
 * 关键点：addAnnotation 内部会先查「这一章的 overlayer 在不在」，
 * 不在就什么都不做。所以「补画」这件事两种触发都调它即可 ——
 * 章节刚建好（create-overlay）和标注列表刚读出来（attach）走的是同一套，
 * 不需要知道某条标注属于哪一章。
 *
 * 内存优先：这里不持有任何 Range / DOM 引用（选区一确定就只留 CFI 字符串），
 * 绘制结果由 foliate 的 Overlayer 承载，随章节卸载一起销毁。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Annotation, HighlightColorId } from '../../core/annotations'
import {
  createAnnotation,
  getHighlightColor,
  sortAnnotations,
  withColor,
  withNote,
} from '../../core/annotations'
import { deleteAnnotationRecord, listAnnotations, putAnnotation } from '../../core/Storage'
// @ts-expect-error —— foliate-js 为无类型纯 JS 库
import { Overlayer } from '../../vendor/foliate-js/overlayer.js'

/** 选区 / 高亮在**屏幕**上的包围盒（fixed 定位用） */
export interface ScreenRect {
  left: number
  top: number
  bottom: number
  width: number
}

/**
 * 浮层的锚点：指向选区的那个三角尖要指到哪、朝哪开。
 * 语义与 Readest 的 `Position` 同构 —— `dir: 'up'` 表示弹层落在锚点**上方**
 * （三角 ▼ 挂在弹层底边、尖朝下指向选区），`'down'` 则反之。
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
 * 可能落在某一行的空白处，三角会指偏。首行上方 12px、末行下方 6px 的
 * 偏移量与 Readest 的 `getPosition` 一致。
 */
export interface SelectionGeometry {
  /** 包围盒（判断是否滚出视口、去重比较用） */
  box: ScreenRect
  /** 首行中点上方 12px —— 弹层放上方时的锚点 */
  start: { x: number; y: number }
  /** 末行中点下方 6px —— 弹层放下方时的锚点 */
  end: { x: number; y: number }
}

/** 刚选中、还没落成高亮的一段原文 */
export interface PendingSelection {
  /** foliate CFI —— 落成高亮只认它，不保留 Range */
  cfi: string
  /** 截下的原文（列表里当摘要显示） */
  excerpt: string
  geometry: SelectionGeometry
}

/** 正在编辑的高亮 */
export interface EditingTarget {
  annotation: Annotation
  geometry: SelectionGeometry
  /** 从取色胶囊的「笔记」进来：面板打开时直接把焦点放进输入框 */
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
}

/** show-annotation 事件详情（用户点中了已画好的高亮） */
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

  // 首行 / 末行的中点：多行选区用包围盒中心会指到行间空白上
  const rects = Array.from(range.getClientRects())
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
  const boundDocsRef = useRef<Array<{ doc: Document; handler: () => void; onKey: (e: KeyboardEvent) => void }>>([])
  const windowHandlerRef = useRef<{ type: string; fn: EventListener; capture: boolean } | null>(null)
  const detachRef = useRef<(() => void) | null>(null)
  /** 取色胶囊的 DOM：键盘选区时把焦点送进去用（见 onLoad 的 Tab 分支） */
  const capsuleRef = useRef<HTMLDivElement | null>(null)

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

  /** 关掉取色胶囊与编辑面板（点外面 / Esc / 跳走都走这里） */
  const dismiss = useCallback(() => {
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

  /** 把焦点还给选区所在的书页（键盘用户刚操作完胶囊） */
  const focusOrigin = useCallback(() => {
    activeDocRef.current?.defaultView?.focus()
  }, [])

  // -------------------------------------------------------------------------
  // 写操作
  // -------------------------------------------------------------------------

  /** 把当前选区落成一条高亮 */
  const addHighlight = useCallback(
    async (color: HighlightColorId, openNote = false): Promise<void> => {
      const pending = selectionRef.current
      const view = getView()
      if (!pending || !view) return
      let annotation: Annotation
      try {
        annotation = createAnnotation({
          hash: hashRef.current,
          kind: 'highlight',
          value: pending.cfi,
          color,
          excerpt: pending.excerpt,
          label: getCurrentLabel(),
        })
      } catch (err) {
        // crypto.randomUUID 在极少数环境下不可用：别让一次点选变成未捕获异常
        console.warn('高亮创建失败：', err)
        return
      }
      // 先落库再画：画失败最多是这一条暂时看不见，存失败才是真的丢了用户数据
      await persist(annotation)
      setList([...annotationsRef.current, annotation])
      setSelection(null)
      // 「笔记」入口：胶囊收掉，直接把编辑面板顶上来并聚焦输入框
      if (openNote) setEditing({ annotation, geometry: pending.geometry, focusNote: true })
      try {
        await view.addAnnotation(annotation)
      } catch (err) {
        console.warn('高亮绘制失败：', err)
      }
    },
    [getView, getCurrentLabel, persist, setList, setSelection, setEditing],
  )

  /** 改颜色：颜色没变就既不重存也不重画 */
  const setColor = useCallback(
    async (id: string, color: HighlightColorId) => {
      const current = annotationsRef.current.find(a => a.id === id)
      if (!current) return
      const next = withColor(current, color)
      if (next === current) return
      setList(annotationsRef.current.map(a => (a.id === id ? next : a)))
      await persist(next)
      const target = editingRef.current
      if (target?.annotation.id === id) setEditing({ ...target, annotation: next })
      try {
        await getView()?.addAnnotation(next)
      } catch (err) {
        console.warn('高亮重画失败：', err)
      }
    },
    [getView, persist, setList, setEditing],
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
        console.warn('高亮清除失败：', err)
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
        setSelection(null)
        return
      }
      const range = sel.getRangeAt(0)
      const text = range.toString().replace(/\s+/g, ' ').trim()
      if (!text) {
        setSelection(null)
        return
      }
      const entry = view.renderer?.getContents().find(x => x.doc === doc)
      if (!entry) {
        setSelection(null)
        return
      }
      let cfi: string
      try {
        cfi = view.getCFI(entry.index, range)
      } catch {
        return
      }
      const geometry = selectionGeometry(view, range)
      if (!geometry) return
      // 选区整个滚出视口：胶囊没有可依附的位置，收掉
      if (geometry.box.bottom < 0 || geometry.box.top > window.innerHeight) {
        setSelection(null)
        return
      }
      activeDocRef.current = doc
      // 同一段选区、同一位置重复上报（pointerup 之后又 keyup）不重复渲染；
      // 位置变了（滚动）要更新，否则胶囊会留在原地错位
      const prev = selectionRef.current
      if (
        prev &&
        prev.cfi === cfi &&
        Math.abs(prev.geometry.box.top - geometry.box.top) < 1 &&
        Math.abs(prev.geometry.box.left - geometry.box.left) < 1
      ) {
        return
      }
      setSelection({ cfi, excerpt: text.slice(0, 160), geometry })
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
        const { draw, annotation } = e.detail
        if (!annotation) return
        const swatch = getHighlightColor(annotation.color)
        draw(Overlayer.highlight, { color: prefersDark() ? swatch.dark : swatch.light })
      }

      const onShow = (e: CustomEvent<ShowDetail>) => {
        if (!aliveRef.current) return
        const { value, range } = e.detail
        const found = annotationsRef.current.find(a => a.value === value)
        if (!found) return
        // 点高亮 = 明确要编辑，先把取色胶囊收掉
        setSelection(null)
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
        // 换章了：旧选区的坐标与编辑面板的锚点都已作废
        dismiss()
        const handler = () => readSelection(view, doc)
        // 有选区时按 Tab 直接跳进取色胶囊。
        // 书页在 iframe 里，焦点不主动挪走的话，键盘用户得连按好几次 Tab
        // 才能穿出 iframe；选区期间抢一次 Tab 是最短路径（不拦 Esc、不拦方向键）。
        const onKey = (ev: KeyboardEvent) => {
          if (ev.key !== 'Tab' || ev.metaKey || ev.ctrlKey || ev.altKey) return
          const el = capsuleRef.current
          if (!el || !selectionRef.current) return
          ev.preventDefault()
          el.focus()
        }
        doc.addEventListener('pointerup', handler)
        doc.addEventListener('keyup', handler)
        doc.addEventListener('keydown', onKey)
        // 滚动会挪动选区：重新取一次，滚出视口就由 readSelection 收掉
        doc.addEventListener('wheel', handler, { passive: true })
        boundDocsRef.current.push({ doc, handler, onKey })
      }

      view.addEventListener('load', onLoad)
      view.addEventListener('create-overlay', onCreateOverlay)
      view.addEventListener('draw-annotation', onDraw)
      view.addEventListener('show-annotation', onShow)

      // 点在胶囊/面板之外 → 收起（章节 iframe 里的点击不经过 window，由上面的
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
        for (const { doc, handler, onKey } of boundDocsRef.current) {
          doc.removeEventListener('pointerup', handler)
          doc.removeEventListener('keyup', handler)
          doc.removeEventListener('keydown', onKey)
          doc.removeEventListener('wheel', handler)
        }
        boundDocsRef.current = []
        const w = windowHandlerRef.current
        if (w) window.removeEventListener(w.type, w.fn, w.capture)
        windowHandlerRef.current = null
        media?.removeEventListener('change', onSchemeChange)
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
    capsuleRef,
    attach,
    detach,
    addHighlight,
    setColor,
    setNote,
    remove,
    dismiss,
    focusOrigin,
  }
}
