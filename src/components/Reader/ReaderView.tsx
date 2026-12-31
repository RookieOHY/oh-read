/**
 * 阅读视图（方案 A：当前窗口内的全屏阅读页）
 *
 * 组成：
 *   - foliate-js 的 <foliate-view> 自定义元素负责解析与渲染书籍（EPUB/CBZ 等）
 *   - 顶部细条工具栏：返回书架 + 书名 + 进度百分比
 *   - relocate 事件 → 节流保存阅读进度；打开时按进度恢复定位
 *
 * foliate-js 是无类型的纯 JS 库（MIT），以源码 vendor 引入，
 * 关键 API：open(file) / close() / goToFraction(全书比例) / getSectionFractions()
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BookRecord } from '../../core/Book'
import type { FoliateTocItem } from '../../types/foliate'
import { detectFormat } from '../../providers/epubMeta'
import { loadProgress, saveProgress, type ReadingProgress } from '../../core/progress'
import { recordPageTurn } from '../../core/readingStats'
import { applyReaderTheme } from '../../core/readerTheme'
import { loadPageTheme, savePageTheme, type PageTheme } from '../../core/pageTheme'
import { updateShowthrough } from '../../core/pageShowthrough'
import {
  detectTypographyLanguage,
  gapPercent,
  loadTypography,
  maxInlineSize,
  normalizeTypography,
  saveTypography,
  type ReaderTypography,
  type WritingMode,
} from '../../core/typography'
import {
  loadPageLayout,
  maxInlineForLayout,
  savePageLayout,
  type PageLayout,
} from '../../core/pageLayout'
import { releaseReader } from '../../core/readerRelease'
import ReaderDrawer from './ReaderDrawer'
import SearchNav from './SearchNav'
import { useBookSearch } from './useBookSearch'
import { useAnnotations } from './useAnnotations'
import { NoteEditor, SelectionToolbar } from './SelectionToolbar'
import TypographyDock, { type TypeSection } from './TypographyDock'
import { useReadingClock } from './useReadingClock'
import { Icon } from '../Icons'
import Resident from '../Resident'

/**
 * 当前排版参数的签名：用来避免「打开书时同步应用一次、state 更新后又应用一次」
 * 造成的重复重新分页。分页版式也算签名的一部分。
 */
function typographyKey(
  typography: ReaderTypography,
  scrolled: boolean,
  pageLayout: PageLayout,
): string {
  return JSON.stringify({ ...typography, scrolled, pageLayout })
}

/**
 * foliate renderer 的最小接口（只用到排版相关的少量成员）。
 * 用结构化类型而不是 any，既避免把 vendor 的完整类型拉进来，也保留拼写检查。
 */
interface TypographyRenderer {
  getAttribute?: (name: string) => string | null
  setAttribute?: (name: string, value: string) => void
  getBoundingClientRect?: () => DOMRect
  getContents?: () => Array<{ doc?: Document }>
  render?: () => void
  reload?: (target: unknown) => Promise<void>
  setStyles?: (styles: string) => void
}

interface TypographyView {
  renderer?: TypographyRenderer
  book?: { resolveCFI?: unknown }
  lastLocation?: {
    cfi?: string
    sectionFraction?: number
    section?: { current?: number }
  }
  resolveNavigation?: (target: string) => unknown
  goTo?: (target: string) => Promise<unknown> | void
}

interface ReloadLocation {
  cfi?: string
  index?: number
  sectionFraction?: number
}

/** 当前排版是否应走竖排主轴。显式选择直接给出答案；自动档读取书籍当前计算样式 */
function isVerticalFlow(renderer: TypographyRenderer, typography: ReaderTypography): boolean {
  if (typography.writingMode === 'vertical') return true
  if (typography.writingMode === 'horizontal') return false
  const doc = renderer.getContents?.()[0]?.doc
  if (!doc?.body || !doc.defaultView) return false
  const writingMode = doc.defaultView.getComputedStyle(doc.body).writingMode
  return writingMode === 'vertical-rl' || writingMode === 'vertical-lr'
}

/** 重新加载当前章节，让 foliate 重新判断 writing-mode；加载前已经更新过排版样式 */
function reloadAtLocation(view: TypographyView, location: ReloadLocation): void {
  // EPUB 优先用 CFI 精确定位；TXT 没有 CFI，用章内比例避免退回全书比例。
  const resolvedByCfi =
    location.cfi && view.book?.resolveCFI ? view.resolveNavigation?.(location.cfi) : undefined
  const resolved =
    resolvedByCfi ??
    (typeof location.index === 'number' && typeof location.sectionFraction === 'number'
      ? { index: location.index, anchor: location.sectionFraction }
      : undefined)
  if (resolved && view.renderer?.reload) void view.renderer.reload(resolved)
  else if (location.cfi) void view.goTo?.(location.cfi)
}

/**
 * 把排版偏好落到 foliate renderer 上。
 *
 * - 字号/行距/缩进/对齐 → 经 setStyles 注入章节文档（见 core/readerTheme）
 * - 页边距/版心宽度 → renderer 的 margin / gap / max-inline-size 属性
 * - 单/双页 → renderer 的 columns 属性（foliate vendored 扩展）
 *
 * 返回本次应用的签名（供 effect 去重）。renderer 还没创建时返回 null。
 */
