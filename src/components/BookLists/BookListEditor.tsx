/**
 * 书单编辑对话框：新建 / 修改名称与书籍成员。
 *
 * 草稿态在对话框内部（name + 勾选集合），点「创建 / 完成」才一次性提交；
 * 取消 / Esc / 点遮罩直接放弃草稿。书籍勾选顺序：保留原有顺序，新勾选按书架顺序追加。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { BookMetaLite } from '../../core/Book'
import {
  BOOK_LIST_NAME_MAX,
  normalizeBookListName,
  type BookList,
} from '../../core/bookLists'
import { Icon } from '../Icons'
import BookCover from '../BookCover'

interface Props {
  /** create = 新建书单；edit = 编辑已有书单 */
  mode: 'create' | 'edit'
  /** edit 模式下的目标书单 */
  list?: BookList
  books: BookMetaLite[]
  onSave: (name: string, bookIds: string[]) => void
  onClose: () => void
}

export default function BookListEditor({ mode, list, books, onSave, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(list?.name ?? '')
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => {
    if (!list) return new Set<string>()
    const existing = new Set(books.map(book => book.id))
    return new Set(list.bookIds.filter(id => existing.has(id)))
  })

  // 打开时聚焦名称输入框；Esc 关闭
  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const cleanName = normalizeBookListName(name)
  const canSubmit = cleanName.length > 0

  /** 已存在的书单顺序优先，新成员按书架顺序追加 */
  const orderedBookIds = useMemo(() => {
    const existingOrder = (list?.bookIds ?? []).filter(id => selected.has(id))
    const existingSet = new Set(existingOrder)
    const added = books.map(book => book.id).filter(id => selected.has(id) && !existingSet.has(id))
    return [...existingOrder, ...added]
  }, [list?.bookIds, selected, books])

  const toggle = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canSubmit) return
    onSave(cleanName, orderedBookIds)
  }

  return (
    <div
      className="modal-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="bl-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bl-editor-title"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="bl-dialog-head">
          <h2 id="bl-editor-title">{mode === 'create' ? '新建书单' : '编辑书单'}</h2>
          <button type="button" className="bl-dialog-close" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        <form className="bl-dialog-body" onSubmit={handleSubmit}>
          <label className="bl-field">
            <span className="bl-field-label">书单名称</span>
            <input
              ref={inputRef}
              className="bl-input"
              type="text"
              value={name}
              maxLength={BOOK_LIST_NAME_MAX}
              placeholder="例如：想读的经典"
              onChange={e => setName(e.target.value)}
            />
          </label>

          <div className="bl-pick-head">
            <span className="bl-field-label">选择书籍（已选 {selected.size} 本）</span>
            {books.length > 0 && (
              <span className="bl-pick-quick">
                <button
                  type="button"
                  className="bl-link-btn"
                  onClick={() => setSelected(new Set(books.map(book => book.id)))}
                >
                  全选
                </button>
                <button
                  type="button"
                  className="bl-link-btn"
                  onClick={() => setSelected(new Set<string>())}
                >
                  清空
                </button>
              </span>
            )}
          </div>

          {books.length === 0 ? (
            <p className="bl-dialog-hint">书架里还没有书，先导入书籍再来挑选。</p>
          ) : (
            <div className="bl-pick-list">
              {books.map(book => {
                const checked = selected.has(book.id)
                return (
                  <button
                    key={book.id}
                    type="button"
                    className={`bl-pick-item${checked ? ' checked' : ''}`}
                    aria-pressed={checked}
                    title={book.title}
                    onClick={() => toggle(book.id)}
                  >
                    <span className="bl-pick-cover">
                      <BookCover book={book} alt="" />
                    </span>
                    <span className="bl-pick-title">{book.title}</span>
                    <span className="bl-pick-check" aria-hidden="true">
                      {checked && <Icon name="check" size={12} />}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          <footer className="bl-dialog-foot">
            <button type="button" className="bl-btn ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="bl-btn primary" disabled={!canSubmit}>
              {mode === 'create' ? '创建' : '完成'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
