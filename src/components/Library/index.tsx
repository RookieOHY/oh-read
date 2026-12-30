/**
 * 书架组件
 *
 * 布局：
 *   - 顶部标题 + 视图切换（封面网格 / 列表）
 *   - 阅读概览：继续阅读主卡片 + 本周阅读 / 累计阅读统计（A 方案主结构）
 *   - 筛选胶囊：全部 / 在读 / 读完 / 未读
 *   - 全部书籍：封面网格、列表，或随封面主色变化的卡片视图
 *
 * 交互：
 * - 左键点击 / Enter / 空格 → 打开书籍（切换到阅读视图）
 * - 长按卡片 → 进入选择模式并选中该书（封面右下角出现品牌紫 √）
 * - 选择模式下点击卡片 → 切换选中状态
 * - 选择模式下底部浮现胶囊操作条：移出 / 分组 / 置顶（取消置顶）/ 取消
 * - hover 卡片右上角「⋯」→ 书籍信息面板（格式/大小/导入时间/进度等）
 * - 右键卡片 → 上下文菜单（置顶 / 书籍详情 / 分享日票 / 多选 / 评星 / 删除）——符合 macOS 习惯
 * - Esc / 点击空白处 / 「取消」→ 退出选择模式
 * - 卡片文本区固定两行：书名（单行省略）+ 进度百分比（阅读视图返回时刷新）
 *
 * 数据类型：BookMetaLite（不含文件本体的轻量投影），
 * 完整记录由 App 在打开书籍时按 id 单独获取。
 *
 * 内存注意：封面 Blob 通过 object URL 渲染，组件卸载时必须 revoke，
 * 否则位图会一直驻留内存（内存优先约束）。
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { BookMetaLite, BookRecord } from '../../core/Book'
import { getBook } from '../../core/Storage'
import { FINISHED_PROGRESS_THRESHOLD, loadAllProgress } from '../../core/progress'
import { formatPercent, formatReadingTime } from '../../core/format'
import {
  loadAllStats,
  loadBookStats,
  loadDailyStats,
  weeklyReading,
  type BookReadingStats,
  type DailyReadingStats,
} from '../../core/readingStats'
import {
  bookReadingStatus,
  filterBooksByStatus,
  loadLibraryView,
  saveLibraryView,
  type LibraryFilter,
  type LibraryView,
} from '../../core/libraryView'
import { loadPinned, savePinned, sortPinnedFirst } from '../../core/pins'
import {
  loadBookReviews,
  saveBookReviews,
  STAR_RATINGS,
  upsertBookReview,
  type BookReview,
  type BookReviewMap,
  type StarRating,
} from '../../core/bookReviews'
import {
  buildCoverBackdrop,
  DEFAULT_COVER_PALETTE,
  type CoverPalette,
} from '../../core/coverPalette'
import {
  bookSpineSeed,
  resolveContentLength,
  spineFootprint,
  spineGeometry,
  spinePose,
} from '../../core/spineGeometry'
import { formatStampDate, loadStampStyle, type StampStyleId } from '../../core/stampStyle'
import { postageStampFor } from '../../core/postageStamp'
import { Icon } from '../Icons'
import BookCover from '../BookCover'
import PostageStamp from './PostageStamp'
import BookInfoModal from './BookInfoModal'
import BookReviewModal from './BookReviewModal'
import BookTicketModal from './BookTicketModal'

interface Props {
  books: BookMetaLite[]
  /** 点击一本书（App 侧取完整记录后切换到阅读视图） */
  onOpen: (book: BookMetaLite) => void
  /** 删除一本书（App 层做软删除，这里只负责发起） */
  onDelete: (book: BookMetaLite) => void
  /** 分组（分组数据模型尚未落地，由 App 给出提示） */
  onGroup: (books: BookMetaLite[]) => void
  /** 轻量操作提示（保存评分后反馈） */
  onNotify: (message: string) => void
}

/** 长按触发时长（毫秒）：短于系统双击间隔，又不会误触 */
const LONG_PRESS_MS = 450
/** 长按期间允许的指针抖动半径（像素） */
const LONG_PRESS_TOLERANCE = 10
/** 顶部轮播封面切换时长，和 styles.css 中的动画时长保持一致 */
const HERO_SLIDE_MS = 280

const FILTER_OPTIONS: { value: LibraryFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'reading', label: '在读' },
  { value: 'finished', label: '读完' },
  { value: 'unread', label: '未读' },
]

const STATUS_LABEL = {
  unread: '未读',
  reading: '在读',
  finished: '已读完',
} as const

/**
 * 卡片 / 列表行的长按选择手势。
 * 选择模式下不启动长按（单击直接切换选中）；长按触发后的那次 click 被吞掉。
 */
function useLongPressSelection(selectionMode: boolean, onLongPress: () => void) {
  const pressTimerRef = useRef<number | null>(null)
  const pressStartRef = useRef<{ x: number; y: number } | null>(null)
  const suppressClickRef = useRef(false)

  const cancel = useCallback(() => {
    if (pressTimerRef.current != null) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    pressStartRef.current = null
  }, [])

  // 卸载时清掉未触发的计时器，避免对已卸载组件 setState
  useEffect(() => cancel, [cancel])

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    // 已进入选择模式：单击直接切换，无需长按
    if (selectionMode) return
    suppressClickRef.current = false
    pressStartRef.current = { x: e.clientX, y: e.clientY }
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null
      suppressClickRef.current = true
      onLongPress()
    }, LONG_PRESS_MS)
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const start = pressStartRef.current
    if (!start || pressTimerRef.current == null) return
    // 拖动超过容差视为滚动/拖拽，不再触发长按
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_TOLERANCE) {
      cancel()
    }
  }

  /** 返回 true 表示这次 click 来自刚触发过的长按，应被吞掉 */
  const consumeSuppressedClick = () => {
    if (!suppressClickRef.current) return false
    suppressClickRef.current = false
    return true
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    consumeSuppressedClick,
  }
}

