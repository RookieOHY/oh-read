/**
 * 书籍信息面板（参考 Readest 的 BookDetailModal）
 *
 * 触发：卡片 hover 右上角「⋯」/ 右键菜单「书籍信息」。
 * 内容：封面 + 书名作者 + 格式/大小/导入时间/进度/阅读时长/文件名。
 * 纯信息展示，不放动作按钮（打开/置顶/移出走卡片与右键菜单）。
 *
 * 为什么是居中模态而不是贴着卡片的气泡：
 *   与 Readest 一致，且不用处理书架边缘/滚动时的锚点夹取，键盘与读屏也更简单。
 *
 * 内存注意：封面缩略图同样走 object URL，卸载必须 revoke。
 */

import { useEffect, useRef } from 'react'
import type { BookRecord } from '../../core/Book'
import {
  bookFormatLabel,
  formatBytes,
  formatDate,
  formatPercent,
  formatReadingTime,
} from '../../core/format'
import { Icon } from '../Icons'

interface Props {
  /** 完整记录（文件本体只用来读 size，不读内容） */
  book: BookRecord
  /** 全书阅读比例 0~1 */
  progress?: number
  /** 累计阅读秒数（没有统计记录时为 undefined） */
  readingSeconds?: number
  onClose: () => void
}

/** 信息格：标签在上、值在下（一行 3 项）；wide 跨 2 列，full 独占一行 */
function Row({
  label,
  value,
  wide,
  full,
}: {
  label: string
  value: string
  wide?: boolean
  full?: boolean
}) {
  return (
    <div className={`book-info-row${wide ? ' wide' : ''}${full ? ' full' : ''}`}>
      <span className="book-info-label">{label}</span>
      <span className="book-info-value" title={value}>{value}</span>
    </div>
  )
}

export default function BookInfoModal({
  book,
  progress,
  readingSeconds,
  onClose,
}: Props) {
  const coverRef = useRef<HTMLImageElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // 封面缩略图：挂载时创建 object URL，卸载释放（内存优先）
  useEffect(() => {
    if (!book.cover || !coverRef.current) return
    const url = URL.createObjectURL(book.cover)
    coverRef.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [book.cover])

  // Esc 关闭；打开时把焦点移进面板（读屏能感知弹窗）
  useEffect(() => {
    panelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="book-info"
        role="dialog"
        aria-modal="true"
        aria-label={`《${book.title}》的书籍信息`}
        tabIndex={-1}
        ref={panelRef}
        onClick={e => e.stopPropagation()}
      >
        <button className="book-info-close" title="关闭" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>

        <div className="book-info-head">
          <div className="book-info-cover">
            {book.cover ? (
              <img ref={coverRef} alt="" />
            ) : (
              <span className="book-info-cover-fallback" aria-hidden="true">
                {book.title.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="book-info-heading">
            <div className="book-info-title" title={book.title}>{book.title}</div>
            <div className="book-info-author">{book.author || '未知作者'}</div>
          </div>
        </div>

        <div className="book-info-rows">
          <Row label="格式" value={bookFormatLabel(book.fileName, book.format)} />
          <Row label="大小" value={formatBytes(book.file.size)} />
          <Row label="导入时间" value={formatDate(book.addedAt)} />
          <Row label="阅读进度" value={formatPercent(progress)} />
          <Row label="阅读时长" value={formatReadingTime(readingSeconds)} wide />
          <Row label="文件名" value={book.fileName} full />
        </div>

      </div>
    </div>
  )
}
