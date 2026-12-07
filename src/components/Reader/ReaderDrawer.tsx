/**
 * 阅读导航抽屉
 *
 * 顶部是三图标胶囊（搜本书 / 目录 / AI 大纲），默认停在「目录」；
 * 内容区三页共用抽屉宽度，底部由 TocView 自己渲染「回到顶部 / 当前 / 底部」小胶囊。
 *
 * 组件只在抽屉打开时挂载（ReaderView 里 `{tocOpen && <ReaderDrawer/>}`），
 * 所以关闭再打开时 tab 状态自然回到默认值 —— 不需要 effect 去重置 state。
 *
 * 目录页常驻挂载、只用 hidden 切显隐：切去搜索/AI 再切回来时，
 * 展开状态与滚动位置都还在，不用重新找当前章节。
 * 搜索页也常驻：query 与结果由 ReaderView 持有，切标签不会丢。
 *
 * 焦点管理（dialog 该有的东西，之前缺了）：
 * - 打开时焦点进入抽屉，读屏能播报「阅读导航」对话框
 * - Tab / Shift+Tab 在抽屉内循环，不会跑到背后的书页上
 * - 关闭后由 ReaderView 把焦点还给书页
 */

import { useEffect, useRef, useState } from 'react'
import type { FoliateTocItem } from '../../types/foliate'
import type { TocPage } from '../../core/pageNumber'
import { Icon, type IconName } from '../Icons'
import TocView from './TocView'
import BookSearch from './BookSearch'
import AiOutline from './AiOutline'
import type { BookSearchState } from './useBookSearch'

type DrawerTab = 'search' | 'toc' | 'ai'

/** 标签定义：图标即标签，文字只用于 aria-label / title */
const DRAWER_TABS: { id: DrawerTab; label: string; icon: IconName }[] = [
  { id: 'search', label: '搜本书', icon: 'search' },
  { id: 'toc', label: '目录', icon: 'toc' },
  { id: 'ai', label: 'AI 大纲', icon: 'ai' },
]

/** Tab 循环时要能找到的可聚焦元素 */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Props {
  toc: FoliateTocItem[]
  /** 当前章节 href（relocate 的 tocItem.href） */
  currentHref: string | null
  /** 目录行页码查询 */
  pageOf: (href: string) => TocPage | null
  /** 目录项点击：跳转到 href */
  onNavigate: (href: string) => void
  /** 搜索结果点击：跳转到扁平下标对应的 cfi */
  onPickHit: (index: number) => void
  /** 搜索状态（由 ReaderView 持有，切标签/关抽屉都不丢） */
  search: BookSearchState
  /** 关闭抽屉 */
  onClose: () => void
}

export default function ReaderDrawer({
  toc,
  currentHref,
  pageOf,
  onNavigate,
  onPickHit,
  search,
  onClose,
}: Props) {
  const [tab, setTab] = useState<DrawerTab>('toc')
  const drawerRef = useRef<HTMLElement>(null)

  // 打开即把焦点移进抽屉（不抢到某个按钮上，让读屏先播报对话框标题）
  useEffect(() => {
    drawerRef.current?.focus()
  }, [])

  /** Tab / Shift+Tab 在抽屉内循环 */
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    const nodes = Array.from(drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    if (!nodes.length) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === drawerRef.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="toc-overlay">
      <div className="toc-dimming" onClick={onClose} aria-hidden="true" />
      <aside
        className="toc-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="阅读导航"
        tabIndex={-1}
        ref={drawerRef}
        onKeyDown={onKeyDown}
      >
        <div className="toc-drawer-head">
          {/* 胶囊 + 关闭按钮作为一组居中；右边不再孤零零挂一个 × */}
          <div className="toc-head-center">
            <div className="toc-tabs" role="tablist" aria-label="导航视图">
              {DRAWER_TABS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`toc-tab-${item.id}`}
                  aria-selected={tab === item.id}
                  aria-controls={`toc-panel-${item.id}`}
                  aria-label={item.label}
                  title={item.label}
                  className={`toc-tab ${tab === item.id ? 'active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon name={item.icon} size={17} />
                </button>
              ))}
            </div>
            <button className="tool-btn" title="关闭 (Esc)" aria-label="关闭" onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>

        {/* 目录页常驻：切标签保留展开状态与滚动位置 */}
        <div
          className="toc-pane"
          id="toc-panel-toc"
          role="tabpanel"
          aria-labelledby="toc-tab-toc"
          hidden={tab !== 'toc'}
        >
          <TocView
            toc={toc}
            currentHref={currentHref}
            onNavigate={onNavigate}
            pageOf={pageOf}
          />
        </div>

        {/* 搜索页常驻：query / 结果由 ReaderView 持有，切走再切回来还在 */}
        <div
          className="toc-pane"
          id="toc-panel-search"
          role="tabpanel"
          aria-labelledby="toc-tab-search"
          hidden={tab !== 'search'}
        >
          <BookSearch
            query={search.query}
            onQueryChange={search.setQuery}
            groups={search.groups}
            phase={search.phase}
            activeCfi={search.activeCfi}
            onPick={onPickHit}
          />
        </div>

        {tab === 'ai' && (
          <div
            className="toc-pane"
            id="toc-panel-ai"
            role="tabpanel"
            aria-labelledby="toc-tab-ai"
          >
            <AiOutline />
          </div>
        )}
      </aside>
    </div>
  )
}
