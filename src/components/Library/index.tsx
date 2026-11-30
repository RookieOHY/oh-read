/**
 * 书架组件：网格展示书籍封面、书名、阅读进度（不展示作者）
 *
 * 交互：
 * - 左键点击 / Enter / 空格 → 打开书籍（切换到阅读视图）
 * - 长按卡片 → 进入选择模式并选中该书（封面右下角出现蓝色 √）
 * - 选择模式下点击卡片 → 切换选中状态
 * - 选择模式下底部浮现胶囊操作条：移出 / 分组 / 置顶（取消置顶）/ 取消
 * - hover 卡片右上角「⋯」→ 书籍信息面板（格式/大小/导入时间/进度等）
 * - 右键卡片 → 上下文菜单（书籍信息 / 选择 / 从书架移除）——符合 macOS 习惯
 * - Esc / 点击空白处 / 「取消」→ 退出选择模式
 * - 文本区固定两行：书名（单行省略）+ 进度百分比（阅读视图返回时刷新）
 *
 * 数据类型：BookMetaLite（不含文件本体的轻量投影），
 * 完整记录由 App 在打开书籍时按 id 单独获取。
 *
 * 内存注意：封面 Blob 通过 object URL 渲染，组件卸载时必须 revoke，
 * 否则位图会一直驻留内存（内存优先约束）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookMetaLite, BookRecord } from '../../core/Book'
import { getBook } from '../../core/Storage'
import { loadAllProgress } from '../../core/progress'
import { loadPinned, savePinned, sortPinnedFirst } from '../../core/pins'
import { Icon } from '../Icons'
import BookInfoModal from './BookInfoModal'

interface Props {
  books: BookMetaLite[]
  /** 点击一本书（App 侧取完整记录后切换到阅读视图） */
  onOpen: (book: BookMetaLite) => void
  /** 删除一本书（App 层做软删除，这里只负责发起） */
  onDelete: (book: BookMetaLite) => void
  /** 分组（分组数据模型尚未落地，由 App 给出提示） */
  onGroup: (books: BookMetaLite[]) => void
}

/** 长按触发时长（毫秒）：短于系统双击间隔，又不会误触 */
const LONG_PRESS_MS = 450
/** 长按期间允许的指针抖动半径（像素） */
const LONG_PRESS_TOLERANCE = 10

