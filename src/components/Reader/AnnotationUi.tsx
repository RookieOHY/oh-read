/**
 * 标注的两块浮层：选区取色胶囊 与 高亮编辑面板
 *
 * 形态参考 Readest 的 AnnotationPopup：弹层带一个指向选区的三角尖，
 * 尖锚在**首行 / 末行的中点**（包围盒中心可能落在行间空白上，会指偏），
 * 贴到窗口边界导致三角滑出弹层时把尖藏起来。
 *
 * 都用 fixed 定位（.reader 没有 transform/filter，视口坐标就是屏幕坐标），
 * 位置在渲染时按选区几何现算：
 *   - 水平：以锚点对齐，夹在窗口两侧各留 8px
 *   - 垂直：优先贴在选区上方；贴不下（撞到标题栏）改到下方
 * 尺寸是固定值（胶囊 264、面板 280），所以夹取不需要先测量再二次渲染，
 * 不会出现「先画歪一帧再跳回去」。
 *
 * 两块浮层都带 data-annot-ui：useAnnotations 里 window 的 pointerdown 用它
 * 判断「点在外面」，点在浮层内部不会把自己点没。
 *
 * 胶囊里的按钮沿用项目约定 —— 图标在上、文字在下（竖排），与书架选择条一致。
 */

import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  HIGHLIGHT_COLORS,
  getHighlightColor,
  highlightInk,
  type HighlightColorId,
} from '../../core/annotations'
import { Icon } from '../Icons'
import type { EditingTarget, PendingSelection, SelectionGeometry } from './useAnnotations'

/** 标题栏下沿再留 8px：浮层不允许盖住窗口标题栏 */
const TOP_MIN = 60
const EDGE = 8
const GAP = 10

/** 窗口尺寸变化时重算位置（不重算会飘在原地） */
function useViewportTick(): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    const onResize = () => setTick(n => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
}

