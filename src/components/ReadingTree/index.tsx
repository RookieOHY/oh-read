/**
 * 读树页
 *
 * 两件事：
 *   1. 把读过的书变成枝头的绿叶：点叶子 = 打开那本书（从上次进度继续）；
 *   2. 下方按读完时间列出书目，点开 = 评论与划线详情，划线条目再精确跳回书页。
 *
 * 数据在挂载时现读：从阅读页回来时读树会重新挂载，能拿到 ReaderView 卸载
 * cleanup 刚补写的最后一段进度与完成印记（和书架统计的刷新时机保持同一约定）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { Annotation } from '../../core/annotations'
import {
  loadBookReviews,
  saveBookReviews,
  upsertBookReview,
  type BookReview,
  type BookReviewMap,
  type StarRating,
} from '../../core/bookReviews'
import { formatDate } from '../../core/format'
import { loadAllProgress, type ReadingProgress } from '../../core/progress'
import {
  backfillCompletionStamps,
  collectFinishedBooks,
  leafPlacement,
  type FinishedBookEntry,
} from '../../core/readingTree'
import { listAnnotations } from '../../core/Storage'
import BookCover from '../BookCover'
import { Icon } from '../Icons'
import BookReviewModal from '../Library/BookReviewModal'
import BookTreeDetail, { type AnnotationsPhase } from './BookTreeDetail'
import ReadingTreeArt, { type TreeLeaf } from './ReadingTreeArt'

interface Props {
  books: BookMetaLite[]
  /** 打开一本书；传 CFI 时从那条划线所在位置打开 */
  onOpenBook: (book: BookMetaLite, cfi?: string) => void
  /** 空态时回书架挑第一本 */
  onGoLibrary: () => void
  onNotify: (text: string) => void
}

function TreeBookRow({
  entry,
  review,
  highlightCount,
  onOpen,
}: {
  entry: FinishedBookEntry
  review?: BookReview
  highlightCount: number
  onOpen: (trigger: HTMLElement) => void
}) {
  const { book } = entry
  return (
    <li className="rt-book-item">
      <button
        type="button"
        className="rt-book-row"
        onClick={event => onOpen(event.currentTarget)}
        aria-label={`查看《${book.title}》的评论与划线`}
      >
        <BookCover book={book} className="rt-book-cover" />
        <span className="rt-book-info">
          <span className="rt-book-title">{book.title}</span>
          <span className="rt-book-author">{book.author || '未知作者'}</span>
          <span className="rt-book-meta">
            <span>读完于 {formatDate(entry.finishedAt)}</span>
            {review && (
              <span
                className="rt-book-stars"
                aria-label={`${review.stars} 星`}
              >
                {'★'.repeat(review.stars)}
                {'☆'.repeat(5 - review.stars)}
              </span>
            )}
          </span>
        </span>
        <span className="rt-book-side">
          {highlightCount > 0 && (
            <span
              className="rt-book-hl"
              title={`${highlightCount} 条划线`}
              aria-label={`${highlightCount} 条划线`}
            >
              <Icon name="quote" size={14} />
              <span>{highlightCount}</span>
            </span>
          )}
          <span className="rt-book-chevron" aria-hidden="true">
            <Icon name="chevron" size={16} />
          </span>
        </span>
      </button>
    </li>
  )
}

