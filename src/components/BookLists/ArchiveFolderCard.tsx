/**
 * 书单网格里的「档案紫」文件夹卡片（视频同款样式，产品紫外壳）。
 *
 * 合拢的竖版产品紫档案夹：左上品牌 logo（logo-e）、左下只印书单名 / 本数（封面上不放英文抬头与「内部书单」后缀）；
 * 书页的白色边缘收在封面后面，悬停 / 键盘聚焦时文件夹轻轻倾斜、封面微开、书页探出一点。
 * 点击整只文件夹 → 由聚焦展示层（ArchiveFolderFocus）把文件夹放大到窗口中央；
 * 右下角 ⋯ 菜单（管理 / 重命名 / 两步确认删除）点它不会触发打开。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { BookList } from '../../core/bookLists'
import { Icon } from '../Icons'
import { ArchiveCover, ArchiveVerticalLabel } from './ArchiveFolderParts'

interface Props {
  list: BookList
  books: BookMetaLite[]
  /** 点击文件夹打开聚焦展示层；参数是网格里封面的矩形，供 FLIP 上浮动画使用 */
  onOpen: (originRect: DOMRect) => void
  onEdit: () => void
  onDelete: () => void
}

export default function ArchiveFolderCard({
  list,
  books,
  onOpen,
  onEdit,
  onDelete,
}: Props) {
  const coverRef = useRef<HTMLButtonElement>(null)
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
    const el = coverRef.current
    if (el) onOpen(el.getBoundingClientRect())
  }, [onOpen])

  return (
    <div
      className={`af-card${menuOpen ? ' menu-open' : ''}`}
      onClick={e => {
        const target = e.target as HTMLElement
        if (target.closest('.bl-meta, .bl-menu')) return
        openFromCard()
      }}
    >
      <div className="af-card-inner">
        <div className="af-folder" data-phase="closed">
          <span className="af-back" aria-hidden="true" />

          {/* 收在封面后面的白色书页：只从右边露出竖排 DO NOT OPEN 的一小截 */}
          <div className="af-doc" aria-hidden="true">
            <div className="af-doc-face af-doc-back">
              <ArchiveVerticalLabel />
            </div>
          </div>

          <ArchiveCover
            list={list}
            count={listBooks.length}
            coverRef={coverRef}
            label={`打开书单「${list.name}」`}
            onClick={e => {
              e.stopPropagation()
              openFromCard()
            }}
          />
        </div>
      </div>

      {/* 管理菜单（⋯）：贴在封面右下角，白色墨色，悬停 / 聚焦时提亮 */}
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