function applyTypographyToView(
  view: TypographyView | null | undefined,
  typography: ReaderTypography,
  pageLayout: PageLayout,
  pageTheme: PageTheme,
): string | null {
  const renderer = view?.renderer
  if (!renderer) return null

  const scrolled = renderer.getAttribute?.('flow') === 'scrolled'
  const key = typographyKey(typography, scrolled, pageLayout)

  /** 只在值真的变化时写属性（返回是否写过） */
  const setAttr = (name: string, value: string): boolean => {
    if (renderer.getAttribute?.(name) === value) return false
    renderer.setAttribute?.(name, value)
    return true
  }

  // 显式覆盖分栏数；'auto' 交还给 foliate 按容器方向判断。
  // 滚动模式下 foliate 不分栏，这个属性没有副作用。
  const columns = pageLayout === 'single' ? '1' : pageLayout === 'double' ? '2' : 'auto'
  const columnsChanged = setAttr('columns', columns)
  // 先写样式，再判断主轴：切回「自动」时，当前章节的计算 writing-mode
  // 必须已经恢复成书籍方向，否则 gap / 双页版心仍会按旧方向计算。
  applyReaderTheme(renderer, typography, { scrolled, pageTheme })
  const bounds = renderer.getBoundingClientRect?.()
  const width = bounds?.width || window.innerWidth
  const height = bounds?.height || window.innerHeight
  const flowSize = isVerticalFlow(renderer, typography) ? height : width

  if (typography.followBook) {
    // 跟随书籍：把布局属性还原成 foliate 默认值（48px / 7% / 720px）；
    // 双页时版心仍要收窄，否则窄窗口只会分一栏。
    const reflowed = setAttr('max-inline-size', `${maxInlineForLayout(pageLayout, 720, flowSize)}px`)
    const marginChanged = setAttr('margin', '48px')
    const gapChanged = setAttr('gap', '7%')
    // max-inline-size 会自己触发重排；只改了栏数/边距时要补一次
    if (!reflowed && (columnsChanged || marginChanged || gapChanged)) renderer.render?.()
    return key
  }

  // 自定义排版：双页时版心不能超过分页主轴的 75%，否则 ceil(主轴/版心) 仍是 1
  const maxInline = maxInlineForLayout(
    pageLayout,
    maxInlineSize(typography.fontSize, typography.language),
    flowSize,
  )
  // max-inline-size 的 attributeChangedCallback 会自己触发 render；
  // 只有它没变时才需要手动重排（行距/字体/边距都会影响分页）
  const reflowed = setAttr('max-inline-size', `${maxInline}px`)
  setAttr('margin', `${typography.margin}px`)
  setAttr('gap', `${gapPercent(typography.margin, flowSize)}%`)

  if (!reflowed) renderer.render?.()
  return key
}



interface Props {
  book: BookRecord
  /** 打开后要精确定位的 CFI（读树划线跳转）；null = 按上次阅读进度恢复 */
  initialCfi: string | null
  /** 返回书架（由 App 提供的 closeReader） */
  onBack: () => void
  /** 目录抽屉开关（提升到 App：原生菜单 ⌘⇧T 与这里共用同一状态） */
  tocOpen: boolean
  onTocOpenChange: (open: boolean) => void
  /** 底部轻量提示（复制成功 / AI 占位等） */
  onNotify: (text: string) => void
}

