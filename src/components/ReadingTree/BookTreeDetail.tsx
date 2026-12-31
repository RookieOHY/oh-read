/**
 * 读树详情：一本书的评论与划下的句子
 *
 * 从下方的「树上的书」点开。评论来自 oread.bookReviews（重复使用书架评分弹窗编辑），
 * 划线来自 IndexedDB 的 highlight 标注；点击任意一条划线会把 CFI 交给 App，
 * 让 ReaderView 直接定位到原句，而不是只展示一个无法回查的摘要。
 */

import { useEffect, useMemo, useRef } from 'react'
import type { Annotation } from '../../core/annotations'
import type { BookReview, StarRating } from '../../core/bookReviews'
import { formatDate } from '../../core/format'
import type { FinishedBookEntry } from '../../core/readingTree'
import BookCover from '../BookCover'
import { Icon } from '../Icons'

const STARS: readonly StarRating[] = [1, 2, 3, 4, 5]

const RATING_LABELS: Record<StarRating, string> = {
  1: '不推荐',
  2: '一般',
  3: '还不错',
  4: '推荐',
  5: '强烈推荐',
}

const STYLE_LABELS: Record<Annotation['style'], string> = {
  marker: '马克笔',
  highlighter: '荧光笔',
  squiggly: '波浪线',
  underline: '直线',
  dashed: '虚线',
  note: '注',
}

export type AnnotationsPhase = 'idle' | 'loading' | 'ready' | 'error'

interface Props {
  entry: FinishedBookEntry
  review?: BookReview
  highlights: readonly Annotation[]
  annotationsPhase: AnnotationsPhase
  onClose: () => void
  /** 不传 CFI = 从上次进度继续；传 CFI = 精确定位到那条划线 */
  onOpenAt: (cfi?: string) => void
  onEditReview: () => void
}

export default function BookTreeDetail({
  entry,
  review,
  highlights,
  annotationsPhase,
  onClose,
  onOpenAt,
  onEditReview,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const { book } = entry

  // 打开时把焦点移进面板，读屏能感知已进入弹窗
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [entry.book.id])

  /** 最近划的句子在前；旧数据时间戳相同则保持读取顺序 */
  const orderedHighlights = useMemo(
    () => [...highlights].sort((a, b) => b.createdAt - a.createdAt),
    [highlights],
  )

  return (
    <div
      className="modal-overlay rt-detail-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="rt-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rt-detail-title"
        tabIndex={-1}
        ref={panelRef}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          className="book-info-close"
          title="关闭"
          aria-label="关闭"
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </button>

        <header className="rt-detail-head">
          <BookCover book={book} className="rt-detail-cover" />
          <div className="rt-detail-heading">
            <span className="rt-detail-badge">
              第 {entry.leafIndex + 1} 片叶子
              <span aria-hidden="true">·</span>
              {formatDate(entry.finishedAt)} 读完
            </span>
            <h2 id="rt-detail-title">{book.title}</h2>
            <p className="rt-detail-author">{book.author || '未知作者'}</p>
            <button
              type="button"
              className="rt-detail-open"
              onClick={() => onOpenAt()}
            >
              <Icon name="bookOpen" size={16} />
              <span>重温全书</span>
            </button>
          </div>
        </header>

        <section className="rt-detail-section" aria-labelledby="rt-review-heading">
          <div className="rt-section-head">
            <h3 id="rt-review-heading">我的评论</h3>
            <button type="button" className="rt-text-btn" onClick={onEditReview}>
              {review ? '修改评论' : '写评论'}
            </button>
          </div>
          {review ? (
            <div className="rt-review-card">
              <div className="rt-review-top">
                <span
                  className="rt-stars"
                  role="img"
                  aria-label={`${review.stars} 星，${RATING_LABELS[review.stars]}`}
                >
                  {STARS.map(star => (
                    <span key={star} className={star <= review.stars ? 'on' : ''}>
                      <Icon name="star" size={16} strokeWidth={1.5} />
                    </span>
                  ))}
                </span>
                <span className="rt-rating-label">{RATING_LABELS[review.stars]}</span>
              </div>
              {review.comment ? (
                <p className="rt-comment-text">{review.comment}</p>
              ) : (
                <p className="rt-comment-empty">只打了分，没有留下文字评论。</p>
              )}
            </div>
          ) : (
            <div className="rt-section-empty">
              <Icon name="star" size={20} strokeWidth={1.4} />
              <p>还没有写下评论。读完后的一点感受，过些日子回看会很有意思。</p>
            </div>
          )}
        </section>

        <section className="rt-detail-section" aria-labelledby="rt-highlights-heading">
          <div className="rt-section-head">
            <h3 id="rt-highlights-heading">
              划下的句子
              {annotationsPhase === 'ready' && (
                <span className="rt-count">{orderedHighlights.length}</span>
              )}
            </h3>
          </div>

          {annotationsPhase === 'loading' ? (
            <div className="rt-highlights-loading" role="status">
              <span className="rt-skeleton" />
              <span className="rt-skeleton short" />
              <span className="rt-skeleton" />
            </div>
          ) : annotationsPhase === 'error' ? (
            <div className="rt-section-empty">
              <Icon name="quote" size={20} strokeWidth={1.4} />
              <p>划线读取失败。可以关闭后重试，或直接打开这本书。</p>
            </div>
          ) : orderedHighlights.length === 0 ? (
            <div className="rt-section-empty">
              <Icon name="quote" size={20} strokeWidth={1.4} />
              <p>还没有划下句子。阅读时选中文字做标记，它们会收在这里。</p>
            </div>
          ) : (
            <div className="rt-quotes">
              {orderedHighlights.map(annotation => (
                <button
                  key={annotation.id}
                  type="button"
                  className="rt-quote"
                  data-color={annotation.color ?? 'yellow'}
                  onClick={() => onOpenAt(annotation.value)}
                  title="在书中定位到这句话"
                  aria-label={`在《${book.title}》中定位：${annotation.excerpt || '这条划线'}`}
                >
                  <span className="rt-quote-mark" aria-hidden="true" />
                  <span className="rt-quote-body">
                    <span className="rt-quote-meta">
                      <span className="rt-quote-label">{annotation.label || '正文'}</span>
                      <span className="rt-quote-style">{STYLE_LABELS[annotation.style]}</span>
                    </span>
                    <span className="rt-quote-text">
                      {annotation.excerpt ? `“${annotation.excerpt}”` : '（未保存原文）'}
                    </span>
                    {annotation.note && (
                      <span className="rt-quote-note">
                        <span className="rt-quote-note-label">我的想法</span>
                        <span>{annotation.note}</span>
                      </span>
                    )}
                    <span className="rt-quote-go">
                      在书中定位
                      <Icon name="chevron" size={12} />
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
