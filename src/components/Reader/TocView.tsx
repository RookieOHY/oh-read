/**
 * 目录树（抽屉「目录」页）
 *
 * 数据源：foliate-js 的 book.toc，条目结构 { label, href, subitems }。
 * 参照 foliate 官方 ui/tree.js 与 Readest 的 TOCView：
 * - 层级用 subitems 递归，展开状态用 Set 记录（按路径做 key，避免重复 href 冲突）
 * - 当前章节由 relocate 事件的 tocItem.href 驱动，高亮 + 滚动居中
 * - 用 react-virtuoso 虚拟列表：长目录（网络小说可达数千章）只渲染可视行，
 *   避免 foliate issue #386 那种打开目录卡死
 * - 键盘：WAI-ARIA tree 模式，单 Tab 停留点 + 方向键移动焦点
 * - 每行右侧显示页码（微信读书式），数据由 ReaderView 传入的 pageOf 提供
 * - 底部居中的小胶囊：回到顶部 / 回到当前章节 / 去底部（长目录的快速定位）
 * - 顶部「跳到第 N 章」输入框（长目录按章号直达）
 *
 * 点击语义（重要，别改回去）：
 *   箭头 = 展开/收起，文字 = 跳转。
 *   早前是「有子项就只切换展开」，导致「Chapter 1」下面挂小节的节点永远进不去正文。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import type { FoliateTocItem } from '../../types/foliate'
import type { TocPage } from '../../core/pageNumber'
import { matchChapterNumber, parseChapterInput } from '../../core/tocJump'
import { Icon } from '../Icons'

interface Props {
  toc: FoliateTocItem[]
  /** 当前章节的 href（来自 relocate 的 tocItem.href），null 表示尚未定位 */
  currentHref: string | null
  /** 点击目录项：ReaderView 调 view.goTo(href) */
  onNavigate: (href: string) => void
  /** 目录行右侧页码；返回 null 表示这一条算不出页码（不显示） */
  pageOf?: (href: string) => TocPage | null
}

/** 展平后的一行目录 */
interface Row {
  item: FoliateTocItem
  /** 展开状态/祖先定位用的稳定 key（路径，避免重复 href 冲突） */
  key: string
  depth: number
  hasChildren: boolean
  expanded: boolean
  /** 这一行的页码（分组标题没有 href 时为 null） */
  page: TocPage | null
  /** 与上一行同页：淡显，避免「169 169 169」看着像坏了 */
  samePage: boolean
}

/** 虚拟列表底部留白：给浮在最下方的小胶囊让位，避免遮住最后几行 */
const ListFooter = () => <div className="toc-list-footer" />

/**
 * Virtuoso 的 components 必须是稳定引用 —— 每次渲染传新对象字面量
 * 会让它重建内部组件上下文，滚动位置会被重置（表现为点胶囊后跳回顶部）。
 */
const LIST_COMPONENTS = { Footer: ListFooter }

/** 目录少于这个长度时不显示快速定位胶囊（一屏就能看完，没必要） */
const JUMP_MIN_ROWS = 10

/** 目录少于这个长度时不显示「跳到第 N 章」（短目录直接滚更快） */
const JUMP_FIELD_MIN_ROWS = 20

/** 递归展平：只把已展开节点的子项放进行列表 */
function flatten(items: FoliateTocItem[], expanded: Set<string>, depth = 0, prefix = ''): Omit<Row, 'page' | 'samePage'>[] {
  const rows: Omit<Row, 'page' | 'samePage'>[] = []
  items.forEach((item, i) => {
    const key = `${prefix}/${i}`
    const hasChildren = !!item.subitems?.length
    const isExpanded = expanded.has(key)
    rows.push({ item, key, depth, hasChildren, expanded: isExpanded })
    if (hasChildren && isExpanded) {
      rows.push(...flatten(item.subitems!, expanded, depth + 1, key))
    }
  })
  return rows
}

/** 目录条目总数（含未展开的子项）—— 决定是否显示「跳到第 N 章」 */
function countItems(items: FoliateTocItem[]): number {
  return items.reduce((n, item) => n + 1 + (item.subitems?.length ? countItems(item.subitems) : 0), 0)
}

