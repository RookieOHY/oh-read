/**
 * 书单页
 *
 * 网格只展示紧凑的合拢态文件夹卡片，样式在设置页选择（默认「档案紫」）：
 *   - 档案紫（ArchiveFolderCard / ArchiveFolderFocus）：视频同款的竖版产品紫档案夹，
 *     点击后浮到窗口中央放大、保持合拢；再点封面才滑出白色书页，一次只展示一本，
 *     点书页 / 翻页条切换下一本（详见 ArchiveFolderFocus）。
 *   - 磨砂玻璃（BookListCard / BookListFocus）：点击浮到中央后同样先保持合拢，
 *     再点封面才展开书封扇形（详见 BookListFocus / BookListStage）。
 * 关闭聚焦层：× / 点遮罩 / Esc（Esc 先合上文件夹 / 取消选中，再按一次关闭）。
 *
 * 数据：
 *   - 书单是「书籍 id 的引用集合」，走 localStorage（core/bookLists）。
 *   - 书单页只展示仍存在于书架的书籍；被删掉的书自动从展示中消失。
 *
 * 管理入口：
 *   - 顶部「新建书单」/ 空态按钮 → BookListEditor（名称 + 勾选书籍）
 *   - 卡片右下角「⋯」→ 管理书籍 / 重命名 / 删除书单（两步确认）
 *   - 书架多选「分组」→ AddToListModal 把选中的书加入已有/新书单
 */

import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BookMetaLite } from '../../core/Book'
import {
  createBookList,
  deleteBookList,
  loadBookLists,
  loadFolderStyle,
  loadFolderTransparency,
  renameBookList,
  saveBookLists,
  setListBooks,
  type BookList,
  type FolderStyle,
} from '../../core/bookLists'
import { Icon } from '../Icons'
import ArchiveFolderCard from './ArchiveFolderCard'
import ArchiveFolderFocus from './ArchiveFolderFocus'
import BookListCard from './BookListCard'
import BookListEditor from './BookListEditor'
import BookListFocus from './BookListFocus'

interface Props {
  books: BookMetaLite[]
  /** 打开一本书（App 层取完整记录后切换到阅读视图） */
  onOpen: (book: BookMetaLite) => void
}

type EditorState =
  | { mode: 'create' }
  | { mode: 'edit'; listId: string }
  | null