/** 单本书卡片：负责封面 object URL 的创建与释放 + 长按判定 */
function BookCard({
  book,
  progress,
  pinned,
  selected,
  selectionMode,
  onOpen,
  onLongPress,
  onToggleSelect,
  onContextMenu,
  onShowInfo,
}: {
  book: BookMetaLite
  /** 全书阅读比例 0~1（undefined 表示从未打开过，不显示进度） */
  progress?: number
  /** 是否已置顶（封面左上角显示图钉标记） */
  pinned: boolean
  /** 是否处于选中状态 */
  selected: boolean
  /** 当前是否已进入选择模式（决定点击语义） */
  selectionMode: boolean
  onOpen: (book: BookMetaLite) => void
  onLongPress: (book: BookMetaLite) => void
  onToggleSelect: (book: BookMetaLite) => void
  onContextMenu: (e: React.MouseEvent, book: BookMetaLite) => void
  /** 打开书籍信息面板（hover 右上角「⋯」） */
  onShowInfo: (book: BookMetaLite) => void
}) {
  const imgRef = useRef<HTMLImageElement>(null)
  /** 当前生效的封面 URL（onError 用它区分"旧 URL 被 revoke"与"真解码失败"） */
  const currentUrlRef = useRef<string | null>(null)
  /** 封面解码失败时退回文字封面，避免破图问号 */
  const [coverFailed, setCoverFailed] = useState(false)

  /** 长按计时器与按下位置 */
  const pressTimerRef = useRef<number | null>(null)
  const pressStartRef = useRef<{ x: number; y: number } | null>(null)
  /** 长按刚触发时吞掉紧随其后的 click，避免刚选中就被取消 */
  const suppressClickRef = useRef(false)

  // 封面 URL 直接在 effect 里写到 DOM 节点上（而不是经 React state 传给 <img src>）：
  // StrictMode 会跑「挂载→清理→再挂载」，若 URL 经 state 传递，第一次清理 revoke 掉的
  // URL 可能恰好被 React 提交给 <img>，浏览器拿到失效 URL 就一直停在"未加载"状态
  // （破图问号）。这里每次 setup 都重新 createObjectURL 并直接赋给 img.src，
  // 保证 <img> 最终拿到的一定是有效 URL；cleanup 再释放。
  useEffect(() => {
    if (!book.cover || !imgRef.current) return
    const url = URL.createObjectURL(book.cover)
    currentUrlRef.current = url
    imgRef.current.src = url
    // 卸载或封面变化时释放 object URL（内存优先约束：位图不驻留）
    return () => {
      URL.revokeObjectURL(url)
      if (currentUrlRef.current === url) currentUrlRef.current = null
    }
  }, [book.cover])

  /** 取消长按（指针抬起 / 移出 / 抖动过大 / 卸载） */
  const cancelLongPress = useCallback(() => {
    if (pressTimerRef.current != null) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    pressStartRef.current = null
  }, [])

  // 卸载时清掉未触发的计时器，避免对已卸载组件 setState
  useEffect(() => cancelLongPress, [cancelLongPress])

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    // 已进入选择模式：单击直接切换，无需长按
    if (selectionMode) return
    suppressClickRef.current = false
    pressStartRef.current = { x: e.clientX, y: e.clientY }
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null
      suppressClickRef.current = true
      onLongPress(book)
    }, LONG_PRESS_MS)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    const start = pressStartRef.current
    if (!start || pressTimerRef.current == null) return
    // 拖动超过容差视为滚动/拖拽，不再触发长按
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_TOLERANCE) {
      cancelLongPress()
    }
  }

  const handleClick = () => {
    // 长按触发后浏览器仍会派发 click：吞掉这一次，避免立刻取消选中
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    if (selectionMode) onToggleSelect(book)
    else onOpen(book)
  }

  // 无封面时用书名首字生成占位封面
  const initial = book.title.charAt(0).toUpperCase()

  return (
    // 卡片用 role="button" 而不是 <button>：内部没有子按钮了，但保留手势语义
    // 更贴近原生书架；键盘 Enter/空格手动实现
    <div
      className={`book-card${selected ? ' selected' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selectionMode ? selected : undefined}
      aria-label={
        selectionMode
          ? `${selected ? '取消选择' : '选择'}《${book.title}》`
          : `打开《${book.title}》`
      }
      title={selectionMode ? book.title : `${book.title}（长按选择）`}
      onClick={handleClick}
      onContextMenu={e => onContextMenu(e, book)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onPointerLeave={cancelLongPress}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (selectionMode) onToggleSelect(book)
          else onOpen(book)
        }
      }}
    >
      <div className="book-cover">
        {book.cover && !coverFailed ? (
          <img
            ref={imgRef}
            alt={book.title}
            loading="lazy"
            onError={() => {
              // StrictMode 清理阶段 revoke 旧 URL 也会触发 error（此时 src 已换成新 URL），
              // 忽略这类"过期错误"，只对当前生效 URL 的失败降级。
              const img = imgRef.current
              if (!img || (currentUrlRef.current && img.src !== currentUrlRef.current)) return
              console.warn(`封面加载失败：《${book.title}》，改用文字封面`)
              setCoverFailed(true)
            }}
          />
        ) : (
          <div className="book-cover-fallback" aria-hidden="true">{initial}</div>
        )}

        {/* 置顶标记：判断"为什么这本书排在最前"的视觉线索（左上角，右上角留给「⋯」） */}
        {pinned && !selected && (
          <span className="book-pin" role="img" aria-label="已置顶">
            <Icon name="pin" size={11} />
          </span>
        )}

        {/* hover 浮现的「⋯」：打开书籍信息面板。
            pointerdown/click 都阻断冒泡，避免触发卡片的长按与打开 */}
        {!selectionMode && (
          <button
            className="book-more"
            title="书籍信息"
            aria-label={`查看《${book.title}》的信息`}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation()
              onShowInfo(book)
            }}
          >
            <Icon name="more" size={16} />
          </button>
        )}

        {/* 选中标记：蓝色圆形 √ 压在封面右下角（对齐 HIG 的多选状态） */}
        {selected && (
          <span className="book-check" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
      </div>
      {/*
       * 文本区固定两行（对齐 Readest 书架网格）：
       *   第一行书名（单行省略），第二行阅读百分比。
       * 作者不展示：书架以封面为主，作者信息留给书籍详情页。
       * 未读时第二行留空占位，保证同一行卡片等高。
       */}
      <div className="book-meta">
        <div className="book-title">{book.title}</div>
        <div className="book-progress">
          {progress != null && progress > 0.001 ? `${Math.round(progress * 100)}%` : ''}
        </div>
      </div>
    </div>
  )
}

export default function Library({ books, onOpen, onDelete, onGroup }: Props) {
  /** 右键菜单状态：定位坐标 + 目标书籍；null 表示菜单关闭 */
  const [menu, setMenu] = useState<{ x: number; y: number; book: BookMetaLite } | null>(null)
  /** 选中的书籍 id 集合；非空即代表处于选择模式 */
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())
  /** 置顶的书籍 id 列表（localStorage 持久化） */
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadPinned())
  /**
   * 进度映射：hash → 全书比例。
   * 用惰性初始化（挂载时读一次）而非 effect——从阅读视图返回书架时
   * Library 会重新挂载，initializer 自然重跑，进度自动刷新。
   */
  const [progressMap] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const p of loadAllProgress()) map[p.hash] = p.overall
    return map
  })

  const clearSelection = useCallback(() => {
    setSelectedIds(prev => (prev.size === 0 ? prev : new Set<string>()))
  }, [])

  /** 书籍信息面板：完整记录按需取（文件大小要读 file.size；只读元数据不读内容） */
  const [info, setInfo] = useState<BookRecord | null>(null)

  const showInfo = useCallback(async (book: BookMetaLite) => {
    setMenu(null)
    try {
      const record = await getBook(book.id)
      if (record) setInfo(record)
    } catch (err) {
      console.warn('读取书籍信息失败：', err)
    }
  }, [])

  /** 置顶写入（胶囊批量操作与信息面板单本操作共用） */
  const applyPin = useCallback((ids: string[], pin: boolean) => {
    const next = pin
      ? [...new Set([...pinnedIds, ...ids])]
      : pinnedIds.filter(id => !ids.includes(id))
    savePinned(next)
    setPinnedIds(next)
  }, [pinnedIds])

  const toggleSelect = useCallback((book: BookMetaLite) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(book.id)) next.delete(book.id)
      else next.add(book.id)
      return next
    })
  }, [])

  /** 长按进入选择模式：选中该本，并关掉可能残留的右键菜单 */
  const startSelection = useCallback((book: BookMetaLite) => {
    setSelectedIds(prev => new Set(prev).add(book.id))
    setMenu(null)
  }, [])

  // 菜单打开期间：点击任意位置 / 改变窗口大小 / 按 Esc 都会关闭
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null)
    }
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  /** 当前选中的书籍（按书架顺序，动作以它们为目标） */
  const selectedBooks = useMemo(
    () => books.filter(book => selectedIds.has(book.id)),
    [books, selectedIds],
  )
  /** 选中项非空才算处于选择模式（书籍被外部移除后自动退出） */
  const selectionMode = selectedBooks.length > 0
  /** 全部选中项都已置顶时，按钮语义变成「取消置顶」 */
  const allSelectedPinned =
    selectedBooks.length > 0 && selectedBooks.every(book => pinnedIds.includes(book.id))

  /** 书架显示顺序：置顶优先，组内保持原有顺序 */
  const orderedBooks = useMemo(() => sortPinnedFirst(books, pinnedIds), [books, pinnedIds])

  // 选择模式下 Esc 退出（独立监听，避免和菜单状态耦合）
  useEffect(() => {
    if (!selectionMode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectionMode, clearSelection])

  const handleRemoveSelected = () => {
    for (const book of selectedBooks) onDelete(book)
    clearSelection()
  }

  const handleGroupSelected = () => {
    onGroup(selectedBooks)
    clearSelection()
  }

  const handleTogglePin = () => {
    applyPin(selectedBooks.map(book => book.id), !allSelectedPinned)
    clearSelection()
  }

  return (
    <div
      className="shelf"
      role="grid"
      aria-label="书架"
      onClick={e => {
        // 点击空白处退出选择模式（卡片冒泡上来的事件 target 不是容器本身）
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('shelf-grid')) {
          clearSelection()
        }
      }}
    >
      <div className="shelf-grid">
        {orderedBooks.map(book => (
          <BookCard
            key={book.id}
            book={book}
            progress={progressMap[book.hash]}
            pinned={pinnedIds.includes(book.id)}
            selected={selectedIds.has(book.id)}
            selectionMode={selectionMode}
            onOpen={onOpen}
            onLongPress={startSelection}
            onToggleSelect={toggleSelect}
            onContextMenu={(e, target) => {
              // 阻止浏览器默认菜单，改用自定义上下文菜单
              e.preventDefault()
              setMenu({ x: e.clientX, y: e.clientY, book: target })
            }}
            onShowInfo={showInfo}
          />
        ))}
      </div>

      {/* 选择模式操作条：底部居中的胶囊（移出 / 分组 / 置顶 / 取消） */}
      {selectedBooks.length > 0 && (
        <div
          className="selection-bar"
          role="toolbar"
          aria-label={`已选择 ${selectedBooks.length} 本`}
        >
          <button className="selection-action danger" onClick={handleRemoveSelected}>
            <Icon name="trash" size={18} />
            <span>移出</span>
          </button>
          <button className="selection-action" onClick={handleGroupSelected}>
            <Icon name="folder" size={18} />
            <span>分组</span>
          </button>
          <button className="selection-action" onClick={handleTogglePin}>
            <Icon name={allSelectedPinned ? 'pinOff' : 'pin'} size={18} />
            <span>{allSelectedPinned ? '取消置顶' : '置顶'}</span>
          </button>
          <button className="selection-action" onClick={clearSelection}>
            <Icon name="close" size={18} />
            <span>取消</span>
          </button>
        </div>
      )}

      {/* 右键上下文菜单（macOS 风格：毛玻璃 + 蓝色高亮） */}
      {menu && (
        <div className="context-menu" style={{ left: menu.x, top: menu.y }}>
          <button onClick={() => void showInfo(menu.book)}>书籍信息</button>
          <button
            onClick={() => {
              startSelection(menu.book)
              setMenu(null)
            }}
          >
            选择
          </button>
          <button
            onClick={() => {
              onDelete(menu.book)
              setMenu(null)
            }}
          >
            从书架移除
          </button>
        </div>
      )}

      {/* 书籍信息面板（hover「⋯」/ 右键菜单触发） */}
      {info && (
        <BookInfoModal
          book={info}
          progress={progressMap[info.hash]}
          onClose={() => setInfo(null)}
        />
      )}
    </div>
  )
}
