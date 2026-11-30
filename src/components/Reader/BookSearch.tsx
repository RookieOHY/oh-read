/**
 * 「搜本书」面板（目录抽屉的第一个标签）
 *
 * 纯展示组件：搜索状态由 ReaderView 通过 useBookSearch 持有，
 * 这样关抽屉 / 切标签都不会丢结果（见 useBookSearch 的注释）。
 *
 * 交互：
 * - 打开面板即聚焦输入框
 * - 命中片段是 foliate 给的结构化 { pre, match, post }，命中词单独加 <mark>
 * - 点击结果 → onPick(扁平下标)，由 ReaderView 跳转并关抽屉
 */

import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../Icons'
import { excerptText, type SearchGroup, type SearchHit, type SearchPhase } from './useBookSearch'

interface Props {
  query: string
  onQueryChange: (query: string) => void
  groups: SearchGroup[]
  phase: SearchPhase
  /** 当前停在哪条命中的 cfi（结果列表里高亮它） */
  activeCfi: string | null
  /** 扁平下标（跨章节连续计数） */
  onPick: (index: number) => void
}

const MAX_HITS = 300

/** 片段渲染：命中词加 <mark>，前后文保持原样 */
function renderExcerpt(excerpt: SearchHit['excerpt']): ReactNode {
  if (typeof excerpt === 'string' || !excerpt) return excerptText(excerpt)
  return (
    <>
      {excerpt.pre}
      <mark>{excerpt.match}</mark>
      {excerpt.post}
    </>
  )
}

export default function BookSearch({ query, onQueryChange, groups, phase, activeCfi, onPick }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  // 打开面板即聚焦输入框（键盘用户不用再 Tab 找）
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const total = groups.reduce((sum, group) => sum + group.items.length, 0)
  const trimmed = query.trim()

  // 跨章节的扁平下标：第 i 组的第一条是全部结果里的第几条
  const offsets = groups.reduce<number[]>((acc, _group, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + groups[i - 1].items.length)
    return acc
  }, [])

  return (
    <div className="search-pane">
      <div className="search-field">
        <Icon name="search" size={15} />
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="搜索本书内容"
          aria-label="搜索本书内容"
          onChange={e => onQueryChange(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="search-clear"
            aria-label="清空搜索"
            onClick={() => {
              onQueryChange('')
              inputRef.current?.focus()
            }}
          >
            <Icon name="close" size={13} />
          </button>
        )}
      </div>

      {phase === 'searching' && <div className="search-status">搜索中…</div>}
      {phase === 'done' && total > 0 && (
        <div className="search-status">
          找到 {total} 处{total >= MAX_HITS ? `（仅显示前 ${MAX_HITS} 条）` : ''}
        </div>
      )}
      {phase === 'done' && total === 0 && <div className="toc-empty">没有找到「{trimmed}」</div>}

      <div className="search-results">
        {groups.map((group, groupIndex) => {
          const start = offsets[groupIndex]
          return (
            <section className="search-group" key={`${group.label}-${groupIndex}`}>
              <h4 className="search-group-title">{group.label}</h4>
              {group.items.map((hit, i) => (
                <button
                  type="button"
                  className={`search-hit ${hit.cfi === activeCfi ? 'active' : ''}`}
                  key={hit.cfi}
                  title={excerptText(hit.excerpt)}
                  onClick={() => onPick(start + i)}
                >
                  {renderExcerpt(hit.excerpt)}
                </button>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}
