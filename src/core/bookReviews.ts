/**
 * 读完书籍的评分与短评 —— 基于 localStorage
 *
 * 只保存 1–5 星和一段可选评论，按书籍 id 关联：
 * 评分是这本书在书架上的个人记录，删除后重新导入属于新副本，不自动继承。
 * 数据量很小，沿用置顶 / 书单的轻量偏好存储方式。
 */

export const BOOK_REVIEWS_STORAGE_KEY = 'oread.bookReviews.v1'

/** 评论长度上限（按字符计） */
export const BOOK_REVIEW_COMMENT_MAX = 500

export const STAR_RATINGS = [1, 2, 3, 4, 5] as const

export type StarRating = (typeof STAR_RATINGS)[number]

export interface BookReview {
  stars: StarRating
  comment: string
  updatedAt: number
}

export type BookReviewMap = Record<string, BookReview>

/** 把外部输入收敛为合法的 1–5 星；不合法返回 null */
export function normalizeStarRating(input: unknown): StarRating | null {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < 1 || input > 5) return null
  return input as StarRating
}

/** 评论只保留首尾去空白后的前 500 个字符 */
export function normalizeReviewComment(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.trim().slice(0, BOOK_REVIEW_COMMENT_MAX)
}

/** 清洗持久化 / 备份数据：丢弃评分非法的条目，评论与时间戳补默认值 */
export function normalizeBookReviews(input: unknown): BookReviewMap {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const result: BookReviewMap = {}
  for (const [bookId, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!bookId.trim() || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const item = raw as Record<string, unknown>
    const stars = normalizeStarRating(item.stars)
    if (stars == null) continue
    result[bookId] = {
      stars,
      comment: normalizeReviewComment(item.comment),
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
    }
  }
  return result
}

/** 读取全部评分（坏数据回退为空映射） */
export function loadBookReviews(): BookReviewMap {
  try {
    const raw = localStorage.getItem(BOOK_REVIEWS_STORAGE_KEY)
    if (!raw) return {}
    return normalizeBookReviews(JSON.parse(raw))
  } catch {
    return {}
  }
}

/** 写入全部评分（存储异常不打断操作） */
export function saveBookReviews(reviews: Readonly<BookReviewMap>): void {
  try {
    localStorage.setItem(BOOK_REVIEWS_STORAGE_KEY, JSON.stringify(reviews))
  } catch (err) {
    console.warn('评分保存失败：', err)
  }
}

/** 新增或覆盖一本书的评分；不修改原映射 */
export function upsertBookReview(
  reviews: Readonly<BookReviewMap>,
  bookId: string,
  stars: StarRating,
  comment: string,
  now: number = Date.now(),
): BookReviewMap {
  return {
    ...reviews,
    [bookId]: {
      stars,
      comment: normalizeReviewComment(comment),
      updatedAt: now,
    },
  }
}
