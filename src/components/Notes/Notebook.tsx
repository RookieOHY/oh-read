/**
 * 展开的手帐本：第一页是书的名片与读完评论，之后是划线摘抄和随记。
 *
 * 分页不是按条数拍脑袋：先把全部条目放进隐藏的探针页，用真实 DOM 高度量出
 * 每条摘记占多少，再按可用页高切页。窗口宽度或页高变化时重排，所以文字不会
 * 被裁掉；某一条本身就比整页高时，它独占一页并由该页正文区滚动承载。
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Annotation } from '../../core/annotations'
import type { BookMetaLite } from '../../core/Book'
import type { BookReview } from '../../core/bookReviews'
import { formatReadingTime } from '../../core/format'
import {
  countWrittenNotes,
  formatNoteClock,
  formatNoteDay,
  formatNoteLongDate,
  NOTE_ENTRY_GAP,
  paginateNoteEntries,
} from '../../core/noteBook'
import { loadProgress } from '../../core/progress'
import { loadBookStats } from '../../core/readingStats'
import BookCover from '../BookCover'
import { Icon } from '../Icons'

type PageSide = 'left' | 'right'

/** 窄于这个宽度时改成单页翻阅；再窄的双页每页只剩一条窄缝 */
const SINGLE_PAGE_WIDTH = 720
/** 两页之间的装订阴影由父级 .nb-book::after 绘制，不属于任何一页的内容 */
const PAGE_SAFETY = 4
/** 没有划线的书不需要等探针量高，直接使用这一份稳定空数组 */
const EMPTY_GROUPS: Annotation[][] = []

function NoteEntry({ annotation }: { annotation: Annotation }) {
  const day = formatNoteDay(annotation.createdAt)
  const clock = formatNoteClock(annotation.createdAt)
  const excerpt = annotation.excerpt.trim()
  const note = annotation.note.trim()
  const chapter = annotation.label.trim() || '正文'

  return (
    <article className="nb-entry">
      <div className="nb-entry-meta">
        <span className="nb-entry-chapter">{chapter}</span>
        {day ? (
          <>
            <time
              className="nb-entry-date"
              dateTime={new Date(annotation.createdAt).toISOString()}
            >
              {day}
            </time>
            <span className="nb-entry-time">{clock}</span>
          </>
        ) : (
          <span className="nb-entry-time">时间未知</span>
        )}
      </div>
      <div className="nb-entry-main">
        <p className="nb-entry-quote">
          {excerpt ? (
            excerpt
          ) : (
            <span className="nb-entry-missing">（未保存原文）</span>
          )}
        </p>
        {note && (
          <div className="nb-entry-note">
            <div className="nb-entry-note-head">
              <Icon name="notes" size={11} strokeWidth={1.5} />
              <span>随记</span>
            </div>
            <p className="nb-entry-note-text">{note}</p>
          </div>
        )}
      </div>
    </article>
  )
}

