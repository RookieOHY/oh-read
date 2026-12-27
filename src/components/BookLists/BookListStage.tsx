/**
 * 单个书单舞台：玻璃文件夹 + 内部叠放的封面。
 *
 * 交互（与视频一致）：
 *   - 合拢：封面叠在文件夹里，只从顶边露出一小截；点击文件夹展开
 *   - 展开：封面从文件夹里垂直抽出，向左右摊成扇形（中间最高、两侧降低并外倾）
 *   - 悬停：该封面单独上抬、轻微放大、加阴影；移开自然回落（弹簧缓动）
 *   - 点击封面：封面飞到舞台中央、转正放大，其余封面与文件夹淡出，显示书名与「开始阅读」
 *   - 关闭（× / Esc / 点空白）：封面飞回扇形原位，其余内容淡入
 *
 * 文件夹本身保持原位不动，只通过正面底边的"开口"轻微下移表现被抽开的效果。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent } from 'react'
import type { BookMetaLite } from '../../core/Book'
import { MAX_FOLDER_TRANSPARENCY, type BookList } from '../../core/bookLists'
import {
  computeFanSlots,
  FAN_FOLDER_H,
  FAN_FOLDER_TOP,
  FAN_FOLDER_W,
  FAN_MAX_SHOWN,
  FAN_SELECTED_CENTER_Y,
  FAN_SELECTED_SCALE,
  FAN_STAGE_H,
} from '../../core/fanLayout'
import { Icon } from '../Icons'
import BookCover from '../BookCover'

interface Props {
  list: BookList
  /** 全部书籍（按 id 关联书单里的引用） */
  books: BookMetaLite[]
  /** 文件夹是否展开成扇形 */
  open: boolean
  /** 当前飞到中央的书籍 id（属于本舞台时才有值） */
  selectedBookId: string | null
  /** 文件夹玻璃透明度（0 = 不透明，越大越透），每个文件夹底边的横线都能调 */
  transparency: number
  onTransparencyChange: (value: number) => void
  onToggleOpen: () => void
  onSelectBook: (bookId: string) => void
  onDeselectBook: () => void
  onOpenBook: (book: BookMetaLite) => void
  /** 打开「管理书籍 / 重命名」对话框 */
  onEdit: () => void
  onDelete: () => void
}