/** 单本书卡片：负责长按判定 + 封面叠加元素（置顶 / 更多 / 进度线 / 选中） */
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
  const press = useLongPressSelection(selectionMode, () => onLongPress(book))

  const handleClick = () => {
    if (press.consumeSuppressedClick()) return
    if (selectionMode) onToggleSelect(book)
    else onOpen(book)
  }

  const hasProgress = progress != null && progress > 0.001
  const percent = hasProgress ? Math.min(100, Math.round(progress * 100)) : 0

  return (
    // 卡片用 role="button"：键盘 Enter/空格手动实现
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
      onPointerDown={press.onPointerDown}
      onPointerMove={press.onPointerMove}
      onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel}
      onPointerLeave={press.onPointerLeave}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (selectionMode) onToggleSelect(book)
          else onOpen(book)
        }
      }}
    >
      <BookCover book={book} alt={book.title}>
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

        {/* 选中标记：品牌紫圆形 √ 压在封面右下角（对齐 HIG 的多选状态） */}
        {selected && (
          <span className="book-check" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
      </BookCover>
      {/*
       * 文本区固定两行（对齐 Readest 书架网格）：
       *   第一行书名（单行省略），第二行阅读百分比。
       * 作者不展示：书架以封面为主，作者信息留给书籍详情页 / 列表视图。
       * 未读时第二行留空占位，保证同一行卡片等高。
       */}
      <div className="book-meta">
        <div className="book-title">{book.title}</div>
        <div className="book-progress">{hasProgress ? `${percent}%` : ''}</div>
      </div>
    </div>
  )
}

/** 卡片视图：参考信息卡结构，上方书名与作者，下方状态、进度和圆环 */
function BookFeatureCard({
  book,
  progress,
  finishedAt,
  pinned,
  selected,
  selectionMode,
  stampStyle,
  onOpen,
  onLongPress,
  onToggleSelect,
  onContextMenu,
  onShowInfo,
}: {
  book: BookMetaLite
  progress?: number
  /** 首次读完时间（旧数据回落到进度更新时间） */
  finishedAt?: number
  pinned: boolean
  selected: boolean
  selectionMode: boolean
  stampStyle: StampStyleId
  onOpen: (book: BookMetaLite) => void
  onLongPress: (book: BookMetaLite) => void
  onToggleSelect: (book: BookMetaLite) => void
  onContextMenu: (e: React.MouseEvent, book: BookMetaLite) => void
  onShowInfo: (book: BookMetaLite) => void
}) {
  const press = useLongPressSelection(selectionMode, () => onLongPress(book))
  const [palette, setPalette] = useState<CoverPalette>(DEFAULT_COVER_PALETTE)
  /** 封面主色提取完成后再淡入，避免卡片先闪一下品牌紫再跳到主色 */
  const [paletteReady, setPaletteReady] = useState(false)
  const ringGradientId = `feature-ring-${useId().replace(/:/g, '')}`
  const status = bookReadingStatus(progress)
  const hasProgress = progress != null && progress > 0.001
  const percent = hasProgress ? Math.min(100, Math.round(progress * 100)) : 0
  const finishedDate = status === 'finished' && finishedAt ? formatStampDate(finishedAt) : ''
  /** 读完纪念邮票：按书籍 hash 稳定生成，同一本书永远是同一枚 */
  const postageStamp = useMemo(() => postageStampFor(book.hash), [book.hash])

  const handleClick = () => {
    if (press.consumeSuppressedClick()) return
    if (selectionMode) onToggleSelect(book)
    else onOpen(book)
  }

  return (
    <div
      className={`feature-card${selected ? ' selected' : ''}${paletteReady ? ' palette-ready' : ''}`}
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
      onPointerDown={press.onPointerDown}
      onPointerMove={press.onPointerMove}
      onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel}
      onPointerLeave={press.onPointerLeave}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (selectionMode) onToggleSelect(book)
          else onOpen(book)
        }
      }}
    >
      <div
        className="feature-card-tone"
        style={{ background: buildCoverBackdrop(palette) }}
        aria-hidden="true"
      />
      <div className="feature-card-head">
        <div className="feature-card-title" title={book.title}>{book.title}</div>
        <div className="feature-card-author">
          <span className="feature-card-by">作者</span>
          <span title={book.author || '未知作者'}>{book.author || '未知作者'}</span>
        </div>
      </div>

      <BookCover
        book={book}
        alt={book.title}
        className="feature-card-cover"
        onPalette={value => {
          setPalette(value)
          setPaletteReady(true)
        }}
      >
        {pinned && !selected && (
          <span className="book-pin" role="img" aria-label="已置顶">
            <Icon name="pin" size={11} />
          </span>
        )}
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
        {selected && (
          <span className="book-check" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
      </BookCover>

      <div className="feature-card-foot">
        <div className="feature-card-progress-copy">
          <div className="feature-card-status">
            {status === 'finished' ? (
              <span
                className="feature-card-philately"
                data-style={stampStyle}
                role="img"
                aria-label={
                  finishedDate ? `${STATUS_LABEL[status]}，${finishedDate}` : STATUS_LABEL[status]
                }
              >
                <span className="feature-card-philately-pair" aria-hidden="true">
                  <PostageStamp spec={postageStamp} className="feature-card-postage" />
                  <span className="feature-card-stamp-group" data-style={stampStyle}>
                    <span className="feature-card-stamp" data-style={stampStyle}>
                      <span aria-hidden="true">读毕</span>
                    </span>
                  </span>
                  <span className="feature-card-cancel" aria-hidden="true">
                    <svg viewBox="0 0 24 20" fill="none">
                      <path
                        d="M0 4.4Q3 2.2 6 4.4T12 4.4T18 4.4T24 4.4M0 8.6Q3 6.4 6 8.6T12 8.6T18 8.6T24 8.6M0 12.8Q3 10.6 6 12.8T12 12.8T18 12.8T24 12.8M0 17Q3 14.8 6 17T12 17T18 17T24 17"
                        stroke="currentColor"
                        strokeWidth="1.05"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </span>
                {finishedDate && (
                  <span className="feature-card-stamp-date" aria-hidden="true">
                    {finishedDate}
                  </span>
                )}
              </span>
            ) : (
              <span>{STATUS_LABEL[status]}</span>
            )}
          </div>
          <div className="feature-card-percent">
            {percent}
            <span className="feature-card-percent-unit">%</span>
          </div>
        </div>
        <div className="feature-card-ring" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <defs>
              <linearGradient id={ringGradientId} x1="12" y1="4" x2="36" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="0.72" />
              </linearGradient>
            </defs>
            <circle className="feature-card-ring-track" cx="24" cy="24" r="19" />
            <circle
              className="feature-card-ring-value"
              cx="24"
              cy="24"
              r="19"
              pathLength="100"
              strokeDasharray={`${percent} ${100 - percent}`}
              stroke={percent > 0 ? `url(#${ringGradientId})` : 'none'}
              transform="rotate(-90 24 24)"
            />
          </svg>
        </div>
      </div>
    </div>
  )
}