export default function BookLists({ books, onOpen }: Props) {
  /** 书单数据（挂载时读一次；变更后立即写回 localStorage） */
  const [lists, setLists] = useState<BookList[]>(() => loadBookLists())
  /** 文件夹样式：档案紫（默认，视频同款）/ 磨砂玻璃；在设置页「外观 → 书单文件夹」里切换 */
  const [folderStyle] = useState<FolderStyle>(() => loadFolderStyle())
  /** 文件夹透明度：全局配置，仅磨砂玻璃样式使用（档案紫为不透明纸质外壳） */
  const [transparency] = useState<number>(() => loadFolderTransparency())
  /** 当前在居中聚焦展示层里打开的书单（同时只开一个） */
  const [focusedListId, setFocusedListId] = useState<string | null>(null)
  /** 打开聚焦层时来源文件夹正面的矩形，供 FLIP 上浮动画使用（state 便于渲染时传给聚焦层） */
  const [focusOrigin, setFocusOrigin] = useState<DOMRect | null>(null)
  /** 打开聚焦层前的焦点元素；关闭后把焦点还回去 */
  const triggerRef = useRef<HTMLElement | null>(null)
  /** 当前飞到中央的书（属于哪个书单 + 书 id） */
  const [selected, setSelected] = useState<{ listId: string; bookId: string } | null>(null)
  /** 新建 / 编辑对话框 */
  const [editor, setEditor] = useState<EditorState>(null)

  const applyLists = useCallback((next: BookList[]) => {
    setLists(next)
    saveBookLists(next)
  }, [])

  /**
   * 选中态只在「书单仍存在、书仍存在且仍在书单里」时有效。
   * 用派生值兜底（而不是 effect 里 setState），删书 / 编辑书单后界面不会卡在失效的选中态。
   */
  const validSelected =
    selected &&
    books.some(book => book.id === selected.bookId) &&
    lists.some(
      list => list.id === selected.listId && list.bookIds.includes(selected.bookId),
    )
      ? selected
      : null

  const focusedList = focusedListId
    ? lists.find(list => list.id === focusedListId) ?? null
    : null

  const openFocus = useCallback((listId: string, originRect: DOMRect) => {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setFocusOrigin(originRect)
    setSelected(null)
    setFocusedListId(listId)
  }, [])

  const closeFocus = useCallback(() => {
    setFocusedListId(null)
    setSelected(null)
    const trigger = triggerRef.current
    triggerRef.current = null
    // 等聚焦层卸载、网格恢复后再把焦点还给来源文件夹
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }))
  }, [])

  const handleCreate = useCallback(
    (name: string, bookIds: string[]) => {
      const { lists: next, list } = createBookList(lists, name, bookIds)
      if (!list) return
      applyLists(next)
      setEditor(null)
      // 新建后直接浮到中央打开，立刻能看到扇形效果
      triggerRef.current = null
      setFocusOrigin(null)
      setSelected(null)
      setFocusedListId(list.id)
    },
    [lists, applyLists],
  )

  const handleEditSave = useCallback(
    (listId: string, name: string, bookIds: string[]) => {
      // 先整体设置书籍，再重命名（两步都可能更新 updatedAt）
      let next = setListBooks(lists, listId, bookIds)
      next = renameBookList(next, listId, name)
      applyLists(next)
      setEditor(null)
      if (selected && selected.listId === listId && !bookIds.includes(selected.bookId)) {
        setSelected(null)
      }
    },
    [lists, applyLists, selected],
  )

  const handleDelete = useCallback(
    (listId: string) => {
      applyLists(deleteBookList(lists, listId))
      if (focusedListId === listId) {
        setFocusedListId(null)
        triggerRef.current = null
      }
      if (selected?.listId === listId) setSelected(null)
    },
    [lists, applyLists, focusedListId, selected],
  )

  const editingList =
    editor?.mode === 'edit' ? lists.find(list => list.id === editor.listId) ?? null : null

  return (
    <div className="booklists" role="region" aria-label="书单">
      <div className="library-head">
        <div className="library-heading">
          <h1>书单</h1>
          {lists.length > 0 && <span className="booklists-count">{lists.length} 个书单</span>}
        </div>
        <div className="booklists-tools">
          <button
            type="button"
            className="bl-new-btn"
            onClick={() => setEditor({ mode: 'create' })}
          >
            <Icon name="plus" size={15} />
            <span>新建书单</span>
          </button>
        </div>
      </div>

      {lists.length === 0 ? (
        <div className="bl-empty">
          <div className="empty-icon">
            <Icon name="folder" size={40} />
          </div>
          <h2>还没有书单</h2>
          <p>把藏书按主题收进书单：点开文件夹，里面的书会一份份翻给你看。</p>
          <button
            type="button"
            className="bl-btn primary"
            onClick={() => setEditor({ mode: 'create' })}
          >
            <Icon name="plus" size={15} />
            <span>新建书单</span>
          </button>
        </div>
      ) : (
        <div className={`booklists-grid${folderStyle === 'archive' ? ' archive' : ''}`}>
          {lists.map(list =>
            folderStyle === 'archive' ? (
              <ArchiveFolderCard
                key={list.id}
                list={list}
                books={books}
                onOpen={rect => openFocus(list.id, rect)}
                onEdit={() => setEditor({ mode: 'edit', listId: list.id })}
                onDelete={() => handleDelete(list.id)}
              />
            ) : (
              <BookListCard
                key={list.id}
                list={list}
                books={books}
                transparency={transparency}
                onOpen={rect => openFocus(list.id, rect)}
                onEdit={() => setEditor({ mode: 'edit', listId: list.id })}
                onDelete={() => handleDelete(list.id)}
              />
            ),
          )}
        </div>
      )}

      {focusedList &&
        createPortal(
          folderStyle === 'archive' ? (
            <ArchiveFolderFocus
              key={focusedList.id}
              list={focusedList}
              books={books}
              originRect={focusOrigin}
              onOpenBook={onOpen}
              onClose={closeFocus}
              editorOpen={editor != null}
            />
          ) : (
            <BookListFocus
              key={focusedList.id}
              list={focusedList}
              books={books}
              transparency={transparency}
              selectedBookId={
                validSelected?.listId === focusedList.id ? validSelected.bookId : null
              }
              originRect={focusOrigin}
              onSelectBook={bookId => setSelected({ listId: focusedList.id, bookId })}
              onDeselectBook={() => setSelected(null)}
              onOpenBook={onOpen}
              onEdit={() => setEditor({ mode: 'edit', listId: focusedList.id })}
              onDelete={() => handleDelete(focusedList.id)}
              onClose={closeFocus}
              editorOpen={editor != null}
            />
          ),
          document.body,
        )}

      {editor?.mode === 'create' && (
        <BookListEditor
          mode="create"
          books={books}
          onSave={handleCreate}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.mode === 'edit' && editingList && (
        <BookListEditor
          mode="edit"
          list={editingList}
          books={books}
          onSave={(name, bookIds) => handleEditSave(editingList.id, name, bookIds)}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  )
}