/** 建 href → 祖先 key 列表的映射，用于定位当前项时自动展开 */
function buildAncestorMap(items: FoliateTocItem[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const walk = (list: FoliateTocItem[], prefix: string, ancestors: string[]) => {
    list.forEach((item, i) => {
      const key = `${prefix}/${i}`
      if (item.href) map.set(item.href, ancestors)
      if (item.subitems?.length) walk(item.subitems, key, [...ancestors, key])
    })
  }
  walk(items, '', [])
  return map
}

export default function TocView({ toc, currentHref, onNavigate, pageOf }: Props) {
  const virtuosoRef = useRef<VirtuosoHandle>(null)

  const ancestorMap = useMemo(() => buildAncestorMap(toc), [toc])
  /** 条目总数（含未展开的子项）：判断是不是长目录 */
  const totalItems = useMemo(() => countItems(toc), [toc])

  /**
   * 展开集合：初始只展开「当前章节的祖先」，之后完全交给用户。
   *
   * 这里踩过一个坑：早前把「当前章节的祖先」做成每次渲染派生的强制展开
   * （effectiveExpanded = expanded ∪ 当前路径），结果当前章节所在的整条
   * 祖先链永远折不上 —— 点了收起，下一次渲染又被加回去，表现为「某些目录
   * 展开后再也点不回去」。现在只在挂载时展开一次（抽屉关闭会卸载组件，
   * 重新打开时按当时的章节重新展开），之后用户的每次点击都算数。
   */
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(currentHref ? ancestorMap.get(currentHref) ?? [] : []),
  )
  /** 键盘焦点所在行（aria-activedescendant 跟随它） */
  const [focusIndex, setFocusIndex] = useState(0)
  /** 「跳到第 N 章」输入 */
  const [jumpText, setJumpText] = useState('')
  const [jumpMiss, setJumpMiss] = useState(false)

  /** 展平 + 挂上页码（与上一行同页的淡显，避免「169 169 169」看着像坏了） */
  const rows = useMemo(() => {
    const out: Row[] = []
    for (const row of flatten(toc, expanded)) {
      const page = row.item.href ? pageOf?.(row.item.href) ?? null : null
      const prev = out.length ? out[out.length - 1].page : null
      const samePage = page != null && prev != null && page.page === prev.page
      out.push({ ...row, page, samePage })
    }
    return out
  }, [toc, expanded, pageOf])

  const currentIndex = currentHref ? rows.findIndex(r => r.item.href === currentHref) : -1
  // 折叠后行数变少，焦点可能越界：渲染前统一夹一次
  const activeIndex = rows.length ? Math.min(focusIndex, rows.length - 1) : 0

  /**
   * 定位到当前章节：每个 currentHref 只自动居中一次。
   *
   * 不能用 currentIndex 当依赖 —— 用户展开/折叠任何节点都会让当前行的下标
   * 变化，列表就会把他正在看的目录拽回当前章节（又一个「点了没反应」的假象）。
   */
  const scrolledForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!currentHref || scrolledForRef.current === currentHref) return
    const index = rows.findIndex(r => r.item.href === currentHref)
    if (index < 0) return
    scrolledForRef.current = currentHref
    virtuosoRef.current?.scrollToIndex({ index, align: 'center' })
    // 微任务里更新焦点，避开 effect 内同步 setState 的级联渲染告警
    queueMicrotask(() => setFocusIndex(index))
  }, [currentHref, rows])

  const toggle = useCallback((key: string) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  /**
   * 胶囊跳转：滚到指定行并把它设为键盘焦点（与手动点击的落点一致）。
   * 用瞬时跳转而不是平滑滚动 —— 几千章的长目录平滑滚 4000px 要好几秒，
   * 中途点第二个按钮还会打断动画，体验反而更糟。
   */
  const jumpTo = useCallback((index: number) => {
    const target = Math.min(rows.length - 1, Math.max(0, index))
    virtuosoRef.current?.scrollToIndex({ index: target, align: 'center' })
    setFocusIndex(target)
  }, [rows.length])

  /** 「跳到第 N 章」：按行首章号匹配，命中就滚过去 */
  const runJump = useCallback(() => {
    const n = parseChapterInput(jumpText)
    if (n == null) return
    const index = rows.findIndex(r => matchChapterNumber(r.item.label ?? '', n))
    if (index >= 0) {
      jumpTo(index)
      setJumpText('')
      setJumpMiss(false)
    } else {
      setJumpMiss(true)
    }
  }, [jumpText, rows, jumpTo])

  /** WAI-ARIA tree 键盘导航：只认容器上的按键，统一处理翻页键（阻止冒泡到阅读器） */
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next = activeIndex
    switch (e.key) {
      case 'ArrowDown': next = Math.min(rows.length - 1, activeIndex + 1); break
      case 'ArrowUp': next = Math.max(0, activeIndex - 1); break
      case 'Home': next = 0; break
      case 'End': next = rows.length - 1; break
      case 'ArrowLeft': {
        const row = rows[activeIndex]
        if (row?.hasChildren && row.expanded) toggle(row.key)
        else if (row) {
          // 跳回父节点：找最近一个 depth 更小且排在前方的行
          for (let i = activeIndex - 1; i >= 0; i--) {
            if (rows[i].depth < row.depth) { next = i; break }
          }
        }
        break
      }
      case 'ArrowRight': {
        const row = rows[activeIndex]
        if (row?.hasChildren && !row.expanded) toggle(row.key)
        else if (row?.hasChildren) next = Math.min(rows.length - 1, activeIndex + 1)
        break
      }
      case 'Enter':
      case ' ': {
        const row = rows[activeIndex]
        if (row) {
          if (row.item.href) onNavigate(row.item.href)
          else if (row.hasChildren) toggle(row.key)
        }
        break
      }
      default: return
    }
    e.preventDefault()
    e.stopPropagation()
    if (next !== activeIndex) {
      setFocusIndex(next)
      virtuosoRef.current?.scrollToIndex({ index: next, align: 'center' })
    }
  }

  if (!toc.length) {
    return <div className="toc-empty">这本书没有目录</div>
  }

  return (
    <div className="toc-pane-body">
      {/* 长目录：按章号直达（短目录用不着，直接滚更快） */}
      {totalItems >= JUMP_FIELD_MIN_ROWS && (
        <div className={`toc-jump-field ${jumpMiss ? 'miss' : ''}`}>
          <input
            type="text"
            inputMode="numeric"
            value={jumpText}
            placeholder="跳到第 N 章"
            aria-label="跳到第 N 章"
            onChange={e => {
              setJumpText(e.target.value)
              setJumpMiss(false)
            }}
            onKeyDown={e => {
              // 别让输入框里的方向键/回车冒泡到目录的键盘导航
              e.stopPropagation()
              if (e.key === 'Enter') runJump()
            }}
          />
          {jumpMiss && <span className="toc-jump-miss">没有这一章</span>}
        </div>
      )}

      <div
        className="toc-list"
        role="tree"
        aria-label="目录"
        aria-activedescendant={`toc-row-${activeIndex}`}
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <Virtuoso
          ref={virtuosoRef}
          totalCount={rows.length}
          overscan={20}
          components={LIST_COMPONENTS}
          itemContent={index => {
            const row = rows[index]
            const isCurrent = !!row.item.href && row.item.href === currentHref
            return (
              <div
                id={`toc-row-${index}`}
                role="treeitem"
                aria-level={row.depth + 1}
                aria-expanded={row.hasChildren ? row.expanded : undefined}
                aria-current={isCurrent ? 'page' : undefined}
                aria-selected={index === activeIndex}
                className={`toc-row ${isCurrent ? 'current' : ''} ${index === activeIndex ? 'focused' : ''}`}
                style={{ paddingLeft: `${row.depth * 20 + 8}px` }}
                onClick={() => {
                  setFocusIndex(index)
                  // 文字 = 跳转；没有 href 的分组标题 = 切换展开
                  if (row.item.href) onNavigate(row.item.href)
                  else if (row.hasChildren) toggle(row.key)
                }}
              >
                {/*
                 * 折叠箭头：26px 点击区 + 18px 图标。
                 * 点箭头只切换展开，不触发整行的跳转（stopPropagation）。
                 */}
                {row.hasChildren ? (
                  <span
                    className={`toc-expander ${row.expanded ? 'open' : ''}`}
                    title={row.expanded ? '收起' : '展开'}
                    onClick={e => {
                      e.stopPropagation()
                      toggle(row.key)
                    }}
                  >
                    <Icon name="chevron" size={18} />
                  </span>
                ) : (
                  <span className="toc-expander-spacer" aria-hidden="true" />
                )}
                <span className="toc-label">{row.item.label}</span>
                {row.page && (
                  <span
                    className={`toc-page ${row.page.estimated ? 'estimated' : ''} ${row.samePage ? 'same' : ''}`}
                    title={row.page.estimated ? '按全书体量估算的页码' : '书籍自带页码'}
                  >
                    {row.page.estimated ? '~' : ''}
                    {row.page.page}
                  </span>
                )}
              </div>
            )
          }}
        />
      </div>

      {/*
       * 底部快速定位：长目录（几千章）里手动滚回当前章节非常痛苦，
       * 这三个按钮是纯粹的「跳转」动作，不改动阅读进度，所以可以放心点。
       */}
      {rows.length >= JUMP_MIN_ROWS && (
        <div className="toc-jump" role="group" aria-label="目录快速定位">
          <button
            type="button"
            className="toc-jump-btn"
            title="回到顶部"
            aria-label="回到顶部"
            onClick={() => jumpTo(0)}
          >
            <Icon name="arrowTop" size={17} />
          </button>
          <button
            type="button"
            className="toc-jump-btn"
            title="回到当前章节"
            aria-label="回到当前章节"
            disabled={currentIndex < 0}
            onClick={() => jumpTo(currentIndex)}
          >
            <Icon name="locate" size={17} />
          </button>
          <button
            type="button"
            className="toc-jump-btn"
            title="去底部"
            aria-label="去底部"
            onClick={() => jumpTo(rows.length - 1)}
          >
            <Icon name="arrowBottom" size={17} />
          </button>
        </div>
      )}
    </div>
  )
}
