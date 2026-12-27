/**
 * 书单页
 *
 * 每个书单是一只半透明磨砂玻璃文件夹：合拢时只露出里面叠放的书封顶部，
 * 点开文件夹，封面向上抽出并摊成手持扑克牌的扇形；悬停抬升单本，
 * 点击封面让它飞到舞台中央、其余淡出（详见 BookListStage）。
 *
 * 数据：
 *   - 书单是「书籍 id 的引用集合」，走 localStorage（core/bookLists）。
 *   - 书单页只展示仍存在于书架的书籍；被删掉的书自动从展示中消失。
 *
 * 管理入口：
 *   - 顶部「新建书单」/ 空态按钮 → BookListEditor（名称 + 勾选书籍）
 *   - 文件夹下方「⋯」→ 管理书籍 / 重命名 / 删除书单（两步确认）
 *   - 书架多选「分组」→ AddToListModal 把选中的书加入已有/新书单
 */

import { useCallback, useEffect, useState } from 'react'
import type { BookMetaLite } from '../../core/Book'
import {
  createBookList,
  deleteBookList,
  loadBookLists,
  loadFolderTransparencyMap,
  removeFolderTransparency,
  renameBookList,
  resolveFolderTransparency,
  saveBookLists,
  saveFolderTransparencyMap,
  setFolderTransparency,
  setListBooks,
  type BookList,
  type FolderTransparencyMap,
} from '../../core/bookLists'
import { Icon } from '../Icons'
import BookListEditor from './BookListEditor'
import BookListStage from './BookListStage'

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
  /** 每个书单文件夹各自的透明度（0 = 不透明，越大越透）；未单独调过的走默认值 */
  const [transparencies, setTransparencies] = useState<FolderTransparencyMap>(() =>
    loadFolderTransparencyMap(),
  )
  /** 透明度映射持久化：任何文件夹的滑杆变化都只写回它自己的条目 */
  useEffect(() => {
    saveFolderTransparencyMap(transparencies)
  }, [transparencies])
  /** 当前展开成扇形的书单（同时只开一个） */
  const [openListId, setOpenListId] = useState<string | null>(null)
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

  // Esc：先退出选中，再收起展开的书单（对话框打开时交给对话框自己处理）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editor || e.defaultPrevented) return
      if (validSelected) {
        e.preventDefault()
        setSelected(null)
      } else if (openListId) {
        e.preventDefault()
        setOpenListId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor, validSelected, openListId])

  const toggleOpen = useCallback((listId: string) => {
    setSelected(null)
    setOpenListId(prev => (prev === listId ? null : listId))
  }, [])

  /** 只改动当前文件夹（书单）自己的透明度，不联动其它文件夹 */
  const handleTransparency = useCallback((listId: string, value: number) => {
    setTransparencies(prev => setFolderTransparency(prev, listId, value))
  }, [])

  const handleCreate = useCallback(
    (name: string, bookIds: string[]) => {
      const { lists: next, list } = createBookList(lists, name, bookIds)
      if (!list) return
      applyLists(next)
      setEditor(null)
      // 新建后直接展开这只文件夹，立刻能看到扇形效果
      setOpenListId(list.id)
      setSelected(null)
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
      setTransparencies(prev => removeFolderTransparency(prev, listId))
      if (openListId === listId) setOpenListId(null)
      if (selected?.listId === listId) setSelected(null)
    },
    [lists, applyLists, openListId, selected],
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
          <p>把藏书按主题收进书单：点开玻璃文件夹，书封会像手牌一样摊开。</p>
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
        <div className="booklists-grid">
          {lists.map(list => (
            <BookListStage
              key={list.id}
              list={list}
              books={books}
              open={openListId === list.id}
              selectedBookId={validSelected?.listId === list.id ? validSelected.bookId : null}
              transparency={resolveFolderTransparency(transparencies, list.id)}
              onTransparencyChange={value => handleTransparency(list.id, value)}
              onToggleOpen={() => toggleOpen(list.id)}
              onSelectBook={bookId => setSelected({ listId: list.id, bookId })}
              onDeselectBook={() => setSelected(null)}
              onOpenBook={onOpen}
              onEdit={() => setEditor({ mode: 'edit', listId: list.id })}
              onDelete={() => handleDelete(list.id)}
            />
          ))}
        </div>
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
