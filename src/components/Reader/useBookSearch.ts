/**
 * 全书搜索状态（提升到 ReaderView 持有）
 *
 * 为什么不让搜索面板自己管状态：
 * 面板是抽屉的一部分，关抽屉 / 切标签都会卸载它。状态放在面板里的话，
 * 「搜到一半关掉再打开」「点了第 3 条想找第 4 条」全都要从头再搜一遍。
 * 现在 query / 结果 / 当前命中项都活在 ReaderView，抽屉只是它的一个视图。
 *
 * 性能与内存：
 * - 输入防抖 260ms，避免每敲一个字就重新扫全书
 * - 结果封顶 300 条（网络小说一本书可能命中上千处，全渲染会卡）
 * - 每次新搜索有自增序号，旧循环检测到序号变了立刻退出，不会串台
 * - 组件卸载后 aliveRef 变 false，正在跑的全书扫描会就地退出（不再空烧 CPU）
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface SearchHit {
  cfi: string
  /**
   * foliate 的命中片段是结构化的：命中位置前文 / 命中词 / 后文。
   * （search.js 的 makeExcerpt 产出，不是纯字符串）
   */
  excerpt: { pre: string; match: string; post: string } | string
}

export interface SearchGroup {
  label: string
  items: SearchHit[]
}

export type SearchPhase = 'idle' | 'searching' | 'done'

const DEBOUNCE_MS = 260
const MAX_HITS = 300

/** 片段转纯文本（用于 title 提示） */
export function excerptText(excerpt: SearchHit['excerpt']): string {
  if (typeof excerpt === 'string') return excerpt
  return `${excerpt?.pre ?? ''}${excerpt?.match ?? ''}${excerpt?.post ?? ''}`
}

export function useBookSearch(getView: () => any) {
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState<SearchGroup[]>([])
  const [phase, setPhase] = useState<SearchPhase>('idle')
  /** 当前停在第几条命中（-1 = 还没选过） */
  const [activeIndex, setActiveIndex] = useState(-1)
  /** 每次搜索的序号：新搜索让旧循环提前退出，避免结果串台 */
  const runRef = useRef(0)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    const q = query.trim()
    const run = ++runRef.current

    // 所有状态变更都放进定时器（不在 effect 体内同步 setState）：
    // 清空输入时立刻收尾，正常输入时等防抖窗口过去再开搜。
    const timer = window.setTimeout(() => {
      const view = getView()
      if (!q) {
        setGroups([])
        setPhase('idle')
        setActiveIndex(-1)
        view?.clearSearch?.()
        return
      }

      setPhase('searching')
      setActiveIndex(-1)

      void (async () => {
        const found: SearchGroup[] = []
        let hits = 0
        // 命中高亮：foliate 默认画红色描边框（Overlayer.outline），
        // 换成品牌紫半透明底，跟应用的 accent 一致
        let draw: unknown
        let searchColor = '#7a2fa8'
        try {
          // @ts-expect-error —— foliate-js 为无类型纯 JS 库
          const mod = await import('../../vendor/foliate-js/overlayer.js')
          draw = mod.Overlayer?.highlight
          if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
            searchColor = '#ad69d3'
          }
        } catch {
          // 拿不到就用 foliate 的默认画法
        }
        try {
          for await (const chunk of view.search({
            query: q,
            ...(draw ? { draw, drawOptions: { color: searchColor } } : {}),
          })) {
            // 输入变了 / 面板已卸载：立刻退出，别继续扫全书
            if (!aliveRef.current || run !== runRef.current) return
            if (chunk === 'done') break
            if (!chunk?.subitems?.length) continue
            const items: SearchHit[] = chunk.subitems.slice(0, MAX_HITS - hits)
            hits += items.length
            found.push({ label: chunk.label || '未命名章节', items })
            setGroups([...found])
            if (hits >= MAX_HITS) break
          }
        } catch (err) {
          console.error('搜索失败：', err)
        }
        if (aliveRef.current && run === runRef.current) setPhase('done')
      })()
    }, q ? DEBOUNCE_MS : 0)

    return () => window.clearTimeout(timer)
  }, [query, getView])

  /** 扁平化的命中列表：上一条 / 下一条按它走 */
  const hits = useMemo(() => groups.flatMap(group => group.items), [groups])

  /** 跳到第 index 条：高亮由 foliate 维护，这里只负责定位 + 记下当前项 */
  const pick = useCallback(
    (index: number) => {
      const hit = hits[index]
      if (!hit) return
      setActiveIndex(index)
      void getView()?.goTo(hit.cfi)
    },
    [hits, getView],
  )

  const next = useCallback(() => {
    if (!hits.length) return
    pick(activeIndex < 0 ? 0 : (activeIndex + 1) % hits.length)
  }, [hits.length, activeIndex, pick])

  const prev = useCallback(() => {
    if (!hits.length) return
    pick(activeIndex <= 0 ? hits.length - 1 : activeIndex - 1)
  }, [hits.length, activeIndex, pick])

  /** 结束搜索：清输入 + 清正文高亮 */
  const clear = useCallback(() => {
    setQuery('')
    setActiveIndex(-1)
    getView()?.clearSearch?.()
  }, [getView])

  const activeCfi = activeIndex >= 0 ? hits[activeIndex]?.cfi ?? null : null

  return {
    query,
    setQuery,
    groups,
    hits,
    phase,
    activeIndex,
    activeCfi,
    pick,
    next,
    prev,
    clear,
  }
}

export type BookSearchState = ReturnType<typeof useBookSearch>
