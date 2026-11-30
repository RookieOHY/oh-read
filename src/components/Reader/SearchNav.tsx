/**
 * 搜索结果导航胶囊（关掉抽屉之后仍然可用）
 *
 * 场景：搜「鲸鱼」命中 204 处，点了第 3 条跳过去，读完想继续看第 4 条。
 * 抽屉一关就没有入口了 —— 这个浮在阅读区底部的小胶囊就是那个入口：
 * 上一条 / 3 / 204 / 下一条 / 结束搜索。
 *
 * 只在有查询时出现；「结束搜索」会清掉正文里的高亮。
 */

import { Icon } from '../Icons'

interface Props {
  /** 当前第几条（1 起，0 表示还没定位） */
  index: number
  total: number
  searching: boolean
  onPrev: () => void
  onNext: () => void
  onClose: () => void
}

export default function SearchNav({ index, total, searching, onPrev, onNext, onClose }: Props) {
  return (
    <div className="search-nav" role="group" aria-label="搜索结果导航">
      <button
        type="button"
        className="search-nav-btn"
        title="上一条 (⇧⌘G)"
        aria-label="上一条"
        disabled={!total}
        onClick={onPrev}
      >
        <Icon name="chevron" size={15} className="flip-x" />
      </button>

      <span className="search-nav-count" aria-live="polite">
        {searching && !total ? '搜索中' : `${index > 0 ? index : '–'} / ${total}`}
      </span>

      <button
        type="button"
        className="search-nav-btn"
        title="下一条 (⌘G)"
        aria-label="下一条"
        disabled={!total}
        onClick={onNext}
      >
        <Icon name="chevron" size={15} />
      </button>

      <span className="search-nav-sep" aria-hidden="true" />

      <button type="button" className="search-nav-btn" title="结束搜索" aria-label="结束搜索" onClick={onClose}>
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}
