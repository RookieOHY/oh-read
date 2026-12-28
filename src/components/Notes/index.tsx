/**
 * 随记页 —— 按书收纳的阅读手帐
 *
 * 数据直接来自现有记录，不另存一份：
 *   - 读完评论：localStorage 的 oread.bookReviews.v1（按书籍 id）
 *   - 划线原文、划线时间、章节名与随记：IndexedDB 的 highlight 标注
 *   - 读完时间 / 阅读时长：阅读进度与统计（仅作扉页上的阅读印记）
 *
 * 页面每次进入都重新挂载并现读，所以在阅读页刚写下的随记回来就能看到。
 * 手帐的排版与翻页在 Notebook.tsx，这里负责取数、选书和评论编辑。
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Annotation } from '../../core/annotations'
import type { BookMetaLite } from '../../core/Book'
import {
  loadBookReviews,
  saveBookReviews,
  upsertBookReview,
  type BookReview,
  type BookReviewMap,
  type StarRating,
} from '../../core/bookReviews'
import { groupNoteHighlights, noteBookActivity } from '../../core/noteBook'
import {
  loadNotebookPalette,
  notebookPaletteCssVars,
} from '../../core/notebookPalette'
import { listAllAnnotations } from '../../core/Storage'
import BookCover from '../BookCover'
import { Icon } from '../Icons'
import BookReviewModal from '../Library/BookReviewModal'
import Notebook from './Notebook'

type LoadPhase = 'loading' | 'ready' | 'error'

const SELECTED_BOOK_KEY = 'oread.notesBook.v1'

function readPreferredBook(): string | null {
  try {
    const id = localStorage.getItem(SELECTED_BOOK_KEY)?.trim()
    return id || null
  } catch {
    return null
  }
}

function rememberBook(id: string): void {
  try {
    localStorage.setItem(SELECTED_BOOK_KEY, id)
  } catch {
    // 存储不可用时只影响下次默认选中，不影响本次翻阅
  }
}

/** 有手帐内容的书排在前面；组内按最近一次写评论 / 划线的活动时间倒序 */
function rankNoteBooks(
  books: readonly BookMetaLite[],
  highlightsByHash: Readonly<Record<string, Annotation[] | undefined>>,
  reviews: Readonly<BookReviewMap>,
): BookMetaLite[] {
  const decorated = books.map(book => {
    const highlights = highlightsByHash[book.hash] ?? []
    return {
      book,
      hasContent: highlights.length > 0 || Boolean(reviews[book.id]),
      activity: noteBookActivity(highlights, reviews[book.id]),
    }
  })
  decorated.sort((a, b) => {
    if (a.hasContent !== b.hasContent) return a.hasContent ? -1 : 1
    if (a.activity !== b.activity) return b.activity - a.activity
    if (a.book.addedAt !== b.book.addedAt) return b.book.addedAt - a.book.addedAt
    return a.book.title.localeCompare(b.book.title, 'zh-Hans-CN')
  })
  return decorated.map(item => item.book)
}