export default function ReadingTree({ books, onOpenBook, onGoLibrary, onNotify }: Props) {
  /**
   * 进度与完成印记在挂载时读一次。
   * backfillCompletionStamps 负责把旧版「已读完但没有 finishedAt」的记录补好，
   * 之后这里的映射就能按首次读完时间稳定排序。
   */
  const [progressByHash] = useState<Record<string, ReadingProgress>>(() => {
    backfillCompletionStamps()
    const map: Record<string, ReadingProgress> = {}
    for (const progress of loadAllProgress()) map[progress.hash] = progress
    return map
  })
  const finished = useMemo(
    () => collectFinishedBooks(books, progressByHash),
    [books, progressByHash],
  )
  /** 叶子生长顺序（早读完在前）；列表展示时反过来，最近读完的在最上面 */
  const leaves = useMemo<TreeLeaf[]>(
    () => finished.map(entry => ({
      entry,
      placement: leafPlacement(entry.leafIndex, entry.book.hash),
    })),
    [finished],
  )
  const listedBooks = useMemo(() => [...finished].reverse(), [finished])

  const [reviews, setReviews] = useState<BookReviewMap>(() => loadBookReviews())
  /** 每本书的划线数量（列表右侧的小徽标；详情里再按需读完整标注） */
  const [highlightCounts, setHighlightCounts] = useState<Record<string, number>>({})
  const [detailBookId, setDetailBookId] = useState<string | null>(null)
  const [editingReview, setEditingReview] = useState(false)
  /** 详情里的完整划线；hash 一起存，切换书时旧结果不会闪到新书上 */
  const [highlightState, setHighlightState] = useState<{
    hash: string
    phase: AnnotationsPhase
    list: Annotation[]
  } | null>(null)
  /** 关闭详情后把焦点还给刚才那一行，键盘用户不丢位置 */
  const detailTriggerRef = useRef<HTMLElement | null>(null)

  const detailEntry = useMemo(
    () => finished.find(entry => entry.book.id === detailBookId) ?? null,
    [finished, detailBookId],
  )
  const detailHash = detailEntry?.book.hash ?? null

  // 列表里的划线数量：只读 highlight，书签不算「划下的句子」
  useEffect(() => {
    if (finished.length === 0) return
    let cancelled = false
    void Promise.all(
      finished.map(async entry => {
        try {
          const list = await listAnnotations(entry.book.hash)
          return [entry.book.hash, list.filter(item => item.kind === 'highlight').length] as const
        } catch (err) {
          console.warn('读树：读取划线数量失败', err)
          return [entry.book.hash, 0] as const
        }
      }),
    ).then(entries => {
      if (cancelled) return
      const next: Record<string, number> = {}
      for (const [hash, count] of entries) next[hash] = count
      setHighlightCounts(next)
    })
    return () => {
      cancelled = true
    }
  }, [finished])

  // 打开详情时现读该书的完整划线；旧结果按 hash 丢弃
  useEffect(() => {
    if (!detailHash) return
    let cancelled = false
    void listAnnotations(detailHash)
      .then(list => {
        if (cancelled) return
        setHighlightState({
          hash: detailHash,
          phase: 'ready',
          list: list.filter(item => item.kind === 'highlight'),
        })
      })
      .catch(err => {
        console.warn('读树：读取划线失败', err)
        if (cancelled) return
        setHighlightState({ hash: detailHash, phase: 'error', list: [] })
      })
    return () => {
      cancelled = true
    }
  }, [detailHash])

  const currentHighlights =
    detailHash && highlightState?.hash === detailHash ? highlightState.list : []
  const annotationsPhase: AnnotationsPhase = !detailHash
    ? 'idle'
    : highlightState?.hash === detailHash
      ? highlightState.phase
      : 'loading'

  const openDetail = useCallback((book: BookMetaLite, trigger: HTMLElement | null) => {
    detailTriggerRef.current = trigger
    setEditingReview(false)
    setDetailBookId(book.id)
  }, [])

  const closeDetail = useCallback(() => {
    setDetailBookId(null)
    setEditingReview(false)
    const trigger = detailTriggerRef.current
    detailTriggerRef.current = null
    if (trigger) {
      window.requestAnimationFrame(() => {
        if (trigger.isConnected) trigger.focus({ preventScroll: true })
      })
    }
  }, [])

  // 详情打开时的 Esc；评论编辑弹窗打开时交给它自己处理（它用捕获阶段 stopPropagation）
  useEffect(() => {
    if (!detailEntry || editingReview) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      closeDetail()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailEntry, editingReview, closeDetail])

  const handleSaveReview = useCallback(
    (stars: StarRating, comment: string) => {
      if (!detailEntry) return
      const next = upsertBookReview(reviews, detailEntry.book.id, stars, comment)
      saveBookReviews(next)
      setReviews(next)
      setEditingReview(false)
      onNotify(`已保存《${detailEntry.book.title}》的 ${stars} 星评分`)
    },
    [detailEntry, reviews, onNotify],
  )

  const openFromDetail = useCallback(
    (cfi?: string) => {
      if (!detailEntry) return
      const { book } = detailEntry
      // 本次是离开读树进入阅读，不要把焦点抢回背后的书目行
      detailTriggerRef.current = null
      closeDetail()
      onOpenBook(book, cfi)
    },
    [detailEntry, closeDetail, onOpenBook],
  )

  const hasLeaves = finished.length > 0

  return (
    <div className="reading-tree" role="region" aria-label="读树">
      <header className="rt-head">
        <div className="rt-heading">
          <h1>读树</h1>
          <p>每读完一本书，长出一片叶子。</p>
        </div>
        <span
          className={`rt-count-pill${hasLeaves ? '' : ' empty'}`}
          aria-label={`树上有 ${finished.length} 片叶子`}
        >
          {finished.length} 片叶子
        </span>
      </header>

      <section className="rt-stage" aria-label="我的阅读树">
        <ReadingTreeArt
          leaves={leaves}
          onOpenBook={book => onOpenBook(book)}
        />
      </section>

      <p className="rt-caption">
        {hasLeaves
          ? '轻点叶子，重温一本书；点下方书目，回看评论与划线。'
          : '这里还空着。读完第一本书，枝头就会长出第一片新叶。'}
      </p>

      <section className="rt-books" aria-labelledby="rt-books-title">
        <div className="rt-books-head">
          <h2 id="rt-books-title">树上的书</h2>
          {hasLeaves && <span>{finished.length} 本读完</span>}
        </div>

        {hasLeaves ? (
          <ul className="rt-book-list">
            {listedBooks.map(entry => (
              <TreeBookRow
                key={entry.book.id}
                entry={entry}
                review={reviews[entry.book.id]}
                highlightCount={highlightCounts[entry.book.hash] ?? 0}
                onOpen={trigger => openDetail(entry.book, trigger)}
              />
            ))}
          </ul>
        ) : (
          <div className="rt-books-empty">
            <span className="rt-books-empty-icon" aria-hidden="true">
              <Icon name="tree" size={28} />
            </span>
            <div>
              <h3>树还没有叶子</h3>
              <p>从书架上挑一本开始读。读完时，它会自己长在这里。</p>
            </div>
            <button type="button" className="rt-go-library" onClick={onGoLibrary}>
              <Icon name="books" size={16} />
              <span>去书架</span>
            </button>
          </div>
        )}
      </section>

      {detailEntry && (
        <BookTreeDetail
          entry={detailEntry}
          review={reviews[detailEntry.book.id]}
          highlights={currentHighlights}
          annotationsPhase={annotationsPhase}
          onClose={closeDetail}
          onOpenAt={openFromDetail}
          onEditReview={() => setEditingReview(true)}
        />
      )}

      {detailEntry && editingReview && (
        <BookReviewModal
          key={detailEntry.book.id}
          book={detailEntry.book}
          existing={reviews[detailEntry.book.id]}
          onSave={handleSaveReview}
          onClose={() => setEditingReview(false)}
        />
      )}
    </div>
  )
}
