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
  type BookReviewMap,
  type StarRating,
} from '../../core/bookReviews'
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
import InkIllustration from '../InkIllustration'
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
  highlightCount,
  selected,
  onOpen,
}: {
  entry: FinishedBookEntry
  /** undefined = 划线数量仍在下标读取中 */
  highlightCount?: number
  /** 是否被上方叶子选中（高亮整张书目卡片） */
  selected: boolean
  onOpen: (trigger: HTMLElement) => void
}) {
  const { book } = entry
  const notesLabel = highlightCount == null ? '… 条笔记' : `${highlightCount} 条笔记`
  return (
    <li className={`rt-book-item${selected ? ' is-selected' : ''}`}>
      <button
        type="button"
        className="rt-book-row"
        data-book-id={book.id}
        data-selected={selected ? 'true' : undefined}
        onClick={event => onOpen(event.currentTarget)}
        title={`${book.author || '未知作者'} · ${notesLabel}`}
        aria-label={`${selected ? '已选中：' : ''}查看《${book.title}》的评论与划线，${notesLabel}`}
      >
        <span className="rt-book-cover-frame" aria-hidden="true">
          <BookCover book={book} className="rt-book-cover" />
        </span>
        <span className="rt-book-info">
          <span className="rt-book-notes">{notesLabel}</span>
          <span className="rt-book-title">《{book.title}》</span>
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
  /** 叶子点选后，下方被选中的那一本（高亮对应的书目卡片） */
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const bookListRef = useRef<HTMLUListElement>(null)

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
    // 直接点书目卡片时也让这一行保持选中，关闭详情后仍能看到刚才看的是哪一本
    setSelectedBookId(book.id)
    setEditingReview(false)
    setDetailBookId(book.id)
  }, [])

  /**
   * 点树叶：在下方「树上的书」里选中对应的书目卡片（不再直接打开书）。
   * 卡片若在视口外就滚到可见处；键盘从叶子触发时把焦点交给这一行，回车即可看详情。
   */
  const selectBookFromLeaf = useCallback((book: BookMetaLite) => {
    setSelectedBookId(book.id)
    window.requestAnimationFrame(() => {
      const row = Array.from(
        bookListRef.current?.querySelectorAll<HTMLElement>('.rt-book-row') ?? [],
      ).find(el => el.dataset.bookId === book.id)
      if (!row) return
      const reduce =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      row.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
      if (document.activeElement?.classList.contains('rt-leaf')) {
        row.focus({ preventScroll: true })
      }
    })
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
  /** 书单变化（删书 / 进度变化）后，失效的选中值按未选中处理，不卡在旧卡片上 */
  const selectedListedId = listedBooks.some(entry => entry.book.id === selectedBookId)
    ? selectedBookId
    : null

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

      {hasLeaves ? (
        <>
          <section className="rt-stage" aria-label="我的阅读树">
            <ReadingTreeArt
              leaves={leaves}
              selectedBookId={selectedListedId}
              onSelectBook={selectBookFromLeaf}
            />
          </section>

          <p className="rt-caption">
            轻点叶子，在下方选中对应的书；点书目，回看评论与划线。
          </p>

          <section className="rt-books" aria-labelledby="rt-books-title">
            <div className="rt-books-head">
              <h2 id="rt-books-title">树上的书</h2>
              <span>{finished.length} 本读完</span>
            </div>
            <ul className="rt-book-list" ref={bookListRef}>
              {listedBooks.map(entry => (
                <TreeBookRow
                  key={entry.book.id}
                  entry={entry}
                  highlightCount={highlightCounts[entry.book.hash]}
                  selected={selectedListedId === entry.book.id}
                  onOpen={trigger => openDetail(entry.book, trigger)}
                />
              ))}
            </ul>
          </section>
        </>
      ) : (
        <section className="rt-empty ink-empty-panel" aria-labelledby="rt-empty-title">
          <InkIllustration name="tree" />
          <h2 id="rt-empty-title" className="ink-empty-title">
            树还没有叶子
          </h2>
          <p className="ink-empty-copy">从书架上挑一本开始读。读完时，它会自己长在这里。</p>
          <button type="button" className="empty-state-cta" onClick={onGoLibrary}>
            <Icon name="books" size={16} />
            <span>去书架</span>
          </button>
        </section>
      )}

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