export default function Notes({
  books,
  onGoLibrary,
  onNotify,
}: {
  books: BookMetaLite[]
  onGoLibrary: () => void
  onNotify: (text: string) => void
}) {
  const [phase, setPhase] = useState<LoadPhase>('loading')
  const [highlightsByHash, setHighlightsByHash] = useState<Record<string, Annotation[]>>({})
  const [reviews, setReviews] = useState<BookReviewMap>(() => loadBookReviews())
  /** 手帐配色：设置页里分 书壳 / 页码 / 日期 三处选色，进本页时读一次、挂到根元素上 */
  const [notebookPalette] = useState(() => loadNotebookPalette())
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const switcherRef = useRef<HTMLDivElement>(null)

  // 标注挂在 IndexedDB，现读全部 highlight 后按 hash 分组；书签不进入手帐。
  useEffect(() => {
    let cancelled = false
    void listAllAnnotations()
      .then(all => {
        if (cancelled) return
        const grouped = groupNoteHighlights(all)
        const reviewSnapshot = loadBookReviews()
        setHighlightsByHash(grouped)
        setReviews(reviewSnapshot)
        const ranked = rankNoteBooks(books, grouped, reviewSnapshot)
        setSelectedBookId(current => {
          if (current && books.some(book => book.id === current)) return current
          const preferred = readPreferredBook()
          if (preferred && books.some(book => book.id === preferred)) return preferred
          return ranked[0]?.id ?? null
        })
        setPhase('ready')
      })
      .catch(err => {
        console.warn('随记：读取划线失败', err)
        if (cancelled) return
        setPhase('error')
      })
    return () => {
      cancelled = true
    }
  }, [books, reloadToken])

  // 选书浮层：点外面或按 Esc 收起；焦点不需要挪走，当前选中的书会保持可见。
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && switcherRef.current?.contains(event.target)) return
      setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.stopPropagation()
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [menuOpen])

  const rankedBooks = useMemo(
    () => rankNoteBooks(books, highlightsByHash, reviews),
    [books, highlightsByHash, reviews],
  )
  const selectedBook =
    rankedBooks.find(book => book.id === selectedBookId) ?? rankedBooks[0] ?? null
  const selectedHighlights = selectedBook ? (highlightsByHash[selectedBook.hash] ?? []) : []
  const selectedReview: BookReview | undefined = selectedBook
    ? reviews[selectedBook.id]
    : undefined

  const selectBook = (id: string) => {
    setSelectedBookId(id)
    rememberBook(id)
    setMenuOpen(false)
  }

  const handleSaveReview = (stars: StarRating, comment: string) => {
    if (!selectedBook) return
    const next = upsertBookReview(reviews, selectedBook.id, stars, comment)
    saveBookReviews(next)
    setReviews(next)
    setReviewOpen(false)
    onNotify(`已保存《${selectedBook.title}》的 ${stars} 星评分`)
  }

  const retry = () => {
    setPhase('loading')
    setReloadToken(value => value + 1)
  }

  let body: ReactNode
  if (books.length === 0) {
    body = (
      <div className="np-empty">
        <div className="empty-icon">
          <Icon name="notes" size={38} />
        </div>
        <h2>还没有一本书</h2>
        <p>读过的句子和写下的想法，会在这里变成一本本手帐。</p>
        <button type="button" className="np-empty-btn" onClick={onGoLibrary}>
          去书架挑一本
        </button>
      </div>
    )
  } else {
    body = (
      <>
        <header className="np-head">
          <div className="np-heading">
            <div className="np-title-row">
              <h1>随记</h1>
              <span className="np-count">{books.length} 本手帐</span>
            </div>
            <p>把读过的句子，翻成一本手帐。</p>
          </div>

          {selectedBook && (
            <div className="np-switch-wrap" ref={switcherRef}>
              <button
                type="button"
                className="np-switch-btn"
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                aria-controls="np-book-listbox"
                disabled={phase !== 'ready'}
                title="换一本手帐"
                onClick={() => setMenuOpen(open => !open)}
              >
                <span className="np-switch-cover" aria-hidden="true">
                  <BookCover book={selectedBook} />
                </span>
                <span className="np-switch-copy">
                  <span className="np-switch-title">{selectedBook.title}</span>
                  <span className="np-switch-sub">
                    {selectedHighlights.length} 条摘抄
                    {selectedReview ? ' · 已写评论' : ''}
                  </span>
                </span>
                <Icon
                  name="chevron"
                  size={13}
                  className={`np-switch-chevron${menuOpen ? ' open' : ''}`}
                />
              </button>

              {menuOpen && (
                <div
                  className="np-switch-menu"
                  id="np-book-listbox"
                  role="listbox"
                  aria-label="选择一本书的手帐"
                >
                  <div className="np-switch-menu-head">
                    <span>换一本手帐</span>
                    <span>{books.length} 本</span>
                  </div>
                  <div className="np-switch-list">
                    {rankedBooks.map(book => {
                      const count = highlightsByHash[book.hash]?.length ?? 0
                      const selected = book.id === selectedBook.id
                      const hasReview = Boolean(reviews[book.id])
                      return (
                        <button
                          key={book.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`np-switch-item${selected ? ' selected' : ''}`}
                          onClick={() => selectBook(book.id)}
                        >
                          <span className="np-switch-item-cover" aria-hidden="true">
                            <BookCover book={book} />
                          </span>
                          <span className="np-switch-item-copy">
                            <span className="np-switch-item-title">{book.title}</span>
                            <span className="np-switch-item-sub">
                              {count > 0 ? `${count} 条摘抄` : '还没有摘抄'}
                              {hasReview ? ' · 有评论' : ''}
                            </span>
                          </span>
                          {selected && <Icon name="check" size={15} />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </header>

        {phase === 'error' ? (
          <div className="np-state" role="alert">
            <div className="empty-icon">
              <Icon name="notes" size={34} />
            </div>
            <h2>随记没有翻开</h2>
            <p>读取划线时出了点问题，书和评论都还在。</p>
            <button type="button" className="np-empty-btn" onClick={retry}>
              再试一次
            </button>
          </div>
        ) : phase === 'loading' || !selectedBook ? (
          <div className="np-state" role="status">
            <span className="np-loading-book" aria-hidden="true" />
            <p>正在翻开手帐…</p>
          </div>
        ) : (
          <Notebook
            key={selectedBook.id}
            book={selectedBook}
            entries={selectedHighlights}
            review={selectedReview}
            keyboardEnabled={!reviewOpen && !menuOpen}
            onEditReview={() => {
              setMenuOpen(false)
              setReviewOpen(true)
            }}
          />
        )}
      </>
    )
  }

  return (
    <div
      className="notes-page"
      style={notebookPaletteCssVars(notebookPalette) as CSSProperties}
    >
      {body}
      {reviewOpen && selectedBook && (
        <BookReviewModal
          key={selectedBook.id}
          book={selectedBook}
          existing={selectedReview}
          onSave={handleSaveReview}
          onClose={() => setReviewOpen(false)}
        />
      )}
    </div>
  )
}
