/**
 * 选中文字后的两块浮层：
 *   1. 划线工具栏（复制 / 高亮 / 波浪线 / 下划线 / 写想法 / AI问书）；
 *      「高亮」展开马克笔 / 荧光笔，「下划线」展开直线 / 虚线
 *   2. 笔记面板（写想法、点已有标注时打开）
 *
 * 形态参考微信读书：图标在上文字在下、底边一个指向选区的三角尖。
 * 外观不另起一套深色皮肤，直接用 App 自己的菜单语言（毛玻璃 + 分隔线 + 系统明暗），
 * 与右键菜单、目录抽屉保持同一套材质。
 * 三角尖锚在**首行 / 末行的中点**（包围盒中心可能落在行间空白上，会指偏），
 * 贴到窗口边界导致三角滑出弹层时把尖藏起来。
 *
 * 两块浮层都用 fixed 定位（.reader 没有 transform/filter，视口坐标就是屏幕坐标），
 * 位置在渲染时按选区几何现算：
 *   - 水平：以锚点对齐，夹在窗口两侧各留 8px；窗口比弹层还窄时弹层跟着收窄
 *   - 垂直：优先贴在选区上方；贴不下（撞到标题栏）改到下方
 * 工具栏尺寸固定，夹取一次算完；笔记面板高度随摘要行数变化，用布局测量后再定位
 * （useLayoutEffect 在绘制前完成，不会出现「先画歪一帧再跳回去」）。
 *
 * 两块浮层都带 data-annot-ui：useAnnotations 里 window 的 pointerdown 用它
 * 判断「点在外面」（点浮层内部不会把自己点没）。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AnnotationStyle } from '../../core/annotations'
import { Icon, type IconName } from '../Icons'
import type { EditingTarget, PendingSelection, SelectionGeometry } from './useAnnotations'

/** 标题栏下沿再留 8px：浮层不允许盖住窗口标题栏 */
const TOP_MIN = 60
const EDGE = 8
const GAP = 13

const BAR_W = 372
const BAR_H = 68
const EDITOR_W = 292
const EDITOR_H = 196
/** 合并样式的二级选择浮层：固定尺寸，供定位与内联宽高使用 */
const PICKER_W = 142
const PICKER_H = 56
const PICKER_GAP = 8

interface ToolbarVariant {
  id: AnnotationStyle
  label: string
  icon: IconName
}

interface ToolbarAction {
  id: string
  label: string
  icon: IconName
  /** 有值时按钮不直接落笔，先弹出同族的两个样式 */
  variants?: readonly ToolbarVariant[]
}

/** 工具栏项目（顺序即微信读书的顺序；功能相近的笔画收进同一个入口） */
const ACTIONS: readonly ToolbarAction[] = [
  { id: 'copy', label: '复制', icon: 'copy' },
  {
    id: 'highlight',
    label: '高亮',
    icon: 'highlighter',
    variants: [
      { id: 'marker', label: '马克笔', icon: 'marker' },
      { id: 'highlighter', label: '荧光笔', icon: 'highlighter' },
    ],
  },
  { id: 'squiggly', label: '波浪线', icon: 'squiggly' },
  {
    id: 'line',
    label: '下划线',
    icon: 'underline',
    variants: [
      { id: 'underline', label: '直线', icon: 'underline' },
      { id: 'dashed', label: '虚线', icon: 'dashed' },
    ],
  },
  { id: 'thought', label: '写想法', icon: 'thought' },
  { id: 'ai', label: 'AI问书', icon: 'ai' },
]

