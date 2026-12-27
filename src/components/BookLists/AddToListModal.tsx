/**
 * 「添加到书单」弹窗：书架多选 → 分组时打开。
 *
 * 选择已有书单或新建一个书单，把传入的书籍 id 一次性加入。
 * 数据读写直接走 core/bookLists（与书单页共用同一份 localStorage 数据）。
 */

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  addBooksToList,
  BOOK_LIST_NAME_MAX,
  createBookList,
  loadBookLists,
  normalizeBookListName,
  saveBookLists,
} from '../../core/bookLists'
import { Icon } from '../Icons'

interface Props {
  /** 本次要加入书单的书籍 id */
  bookIds: string[]
  onClose: () => void
  /** 操作完成后的提示文案（由 App 层用 toast 展示） */
  onDone: (message: string) => void
}

export default function AddToListModal({ bookIds, onClose, onDone }: Props) {
  const [lists] = useState(() => loadBookLists())
  const [choice, setChoice] = useState<string>(() => lists[0]?.id ?? 'new')
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (choice === 'new') inputRef.current?.focus()
    else panelRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [choice, onClose])

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (choice === 'new') {
      const cleanName = normalizeBookListName(newName)
      if (!cleanName) {
        setError('请输入书单名称')
        inputRef.current?.focus()
        return
      }
      const { lists: next, list } = createBookList(lists, cleanName, bookIds)
      if (!list) {
        setError('请输入书单名称')
        return
      }
      saveBookLists(next)
      onClose()
      onDone(`已新建书单《${list.name}》，加入 ${bookIds.length} 本书`)
      return
    }
    const target = lists.find(list => list.id === choice)
    if (!target) {
      setError('书单不存在，请重新选择')
      return
    }
    const existing = new Set(target.bookIds)
    const added = bookIds.filter(id => !existing.has(id)).length
    saveBookLists(addBooksToList(lists, choice, bookIds))
    onClose()
    onDone(
      added > 0
        ? `已将 ${added} 本加入《${target.name}》`
        : `《${target.name}》已包含所选书籍`,
    )
  }

  return (
    <div
      className="modal-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="bl-dialog bl-dialog-narrow"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bl-add-title"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="bl-dialog-head">
          <h2 id="bl-add-title">添加到书单</h2>
          <button type="button" className="bl-dialog-close" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        <form className="bl-dialog-body" onSubmit={handleSubmit}>
          <p className="bl-dialog-hint">把选中的 {bookIds.length} 本书加入：</p>

          <div className="bl-choice-list" role="radiogroup" aria-label="选择书单">
            {lists.map(list => (
              <label
                key={list.id}
                className={`bl-choice${choice === list.id ? ' active' : ''}`}
              >
                <input
                  type="radio"
                  name="bl-target"
                  checked={choice === list.id}
                  onChange={() => {
                    setChoice(list.id)
                    setError('')
                  }}
                />
                <span className="bl-choice-name" title={list.name}>{list.name}</span>
                <span className="bl-choice-count">{list.bookIds.length} 本</span>
              </label>
            ))}

            <div className={`bl-choice-wrap${choice === 'new' ? ' active' : ''}`}>
              <label className={`bl-choice${choice === 'new' ? ' active' : ''}`}>
                <input
                  type="radio"
                  name="bl-target"
                  checked={choice === 'new'}
                  onChange={() => {
                    setChoice('new')
                    setError('')
                  }}
                />
                <span className="bl-choice-name">新建书单…</span>
              </label>
              {choice === 'new' && (
                <input
                  ref={inputRef}
                  className="bl-input"
                  type="text"
                  value={newName}
                  maxLength={BOOK_LIST_NAME_MAX}
                  placeholder="输入书单名称，例如：想读的经典"
                  aria-label="新书单名称"
                  onChange={e => {
                    setNewName(e.target.value)
                    setError('')
                  }}
                />
              )}
            </div>
          </div>

          {error && <p className="bl-field-error" role="alert">{error}</p>}

          <footer className="bl-dialog-foot">
            <button type="button" className="bl-btn ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="bl-btn primary">
              {choice === 'new' ? '创建并添加' : '添加'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
