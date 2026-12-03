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
import type { HighlightColorId } from '../../core/annotations'
import type { FoliateTocItem } from '../../types/foliate'
import { detectFormat } from '../../providers/epubMeta'
import { loadProgress, saveProgress, type ReadingProgress } from '../../core/progress'
import { applyReaderTheme } from '../../core/readerTheme'
import {
  baseHref,
  buildPageListIndex,
  estimateTotalPages,
  pageAtPosition,
  pageOfFraction,
  type PagePosition,
  type TocPage,
} from '../../core/pageNumber'
import ReaderDrawer from './ReaderDrawer'
import SearchNav from './SearchNav'
import { useBookSearch } from './useBookSearch'
import { useAnnotations } from './useAnnotations'
import { AnnotationEditor, SelectionCapsule } from './AnnotationUi'
import { Icon } from '../Icons'

interface Props {
  book: BookRecord
  /** 返回书架（由 App 提供的 closeReader） */
  onBack: () => void
  /** 目录抽屉开关（提升到 App：原生菜单 ⌘⇧T 与这里共用同一状态） */
  tocOpen: boolean
  onTocOpenChange: (open: boolean) => void
}

export default function ReaderView({ book, onBack, tocOpen, onTocOpenChange }: Props) {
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
  /** 进度写入节流：阅读时 relocate 每页都触发，3 秒最多写一次 */
  const lastSaveRef = useRef(0)
  /** 最近一次 relocate 的进度快照（返回书架时补写用，避免节流丢进度） */
  const lastDetailRef = useRef<{ index: number; fraction: number; overall: number } | null>(null)
  /** 当前书的 foliate book 对象（TXT 有 dispose 逻辑，卸载时统一释放 blob URL） */
  const bookObjRef = useRef<any>(null)
  /** 目录数据（book.toc，打开后取一次） */
  const [toc, setToc] = useState<FoliateTocItem[]>([])
  /** 当前章节 href（relocate 的 tocItem.href → 目录高亮） */
  const [currentHref, setCurrentHref] = useState<string | null>(null)
  /**
   * 目录行页码查询函数。书籍本体（toc/pageList/sections）打开后才有，
   * 所以先放一个永远返回 null 的空实现，打开完成后再换成真正的闭包。
   */
  const [pageOf, setPageOf] = useState<(href: string) => TocPage | null>(() => () => null)

  /**
   * 页脚显示的当前页码（打开完成后才有数据）。
   * 用 state 而不是直接塞进 percent：页码和百分比的更新时机不同
   * —— 页码要等章节权重表 / 真实页码锚点就绪后才算得准。
   */
  const [pageNow, setPageNow] = useState<PagePosition | null>(null)
  /**
   * 算页码需要的三份只读数据（章节起始比例、估算总页数、真实页码锚点）。
   * 它们在打开书籍时算一次，之后 relocate 每翻一页都要读 ——
   * 放 ref 而不是 state，避免每页都触发一次组件重渲染。
   */
  const pageMetaRef = useRef<{
    fractions: number[]
    totalPages: number
    anchors: Map<number, number>
  }>({ fractions: [], totalPages: 1, anchors: new Map() })

  /** 用最近一次 relocate 快照重算页脚页码（数据就绪时调用） */
  const applyPageNow = useCallback((index: number, fraction: number) => {
    const meta = pageMetaRef.current
    // 数据还没就绪（relocate 可能早于打开流程完成）：open 结束后会补算一次
    if (!meta.fractions.length) return
    const next = pageAtPosition({
      sectionIndex: index,
      fraction,
      fractions: meta.fractions,
      anchors: meta.anchors,
      totalPages: meta.totalPages,
    })
    // 数字没变就返回原对象，React 会直接跳过重渲染（翻页很频繁，内存优先）
    setPageNow(prev =>
      prev && prev.page === next.page && prev.total === next.total ? prev : next,
    )
  }, [])

  /** 打开完成后用最近一次位置补一次页码 */
  const recomputePageNow = useCallback(() => {
    const detail = lastDetailRef.current
    if (detail) applyPageNow(detail.index, detail.fraction)
  }, [applyPageNow])

  /**
   * 全书搜索状态放在这里（不是搜索面板里）：
   * 面板随抽屉卸载，状态放它那儿的话「关掉再打开」「点第 3 条想找第 4 条」都要重搜。
   */
  const search = useBookSearch(getView)

  /** 当前章节名（建标注时记下来，列表里分组显示）：relocate 写 ref，读取方拿稳定回调 */
  const currentLabelRef = useRef('')
  const getCurrentLabel = useCallback(() => currentLabelRef.current, [])

  /** 标注：列表状态 + foliate 绘制 + 选区识别（浮层见 AnnotationUi） */
  const annotations = useAnnotations({ getView, getCurrentLabel })
  /**
   * 打开书籍的 effect 只用这两个入口，先解构成局部常量。
   * annotations 本身每次渲染都是新对象，直接写 `annotations.attach`
   * 会让规则要求把整个对象加进依赖 —— 那样书会反复重开。
   * （attach/detach 内部依赖全是 useCallback([])，身份是稳定的。）
   */
  const attachAnnotations = annotations.attach
  const detachAnnotations = annotations.detach
  /** 最近一次选的高亮色：接着写笔记时直接沿用，省一次点选 */
  const lastColorRef = useRef<HighlightColorId>('yellow')

  /**
   * 最新的 Esc 判定（实现在 closeDrawer 之后赋值）。
   * 为什么走 ref：章节正文在 iframe 里，keydown 冒泡不到父文档，
   * iframe 内的 Esc 得自己绑一份 —— 而那是在「打开书籍」那个只跑一次的
   * effect 里绑的，闭包会陈旧，只能通过 ref 取到当下这份逻辑。
   */
  const escActionRef = useRef<() => void>(() => {})

  // 打开书籍：组件挂载 / 书籍切换时执行
  useEffect(() => {
    let cancelled = false
    let view: any = null
    // 翻页键处理：主文档与章节 iframe 文档共用同一个处理器
    //（定义在 effect 作用域，保证 cleanup 可以正确解绑）
    const onKey = (e: KeyboardEvent) => {
      // 目录抽屉打开时翻页键交给目录（TocView 会 stopPropagation，这里做双保险）
      if (e.defaultPrevented) return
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
        // 标注要在 open 之前挂上监听：章节一加载就会发 create-overlay，
        // 晚一步就漏掉第一屏的高亮
        attachAnnotations(view, book.hash)

        // relocate = 阅读位置变化：换算全书比例并节流保存
        view.addEventListener('relocate', (e: any) => {
          if (cancelled) return
          const { index, fraction, tocItem } = e.detail
          // 当前章节 href → 目录高亮（foliate 的 progress 引擎随 relocate 给出）
          if (tocItem?.href) setCurrentHref(tocItem.href)
          // 章节名 → 标注记录（建高亮时存下来，列表按章分组）
          if (tocItem?.label) currentLabelRef.current = tocItem.label
          // 章节权重表（打开后可用）：把"章内比例"换算成"全书比例"
          const sections: number[] = view.getSectionFractions?.() ?? []
          const start = sections[index] ?? 0
          const end = sections[index + 1] ?? 1
          const overall = Math.min(1, start + (end - start) * (fraction ?? 0))
          setPercent(Math.round(overall * 100))
          // 记录最近一次位置快照（返回书架时无条件补写）
          lastDetailRef.current = { index, fraction: fraction ?? 0, overall }
          // 页脚页码（数据没就绪时这里直接返回，open 完成后补算）
          applyPageNow(index, fraction ?? 0)

          // 节流：3 秒最多落盘一次（用内存时间戳判断，避免高频读 localStorage）；
          // 返回书架时由 handleBack 用快照补写最后一次
          const now = Date.now()
          if (now - lastSaveRef.current > 3000) {
            lastSaveRef.current = now
            saveProgress(book.hash, { index, fraction, overall, updatedAt: now })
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
          bookObjRef.current = txtBook
          // TXT 用滚动模式：中文长文滚动阅读是主流习惯（参考 Legado/微信读书），
          // 且避开分页模式在"章节内容不足一页"时的末页定位边界问题
          view.renderer?.setAttribute?.('flow', 'scrolled')
        } else {
          // EPUB / CBZ 等：直接把 Blob 交给 foliate-js 自动识别
          await view.open(book.file)
        }

        // 翻页交互（参考官方 demo reader.js）：
        // 主文档绑定一次；每个章节文档加载完成时（load 事件）同样绑定——
        // 因为点击书页后键盘焦点会移进 iframe
        window.addEventListener('keydown', onKey)
        view.addEventListener('load', (e: any) => {
          const doc = e.detail?.doc
          doc?.addEventListener?.('keydown', onKey)
          doc?.addEventListener?.('keydown', onDocEsc)
          // 深色外观：把样式注入本章文档（setStyles 会记住，换章自动复用）
          applyReaderTheme(view.renderer)
        })

        // 进度恢复：有记录 → 跳到全书比例位置；新书 → 从头
        // （进度按内容指纹 hash 关联，删除重导也能找回）
        const saved: ReadingProgress | null = loadProgress(book.hash)
        if (saved && Number.isFinite(saved.overall)) {
          await view.goToFraction(saved.overall)
          setPercent(Math.round(saved.overall * 100))
        } else {
          await view.goTo(0)
        }
        // 取目录：EPUB/CBZ/TXT 的 book 对象都实现了 foliate 的 toc 接口
        if (!cancelled) setToc(view.book?.toc ?? [])

        // 目录页码：书自带 pageList（出版社真实页码）优先，否则按全书体量估页数，
        // 再用 foliate 的章节起始比例换算。EPUB 的 size 是未压缩字节数，
        // TXT 的 size 是字符数 —— 单位不同，估算分母也不一样。
        const totalSize: number = (view.book?.sections ?? [])
          .reduce((sum: number, section: any) => sum + (section?.size ?? 0), 0)
        const totalPages = estimateTotalPages(totalSize, format === 'txt' ? 'chars' : 'bytes')
        const fractions: number[] = view.getSectionFractions?.() ?? []
        const realPages = buildPageListIndex(view.book?.pageList)
        // 真实页码锚点：章节下标 → 起始页（只有书自带 pageList 才非空）
        const anchors = new Map<number, number>()
        const collectAnchors = (items: FoliateTocItem[]) => {
          for (const item of items) {
            const page = item.href ? realPages.get(baseHref(item.href)) : undefined
            if (page != null) {
              const idx = view.book?.resolveHref?.(item.href)?.index
              if (typeof idx === 'number' && idx >= 0 && !anchors.has(idx)) {
                anchors.set(idx, page)
              }
            }
            if (item.subitems?.length) collectAnchors(item.subitems)
          }
        }
        collectAnchors(view.book?.toc ?? [])
        if (!cancelled) {
          pageMetaRef.current = { fractions, totalPages, anchors }
          // relocate 早于这一步发生过，页脚要按就绪后的数据补算一次
          recomputePageNow()
        }
        if (!cancelled) {
          setPageOf(() => (href: string) => {
            const real = realPages.get(baseHref(href))
            if (real != null) return { page: String(real), estimated: false }
            const index = view.book?.resolveHref?.(href)?.index
            if (typeof index !== 'number' || index < 0) return null
            const start = fractions[index]
            if (typeof start !== 'number') return null
            return { page: String(pageOfFraction(start, totalPages)), estimated: true }
          })
        }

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
      window.removeEventListener('keydown', onKey)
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
        })
      }
      try {
        // TXT 的 book 对象带有 dispose（revoke 全部章节 blob URL）——
        // 放在 close 之前，确保渲染器持有过的 URL 都被释放
        bookObjRef.current?.dispose?.()
        view?.close()
        view?.remove()
      } catch {
        // 忽略关闭异常
      }
      bookObjRef.current = null
      viewRef.current = null
    }
  }, [book.id, attachAnnotations, detachAnnotations])

  /** 关闭抽屉并把焦点还给书页（× / 蒙层 / Esc / 跳转后都走这里） */
  const closeDrawer = useCallback(() => {
    onTocOpenChange(false)
    containerRef.current?.focus()
  }, [onTocOpenChange])

  /**
   * Esc 的完整判定：浮层 → 目录 → 返回书架。
   * window 与章节 iframe 两处共用，所以把最新一份挂到 ref 上
   * （iframe 那份是在只跑一次的 effect 里绑的，闭包会陈旧）。
   *
   * 这里的值先解构成局部常量：annotations 是每次渲染新建的对象，
   * 直接把 `annotations.xxx` 写进依赖，规则会要求把整个对象加进去，
   * 那样每渲染一次 listener 就要重绑一次。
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
    if (tocOpen) closeDrawer()
    else onBack()
  }, [selection, editing, dismissAnnotation, focusAnnotationOrigin, tocOpen, closeDrawer, onBack])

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

  return (
    <div className={`reader ${ready ? 'ready' : ''}`}>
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
        <span className="reader-percent">{percent}%</span>
      </header>

      {/* 书页渲染区：foliate-view 挂载点（tabable，便于焦点管理） */}
      <div className="reader-stage" ref={containerRef} tabIndex={-1} />

      {/* 页脚页码：和目录行同一套算法，停在章节开头时两边数字一致 */}
      {pageNow && (
        <div className="reader-pagefoot">
          {pageNow.page}
          <span aria-hidden="true"> / </span>
          {pageNow.total}
        </div>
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

      {/* 选区取色胶囊：选中文字即出现，点色落成高亮，点「笔记」直接进编辑 */}
      {selection && (
        <SelectionCapsule
          selection={selection}
          capsuleRef={annotations.capsuleRef}
          onColor={color => {
            lastColorRef.current = color
            void annotations
              .addHighlight(color)
              .finally(() => annotations.focusOrigin())
          }}
          onNote={() => void annotations.addHighlight(lastColorRef.current, true)}
        />
      )}

      {/* 高亮编辑面板：换色 / 写笔记 / 删除。
          key = 标注 id：换一条高亮就整块重置笔记草稿 */}
      {editing && (
        <AnnotationEditor
          key={editing.annotation.id}
          target={editing}
          onChangeColor={color => {
            lastColorRef.current = color
            void annotations.setColor(editing.annotation.id, color)
          }}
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
          pageOf={pageOf}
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