function IntroPage({
  book,
  review,
  highlightCount,
  noteCount,
  pageNumber,
  side,
  onEditReview,
}: {
  book: BookMetaLite
  review?: BookReview
  highlightCount: number
  noteCount: number
  pageNumber: number
  side: PageSide
  onEditReview: () => void
}) {
  const progress = useMemo(() => loadProgress(book.hash), [book.hash])
  const stats = useMemo(() => loadBookStats(book.hash), [book.hash])
  const facts: string[] = []

  const finishedDay = progress?.finishedAt ? formatNoteLongDate(progress.finishedAt) : ''
  if (finishedDay) facts.push(`读完于 ${finishedDay}`)
  else if (progress && progress.overall > 0.001) {
    facts.push(`读至 ${Math.round(progress.overall * 100)}%`)
  } else facts.push('尚未读完')
  if (stats && stats.totalSeconds > 0) facts.push(`共读了 ${formatReadingTime(stats.totalSeconds)}`)
  if (highlightCount > 0) facts.push(`${highlightCount} 条摘抄`)
  if (noteCount > 0) facts.push(`${noteCount} 条随记`)

  const stars = review?.stars ?? 0
  const comment = review?.comment.trim() ?? ''

  return (
    <section
      className={`nb-page nb-page-${side} nb-page-intro`}
      aria-label={`《${book.title}》的手帐扉页`}
    >
      <div className="nb-intro-top">
        <span className="nb-overline">oread · 阅读手帐</span>
        <span className="nb-page-mark" aria-hidden="true">
          {String(pageNumber).padStart(2, '0')}
        </span>
      </div>

      <header className="nb-intro-heading">
        <h2 title={book.title}>{book.title}</h2>
        <p>{book.author ? `${book.author} 著` : '作者未知'}</p>
      </header>
      <div className="nb-rule" aria-hidden="true"><span /></div>

      <div className="nb-intro-facts" aria-label="阅读信息">
        {facts.map((fact, index) => (
          <span key={fact + index}>
            {index > 0 && <span className="nb-fact-sep" aria-hidden="true">·</span>}
            {fact}
          </span>
        ))}
      </div>

      <div
        className="nb-intro-body"
        tabIndex={0}
        aria-label={`《${book.title}》的读完评论，可上下滚动`}
      >
        <div className="nb-intro-layout">
          <figure className="nb-cover-wrap">
            <BookCover
              book={book}
              className="nb-book-cover"
              alt={`《${book.title}》的封面`}
            />
          </figure>
          <div className="nb-review">
            <div className="nb-review-head">
              <span className="nb-review-label">读完之后</span>
              {review && (
                <span className="nb-review-stars" role="img" aria-label={`${stars} 星`}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <span key={n} className={n <= stars ? 'on' : ''} aria-hidden="true">★</span>
                  ))}
                </span>
              )}
              <button type="button" className="nb-review-edit" onClick={onEditReview}>
                {review ? '修改' : '写评论'}
              </button>
            </div>
            {comment ? (
              <p className="nb-review-text">{comment}</p>
            ) : review ? (
              <p className="nb-review-placeholder">只打了分，没有写下文字评论。</p>
            ) : (
              <p className="nb-review-placeholder">
                还没有留下读完评论。合上书时的那点感受，值得记下来。
              </p>
            )}
          </div>
        </div>
      </div>

      <div className={`nb-page-foot nb-page-foot-${side}`} aria-hidden="true">{pageNumber}</div>
    </section>
  )
}

function NotesPage({
  book,
  entries,
  pageNumber,
  side,
}: {
  book: BookMetaLite
  entries: readonly Annotation[]
  pageNumber: number
  side: PageSide
}) {
  return (
    <section
      className={`nb-page nb-page-${side} nb-page-notes`}
      aria-label={`《${book.title}》摘记，第 ${pageNumber} 页`}
    >
      <div className="nb-page-head" aria-hidden="true">
        <span className="nb-page-head-title">{book.title}</span>
        <span>随记</span>
      </div>
      <div className="nb-page-body" tabIndex={0} aria-label="本页摘记，可上下滚动">
        <div className="nb-flow">
          {entries.map(annotation => (
            <NoteEntry key={annotation.id} annotation={annotation} />
          ))}
        </div>
      </div>
      <div className={`nb-page-foot nb-page-foot-${side}`} aria-hidden="true">{pageNumber}</div>
    </section>
  )
}