export default function BookListStage({
  list,
  books,
  open,
  selectedBookId,
  transparency,
  onTransparencyChange,
  onToggleOpen,
  onSelectBook,
  onDeselectBook,
  onOpenBook,
  onEdit,
  onDelete,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageWidth, setStageWidth] = useState(420)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const openBtnRef = useRef<HTMLButtonElement>(null)

  // 舞台宽度随栅格响应式变化：扇形半展开宽度据此收缩，保证卡片不越界
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const apply = (width: number) => {
      if (width > 0) setStageWidth(width)
    }
    apply(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const entry = entries[0]
      if (entry) apply(entry.contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // 书单里可能引用了已从书架删除的书：只展示仍存在的
  const listBooks = useMemo(
    () =>
      list.bookIds
        .map(id => books.find(book => book.id === id))
        .filter((book): book is BookMetaLite => book != null),
    [list.bookIds, books],
  )
  const fanBooks = useMemo(() => listBooks.slice(0, FAN_MAX_SHOWN), [listBooks])

  // 已选中的书必须仍在舞台上；若因删书消失则当作未选中
  const selectedBook = useMemo(
    () => (selectedBookId ? fanBooks.find(book => book.id === selectedBookId) ?? null : null),
    [fanBooks, selectedBookId],
  )
  const hasSelected = selectedBook != null

  const slots = useMemo(
    () => computeFanSlots(fanBooks.length, stageWidth, open),
    [fanBooks.length, stageWidth, open],
  )

  // 选中时把焦点移到「开始阅读」，键盘用户可直接回车进入阅读
  useEffect(() => {
    if (hasSelected) openBtnRef.current?.focus({ preventScroll: true })
  }, [hasSelected])

  // 菜单打开时：Esc 关闭、点击别处关闭
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false)
        setConfirmDelete(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setMenuOpen(false)
        setConfirmDelete(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const handleBlankClick = useCallback(() => {
    setMenuOpen(false)
    setConfirmDelete(false)
    if (hasSelected) {
      onDeselectBook()
    } else {
      onToggleOpen()
    }
  }, [hasSelected, onDeselectBook, onToggleOpen])

  const closeMenu = () => {
    setMenuOpen(false)
    setConfirmDelete(false)
  }

  const moreCount = listBooks.length - fanBooks.length

  return (
    <section
      className="bl-stage"
      ref={stageRef}
      data-open={open ? 'true' : 'false'}
      data-selected={hasSelected ? 'true' : 'false'}
      style={
        {
          height: FAN_STAGE_H,
          // 本文件夹自己的透明度（0~90）：写在舞台上，只影响这一个文件夹的玻璃
          '--bl-transparency': transparency,
          // 文件夹几何由 core/fanLayout 统一提供，样式里不再重复魔法数
          '--folder-top': `${FAN_FOLDER_TOP}px`,
          '--folder-w': `${FAN_FOLDER_W}px`,
          '--folder-h': `${FAN_FOLDER_H}px`,
          // 选中后封面中心相对舞台中线要移动的距离，以及放大倍数
          '--selected-ty': `${FAN_SELECTED_CENTER_Y - FAN_STAGE_H / 2}px`,
          '--selected-scale': FAN_SELECTED_SCALE,
        } as CSSProperties
      }
      aria-label={`书单「${list.name}」，${listBooks.length} 本书`}
      onClick={e => {
        // 卡片、文件夹按钮、详情、菜单各自处理点击；其余空白区域切换状态
        const target = e.target as HTMLElement
        if (
          target.closest(
            '.bl-card, .bl-folder-front, .bl-transparency, .bl-detail, .bl-meta, .bl-menu, .bl-selected-close',
          )
        ) {
          return
        }
        handleBlankClick()
      }}
    >
      {/* 文件夹背板：比正面略大，抽出的封面从它前面经过 */}
      <span className="bl-folder-back" aria-hidden="true" />

      {/* 叠放 / 扇形的封面 */}
      <div className="bl-covers">
        {fanBooks.map((book, index) => {
          const slot = slots[index] ?? { x: 0, y: 0, rot: 0 }
          const isSelected = selectedBook?.id === book.id
          const style = {
            '--tx': `${slot.x}px`,
            '--ty': `${slot.y}px`,
            '--rot': `${slot.rot}deg`,
            '--i': index,
            '--z': index,
            '--delay': open ? `${index * 24}ms` : `${(fanBooks.length - 1 - index) * 18}ms`,
          } as CSSProperties
          return (
            <button
              key={book.id}
              type="button"
              className={`bl-card${isSelected ? ' selected' : ''}`}
              style={style}
              aria-label={`《${book.title}》`}
              title={book.title}
              tabIndex={open && !hasSelected ? 0 : -1}
              aria-hidden={hasSelected && !isSelected ? true : undefined}
              onClick={e => {
                e.stopPropagation()
                onSelectBook(book.id)
              }}
              onFocus={(e: FocusEvent<HTMLButtonElement>) => {
                // 键盘聚焦卡片时，露出完整书名
                e.currentTarget.scrollIntoView({ block: 'nearest' })
              }}
            >
              <span className="bl-card-inner">
                <BookCover book={book} alt="" />
              </span>
            </button>
          )
        })}
      </div>

      {/* 文件夹正面（磨砂玻璃） */}
      <button
        type="button"
        className="bl-folder-front"
        aria-expanded={open}
        aria-label={`${open ? '收起' : '展开'}书单「${list.name}」`}
        onClick={e => {
          e.stopPropagation()
          setMenuOpen(false)
          setConfirmDelete(false)
          onToggleOpen()
        }}
      >
        <span className="bl-folder-tab" aria-hidden="true" />
      </button>

      {/*
       * 文件夹底边的横线本身就是透明度滑杆：
       * 拖动它调节玻璃透明度（所有文件夹同步），不触发文件夹展开 / 收起。
       */}
      <div
        className="bl-transparency"
        style={
          {
            '--bl-fill': `${(transparency / MAX_FOLDER_TRANSPARENCY) * 100}%`,
          } as CSSProperties
        }
        onClick={e => e.stopPropagation()}
        onPointerDown={e => e.stopPropagation()}
      >
        <span className="bl-transparency-tip" aria-hidden="true">
          透明度 {transparency}%
        </span>
        <input
          type="range"
          min={0}
          max={MAX_FOLDER_TRANSPARENCY}
          step={1}
          value={transparency}
          aria-label="文件夹透明度"
          aria-valuetext={`${transparency}%`}
          onChange={e => onTransparencyChange(Number(e.target.value))}
        />
      </div>

      {/* 名称 + 书籍数量 + 管理菜单 */}
      <div className="bl-meta" ref={menuRef}>
        <div className="bl-meta-text">
          <span className="bl-name" title={list.name}>{list.name}</span>
          <span className="bl-count">
            {listBooks.length} 本书
            {moreCount > 0 ? ` · 前 ${fanBooks.length} 本` : ''}
          </span>
        </div>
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
        {menuOpen && !hasSelected && (
          <div className="bl-menu" role="menu" onClick={e => e.stopPropagation()}>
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

      {/* 选中封面后的书名与阅读入口 */}
      {selectedBook && (
        <>
          <div
            className="bl-detail"
            role="group"
            aria-label={`《${selectedBook.title}》`}
            onClick={e => e.stopPropagation()}
          >
            <div className="bl-detail-title" title={selectedBook.title}>
              {selectedBook.title}
            </div>
            {selectedBook.author && (
              <div className="bl-detail-author">{selectedBook.author}</div>
            )}
            <button
              ref={openBtnRef}
              type="button"
              className="bl-open-btn"
              onClick={() => onOpenBook(selectedBook)}
            >
              <Icon name="bookOpen" size={15} />
              <span>开始阅读</span>
            </button>
          </div>
          <button
            type="button"
            className="bl-selected-close"
            aria-label="关闭详情，返回书单"
            onClick={e => {
              e.stopPropagation()
              onDeselectBook()
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </>
      )}
    </section>
  )
}