/** 书脊尺寸与配色种子：同一本书在不同窗口宽度下保持稳定 */
function spineShape(book: BookMetaLite) {
  const seed = bookSpineSeed(book.hash)
  const { width, height } = spineGeometry(seed, resolveContentLength(book))
  const pose = spinePose(seed)
  const titleLength = Array.from(book.title).length
  const fontSize =
    titleLength > 16 ? 10.5 : titleLength > 10 ? 11.5 : Math.min(13, Math.max(11, width * 0.34))
  return { width, height, fontSize, hue: seed % 360, pose }
}

/** 书架视图：把封面裁成竖立书脊，书名直接排在书脊正面 */
function BookSpine({
  book,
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
  pinned: boolean
  selected: boolean
  selectionMode: boolean
  onOpen: (book: BookMetaLite) => void
  onLongPress: (book: BookMetaLite) => void
  onToggleSelect: (book: BookMetaLite) => void
  onContextMenu: (e: React.MouseEvent, book: BookMetaLite) => void
  onShowInfo: (book: BookMetaLite) => void
}) {
  const press = useLongPressSelection(selectionMode, () => onLongPress(book))
  const shape = spineShape(book)
  const footprint = spineFootprint(shape, shape.pose)
  const fallen = shape.pose.kind === 'fallen'
  const fallbackBackground = `linear-gradient(155deg, hsl(${shape.hue} 42% 42%), hsl(${shape.hue} 34% 20%))`

  const handleClick = () => {
    if (press.consumeSuppressedClick()) return
    if (selectionMode) onToggleSelect(book)
    else onOpen(book)
  }

  return (
    <div
      className={`shelf-spine-item${selected ? ' selected' : ''}${fallen ? ' fallen' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selectionMode ? selected : undefined}
      aria-label={
        selectionMode
          ? `${selected ? '取消选择' : '选择'}《${book.title}》`
          : `打开《${book.title}》`
      }
      title={selectionMode ? book.title : `${book.title}（长按选择）`}
      style={{
        width: footprint.itemWidth,
        marginRight: shape.pose.gap,
      }}
      onClick={handleClick}
      onContextMenu={e => onContextMenu(e, book)}
      onPointerDown={press.onPointerDown}
      onPointerMove={press.onPointerMove}
      onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel}
      onPointerLeave={press.onPointerLeave}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (selectionMode) onToggleSelect(book)
          else onOpen(book)
        }
      }}
    >
      <div
        className="shelf-spine-frame"
        style={{
          left: footprint.frameLeft,
          width: shape.width,
          height: shape.height,
          transformOrigin: footprint.transformOrigin,
          transform: `rotate(${footprint.rotation}deg)`,
        }}
      >
        <div className="shelf-spine" style={{ background: fallbackBackground }}>
          <BookCover book={book} alt="" className="shelf-spine-art" />
          <span className="shelf-spine-title" style={{ fontSize: shape.fontSize }}>
            {book.title}
          </span>

          {selected && (
            <span className="shelf-spine-check" aria-hidden="true">
              <Icon name="check" size={11} />
            </span>
          )}
          {!selected && pinned && (
            <span className="shelf-spine-pin" role="img" aria-label="已置顶">
              <Icon name="pin" size={9} />
            </span>
          )}
        </div>

        {!selectionMode && (
          <button
            className="book-more shelf-spine-more"
            title="书籍信息"
            aria-label={`查看《${book.title}》的信息`}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation()
              onShowInfo(book)
            }}
          >
            <Icon name="more" size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

/** 列表视图的单行书籍 */
function BookRow({
  book,
  progress,
  stats,
  review,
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
  progress?: number
  stats?: BookReadingStats
  /** 已保存的评星；有评分时在书名列右侧显示星星 */
  review?: BookReview
  pinned: boolean
  selected: boolean
  selectionMode: boolean
  onOpen: (book: BookMetaLite) => void
  onLongPress: (book: BookMetaLite) => void
  onToggleSelect: (book: BookMetaLite) => void
  onContextMenu: (e: React.MouseEvent, book: BookMetaLite) => void
  onShowInfo: (book: BookMetaLite) => void
}) {
  const press = useLongPressSelection(selectionMode, () => onLongPress(book))
  const status = bookReadingStatus(progress)
  const percent = progress != null && progress > 0.001 ? Math.min(100, Math.round(progress * 100)) : 0

  const handleClick = () => {
    if (press.consumeSuppressedClick()) return
    if (selectionMode) onToggleSelect(book)
    else onOpen(book)
  }

  return (
    <div
      className={`book-row${selected ? ' selected' : ''}`}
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
      onPointerDown={press.onPointerDown}
      onPointerMove={press.onPointerMove}
      onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel}
      onPointerLeave={press.onPointerLeave}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (selectionMode) onToggleSelect(book)
          else onOpen(book)
        }
      }}
    >
      <div className="book-row-main">
        <BookCover book={book} alt={book.title} className="book-cover-mini">
          {selected && (
            <span className="book-check book-check-mini" aria-hidden="true">
              <Icon name="check" size={11} />
            </span>
          )}
        </BookCover>
        <div className="book-row-info">
          <div className="book-row-title">
            {pinned && !selectionMode && (
              <span className="book-row-pin" title="已置顶">
                <Icon name="pin" size={12} />
              </span>
            )}
            <span className="book-row-name" title={book.title}>{book.title}</span>
          </div>
          <div className="book-row-author">{book.author || '未知作者'}</div>
        </div>
      </div>
      <div
        className="book-row-rating"
        role={review ? 'img' : undefined}
        aria-label={review ? `已评 ${review.stars} 星` : undefined}
        title={review ? `已评 ${review.stars} 星` : undefined}
      >
        {review &&
          STAR_RATINGS.map(n => (
            <span key={n} className={n <= review.stars ? 'on' : undefined}>
              <Icon name="star" size={13} strokeWidth={1.4} />
            </span>
          ))}
      </div>
      <div className="book-row-progress">
        <div className="progress-track">
          <i style={{ width: `${percent}%` }} />
        </div>
        <span className="book-row-percent">{formatPercent(progress)}</span>
      </div>
      <div className="book-row-status">
        <span className={`status-badge ${status}`}>{STATUS_LABEL[status]}</span>
      </div>
      <div className="book-row-time">{formatReadingTime(stats?.totalSeconds)}</div>
      {selectionMode ? (
        <span className="book-row-more-spacer" aria-hidden="true" />
      ) : (
        <button
          className="book-row-more"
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
    </div>
  )
}

export default function Library({ books, onOpen, onDelete, onGroup, onNotify }: Props) {
  /** 右键菜单状态：定位坐标 + 目标书籍；null 表示菜单关闭 */
  const [menu, setMenu] = useState<{ x: number; y: number; book: BookMetaLite } | null>(null)
  /** 选中的书籍 id 集合；非空即代表处于选择模式 */
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())
  /** 置顶的书籍 id 列表（localStorage 持久化） */
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadPinned())
  /** 读完书籍的评分与短评（localStorage 持久化） */
  const [reviews, setReviews] = useState<BookReviewMap>(() => loadBookReviews())
  /** 正在评分 / 写评论的书；非空时显示评分弹窗 */
  const [reviewBook, setReviewBook] = useState<BookMetaLite | null>(null)
  /** 正在生成日票的书；非空时显示日票弹窗 */
  const [ticketBook, setTicketBook] = useState<BookMetaLite | null>(null)
  /** 书架展示方式：封面网格 / 列表 / 卡片 / 书架（localStorage 记忆） */
  const [view, setView] = useState<LibraryView>(() => loadLibraryView())
  /** 卡片视图已读章印的样式（设置页可选，localStorage 记忆） */
  const [stampStyle] = useState<StampStyleId>(() => loadStampStyle())
  /** 当前筛选 */
  const [filter, setFilter] = useState<LibraryFilter>('all')
  /** 顶部封面轮播的当前下标（默认 0 = 最近在读 / 第一本） */
  const [heroIndex, setHeroIndex] = useState(0)
  /** 每本封面提取出的环境主色；只存三色字符串，不驻留图片位图 */
  const [heroPalettes, setHeroPalettes] = useState<Record<string, CoverPalette>>({})
  /** 切换期间继续留在舞台上的旧中央封面，用于完成滑向侧边的动画 */
  const [heroSlide, setHeroSlide] = useState<{
    book: BookMetaLite
    dir: 1 | -1
    id: number
  } | null>(null)
  const heroAnimatingRef = useRef(false)
  const heroSlideTimerRef = useRef<number | null>(null)
  const heroSlideSeqRef = useRef(0)
  /** 轮播拖动状态：记录按下位置，松手时按水平位移切换 */
  const heroDragRef = useRef<{ x: number } | null>(null)
  /** 刚完成拖动切换时吞掉紧随其后的 click，避免误开书籍 */
  const heroSwipedRef = useRef(false)

  useEffect(() => {
    return () => {
      if (heroSlideTimerRef.current != null) {
        window.clearTimeout(heroSlideTimerRef.current)
      }
    }
  }, [])

  const rememberHeroPalette = useCallback((hash: string, palette: CoverPalette) => {
    setHeroPalettes(previous => {
      const current = previous[hash]
      if (
        current &&
        current.top === palette.top &&
        current.mid === palette.mid &&
        current.bottom === palette.bottom
      ) {
        return previous
      }
      return { ...previous, [hash]: palette }
    })
  }, [])
  /**
   * 进度映射：hash → 全书比例；读完日期映射：hash → 首次读完时间。
   * 用惰性初始化（挂载时读一次）而非 effect——从阅读视图返回书架时
   * Library 会重新挂载，initializer 自然重跑，进度自动刷新。
   * 旧版已读完记录没有 finishedAt 时，用最后更新时间作为日期章。
   */
  const [{ progressMap, finishedAtMap }] = useState(() => {
    const progress: Record<string, number> = {}
    const finishedAt: Record<string, number> = {}
    for (const p of loadAllProgress()) {
      progress[p.hash] = p.overall
      if (p.finishedAt) finishedAt[p.hash] = p.finishedAt
      else if (p.overall >= FINISHED_PROGRESS_THRESHOLD) finishedAt[p.hash] = p.updatedAt
    }
    return { progressMap: progress, finishedAtMap: finishedAt }
  })
  /**
   * 阅读统计（每本累计 + 全局每日）。
   * 首屏先惰性读一次，挂载后再异步刷新一次：从阅读页返回时，
   * Library 的渲染早于 ReaderView 卸载 cleanup 的最后一次落盘，
   * 不在挂载后重读会拿不到刚才那一小段阅读时长。
   */
  const [statsMap, setStatsMap] = useState<Record<string, BookReadingStats>>(() => loadAllStats())
  const [dailyStats, setDailyStats] = useState<DailyReadingStats>(() => loadDailyStats())
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStatsMap(loadAllStats())
      setDailyStats(loadDailyStats())
    }, 0)
    return () => window.clearTimeout(timer)
  }, [books])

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

  /** 置顶写入（胶囊批量操作与右键菜单共用） */
  const applyPin = useCallback((ids: string[], pin: boolean) => {
    const next = pin
      ? [...new Set([...pinnedIds, ...ids])]
      : pinnedIds.filter(id => !ids.includes(id))
    savePinned(next)
    setPinnedIds(next)
  }, [pinnedIds])

  /** 打开评分弹窗（仅已读完的书会露出入口） */
  const openReview = useCallback((book: BookMetaLite) => {
    setMenu(null)
    setReviewBook(book)
  }, [])

  /** 打开分享日票弹窗（任意书籍都可用） */
  const openTicket = useCallback((book: BookMetaLite) => {
    setMenu(null)
    setTicketBook(book)
  }, [])

  /** 提交评分与评论：覆盖保存后关闭弹窗并给出反馈 */
  const handleSaveReview = useCallback(
    (stars: StarRating, comment: string) => {
      if (!reviewBook) return
      const next = upsertBookReview(reviews, reviewBook.id, stars, comment)
      saveBookReviews(next)
      setReviews(next)
      const title = reviewBook.title
      setReviewBook(null)
      onNotify(`已保存《${title}》的 ${stars} 星评分`)
    },
    [reviewBook, reviews, onNotify],
  )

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

  /** 各状态数量（筛选胶囊用） */
  const counts = useMemo(() => {
    const result = { all: orderedBooks.length, reading: 0, finished: 0, unread: 0 }
    for (const book of orderedBooks) {
      result[bookReadingStatus(progressMap[book.hash])]++
    }
    return result
  }, [orderedBooks, progressMap])

  /** 当前筛选后的书籍（保持置顶优先顺序） */
  const visibleBooks = useMemo(
    () => filterBooksByStatus(orderedBooks, progressMap, filter),
    [orderedBooks, progressMap, filter],
  )

  /**
   * 顶部封面轮播的书单：
   *   在读（按最近阅读时间倒序）→ 已读完（按最近阅读时间倒序）→ 未读（按导入时间倒序）。
   * 第一本就是「继续阅读」的默认焦点；没有在读时自然落到已读完 / 第一本未读。
   */
  const heroBooks = useMemo(() => {
    const rank = (book: BookMetaLite) => {
      const status = bookReadingStatus(progressMap[book.hash])
      return status === 'reading' ? 0 : status === 'finished' ? 1 : 2
    }
    return [...orderedBooks].sort((a, b) => {
      const ra = rank(a)
      const rb = rank(b)
      if (ra !== rb) return ra - rb
      if (ra < 2) {
        return (statsMap[b.hash]?.lastReadAt ?? 0) - (statsMap[a.hash]?.lastReadAt ?? 0)
      }
      return b.addedAt - a.addedAt
    })
  }, [orderedBooks, progressMap, statsMap])

  const weekly = useMemo(() => weeklyReading(dailyStats), [dailyStats])
  const totalSeconds = useMemo(
    () => Object.values(dailyStats).reduce((sum, seconds) => sum + seconds, 0),
    [dailyStats],
  )
  /** 有阅读记录的天数（累计阅读卡的副信息，避免和筛选胶囊的在读/未读计数重复） */
  const activeDays = useMemo(
    () => Object.values(dailyStats).filter(seconds => seconds > 0).length,
    [dailyStats],
  )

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

  const changeView = (next: LibraryView) => {
    if (next === view) return
    setView(next)
    saveLibraryView(next)
  }

  const changeFilter = (next: LibraryFilter) => {
    if (next !== filter) {
      setFilter(next)
      clearSelection()
    }
  }

  const heroIdx = heroBooks.length > 0 ? Math.min(heroIndex, heroBooks.length - 1) : 0
  const heroBook = heroBooks[heroIdx] ?? null
  /*
   * 两侧相邻封面：>=3 本时首尾循环；只有 2 本时不循环 ——
   * 否则左右两侧会露出同一本书，所以到边界时只保留有相邻书的一侧。
   */
  const heroLoops = heroBooks.length >= 3
  const canHeroPrev = heroBooks.length > 1 && (heroLoops || heroIdx > 0)
  const canHeroNext = heroBooks.length > 1 && (heroLoops || heroIdx < heroBooks.length - 1)
  const heroPrev = canHeroPrev
    ? heroBooks[(heroIdx - 1 + heroBooks.length) % heroBooks.length]
    : null
  const heroNext = canHeroNext ? heroBooks[(heroIdx + 1) % heroBooks.length] : null
  const heroStatus = heroBook ? bookReadingStatus(progressMap[heroBook.hash]) : 'unread'
  const heroStats = heroBook ? statsMap[heroBook.hash] : undefined
  const heroPercent =
    heroBook && continueBookProgress(progressMap[heroBook.hash]) > 0
      ? Math.min(100, Math.round((progressMap[heroBook.hash] ?? 0) * 100))
      : 0
  const heroButtonLabel =
    heroStatus === 'reading' ? '继续阅读' : heroStatus === 'finished' ? '再次阅读' : '开始阅读'
  const heroPalette = heroBook
    ? heroPalettes[heroBook.hash] ?? DEFAULT_COVER_PALETTE
    : DEFAULT_COVER_PALETTE

  const transitionHero = (target: number, dir: 1 | -1) => {
    if (heroBooks.length <= 1 || target === heroIdx || heroAnimatingRef.current) return false
    if (target < 0 || target >= heroBooks.length) return false
    if (!heroBook) return false

    heroAnimatingRef.current = true
    const seq = ++heroSlideSeqRef.current
    setHeroSlide({ book: heroBook, dir, id: seq })
    setHeroIndex(target)
    if (heroSlideTimerRef.current != null) {
      window.clearTimeout(heroSlideTimerRef.current)
    }
    heroSlideTimerRef.current = window.setTimeout(() => {
      heroSlideTimerRef.current = null
      if (heroSlideSeqRef.current !== seq) return
      setHeroSlide(null)
      heroAnimatingRef.current = false
    }, HERO_SLIDE_MS)
    return true
  }

  const stepHero = (delta: -1 | 1) => {
    if (heroBooks.length <= 1) return false
    const target = heroLoops
      ? (heroIdx + delta + heroBooks.length) % heroBooks.length
      : heroIdx + delta
    if (!heroLoops && (target < 0 || target >= heroBooks.length)) return false
    return transitionHero(target, delta)
  }

  const weekDiff = weekly.totalSeconds - weekly.previousWeekSeconds
  const weeklyCompare =
    weekly.previousWeekSeconds > 0
      ? weekDiff === 0
        ? '与上周持平'
        : `较上周 ${weekDiff > 0 ? '+' : '-'}${formatReadingTime(Math.abs(weekDiff))}`
      : weekly.totalSeconds > 0
        ? '本周开始阅读'
        : '还没有阅读记录'
  const weekMax = Math.max(1, ...weekly.days.map(day => day.seconds))
  const weeklyText =
    weekly.totalSeconds > 0 ? formatReadingTime(weekly.totalSeconds) : '0 分钟'
  const totalText = totalSeconds > 0 ? formatReadingTime(totalSeconds) : '0 分钟'

  return (
    <div
      className="shelf"
      role="region"
      aria-label="书架"
      onClick={e => {
        // 点击空白处退出选择模式（卡片/列表行冒泡上来的事件 target 不是容器本身）
        const target = e.target as HTMLElement
        if (
          target === e.currentTarget ||
          target.classList.contains('shelf-grid') ||
          target.classList.contains('shelf-feature-grid') ||
          target.classList.contains('shelf-books') ||
          target.classList.contains('book-list-body') ||
          target.classList.contains('shelf-empty')
        ) {
          clearSelection()
        }
      }}
    >
      <div className="library-head">
        <div className="library-heading">
          <h1>书架</h1>
        </div>
        <div className="view-toggle" role="group" aria-label="视图切换">
          <button
            type="button"
            className={view === 'grid' ? 'active' : ''}
            aria-pressed={view === 'grid'}
            title="封面视图"
            aria-label="封面视图"
            onClick={() => changeView('grid')}
          >
            <Icon name="grid" size={16} />
          </button>
          <button
            type="button"
            className={view === 'list' ? 'active' : ''}
            aria-pressed={view === 'list'}
            title="列表视图"
            aria-label="列表视图"
            onClick={() => changeView('list')}
          >
            <Icon name="list" size={16} />
          </button>
          <button
            type="button"
            className={view === 'cards' ? 'active' : ''}
            aria-pressed={view === 'cards'}
            title="卡片视图"
            aria-label="卡片视图"
            onClick={() => changeView('cards')}
          >
            <Icon name="displayCard" size={16} />
          </button>
          <button
            type="button"
            className={view === 'shelf' ? 'active' : ''}
            aria-pressed={view === 'shelf'}
            title="书架视图"
            aria-label="书架视图"
            onClick={() => changeView('shelf')}
          >
            <Icon name="shelf" size={16} />
          </button>
        </div>
      </div>

      {/* 阅读概览：继续阅读 + 本周 / 累计统计（A 方案主结构） */}
      {books.length > 0 && (
        <section className="shelf-bento" aria-label="阅读概览">
        {heroBook && (
          <div
            className={`continue-card hero${selectionMode ? ' disabled' : ''}`}
            role="region"
            aria-roledescription="carousel"
            aria-label="继续阅读"
            style={{ background: buildCoverBackdrop(heroPalette) }}
          >
            <div
              className={`hero-stage${heroSlide ? ' sliding' : ''}`}
              onPointerDown={e => {
                if (e.button !== 0) return
                heroDragRef.current = { x: e.clientX }
                heroSwipedRef.current = false
              }}
              onPointerUp={e => {
                const start = heroDragRef.current
                heroDragRef.current = null
                if (!start) return
                const dx = e.clientX - start.x
                if (Math.abs(dx) < 44 || heroBooks.length <= 1) return
                // 即使已到边界或正在播放切换动画，这次拖动也不能被当成点击打开封面
                heroSwipedRef.current = true
                stepHero(dx < 0 ? 1 : -1)
              }}
              onPointerCancel={() => {
                heroDragRef.current = null
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault()
                  stepHero(-1)
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault()
                  stepHero(1)
                }
              }}
            >
              {heroPrev && (
                <button
                  type="button"
                  className="hero-side prev"
                  aria-label={`上一本：${heroPrev.title}`}
                  title={heroPrev.title}
                  onClick={() => stepHero(-1)}
                >
                  <BookCover
                    key={heroPrev.id}
                    book={heroPrev}
                    alt=""
                    onPalette={palette => rememberHeroPalette(heroPrev.hash, palette)}
                  />
                </button>
              )}

              {heroSlide && (
                <div
                  key={heroSlide.id}
                  className={`hero-ghost ${heroSlide.dir > 0 ? 'to-prev' : 'to-next'}`}
                  aria-hidden="true"
                >
                  <BookCover book={heroSlide.book} alt="" />
                </div>
              )}

              <button
                type="button"
                className={`hero-center${heroSlide ? (heroSlide.dir > 0 ? ' from-next' : ' from-prev') : ''}`}
                aria-label={`打开《${heroBook.title}》`}
                disabled={selectionMode}
                onClick={() => {
                  if (heroSwipedRef.current) {
                    heroSwipedRef.current = false
                    return
                  }
                  onOpen(heroBook)
                }}
              >
                <BookCover
                  key={heroBook.id}
                  book={heroBook}
                  alt={heroBook.title}
                  onPalette={palette => rememberHeroPalette(heroBook.hash, palette)}
                />
              </button>

              {heroNext && (
                <button
                  type="button"
                  className="hero-side next"
                  aria-label={`下一本：${heroNext.title}`}
                  title={heroNext.title}
                  onClick={() => stepHero(1)}
                >
                  <BookCover
                    key={heroNext.id}
                    book={heroNext}
                    alt=""
                    onPalette={palette => rememberHeroPalette(heroNext.hash, palette)}
                  />
                </button>
              )}

            </div>

            {heroBooks.length > 1 && (
              <div className="hero-dots" role="tablist" aria-label="轮播位置">
                {heroBooks.length <= 8 ? (
                  heroBooks.map((book, index) => (
                    <button
                      key={book.id}
                      type="button"
                      role="tab"
                      aria-selected={index === heroIdx}
                      aria-label={`第 ${index + 1} 本：${book.title}`}
                      className={index === heroIdx ? 'active' : ''}
                      onClick={() => transitionHero(index, index > heroIdx ? 1 : -1)}
                    />
                  ))
                ) : (
                  <span className="hero-counter">
                    {heroIdx + 1} / {heroBooks.length}
                  </span>
                )}
              </div>
            )}

            <div className="hero-info">
              <h2 className="continue-title" title={heroBook.title}>
                {heroBook.title}
              </h2>
              <div className="continue-meta">
                {heroBook.author && <span>{heroBook.author}</span>}
                {heroBook.author && heroStatus !== 'unread' && heroStats && heroStats.totalSeconds > 0 && (
                  <span className="dot-sep" aria-hidden="true">·</span>
                )}
                {heroStatus === 'unread' ? (
                  <span>尚未开始</span>
                ) : (
                  heroStats &&
                  heroStats.totalSeconds > 0 && (
                    <span>阅读 {formatReadingTime(heroStats.totalSeconds)}</span>
                  )
                )}
              </div>
              <div className="continue-progress">
                <div className="progress-track continue-track">
                  <i style={{ width: `${heroPercent}%` }} />
                </div>
                <span className="continue-percent">
                  {heroStatus === 'unread' ? '0%' : formatPercent(progressMap[heroBook.hash])}
                </span>
              </div>
              <button
                className="continue-btn"
                type="button"
                disabled={selectionMode}
                onClick={() => onOpen(heroBook)}
              >
                <Icon name="reading" size={15} />
                <span>{heroButtonLabel}</span>
              </button>
            </div>
          </div>
        )}

        <div className="shelf-stats">
          <div className="stat-card">
            <div className="stat-card-head">
              <span className="stat-label">
                <Icon name="clock" size={14} />
                本周阅读
              </span>
              <span className="stat-compare">{weeklyCompare}</span>
            </div>
            <div className="stat-value">{weeklyText}</div>
            <div className="week-bars" aria-hidden="true">
              {weekly.days.map(day => (
                <i
                  key={day.day}
                  className={day.isToday ? 'today' : undefined}
                  style={{
                    height: `${day.seconds > 0 ? Math.max(10, Math.round((day.seconds / weekMax) * 100)) : 5}%`,
                  }}
                />
              ))}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-card-head">
              <span className="stat-label">
                <Icon name="books" size={14} />
                累计阅读
              </span>
              <span className="stat-compare">{counts.finished} 本读完</span>
            </div>
            <div className="stat-value">{totalText}</div>
            <div className="stat-sub">
              {activeDays > 0 ? `有阅读记录 ${activeDays} 天` : '还没有阅读记录'}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* 筛选胶囊 */}
      {books.length > 0 && (
        <div className="filter-chips" role="group" aria-label="筛选书籍">
          {FILTER_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`filter-chip${filter === option.value ? ' active' : ''}`}
              aria-pressed={filter === option.value}
              onClick={() => changeFilter(option.value)}
            >
              {option.label}
              <span className="filter-count">{counts[option.value]}</span>
            </button>
          ))}
        </div>
      )}

      {orderedBooks.length === 0 ? (
        <div className="shelf-empty">
          <p>书架还是空的</p>
          <span>点击左上角「+」或把 EPUB / TXT / CBZ 文件拖进窗口开始阅读</span>
        </div>
      ) : visibleBooks.length === 0 ? (
        <div className="shelf-empty">
          <p>还没有{FILTER_OPTIONS.find(o => o.value === filter)?.label}的书</p>
        </div>
      ) : view === 'grid' ? (
        <div className="shelf-grid">
          {visibleBooks.map(book => (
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
      ) : view === 'list' ? (
        <div className="book-list">
          <div className="book-list-head">
            <span>书名</span>
            <span className="book-list-col-rating">评星</span>
            <span>阅读进度</span>
            <span className="book-list-col-status">状态</span>
            <span className="book-list-col-time">阅读时长</span>
            <span />
          </div>
          <div className="book-list-body">
            {visibleBooks.map(book => (
              <BookRow
                key={book.id}
                book={book}
                progress={progressMap[book.hash]}
                stats={statsMap[book.hash]}
                review={reviews[book.id]}
                pinned={pinnedIds.includes(book.id)}
                selected={selectedIds.has(book.id)}
                selectionMode={selectionMode}
                onOpen={onOpen}
                onLongPress={startSelection}
                onToggleSelect={toggleSelect}
                onContextMenu={(e, target) => {
                  e.preventDefault()
                  setMenu({ x: e.clientX, y: e.clientY, book: target })
                }}
                onShowInfo={showInfo}
              />
            ))}
          </div>
        </div>
      ) : view === 'cards' ? (
        <div className="shelf-feature-grid">
          {visibleBooks.map(book => (
            <BookFeatureCard
              key={book.id}
              book={book}
              progress={progressMap[book.hash]}
              finishedAt={finishedAtMap[book.hash]}
              pinned={pinnedIds.includes(book.id)}
              selected={selectedIds.has(book.id)}
              selectionMode={selectionMode}
              stampStyle={stampStyle}
              onOpen={onOpen}
              onLongPress={startSelection}
              onToggleSelect={toggleSelect}
              onContextMenu={(e, target) => {
                e.preventDefault()
                setMenu({ x: e.clientX, y: e.clientY, book: target })
              }}
              onShowInfo={showInfo}
            />
          ))}
        </div>
      ) : (
        <div className="shelf-books">
          {visibleBooks.map(book => (
            <BookSpine
              key={book.id}
              book={book}
              pinned={pinnedIds.includes(book.id)}
              selected={selectedIds.has(book.id)}
              selectionMode={selectionMode}
              onOpen={onOpen}
              onLongPress={startSelection}
              onToggleSelect={toggleSelect}
              onContextMenu={(e, target) => {
                e.preventDefault()
                setMenu({ x: e.clientX, y: e.clientY, book: target })
              }}
              onShowInfo={showInfo}
            />
          ))}
        </div>
      )}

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

      {/* 右键上下文菜单（macOS 风格：毛玻璃 + 品牌紫高亮） */}
      {menu && (
        <div className="context-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          <button
            role="menuitem"
            onClick={() => {
              const pinned = pinnedIds.includes(menu.book.id)
              applyPin([menu.book.id], !pinned)
              setMenu(null)
            }}
          >
            <Icon name={pinnedIds.includes(menu.book.id) ? 'pinOff' : 'pin'} size={15} />
            <span>{pinnedIds.includes(menu.book.id) ? '取消置顶' : '置顶'}</span>
          </button>
          <button role="menuitem" onClick={() => void showInfo(menu.book)}>
            <Icon name="info" size={15} />
            <span>书籍详情</span>
          </button>
          <button role="menuitem" onClick={() => openTicket(menu.book)}>
            <Icon name="ticket" size={15} />
            <span>分享日票</span>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              startSelection(menu.book)
              setMenu(null)
            }}
          >
            <Icon name="select" size={15} />
            <span>多选</span>
          </button>
          {bookReadingStatus(progressMap[menu.book.hash]) === 'finished' && (
            <button
              role="menuitem"
              className="context-menu-review"
              onClick={() => openReview(menu.book)}
            >
              <Icon name="star" size={15} />
              <span>评星</span>
              {reviews[menu.book.id] && (
                <span
                  className="context-menu-stars"
                  aria-label={`已评 ${reviews[menu.book.id].stars} 星`}
                >
                  {'★'.repeat(reviews[menu.book.id].stars)}
                  {'☆'.repeat(5 - reviews[menu.book.id].stars)}
                </span>
              )}
            </button>
          )}
          <span className="context-menu-sep" aria-hidden="true" />
          <button
            role="menuitem"
            className="danger"
            onClick={() => {
              onDelete(menu.book)
              setMenu(null)
            }}
          >
            <Icon name="trash" size={15} />
            <span>删除</span>
          </button>
        </div>
      )}

      {/* 书籍信息面板（hover「⋯」/ 右键菜单触发） */}
      {/* 阅读时长打开时现读：从阅读页返回时 Library 的渲染早于 ReaderView
          卸载 cleanup 的最后一次落盘，挂载时预读的映射会漏掉刚读完的那一段 */}
      {info && (
        <BookInfoModal
          book={info}
          progress={progressMap[info.hash]}
          readingSeconds={loadBookStats(info.hash)?.totalSeconds}
          onClose={() => setInfo(null)}
        />
      )}

      {/* 读完书籍评分弹窗（右键菜单「评分与评论」触发） */}
      {reviewBook && (
        <BookReviewModal
          key={reviewBook.id}
          book={reviewBook}
          existing={reviews[reviewBook.id]}
          onSave={handleSaveReview}
          onClose={() => setReviewBook(null)}
        />
      )}

      {/* 分享日票弹窗（右键菜单「分享日票」触发；数据在弹窗打开时现读） */}
      {ticketBook && (
        <BookTicketModal
          key={`${ticketBook.id}:${ticketBook.hash}`}
          book={ticketBook}
          onClose={() => setTicketBook(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  )
}

/** 进度是否视为「已开始」（与 bookReadingStatus 的阈值一致） */
function continueBookProgress(progress?: number): number {
  return progress != null && Number.isFinite(progress) && progress > 0.001 ? progress : 0
}
