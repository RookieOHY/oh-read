/**
 * 书单网格里的紧凑文件夹卡片。
 *
 * 只为合拢态的文件夹 + 露头书封预留空间（不再给扇形留一大块空白），
 * 点击后交由聚焦展示层（BookListFocus）把文件夹放大到画面中心并展开扇形。
 * `⋯` 菜单仍在卡片内（管理 / 重命名 / 删除），点它不会触发打开。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { BookList } from '../../core/bookLists'
import { folderInkFor, folderPaletteFor } from '../../core/folderPalette'
import {
  COMPACT_FOLDER_TOP,
  COMPACT_STAGE_H,
  FAN_CARD_H,
  FAN_CLOSED_PEEK,
  FAN_FOLDER_H,
  FAN_FOLDER_W,
} from '../../core/fanLayout'
import { Icon } from '../Icons'
import BookCover from '../BookCover'
import { usePrefersDark } from './usePrefersDark'

/** 网格卡片里最多叠几张书封（只影响露头的一小截观感；完整书单在聚焦层里看） */
const CARD_PREVIEW_COVERS = 5

interface Props {
  list: BookList
  books: BookMetaLite[]
  /** 全局文件夹透明度 */
  transparency: number
  /** 点击文件夹打开聚焦展示层；参数是文件夹正面的矩形，供 FLIP 上浮动画使用 */
  onOpen: (originRect: DOMRect) => void
  onEdit: () => void
  onDelete: () => void
}

export default function BookListCard({
  list,
  books,
  transparency,
  onOpen,
  onEdit,
  onDelete,
}: Props) {
  const folderRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const listBooks = useMemo(
    () =>
      list.bookIds
        .map(id => books.find(book => book.id === id))
        .filter((book): book is BookMetaLite => book != null),
    [list.bookIds, books],
  )
  const previewBooks = useMemo(
    () => listBooks.slice(0, CARD_PREVIEW_COVERS),
    [listBooks],
  )

  const palette = useMemo(() => folderPaletteFor(list.id), [list.id])
  const prefersDark = usePrefersDark()
  const folderInk = folderInkFor(palette, transparency, prefersDark)

  const closeMenu = useCallback(() => {
    setMenuOpen(false)
    setConfirmDelete(false)
  }, [])

  // 菜单打开时：Esc 关闭、点击别处关闭
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) closeMenu()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeMenu()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen, closeMenu])

  const openFromCard = useCallback(() => {
    const el = folderRef.current
    if (el) onOpen(el.getBoundingClientRect())
  }, [onOpen])

  // 露头书封的中心 y：从文件夹顶边往上露出 FAN_CLOSED_PEEK，卡片高 198
  const stackCenterY = COMPACT_FOLDER_TOP - FAN_CLOSED_PEEK + FAN_CARD_H / 2

  return (
    <div
      className={`bl-card-folder${menuOpen ? ' menu-open' : ''}`}
      style={
        {
          height: COMPACT_STAGE_H,
          '--folder-top': `${COMPACT_FOLDER_TOP}px`,
          '--folder-w': `${FAN_FOLDER_W}px`,
          '--folder-h': `${FAN_FOLDER_H}px`,
          '--bl-transparency': transparency,
          '--bl-tint-from': palette.from,
          '--bl-tint-to': palette.to,
          '--bl-ink': folderInk.ink,
          '--bl-ink-shadow': folderInk.shadow,
        } as CSSProperties
      }
      onClick={e => {
        const target = e.target as HTMLElement
        if (target.closest('.bl-meta, .bl-menu')) return
        openFromCard()
      }}
    >
      <div className="bl-card-folders-inner">
        <span className="bl-folder-back" aria-hidden="true" />

        {/* 叠在文件夹里的书封：只露出顶部一小截 */}
        <div className="bl-card-stack" aria-hidden="true">
          {previewBooks.map((book, index) => {
            const t = index - (previewBooks.length - 1) / 2
            return (
              <div
                key={book.id}
                className="bl-grid-cover"
                style={
                  {
                    top: `${stackCenterY + t * 2.6}px`,
                    '--tx': `${t * 7}px`,
                    '--rot': `${t * 2.4}deg`,
                    zIndex: index,
                  } as CSSProperties
                }
              >
                <BookCover book={book} alt="" />
              </div>
            )
          })}
        </div>

        <button
          ref={folderRef}
          type="button"
          className="bl-folder-front"
          aria-label={`打开书单「${list.name}」`}
          onClick={e => {
            e.stopPropagation()
            openFromCard()
          }}
        >
          <span className="bl-folder-tab" aria-hidden="true" />
          <span className="bl-folder-text" aria-hidden="true">
            <span className="bl-folder-name" title={list.name}>{list.name}</span>
            <span className="bl-folder-count">{listBooks.length} 本书</span>
          </span>
          <span className="bl-folder-tag" aria-hidden="true">书单</span>
        </button>
      </div>

      {/* 管理菜单（⋯）：贴在文件夹右下角 */}
      <div className="bl-meta" ref={menuRef} onClick={e => e.stopPropagation()}>
        <button
          type="button"
          className="bl-more"
          aria-label={`管理书单「${list.name}」`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={e => {
            e.stopPropagation()
            setMenuOpen(v => !v)
            setConfirmDelete(false)
          }}
        >
          <Icon name="more" size={16} />
        </button>
        {menuOpen && (
          <div className="bl-menu" role="menu">
            {confirmDelete ? (
              <div className="bl-menu-confirm">
                <span>删除这个书单？书不会被删除</span>
                <div className="bl-menu-confirm-actions">
                  <button
                    type="button"
                    className="bl-menu-btn"
                    onClick={() => setConfirmDelete(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="bl-menu-btn danger"
                    onClick={() => {
                      closeMenu()
                      onDelete()
                    }}
                  >
                    删除
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="bl-menu-btn"
                  role="menuitem"
                  onClick={() => {
                    closeMenu()
                    onEdit()
                  }}
                >
                  管理书籍 / 重命名
                </button>
                <button
                  type="button"
                  className="bl-menu-btn danger"
                  role="menuitem"
                  onClick={() => setConfirmDelete(true)}
                >
                  删除书单
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