/** 窗口尺寸变化时重算位置（不重算会飘在原地） */
function useViewportTick(): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    const onResize = () => setTick(n => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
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

/** 复制文本：优先 Clipboard API，失败时退回 execCommand（WKWebView 旧路径） */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

/**
 * 选区工具栏。
 * 动作与排布参考微信读书，材质沿用 App 菜单（毛玻璃 + 系统明暗）。
 * 挂在 selection 上，选区一没（点外面 / 换章 / 滚出视口）就整个卸载。
 */
export function SelectionToolbar({
  selection,
  onCopy,
  onMark,
  onThought,
  onAi,
  onDismiss,
}: {
  selection: PendingSelection
  /** 复制结果：true = 成功 */
  onCopy: (ok: boolean) => void
  onMark: (style: AnnotationStyle) => void
  onThought: () => void
  onAi: () => void
  onDismiss: () => void
}) {
  useViewportTick()
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const width = Math.min(BAR_W, window.innerWidth - EDGE * 2)
  const { top, left, dir, tipX } = place(selection.geometry, width, BAR_H)

  const openAction = openGroup
    ? ACTIONS.find(item => item.id === openGroup && item.variants)
    : undefined
  let picker:
    | {
        left: number
        top: number
        label: string
        variants: readonly ToolbarVariant[]
      }
    | null = null
  if (openAction?.variants) {
    // 工具栏六项等宽；按项的中心定位，再夹回窗口内（窄窗口也不会被切掉）
    const index = ACTIONS.indexOf(openAction)
    const inner = width - 14
    const itemWidth = (inner - (ACTIONS.length - 1) * 2) / ACTIONS.length
    const center = 1 + 6 + index * (itemWidth + 2) + itemWidth / 2
    const desired = left + center - PICKER_W / 2
    const pickerLeft =
      Math.min(Math.max(desired, EDGE), Math.max(EDGE, window.innerWidth - PICKER_W - EDGE)) -
      left
    const above = top - PICKER_H - PICKER_GAP >= TOP_MIN
    picker = {
      left: pickerLeft,
      top: above ? -PICKER_H - PICKER_GAP : BAR_H + PICKER_GAP,
      label: `${openAction.label}样式`,
      variants: openAction.variants,
    }
  }

  const run = (id: string) => {
    setOpenGroup(null)
    switch (id) {
      case 'copy':
        void copyText(selection.text).then(ok => {
          onCopy(ok)
          onDismiss()
        })
        break
      case 'marker':
      case 'highlighter':
      case 'squiggly':
      case 'underline':
      case 'dashed':
        onMark(id)
        break
      case 'thought':
        onThought()
        break
      case 'ai':
        onAi()
        break
    }
  }

  return (
    <div
      className="selection-toolbar"
      data-annot-ui=""
      role="toolbar"
      aria-label="选中文字操作"
      style={{ left, top, width, height: BAR_H }}
    >
      {tipX != null && (
        <span className="selection-tip" data-dir={dir} style={{ left: tipX }} aria-hidden="true" />
      )}
      {ACTIONS.map(item =>
        item.variants ? (
          <div key={item.id} className="selection-group">
            <button
              type="button"
              className="selection-item"
              aria-label={`${item.label}：${item.variants.map(v => v.label).join(' / ')}`}
              aria-expanded={openGroup === item.id}
              aria-controls={openGroup === item.id ? 'selection-picker' : undefined}
              onClick={() => setOpenGroup(openGroup === item.id ? null : item.id)}
            >
              {/* Lucide 路径按 2.0 线宽设计；22px 下 1.75 约合 1.6px，与自绘图标等重 */}
              <Icon name={item.icon} size={22} strokeWidth={1.75} />
              <span>{item.label}</span>
              <span className="selection-more" data-open={openGroup === item.id} aria-hidden="true">
                <Icon name="chevron" size={10} strokeWidth={2} />
              </span>
            </button>
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            className="selection-item"
            aria-label={item.label}
            onClick={() => run(item.id)}
          >
            <Icon name={item.icon} size={22} strokeWidth={1.75} />
            <span>{item.label}</span>
          </button>
        ),
      )}
      {picker && (
        <div
          id="selection-picker"
          className="selection-picker"
          role="group"
          aria-label={picker.label}
          style={{
            left: picker.left,
            top: picker.top,
            width: PICKER_W,
            height: PICKER_H,
          }}
        >
          {picker.variants.map(variant => (
            <button
              key={variant.id}
              type="button"
              className="selection-option"
              aria-label={variant.label}
              onClick={() => run(variant.id)}
            >
              <Icon name={variant.icon} size={20} strokeWidth={1.75} />
              <span>{variant.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * 笔记面板：写想法 / 点已有标注时打开。
 *
 * 笔记是边打字边存，但**不能每个键都写 IndexedDB** ——
 * 输入中 400ms 静默才落一次，失焦与面板卸载时把最后一次补上。
 * 用 key={annotation.id} 挂载，换一条标注就整块重置草稿。
 */
export function NoteEditor({
  target,
  onChangeNote,
  onDelete,
  onClose,
}: {
  target: EditingTarget
  onChangeNote: (note: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  useViewportTick()
  const { annotation, geometry, focusNote } = target
  const [draft, setDraft] = useState(annotation.note)
  const [boxH, setBoxH] = useState<number | null>(null)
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

  // 打开时给焦点：从「写想法」进来直接落在输入框，点标注进来落在面板
  useEffect(() => {
    if (focusNote) rootRef.current?.querySelector('textarea')?.focus()
    else rootRef.current?.focus()
  }, [focusNote])

  // 面板高度随摘要行数变化：绘制前量一次，之后跟随尺寸变化（换行/改宽度）重算，
  // 定位用真实高度，弹层与选区之间的间距才不会飘。
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const update = () => setBoxH(el.offsetHeight || null)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const width = Math.min(EDITOR_W, window.innerWidth - EDGE * 2)
  const { top, left } = place(geometry, width, boxH ?? EDITOR_H)

  return (
    <div
      ref={rootRef}
      className="note-editor"
      data-annot-ui=""
      role="dialog"
      aria-label="笔记"
      tabIndex={-1}
      style={{ left, top, width }}
    >
      <div className="note-editor-head">
        <span className="note-editor-excerpt" title={annotation.excerpt}>
          {annotation.excerpt || '笔记'}
        </span>
        <button type="button" className="note-icon-btn" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>

      <textarea
        className="note-input"
        rows={3}
        placeholder="写点什么…"
        aria-label="笔记"
        value={draft}
        onChange={e => {
          setDraft(e.target.value)
          schedule(e.target.value)
        }}
        onBlur={flush}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            flush()
            onClose()
          }
        }}
      />

      <div className="note-editor-foot">
        <button type="button" className="note-text-btn danger" onClick={onDelete}>
          删除
        </button>
        <button
          type="button"
          className="note-text-btn primary"
          onClick={() => {
            flush()
            onClose()
          }}
        >
          保存
        </button>
      </div>
    </div>
  )
}