function BlankPage({
  side,
  hint,
  loading,
}: {
  side: PageSide
  hint?: boolean
  loading?: boolean
}) {
  const decorative = !hint && !loading
  return (
    <div
      className={`nb-page nb-page-${side} nb-page-blank`}
      aria-hidden={decorative || undefined}
    >
      <div className="nb-page-body nb-blank-body">
        {(hint || loading) && (
          <div className="nb-blank-inner" role={loading ? 'status' : undefined}>
            <Icon name={loading ? 'notes' : 'quote'} size={22} strokeWidth={1.35} />
            <p>{loading ? '正在整理摘记…' : '这一页还空着'}</p>
            {hint && <span>在书里划下句子、写下随记，它们会出现在这里。</span>}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Notebook({
  book,
  entries,
  review,
  keyboardEnabled,
  onEditReview,
}: {
  book: BookMetaLite
  entries: readonly Annotation[]
  review?: BookReview
  /** 评论弹窗或选书菜单打开时关闭翻页快捷键，避免抢走方向键 */
  keyboardEnabled: boolean
  onEditReview: () => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const probeBodyRef = useRef<HTMLDivElement>(null)
  const flowRef = useRef<HTMLDivElement>(null)

  const [compact, setCompact] = useState(false)
  const [probeSize, setProbeSize] = useState({ width: 0, height: 0 })
  /** null = 还在量高度；[] = 确实没有划线 */
  const [measuredGroups, setMeasuredGroups] = useState<Annotation[][] | null>(null)
  const [requestedPage, setRequestedPage] = useState(0)

  const groups = entries.length === 0 ? EMPTY_GROUPS : measuredGroups
  const highlightCount = entries.length
  const noteCount = countWrittenNotes(entries)
  const totalPages = 1 + (groups?.length ?? 0)
  const maxStart = compact ? totalPages - 1 : Math.floor((totalPages - 1) / 2) * 2
  const safeStart = Math.min(Math.max(0, requestedPage), maxStart)
  const displayStart = compact ? safeStart : safeStart - (safeStart % 2)
  const measuring = entries.length > 0 && measuredGroups === null

  // 舞台宽度变化时切换双页 / 单页；只在跨越阈值时改状态。
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let raf = 0
    const sync = () => {
      const next = stage.clientWidth < SINGLE_PAGE_WIDTH
      setCompact(current => (current === next ? current : next))
    }
    sync()
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(sync)
    })
    observer.observe(stage)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  // 探针正文区的真实宽高就是每一页正文可用的排版空间；尺寸变了就重新分页。
  useLayoutEffect(() => {
    const body = probeBodyRef.current
    if (!body) return
    let raf = 0
    const sync = () => {
      const width = Math.round(body.clientWidth)
      const height = Math.round(body.clientHeight)
      setProbeSize(current =>
        current.width === width && current.height === height ? current : { width, height },
      )
    }
    sync()
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(sync)
    })
    observer.observe(body)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  // 每个条目都真实渲染在探针里，量完高度后按页切分；切分只依赖 DOM 结果。
  useLayoutEffect(() => {
    if (probeSize.width < 1 || probeSize.height < 1) return
    if (entries.length === 0) return
    const flow = flowRef.current
    if (!flow) return
    const children = Array.from(flow.children) as HTMLElement[]
    if (children.length !== entries.length) return
    const heights = children.map(child => child.getBoundingClientRect().height)
    const next = paginateNoteEntries(
      entries,
      heights,
      Math.max(1, probeSize.height - PAGE_SAFETY),
      NOTE_ENTRY_GAP,
    )
    setMeasuredGroups(current => {
      if (
        current &&
        current.length === next.length &&
        current.every((page, index) =>
          page.length === next[index].length && page.every((item, i) => item === next[index][i]),
        )
      ) {
        return current
      }
      return next
    })
  }, [entries, probeSize.width, probeSize.height, compact])

  const turn = (delta: -1 | 1) => {
    if (measuring) return
    const step = compact ? 1 : 2
    const next = Math.min(maxStart, Math.max(0, displayStart + delta * step))
    if (next !== displayStart) setRequestedPage(next)
  }

  // 翻页时给整本书一个轻微的回弹入场；减少动态效果时不播放。
  const playedRef = useRef(false)
  const previousStartRef = useRef(displayStart)
  const previousCompactRef = useRef(compact)
  useEffect(() => {
    const previous = previousStartRef.current
    const wasCompact = previousCompactRef.current
    previousStartRef.current = displayStart
    previousCompactRef.current = compact
    if (!playedRef.current) {
      playedRef.current = true
      return
    }
    if (previous === displayStart || wasCompact !== compact) return
    const frame = frameRef.current
    if (!frame || typeof frame.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const forward = displayStart > previous
    const shift = forward ? 20 : -20
    frame.animate(
      [
        {
          opacity: 0.72,
          transform: `perspective(1600px) translateX(${shift}px) rotateY(${forward ? -2.2 : 2.2}deg)`,
        },
        { opacity: 1, transform: 'perspective(1600px) translateX(0) rotateY(0deg)' },
      ],
      { duration: 320, easing: 'cubic-bezier(.2,.82,.24,1)' },
    )
  }, [displayStart, compact])

  // 左右方向键 / PageUp / PageDown 翻页；输入控件与弹窗内不拦截。
  useEffect(() => {
    if (!keyboardEnabled) return
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return
      }
      let delta: -1 | 1 | null = null
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') delta = -1
      else if (event.key === 'ArrowRight' || event.key === 'PageDown') delta = 1
      if (!delta || measuring) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) {
        return
      }
      const step = compact ? 1 : 2
      const next = Math.min(maxStart, Math.max(0, displayStart + delta * step))
      if (next === displayStart) return
      event.preventDefault()
      setRequestedPage(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keyboardEnabled, compact, displayStart, maxStart, measuring])

  const visibleEnd = Math.min(displayStart + (compact ? 1 : 2), totalPages)
  const pageLabel =
    displayStart + 1 === visibleEnd
      ? `${visibleEnd} / ${totalPages}`
      : `${displayStart + 1}–${visibleEnd} / ${totalPages}`
  const canPrev = !measuring && displayStart > 0
  const canNext = !measuring && displayStart < maxStart
  const slots = compact ? [displayStart] : [displayStart, displayStart + 1]

  const renderSlot = (slot: number) => {
    const pageNumber = slot + 1
    const side: PageSide = pageNumber % 2 === 1 ? 'left' : 'right'
    if (slot === 0) {
      return (
        <IntroPage
          key="intro"
          book={book}
          review={review}
          highlightCount={highlightCount}
          noteCount={noteCount}
          pageNumber={1}
          side="left"
          onEditReview={onEditReview}
        />
      )
    }
    const group = groups?.[slot - 1]
    if (group) {
      return (
        <NotesPage
          key={`notes-${slot}`}
          book={book}
          entries={group}
          pageNumber={pageNumber}
          side={side}
        />
      )
    }
    if (compact) return null
    return (
      <BlankPage
        key={`blank-${slot}`}
        side={side}
        hint={groups?.length === 0}
      />
    )
  }

  return (
    <div
      className="nb-stage"
      ref={stageRef}
      role="region"
      aria-label={`《${book.title}》的阅读手帐`}
      aria-busy={measuring}
    >
      <div className="nb-stage-inner">
        <div className={`nb-frame${compact ? ' compact' : ''}`} ref={frameRef}>
          <div className={`nb-book${compact ? ' compact' : ''}`}>
            {measuring ? (
              <>
                <BlankPage side="left" loading />
                {!compact && <BlankPage side="right" loading />}
              </>
            ) : (
              slots.map(renderSlot)
            )}

            {/*
              探针：与真实页面共用尺寸与条目样式，但不可见、不可交互。
              它只保留当前这一本书 / 这一种版式的条目，不持有 DOM 引用。
            */}
            <div className="nb-pagination-probe" aria-hidden="true">
              <div className="nb-page nb-page-left">
                <div className="nb-page-head">
                  <span className="nb-page-head-title">{book.title}</span>
                  <span>随记</span>
                </div>
                <div className="nb-page-body" ref={probeBodyRef}>
                  <div className="nb-flow" ref={flowRef}>
                    {entries.map(annotation => (
                      <NoteEntry key={annotation.id} annotation={annotation} />
                    ))}
                  </div>
                </div>
                <div className="nb-page-foot nb-page-foot-left">2</div>
              </div>
            </div>
          </div>
        </div>

        <div className="np-pager" role="group" aria-label="手帐翻页">
          <button
            type="button"
            className="np-pager-btn"
            title="上一页 (←)"
            aria-label="上一页"
            disabled={!canPrev}
            onClick={() => turn(-1)}
          >
            <Icon name="chevronLeft" size={16} />
          </button>
          <span className="np-pager-count" aria-live="polite" aria-atomic="true">
            {measuring ? '…' : pageLabel}
          </span>
          <button
            type="button"
            className="np-pager-btn"
            title="下一页 (→)"
            aria-label="下一页"
            disabled={!canNext}
            onClick={() => turn(1)}
          >
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