export default function ReaderView({
  book,
  initialCfi,
  onBack,
  tocOpen,
  onTocOpenChange,
  onNotify,
}: Props) {
  /** 阅读舞台（纸张主题的纹理与透字层都在它里面） */
  const stageRef = useRef<HTMLDivElement>(null)
  /** 纸张主题的透字层容器（在书页 iframe 之下） */
  const ghostRef = useRef<HTMLDivElement>(null)
  /** foliate-view 元素的挂载容器 */
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<any>(null)
  /** 取 foliate-view 元素（稳定引用，避免下游 effect 反复触发） */
  const getView = useCallback(() => viewRef.current, [])
  /** 当前书是否已打开完成（用于淡入，避免闪白） */
  const [ready, setReady] = useState(false)
  /** 打开失败的提示（例如文件损坏） */
  const [error, setError] = useState<string | null>(null)
  /** 工具栏显示的进度（全书百分比） */
  const [percent, setPercent] = useState(0)
  /** foliate 浏览历史上是否有可返回的上一处（点书内链接 / 目录 / 搜索跳转后为真） */
  const [canGoBack, setCanGoBack] = useState(false)
  /** 进度写入节流：阅读时 relocate 每页都触发，3 秒最多写一次 */
  const lastSaveRef = useRef(0)
  /** 最近一次 relocate 的进度快照（返回书架时补写用，避免节流丢进度） */
  const lastDetailRef = useRef<{
    index: number
    fraction: number
    overall: number
    location?: { current: number; total: number }
  } | null>(null)
  /** 实时全书进度（0–1）：阅读会话日志记录进度区间用 */
  const readingOverallRef = useRef<number | null>(null)
  /** 目录数据（book.toc，打开后取一次） */
  const [toc, setToc] = useState<FoliateTocItem[]>([])
  /** 当前章节 href（relocate 的 tocItem.href → 目录高亮） */
  const [currentHref, setCurrentHref] = useState<string | null>(null)
  /** 排版偏好（全局按语言记忆，默认跟随书籍排版） */
  const [typography, setTypography] = useState<ReaderTypography>(() => loadTypography('zh'))
  /** 同步给「打开书籍」effect 里的 load 处理器（不依赖 React 渲染时机） */
  const typographyRef = useRef(typography)
  /** 分页版式（全局记忆，默认自动） */
  const [pageLayout, setPageLayout] = useState<PageLayout>(() => loadPageLayout())
  const pageLayoutRef = useRef(pageLayout)
  /** 页主题（全局记忆，默认 default = 保持系统外观） */
  const [pageTheme, setPageTheme] = useState<PageTheme>(() => loadPageTheme())
  const pageThemeRef = useRef(pageTheme)
  /** 已经落到 renderer 上的排版签名，避免重复重新分页 */
  const appliedTypographyRef = useRef<string | null>(null)
  /** 上一次应用的文字方向：方向变化时要让 foliate 重载章节以重算竖排分页轴 */
  const lastWritingModeRef = useRef<WritingMode | null>(null)
  /** 排版胶囊里当前展开的设置组（null = 全部收起） */
  const [typeSection, setTypeSection] = useState<TypeSection | null>(null)
  const typeDockRef = useRef<HTMLDivElement>(null)
  /** 点书页（iframe 内）时收起弹出层；iframe 事件不冒泡到 window，要单独绑 */
  const onDocPointerDown = useCallback(() => setTypeSection(null), [])
  /** 阅读时长统计：书籍打开完成（ready）后才开始计时；返回稳定的活动上报回调 */
  const { noteActivity: noteReadingActivity, startedAtRef: readingSessionStartedAtRef } =
    useReadingClock(book.hash, ready, readingOverallRef)

  /**
   * 全书搜索状态放在这里（不是搜索面板里）：
   * 面板随抽屉卸载，状态放它那儿的话「关掉再打开」「点第 3 条想找第 4 条」都要重搜。
   */
  const search = useBookSearch(getView)

  /** 当前章节名（建标注时记下来）：relocate 写 ref，读取方拿稳定回调 */
  const currentLabelRef = useRef('')
  const getCurrentLabel = useCallback(() => currentLabelRef.current, [])

  /** 标注：列表状态 + foliate 绘制 + 选区识别（浮层见 SelectionToolbar） */
  const annotations = useAnnotations({ getView, getCurrentLabel })
  /**
   * 打开书籍的 effect 只用这两个入口，先解构成局部常量。
   * annotations 本身每次渲染都是新对象，直接写 `annotations.attach`
   * 会让规则要求把整个对象加进依赖 —— 那样书会反复重开。
   */
  const attachAnnotations = annotations.attach
  const detachAnnotations = annotations.detach

  /**
   * 最新的 Esc 判定（实现在 closeDrawer 之后赋值）。
   * 为什么走 ref：章节正文在 iframe 里，keydown 冒泡不到父文档，
   * iframe 内的 Esc 得自己绑一份 —— 而那是在「打开书籍」那个只跑一次的
   * effect 里绑的，闭包会陈旧，只能通过 ref 取到当下这份逻辑。
   */
  const escActionRef = useRef<() => void>(() => {})

  /**
   * 纸张主题的透字层：
   * 把当前可见页的真实文字镜像成极淡的一层，放在书页 iframe 下面。
   * 只在非默认页主题且是分页流时生成；TXT 滚动流没有「一页」的概念，跳过。
   */
  const showthroughRafRef = useRef<number | null>(null)
  const showthroughTimerRef = useRef<number | null>(null)
  const refreshShowthrough = useCallback(() => {
    const ghost = ghostRef.current
    const stage = stageRef.current
    if (!ghost || !stage) return
    const renderer = viewRef.current?.renderer
    const scrolled = renderer?.getAttribute?.('flow') === 'scrolled'
    if (pageThemeRef.current === 'default' || scrolled) {
      ghost.replaceChildren()
      return
    }
    const doc = renderer?.getContents?.()[0]?.doc as Document | undefined
    updateShowthrough(ghost, stage, doc ?? null)
  }, [])
  const scheduleShowthrough = useCallback(() => {
    if (typeof requestAnimationFrame === 'undefined') {
      refreshShowthrough()
      return
    }
    if (showthroughRafRef.current != null) {
      cancelAnimationFrame(showthroughRafRef.current)
    }
    showthroughRafRef.current = requestAnimationFrame(() => {
      showthroughRafRef.current = null
      refreshShowthrough()
      // 字体 / 分页异步稳定后再补一次（例如霞鹜文楷分片加载完成后行框会变化）
      if (showthroughTimerRef.current != null) {
        window.clearTimeout(showthroughTimerRef.current)
      }
      showthroughTimerRef.current = window.setTimeout(() => {
        showthroughTimerRef.current = null
        refreshShowthrough()
      }, 160)
    })
  }, [refreshShowthrough])

  // 打开书籍：组件挂载 / 书籍切换时执行
  useEffect(() => {
    let cancelled = false
    let view: any = null
    /** 浏览历史变化时同步「返回原文」入口的显隐（在 view 创建后绑定） */
    let syncHistoryState: (() => void) | null = null
    /** 上一次 relocate 的全书比例：只把「真的向前移动」算作一次翻页 */
    let lastCountedOverall: number | null = null

    /**
     * 阅读页右下角的书虫彩蛋：只按指针位置探一下头。
     * 不碰阅读交互；指针离开或阅读器卸载就立刻收回。
     */
    let bugTimer: number | null = null
    let bugNear = false
    const bugPeek = (near: boolean) => {
      if (near === bugNear) return
      bugNear = near
      if (bugTimer != null) {
        window.clearTimeout(bugTimer)
        bugTimer = null
      }
      const bug = stageEl?.querySelector('.resident--bug')
      if (!near) {
        bug?.classList.remove('is-peeking')
        return
      }
      bugTimer = window.setTimeout(() => {
        bugTimer = null
        bug?.classList.add('is-peeking')
      }, 450)
    }
    const hideBug = () => bugPeek(false)
    const nearBugCorner = (x: number, y: number, w: number, h: number) =>
      x > w - 150 && y > h - 130
    const onDocBugMove = (e: PointerEvent) => {
      const win = (e.currentTarget as Document).defaultView
      if (!win) return
      bugPeek(nearBugCorner(e.clientX, e.clientY, win.innerWidth, win.innerHeight))
    }
    const onWindowBugMove = (e: PointerEvent) => {
      const stage = stageEl
      if (!stage) return
      const r = stage.getBoundingClientRect()
      bugPeek(
        e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom
          ? nearBugCorner(e.clientX - r.left, e.clientY - r.top, r.width, r.height)
          : false,
      )
    }
    const ghostEl = ghostRef.current
    const stageEl = stageRef.current
    // 翻页键处理：主文档与章节 iframe 文档共用同一个处理器
    //（定义在 effect 作用域，保证 cleanup 可以正确解绑）
    const onKey = (e: KeyboardEvent) => {
      // 目录抽屉打开时翻页键交给目录（TocView 会 stopPropagation，这里做双保险）
      if (e.defaultPrevented) return
      // 返回上一处：书内链接（脚注 / 尾注）、目录或搜索跳转后，⌘[ / Alt+← 回到跳转前位置
      if ((e.metaKey || e.ctrlKey) && (e.key === '[' || e.code === 'BracketLeft')) {
        e.preventDefault()
        if (view?.history?.canGoBack) view.history.back()
        return
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        if (view?.history?.canGoBack) view.history.back()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' || e.key === 'h') view?.goLeft()
      else if (e.key === 'ArrowRight' || e.key === 'l') view?.goRight()
    }
    /**
     * 章节 iframe 里的 Esc。
     * iframe 的事件冒泡不到父 window，所以这里要单独绑一份；
     * 具体是「收浮层 / 关目录 / 回书架」由 escActionRef 决定（不会拿到陈旧闭包）。
     */
    const onDocEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      escActionRef.current()
    }

    void (async () => {
      try {
        // 动态加载 foliate-js：只在真正阅读时才下载这段代码（启动速度优先）
        // @ts-expect-error —— foliate-js 为无类型纯 JS 库
        await import('../../vendor/foliate-js/view.js')
        if (cancelled || !containerRef.current) return

        view = document.createElement('foliate-view')
        viewRef.current = view
        // 浏览历史变化（goTo / 书内链接 / 后退）时同步「返回原文」入口的显隐
        syncHistoryState = () => {
          if (!cancelled) setCanGoBack(Boolean(view?.history?.canGoBack))
        }
        view.history?.addEventListener?.('index-change', syncHistoryState)
        syncHistoryState()
        // 标注要在 open 之前挂上监听：章节一加载就会发 create-overlay，
        // 晚一步就漏掉第一屏的标注
        attachAnnotations(view, book.hash)

        // relocate = 阅读位置变化：换算全书比例并节流保存
        view.addEventListener('relocate', (e: any) => {
          if (cancelled) return
          // 翻页 / 滚动停稳都算在阅读（TXT 滚动模式没有翻页键，靠 relocate 上报）
          noteReadingActivity()
          // view 的 relocate detail 给的是 section（当前章）与 sectionFraction（章内页首位置）；
          // 不要拿 detail.fraction：它是含本页 pageFraction 的「页尾」全书比例，
          // 保存后恢复会落到下一页（每次重开都往后翻一页）。
          const { section, sectionFraction, tocItem, location: rawLocation } = e.detail
          const index = section?.current ?? 0
          const fraction = sectionFraction ?? 0
          // 当前章节 href → 目录高亮（foliate 的 progress 引擎随 relocate 给出）
          if (tocItem?.href) setCurrentHref(tocItem.href)
          // 章节名 → 标注记录（建标注时存下来）
          if (tocItem?.label) currentLabelRef.current = tocItem.label
          // 章节权重表（打开后可用）：把"章内比例"换算成"全书比例"
          const sections: number[] = view.getSectionFractions?.() ?? []
          const start = sections[index] ?? 0
          const end = sections[index + 1] ?? 1
          const overall = Math.min(1, start + (end - start) * fraction)
          readingOverallRef.current = overall
          setPercent(Math.round(overall * 100))
          const location =
            rawLocation &&
            Number.isFinite(rawLocation.current) &&
            Number.isFinite(rawLocation.total) &&
            rawLocation.total > 0
              ? {
                  current: Math.max(0, Math.floor(rawLocation.current)),
                  total: Math.max(1, Math.floor(rawLocation.total)),
                }
              : undefined
          // 记录最近一次位置快照（返回书架时无条件补写）
          lastDetailRef.current = { index, fraction: fraction ?? 0, overall, location }
          // 页面变了：把纸张主题的透字层换成新一页的真实文字
          scheduleShowthrough()

          // 节流：3 秒最多落盘一次（用内存时间戳判断，避免高频读 localStorage）；
          // 返回书架时由 handleBack 用快照补写最后一次
          const now = Date.now()
          // 日票的「本次 / 今日页数」：跳过初次定位；目录大跳转与回翻不计，
          // 只有阅读位置确实小幅前进才算一页（字号变化停在原处也不会误计）。
          if (lastCountedOverall === null) {
            lastCountedOverall = overall
          } else {
            const delta = overall - lastCountedOverall
            if (delta >= 0.0004 && delta <= 0.08) {
              recordPageTurn(book.hash, readingSessionStartedAtRef.current, now)
            }
            lastCountedOverall = overall
          }
          if (now - lastSaveRef.current > 3000) {
            lastSaveRef.current = now
            saveProgress(book.hash, { index, fraction, overall, updatedAt: now, location })
          }
        })

        containerRef.current.appendChild(view)

        // TXT / 网络小说：foliate-js 不自带 TXT 解析，走我们自己的
        // TextProvider 构建 book 对象（章节切分 + book 接口适配）
        const format = detectFormat(book.fileName)
        if (format === 'txt') {
          const { buildTxtBook } = await import('../../providers/TextProvider')
          const txtBook = await buildTxtBook(book.file, book.hash, book.title)
          if (cancelled) return
          await view.open(txtBook)
          // TXT 用滚动模式：中文长文滚动阅读是主流习惯（参考 Legado/微信读书），
          // 且避开分页模式在"章节内容不足一页"时的末页定位边界问题
          view.renderer?.setAttribute?.('flow', 'scrolled')
        } else {
          // EPUB / CBZ 等：直接把 Blob 交给 foliate-js 自动识别
          await view.open(book.file)
        }

        // 排版偏好：按书语言取记忆值（没有记录就用该语言默认值），并在恢复进度
        // 之前先落到 renderer 上 —— 否则会先用书籍排版算一遍页码、再重排导致位置漂移。
        const language = detectTypographyLanguage(
          view.book?.metadata?.language,
          format === 'txt',
        )
        const nextTypography = loadTypography(language)
        typographyRef.current = nextTypography
        setTypography(nextTypography)
        // 分页版式是全局偏好：打开新书也按当前记忆应用
        const nextPageLayout = loadPageLayout()
        pageLayoutRef.current = nextPageLayout
        setPageLayout(nextPageLayout)
        // 页主题也是全局偏好：打开新书按当前记忆应用
        const nextPageTheme = loadPageTheme()
        pageThemeRef.current = nextPageTheme
        setPageTheme(nextPageTheme)
        appliedTypographyRef.current = applyTypographyToView(
          view,
          nextTypography,
          nextPageLayout,
          nextPageTheme,
        )

        // 翻页交互（参考官方 demo reader.js）：
        // 主文档绑定一次；每个章节文档加载完成时（load 事件）同样绑定——
        // 因为点击书页后键盘焦点会移进 iframe
        window.addEventListener('keydown', onKey)
        window.addEventListener('pointermove', onWindowBugMove, { passive: true })
        view.addEventListener('load', (e: any) => {
          const doc = e.detail?.doc
          doc?.addEventListener?.('keydown', onKey)
          doc?.addEventListener?.('keydown', onDocEsc)
          // 点书页 = 点面板外面（iframe 里的 pointerdown 不冒泡到 window）
          doc?.addEventListener?.('pointerdown', onDocPointerDown)
          // 章节 iframe 内的操作不会冒泡到父窗口，阅读时长统计要单独上报活动
          doc?.addEventListener?.('pointerdown', noteReadingActivity)
          doc?.addEventListener?.('keydown', noteReadingActivity)
          doc?.addEventListener?.('wheel', noteReadingActivity, { passive: true })
          // 角落书虫彩蛋：iframe 里的 pointermove 不会冒泡到父窗口，单独绑一份
          doc?.addEventListener?.('pointermove', onDocBugMove, { passive: true })
          doc?.addEventListener?.('mouseleave', hideBug)
          // 深色外观 + 自定义排版：把样式注入本章文档（setStyles 会记住，换章自动复用）
          const scrolled = view.renderer?.getAttribute?.('flow') === 'scrolled'
          applyReaderTheme(view.renderer, typographyRef.current, {
            scrolled,
            pageTheme: pageThemeRef.current,
          })
          scheduleShowthrough()
          // 字体（如霞鹜文楷）异步就绪后布局会变，再补一次透字
          doc?.fonts?.ready?.then?.(() => scheduleShowthrough())
        })

        // 定位优先级：读树带来的划线 CFI → 上次阅读进度 → 从头。
        // 标注的 CFI 可能因文件被替换而失效：goTo 解析失败会返回 undefined，
        // 这时不报错给用户，静默回退到上次进度，保证书总能打开。
        const targetCfi = initialCfi?.trim()
        let located = false
        if (targetCfi) {
          const resolved = await view.goTo(targetCfi)
          located = Boolean(resolved)
          if (!located) {
            console.warn(`无法定位到划线位置，改从上次进度打开：${targetCfi}`)
          }
        }
        if (!located) {
          const saved: ReadingProgress | null = loadProgress(book.hash)
          if (saved && Number.isFinite(saved.overall)) {
            await view.goToFraction(saved.overall)
            setPercent(Math.round(saved.overall * 100))
          } else {
            await view.goTo(0)
          }
        }
        // 首次加载前还读不到「自动」竖排书的方向；章节落盘后补算一次双页主轴。
        if (
          nextPageLayout === 'double' &&
          nextTypography.writingMode === 'auto' &&
          view.renderer &&
          isVerticalFlow(view.renderer, nextTypography)
        ) {
          appliedTypographyRef.current = applyTypographyToView(
            view,
            nextTypography,
            nextPageLayout,
            nextPageTheme,
          )
        }
        scheduleShowthrough()
        // 取目录：EPUB/CBZ/TXT 的 book 对象都实现了 foliate 的 toc 接口
        if (!cancelled) setToc(view.book?.toc ?? [])

        if (!cancelled) {
          setReady(true)
          // 焦点移入书页容器：屏幕阅读器能感知进入阅读视图，
          // 键盘用户无需 Tab 穿越整个工具栏
          containerRef.current?.focus()
        }
      } catch (err) {
        console.error('打开书籍失败：', err)
        if (!cancelled) setError(String(err))
      }
    })()

    // 卸载：解绑按键、销毁渲染器并移除 DOM 元素，避免内存驻留（内存优先约束）
    return () => {
      cancelled = true
      if (showthroughRafRef.current != null) {
        cancelAnimationFrame(showthroughRafRef.current)
        showthroughRafRef.current = null
      }
      if (showthroughTimerRef.current != null) {
        window.clearTimeout(showthroughTimerRef.current)
        showthroughTimerRef.current = null
      }
      ghostEl?.replaceChildren()
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointermove', onWindowBugMove)
      if (bugTimer != null) {
        window.clearTimeout(bugTimer)
        bugTimer = null
      }
      stageEl?.querySelector('.resident--bug')?.classList.remove('is-peeking')
      if (syncHistoryState) view?.history?.removeEventListener?.('index-change', syncHistoryState)
      // 标注先摘：之后章节再发事件也不会往已卸载的状态里写
      detachAnnotations()
      // 退出阅读（按钮 / Esc / 菜单「返回书架」任何路径）都补写最后一次进度：
      // 节流可能吞掉最后几页，这里用最近一次 relocate 快照无条件落盘
      const snapshot = lastDetailRef.current
      if (snapshot) {
        saveProgress(book.hash, {
          index: snapshot.index,
          fraction: snapshot.fraction,
          overall: snapshot.overall,
          updatedAt: Date.now(),
          location: snapshot.location,
        })
      }
      // 释放渲染器 + book 自己的缓存（顺序与兜错见 core/readerRelease）：
      // view.close() 只 unload 当前章节，图片/其余章节的 object URL 靠 book.destroy
      releaseReader(view)
      viewRef.current = null
    }
  }, [
    book.id,
    initialCfi,
    attachAnnotations,
    detachAnnotations,
    onDocPointerDown,
    noteReadingActivity,
    readingSessionStartedAtRef,
    scheduleShowthrough,
  ])

  /** 排版/版式变化：落到 renderer 上；签名相同则跳过（打开书时已同步应用过一次） */
  useEffect(() => {
    typographyRef.current = typography
    pageLayoutRef.current = pageLayout
    const previousWritingMode = lastWritingModeRef.current
    lastWritingModeRef.current = typography.writingMode
    const view = viewRef.current
    if (!view?.renderer) return
    const scrolled = view.renderer.getAttribute?.('flow') === 'scrolled'
    if (appliedTypographyRef.current === typographyKey(typography, scrolled, pageLayout)) return
    // 先记住切换前的位置：applyTypographyToView 可能先按旧分栏轴渲染一次，
    // 那一次 relocate 不能作为竖排/横排切换后的恢复位置。
    const location: ReloadLocation = {
      cfi: view.lastLocation?.cfi,
      index: view.lastLocation?.section?.current,
      sectionFraction: view.lastLocation?.sectionFraction,
    }
    appliedTypographyRef.current = applyTypographyToView(
      view,
      typography,
      pageLayout,
      pageThemeRef.current,
    )
    // foliate 在章节 load 时读取一次 writing-mode。显式切换横排/竖排后，
    // 必须重载当前章节（CFI 不变）才能切换分栏轴；普通字号/字体变更无需重载。
    if (
      previousWritingMode !== null &&
      previousWritingMode !== typography.writingMode &&
      (location.cfi || location.sectionFraction !== undefined)
    ) {
      reloadAtLocation(view, location)
    }
    scheduleShowthrough()
  }, [typography, pageLayout, scheduleShowthrough])

  /**
   * 页边距是 px，落到 foliate 的 gap 却是百分比：窗口变宽后留白会跟着放大。
   * 自定义排版或强制双页时监听 resize（防抖 150ms）重算一次；
   * 跟随书籍 + 自动/单页不需要（foliate 自己处理）。
   */
  useEffect(() => {
    if (typography.followBook && pageLayout !== 'double') return
    let timer: number | undefined
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const view = viewRef.current
        if (!view?.renderer) return
        appliedTypographyRef.current = applyTypographyToView(
          view,
          typographyRef.current,
          pageLayoutRef.current,
          pageThemeRef.current,
        )
        scheduleShowthrough()
      }, 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [typography.followBook, pageLayout, scheduleShowthrough])

  /**
   * 面板里的任何改动都视为「改用自己的排版」并立即持久化；
   * 只有开关本身会显式写 followBook，这样用户拨回「跟随书籍」时不会被覆盖。
   */
  const updateTypography = useCallback((patch: Partial<ReaderTypography>) => {
    setTypography(prev => {
      const next = normalizeTypography({
        ...prev,
        ...patch,
        followBook: 'followBook' in patch ? Boolean(patch.followBook) : false,
      })
      saveTypography(next)
      typographyRef.current = next
      return next
    })
  }, [])

  /**
   * 分页版式：全局偏好，独立于「跟随书籍」，任何书都记住。
   * 立即落到 renderer 并按当前文本位置（CFI）恢复 —— 重新分栏后
   * 只按滚动偏移定位会漂一页，按 CFI 才是同一段文字。
   */
  const updatePageLayout = useCallback((next: PageLayout) => {
    pageLayoutRef.current = next
    setPageLayout(next)
    savePageLayout(next)
    const view = viewRef.current
    if (!view?.renderer) return
    const cfi = view.lastLocation?.cfi as string | undefined
    appliedTypographyRef.current = applyTypographyToView(
      view,
      typographyRef.current,
      next,
      pageThemeRef.current,
    )
    if (cfi) view.goTo(cfi)
    scheduleShowthrough()
  }, [scheduleShowthrough])

  /**
   * 页主题：全局偏好，独立于「跟随书籍」与排版。
   * 只改纸面颜色/纹理/透字层，不影响字号与分页，不触发重新分页；
   * 直接把新样式交给 renderer.setStyles 并刷新透字层。
   */
  const updatePageTheme = useCallback(
    (next: PageTheme) => {
      pageThemeRef.current = next
      setPageTheme(next)
      savePageTheme(next)
      const view = viewRef.current
      if (view?.renderer) {
        const scrolled = view.renderer.getAttribute?.('flow') === 'scrolled'
        applyReaderTheme(view.renderer, typographyRef.current, {
          scrolled,
          pageTheme: next,
        })
      }
      scheduleShowthrough()
    },
    [scheduleShowthrough],
  )

  /** 翻页按钮（右侧胶囊底部）：方向交给 view，RTL 书它会自己换向 */
  const goPrevPage = useCallback(() => {
    void viewRef.current?.goLeft()
  }, [])
  const goNextPage = useCallback(() => {
    void viewRef.current?.goRight()
  }, [])

  /** 返回跳转前的位置（脚注 / 尾注 / 目录 / 搜索） */
  const handleHistoryBack = useCallback(() => {
    const view = viewRef.current
    if (view?.history?.canGoBack) view.history.back()
  }, [])

  /** 排版胶囊：点在外面收起当前弹出层（点在胶囊/弹出层里不关） */
  useEffect(() => {
    if (!typeSection) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (typeDockRef.current?.contains(target)) return
      setTypeSection(null)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [typeSection])

  /** 关闭抽屉并把焦点还给书页（× / 蒙层 / Esc / 跳转后都走这里） */
  const closeDrawer = useCallback(() => {
    onTocOpenChange(false)
    containerRef.current?.focus()
  }, [onTocOpenChange])

  /**
   * Esc 的完整判定：浮层 → 目录 → 返回书架。
   * window 与章节 iframe 两处共用，所以把最新一份挂到 ref 上
   * （iframe 那份是在只跑一次的 effect 里绑的，闭包会陈旧）。
   */
  const selection = annotations.selection
  const editing = annotations.editing
  const dismissAnnotation = annotations.dismiss
  const focusAnnotationOrigin = annotations.focusOrigin

  const escAction = useCallback(() => {
    // 浮层开着先收浮层（点外面也能收，Esc 是键盘用户的等价出口）
    if (selection || editing) {
      dismissAnnotation()
      focusAnnotationOrigin()
      return
    }
    // 排版胶囊的弹出层次之：它是阅读页里的临时浮层，不该一按 Esc 就退出阅读
    if (typeSection) {
      setTypeSection(null)
      containerRef.current?.focus()
      return
    }
    if (tocOpen) closeDrawer()
    else onBack()
  }, [
    selection,
    editing,
    dismissAnnotation,
    focusAnnotationOrigin,
    typeSection,
    tocOpen,
    closeDrawer,
    onBack,
  ])

  // 每次提交后刷新 ref（渲染期间写 ref 会让 React 无法判断该不该重渲染）
  useEffect(() => {
    escActionRef.current = escAction
  })

  // Esc：目录开着先关目录，否则返回书架（焦点在抽屉内或书页上都生效）
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      escAction()
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [escAction])

  /** 目录项跳转：goTo(href) 后关抽屉 */
  const handleNavigate = useCallback(
    (href: string) => {
      void viewRef.current?.goTo(href)
      closeDrawer()
    },
    [closeDrawer],
  )

  /** 搜索结果跳转：goTo(cfi) 后关抽屉（正文里仍保留搜索高亮，底部胶囊可继续翻） */
  const handlePickHit = useCallback(
    (index: number) => {
      search.pick(index)
      closeDrawer()
    },
    [search.pick, closeDrawer],
  )

  /** ⌘G / ⇧⌘G：跳到下一条 / 上一条搜索结果（关掉抽屉之后仍然可用） */
  useEffect(() => {
    const onFindKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'g') return
      if (!search.query.trim()) return
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) search.prev()
      else search.next()
    }
    window.addEventListener('keydown', onFindKey, true)
    return () => window.removeEventListener('keydown', onFindKey, true)
  }, [search.query, search.prev, search.next])

  /** TXT 走滚动模式：单/双页对它不生效，胶囊里给禁用提示 */
  const scrollFlow = detectFormat(book.fileName) === 'txt'

  return (
    <div
      className={`reader ${ready ? 'ready' : ''}`}
      data-page-theme={pageTheme === 'default' ? undefined : pageTheme}
    >
      {/*
       * 顶部工具栏：阅读视图里它顶到窗口上沿（App 标题栏不渲染），
       * 左侧交通灯占位与书架标题栏一致，空白处仍可拖动窗口。
       */}
      <header className="reader-bar" data-tauri-drag-region>
        <div className="traffic-lights" data-tauri-drag-region aria-hidden="true">
          <span className="dot close" />
          <span className="dot minimize" />
          <span className="dot maximize" />
        </div>
        <button className="tool-btn" title="返回书架 (Esc)" aria-label="返回书架" onClick={onBack}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button
          className={`tool-btn ${tocOpen ? 'active' : ''}`}
          title="目录 (⌘⇧T)"
          aria-label="目录"
          aria-expanded={tocOpen}
          disabled={!toc.length}
          onClick={() => onTocOpenChange(!tocOpen)}
        >
          <Icon name="toc" />
        </button>
        {/* 书名绝对居中后盖住了标题栏中段，这里也要能拖动窗口 */}
        <span className="reader-title" data-tauri-drag-region>{book.title}</span>
        {/* 阅读进度：顶栏右侧小圆环，百分比收进环心，不占正文宽度 */}
        <span
          className="reader-progress"
          role="progressbar"
          aria-label="阅读进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${percent}%`}
        >
          <svg className="reader-progress-ring" viewBox="0 0 36 36" aria-hidden="true">
            <circle className="reader-progress-track" cx="18" cy="18" r="15.5" />
            <circle
              className="reader-progress-value"
              cx="18"
              cy="18"
              r="15.5"
              pathLength={100}
              strokeDasharray={`${percent} ${100 - percent}`}
              transform="rotate(-90 18 18)"
            />
          </svg>
          <span className="reader-progress-number">{percent}%</span>
        </span>
      </header>

      {/* 排版胶囊常驻在右侧中部，点按钮才展开对应设置 */}
      {ready && (
        <TypographyDock
          value={typography}
          onChange={updateTypography}
          pageLayout={pageLayout}
          onPageLayoutChange={updatePageLayout}
          pageTheme={pageTheme}
          onPageThemeChange={updatePageTheme}
          scrollFlow={scrollFlow}
          onPrevPage={goPrevPage}
          onNextPage={goNextPage}
          section={typeSection}
          onSectionChange={setTypeSection}
          dockRef={typeDockRef}
        />
      )}

      {/*
       * 书页渲染区：foliate-view 挂在 .reader-view 里（tabable，便于焦点管理）。
       * .reader-ghost 是纸页主题的透字层，垫在书页 iframe 之下；
       * iframe 背景在这些主题下是透明的，于是纸张纹理与幽灵字都能透上来。
       */}
      <div className="reader-stage" ref={stageRef}>
        <div className="reader-ghost" ref={ghostRef} aria-hidden="true" />
        <div className="reader-view" ref={containerRef} tabIndex={-1} />
        <Resident name="bug" />
      </div>

      {/* 书内链接 / 目录 / 搜索跳转后的返回入口：回到跳转前位置 */}
      {ready && canGoBack && (
        <button
          type="button"
          className="reader-history-back"
          title="返回跳转前位置 (⌘[/Alt+←)"
          aria-label="返回跳转前位置"
          onClick={handleHistoryBack}
        >
          <Icon name="chevronLeft" size={16} />
          <span>返回原处</span>
        </button>
      )}

      {/* 搜索结果导航：抽屉关掉之后，接着看下一条命中（⌘G / ⇧⌘G 同效） */}
      {search.query.trim() !== '' && (
        <SearchNav
          index={search.activeIndex + 1}
          total={search.hits.length}
          searching={search.phase === 'searching'}
          onPrev={search.prev}
          onNext={search.next}
          onClose={search.clear}
        />
      )}

      {/* 选中文字工具栏：复制 / 高亮（马克笔·荧光笔）/ 波浪线 / 下划线（直线·虚线）/ 写想法 / AI问书 */}
      {selection && (
        <SelectionToolbar
          selection={selection}
          onCopy={ok => onNotify(ok ? '已复制' : '复制失败')}
          onMark={style => {
            void annotations.addMark(style).finally(() => annotations.focusOrigin())
          }}
          onThought={() => void annotations.addMark('note', true)}
          onAi={() => {
            onNotify('AI 问书即将支持')
            annotations.dismiss()
            annotations.focusOrigin()
          }}
          onDismiss={annotations.dismiss}
        />
      )}

      {/* 笔记面板：写想法 / 点已有标注时打开；key = 标注 id 换一条就重置草稿 */}
      {editing && (
        <NoteEditor
          key={editing.annotation.id}
          target={editing}
          onChangeNote={note => void annotations.setNote(editing.annotation.id, note)}
          onDelete={() =>
            void annotations.remove(editing.annotation.id).finally(() => annotations.focusOrigin())
          }
          onClose={() => {
            annotations.dismiss()
            annotations.focusOrigin()
          }}
        />
      )}

      {/* 阅读导航抽屉：顶部三图标胶囊（搜本书 / 目录 / AI 大纲） */}
      {tocOpen && (
        <ReaderDrawer
          toc={toc}
          currentHref={currentHref}
          onNavigate={handleNavigate}
          onPickHit={handlePickHit}
          search={search}
          onClose={closeDrawer}
        />
      )}

      {/* 打开中的遮罩（淡入完成前） */}
      {!ready && !error && (
        <div className="reader-loading">
          <span>正在打开「{book.title}」…</span>
        </div>
      )}
      {error && (
        <div className="reader-loading">
          <span>打开失败：{error}</span>
          <button className="toast-action" onClick={onBack}>返回书架</button>
        </div>
      )}
    </div>
  )
}
