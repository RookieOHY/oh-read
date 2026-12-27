/**
 * 读完书籍的评分弹窗
 *
 * 触发：书架右键菜单「评分与评论」（仅对已读完的书开放）。
 * 内容：1–5 星 + 可选短评；不含标签、统计等其他表单。
 * 已提交过评分的书再次打开时回填，提交即覆盖保存。
 */

import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { BookMetaLite } from '../../core/Book'
import {
  BOOK_REVIEW_COMMENT_MAX,
  STAR_RATINGS,
  type BookReview,
  type StarRating,
} from '../../core/bookReviews'
import { Icon } from '../Icons'

const RATING_LABELS: Record<StarRating, string> = {
  1: '不推荐',
  2: '一般',
  3: '还不错',
  4: '推荐',
  5: '强烈推荐',
}

interface Props {
  book: BookMetaLite
  /** 之前保存过的评分；没有则为 undefined */
  existing?: BookReview
  onSave: (stars: StarRating, comment: string) => void
  onClose: () => void
}

export default function BookReviewModal({ book, existing, onSave, onClose }: Props) {
  const [stars, setStars] = useState<StarRating | 0>(existing?.stars ?? 0)
  const [hovered, setHovered] = useState<StarRating | null>(null)
  const [comment, setComment] = useState(existing?.comment ?? '')
  const panelRef = useRef<HTMLFormElement>(null)
  const starRefs = useRef<Array<HTMLButtonElement | null>>([])
  const activeStars = hovered ?? stars

  // Esc 关闭；打开时把焦点移进弹窗，读屏能感知模态
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  /** 方向键 / Home / End 在 1–5 星之间移动并即时选中 */
  const handleStarKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const current = stars || 1
    let next: StarRating | null = null
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = (current === 1 ? 5 : current - 1) as StarRating
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = (current === 5 ? 1 : current + 1) as StarRating
    } else if (e.key === 'Home') {
      next = 1
    } else if (e.key === 'End') {
      next = 5
    }
    if (next == null) return
    e.preventDefault()
    setStars(next)
    starRefs.current[next - 1]?.focus()
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (stars === 0) return
    onSave(stars, comment)
  }

  return (
    <div
      className="modal-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        className="review-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-title"
        ref={panelRef}
        tabIndex={-1}
        onSubmit={handleSubmit}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          className="review-close"
          title="关闭"
          aria-label="关闭"
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </button>

        <header className="review-head">
          <span className="review-badge" aria-hidden="true">
            <Icon name="star" size={22} strokeWidth={1.7} />
          </span>
          <div className="review-heading">
            <h2 id="review-title">给《{book.title}》打分</h2>
            <p>读完了，留下你的评分和评论</p>
          </div>
        </header>

        <div
          className="review-stars"
          role="radiogroup"
          aria-label="评分（1 到 5 星）"
          onKeyDown={handleStarKeyDown}
          onMouseLeave={() => setHovered(null)}
        >
          {STAR_RATINGS.map(n => (
            <button
              key={n}
              ref={el => {
                starRefs.current[n - 1] = el
              }}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} 星`}
              tabIndex={stars === 0 ? (n === 1 ? 0 : -1) : stars === n ? 0 : -1}
              className={`review-star${n <= activeStars ? ' on' : ''}`}
              onClick={() => setStars(n)}
              onMouseEnter={() => setHovered(n)}
              onFocus={() => setHovered(n)}
              onBlur={() => setHovered(null)}
            >
              <Icon name="star" size={36} strokeWidth={1.5} />
            </button>
          ))}
        </div>

        <div className="review-caption" aria-live="polite">
          {stars !== 0 ? (
            <>
              <strong>{stars} 星</strong>
              <span>{RATING_LABELS[stars]}</span>
            </>
          ) : (
            <span>点击星星选择 1–5 星</span>
          )}
        </div>

        <label className="review-comment">
          <span className="review-label">
            评论 <em>可选</em>
          </span>
          <textarea
            value={comment}
            maxLength={BOOK_REVIEW_COMMENT_MAX}
            rows={4}
            placeholder="写写这本书的评论…"
            onChange={e => setComment(e.target.value)}
          />
        </label>
        <div className="review-count">
          {comment.length} / {BOOK_REVIEW_COMMENT_MAX}
        </div>

        <footer className="review-actions">
          <button type="button" className="review-btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="review-btn primary" disabled={stars === 0}>
            {existing ? '保存修改' : '提交'}
          </button>
        </footer>
      </form>
    </div>
  )
}
