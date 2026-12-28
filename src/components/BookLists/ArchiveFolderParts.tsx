/**
 * 档案紫文件夹（视频同款「CONFIDENTIAL FILES」）的共享视觉部件。
 *
 * 这里只放纯展示的零件：品牌 logo、产品紫封面（只印书单名 + 本数）、白色档案书页；
 * 网格卡片（ArchiveFolderCard）与聚焦展示层（ArchiveFolderFocus）都用它们，
 * 尺寸由外层的 --af-w / --af-h 决定（网格 184×228，聚焦 360×446）。
 */

import type { MouseEvent, RefObject } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { BookList } from '../../core/bookLists'
import BookCover from '../BookCover'
import { Icon } from '../Icons'

/** 视频里书页背面的竖排提示字（保持英文，和封面小字同一套档案视觉） */
export const ARCHIVE_EDGE_LABEL = 'DO NOT OPEN'
/** 白纸书页抬头用的档案字样（只出现在书页正面，封面上不再显示） */
export const ARCHIVE_KICKER = 'CONFIDENTIAL FILES'

/**
 * 封面左上角的品牌标：直接复用 public 里的 logo（logo-e，白底紫线的书形标）。
 * 档案紫封面上用白底版本，书形轮廓才看得清；不要再用视频里的六瓣星标。
 */
export function ArchiveMark({ className = '' }: { className?: string }) {
  return (
    <img
      className={`af-mark${className ? ` ${className}` : ''}`}
      src="/logo-e.svg"
      alt=""
      draggable={false}
      aria-hidden="true"
    />
  )
}

/** 书页背面的竖排「DO NOT OPEN」标签（探出 / 滑出时从页面右缘看到） */
export function ArchiveVerticalLabel() {
  return <span className="af-vertical">{ARCHIVE_EDGE_LABEL}</span>
}

/** 可点击的产品紫封面：品牌 logo + 底部两行字（书单名 / 本数）；不放英文抬头与「内部书单」后缀 */
export function ArchiveCover({
  list,
  count,
  coverRef,
  label,
  ariaExpanded,
  onClick,
}: {
  list: BookList
  count: number
  coverRef?: RefObject<HTMLButtonElement | null>
  label: string
  ariaExpanded?: boolean
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      ref={coverRef}
      type="button"
      className="af-cover"
      aria-label={label}
      aria-expanded={ariaExpanded}
      onClick={onClick}
    >
      <ArchiveMark className="af-cover-mark" />
      <span className="af-cover-text" aria-hidden="true">
        <span className="af-name" title={list.name}>
          {list.name}
        </span>
        <span className="af-count">{count} 本书</span>
      </span>
    </button>
  )
}

/**
 * 白色档案书页的正面：
 * 上方抬头 + 编号 → 大书名 → 作者 → 档案提示语 → 底部拍立得式封面照片 + 书单 / 序号 / 「开始阅读」。
 * 点击书页（除按钮外）由聚焦层处理为「翻到下一本」。
 */
export function ArchiveBookPage({
  list,
  book,
  index,
  total,
  onOpenBook,
}: {
  list: BookList
  book: BookMetaLite
  index: number
  total: number
  onOpenBook: (book: BookMetaLite) => void
}) {
  const no = String(index + 1).padStart(2, '0')
  return (
    <>
      <div className="af-paper-head">
        <span className="af-paper-kicker">{ARCHIVE_KICKER}</span>
        <span className="af-paper-no">NO. {no}</span>
      </div>
      <div className="af-paper-title" title={book.title}>
        {book.title}
      </div>
      <div className="af-paper-author">{book.author?.trim() || '佚名'} · 著</div>
      <p className="af-paper-note">
        本页仅供书单持有人查阅。请勿涂改、折页或外传；阅后请将档案归还原位。
      </p>
      <p className="af-paper-note af-paper-note-sub">
        {total > 1
          ? `本档案收录于书单「${list.name}」，共 ${total} 本；点击书页可翻阅下一份。`
          : `本档案是书单「${list.name}」里唯一的一本。`}
      </p>
      <div className="af-paper-foot">
        <div className="af-paper-photo">
          <BookCover book={book} alt="" />
        </div>
        <div className="af-paper-meta">
          <span className="af-paper-list" title={list.name}>
            {list.name}
          </span>
          <span className="af-paper-stat">
            档案 {no} / 共 {String(total).padStart(2, '0')} 本
          </span>
          <button
            type="button"
            className="af-start-btn"
            onClick={e => {
              e.stopPropagation()
              onOpenBook(book)
            }}
          >
            <Icon name="bookOpen" size={13} />
            <span>开始阅读</span>
          </button>
        </div>
      </div>
    </>
  )
}
