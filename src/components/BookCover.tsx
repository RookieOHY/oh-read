/**
 * 共用封面渲染：负责 cover Blob → object URL 的创建与释放、加载失败回落首字封面。
 * 父级以 book.id 作为 key，切换书籍时组件重建、失败状态自然复位。
 * 封面 URL 直接写到 DOM 节点（而不是经 state 传给 <img src>），
 * 避免 StrictMode 清理阶段 revoke 的旧 URL 被 React 再次提交到 img.src。
 *
 * 内存优先：组件卸载时必须 revoke object URL，否则位图会一直驻留内存。
 */

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { BookMetaLite } from '../core/Book'
import { extractCoverPalette, type CoverPalette } from '../core/coverPalette'

export default function BookCover({
  book,
  alt = '',
  className = '',
  onPalette,
  children,
}: {
  book: BookMetaLite
  alt?: string
  className?: string
  onPalette?: (palette: CoverPalette) => void
  children?: ReactNode
}) {
  const imgRef = useRef<HTMLImageElement>(null)
  /** 当前生效的封面 URL（onError 用它区分"旧 URL 被 revoke"与"真解码失败"） */
  const currentUrlRef = useRef<string | null>(null)
  /** 封面解码失败时退回文字封面，避免破图问号 */
  const [coverFailed, setCoverFailed] = useState(false)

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

  const initial = book.title.charAt(0).toUpperCase()

  return (
    <div className={`book-cover${className ? ` ${className}` : ''}`}>
      {book.cover && !coverFailed ? (
        <img
          ref={imgRef}
          alt={alt}
          loading="lazy"
          onLoad={e => {
            const palette = extractCoverPalette(e.currentTarget)
            if (palette) onPalette?.(palette)
          }}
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
      {children}
    </div>
  )
}