/** 跟随系统明暗（色板有 light / dark 两套值） */
function usePrefersDark(): boolean {
  const [dark, setDark] = useState(
    () => !!window.matchMedia?.('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const onChange = () => setDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return dark
}

/** 浮层落点：锚到首行/末行中点，水平夹取 + 垂直上/下两段式 */
function place(geometry: SelectionGeometry, width: number, height: number) {
  const half = width / 2
  const fitsAbove = geometry.start.y - height - GAP >= TOP_MIN
  const anchor = fitsAbove ? geometry.start : geometry.end
  // 以锚点为**中心**夹取（漏掉 -half 会让弹层左边缘贴在锚点上，三角尖永远算到 0）
  const left = Math.min(
    Math.max(anchor.x - half, EDGE),
    Math.max(EDGE, window.innerWidth - width - EDGE),
  )
  const rawTop = fitsAbove ? anchor.y - height - GAP : anchor.y + GAP
  const maxTop = Math.max(TOP_MIN, window.innerHeight - height - EDGE)
  const top = Math.min(Math.max(rawTop, TOP_MIN), maxTop)
  /*
   * 三角尖相对弹层左边缘的横向位置。
   * 弹层被夹到窗口边界后锚点会滑出弹层（Readest 同款情况），这时把尖藏掉，
   * 宁可没有指向也不要指错方向。上下被夹出视口时同理。
   */
  const tipX = anchor.x - left
  const tipFitsHorizontally = tipX >= 16 && tipX <= width - 16
  const tipFitsVertically = fitsAbove ? top + height <= anchor.y : top >= anchor.y
  return {
    left,
    top,
    dir: fitsAbove ? ('up' as const) : ('down' as const),
    tipX: tipFitsHorizontally && tipFitsVertically ? tipX : null,
  }
}

const CAPSULE_W = 264
const CAPSULE_H = 56
const EDITOR_W = 280
const EDITOR_H = 196

function Swatch({
  color,
  active,
  onPick,
}: {
  color: HighlightColorId
  active?: boolean
  onPick: (color: HighlightColorId) => void
}) {
  const dark = usePrefersDark()
  const swatch = getHighlightColor(color)
  const bg = dark ? swatch.dark : swatch.light
  return (
    <button
      type="button"
      className={`annot-swatch${active ? ' active' : ''}`}
      style={{ background: bg, color: highlightInk(bg) }}
      aria-label={`高亮为${swatch.label}`}
      aria-pressed={active ? true : undefined}
      onClick={() => onPick(color)}
    >
      {/* 选中态打勾（Readest 同款），比描边圈更容易扫一眼看清当前是哪支笔 */}
      {active && <Icon name="check" size={13} strokeWidth={2.8} />}
    </button>
  )
}

/**
 * 选区取色胶囊：6 支色笔 + 「笔记」。
 * 挂在 selection 上，选区一没（点外面 / 换章 / 滚出视口）就整个卸载。
 */
export function SelectionCapsule({
  selection,
  capsuleRef,
  onColor,
  onNote,
}: {
  selection: PendingSelection
  capsuleRef: RefObject<HTMLDivElement | null>
  onColor: (color: HighlightColorId) => void
  onNote: () => void
}) {
  useViewportTick()
  const { top, left, dir, tipX } = place(selection.geometry, CAPSULE_W, CAPSULE_H)
  return (
    <div
      ref={capsuleRef}
      className="annot-capsule"
      data-annot-ui=""
      role="toolbar"
      aria-label="高亮"
      style={{ left, top, width: CAPSULE_W, height: CAPSULE_H }}
    >
      {tipX != null && (
        <span className="annot-tip" data-dir={dir} style={{ left: tipX }} aria-hidden="true" />
      )}
      {HIGHLIGHT_COLORS.map(c => (
        <Swatch key={c.id} color={c.id} onPick={onColor} />
      ))}
      <button type="button" className="annot-action" onClick={onNote}>
        <Icon name="note" size={17} />
        <span>笔记</span>
      </button>
    </div>
  )
}

/**
 * 高亮编辑面板：换色 / 写笔记 / 删除。
 *
 * 笔记是边打字边存，但**不能每个键都写 IndexedDB** ——
 * 输入中 400ms 静默才落一次，失焦与面板卸载时把最后一次补上。
 * 用 key={annotation.id} 挂载，换一条高亮就整块重置草稿。
 */
export function AnnotationEditor({
  target,
  onChangeColor,
  onChangeNote,
  onDelete,
  onClose,
}: {
  target: EditingTarget
  onChangeColor: (color: HighlightColorId) => void
  onChangeNote: (note: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  useViewportTick()
  const { annotation, geometry, focusNote } = target
  const [draft, setDraft] = useState(annotation.note)
  const rootRef = useRef<HTMLDivElement>(null)
  const noteRef = useRef(onChangeNote)
  const timerRef = useRef<number | null>(null)
  const pendingRef = useRef<string | null>(null)

  // 始终拿着最新的回调：定时器可能在几轮渲染之后才触发
  useEffect(() => {
    noteRef.current = onChangeNote
  })

  const flush = () => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
    timerRef.current = null
    const value = pendingRef.current
    pendingRef.current = null
    if (value != null) noteRef.current(value)
  }

  const schedule = (value: string) => {
    pendingRef.current = value
    if (timerRef.current != null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      const v = pendingRef.current
      pendingRef.current = null
      if (v != null) noteRef.current(v)
    }, 400)
  }

  // 卸载（关面板 / 删除 / 换章）时把没落盘的最后几下补上
  useEffect(() => () => flush(), [])

  // 打开时给焦点：从胶囊的「笔记」进来直接落在输入框，点高亮进来落在面板
  useEffect(() => {
    if (focusNote) rootRef.current?.querySelector('textarea')?.focus()
    else rootRef.current?.focus()
  }, [focusNote])

  const { top, left, dir, tipX } = place(geometry, EDITOR_W, EDITOR_H)
  return (
    <div
      ref={rootRef}
      className="annot-editor"
      data-annot-ui=""
      role="dialog"
      aria-label="编辑高亮"
      tabIndex={-1}
      style={{ left, top, width: EDITOR_W }}
    >
      {tipX != null && (
        <span className="annot-tip" data-dir={dir} style={{ left: tipX }} aria-hidden="true" />
      )}
      <div className="annot-editor-head">
        <span className="annot-editor-excerpt" title={annotation.excerpt}>
          {annotation.excerpt || '高亮'}
        </span>
        <button type="button" className="annot-icon-btn" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className="annot-editor-colors" role="group" aria-label="高亮颜色">
        {HIGHLIGHT_COLORS.map(c => (
          <Swatch
            key={c.id}
            color={c.id}
            active={annotation.color === c.id}
            onPick={onChangeColor}
          />
        ))}
      </div>

      <textarea
        className="annot-note"
        rows={3}
        placeholder="写点什么…"
        aria-label="笔记"
        value={draft}
        onChange={e => {
          setDraft(e.target.value)
          schedule(e.target.value)
        }}
        onBlur={flush}
      />

      <div className="annot-editor-foot">
        <button type="button" className="annot-text-btn danger" onClick={onDelete}>
          删除
        </button>
        <button type="button" className="annot-text-btn primary" onClick={onClose}>
          完成
        </button>
      </div>
    </div>
  )
}
