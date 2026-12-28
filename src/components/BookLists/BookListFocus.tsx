/**
 * 书单聚焦展示层：点击网格里的文件夹后，文件夹「浮」到窗口中央放大并展开扇形。
 *
 * - 打开：根据来源文件夹的矩形做 FLIP 动画（位移 + 等比放大 + 淡入），带轻微过冲的弹簧缓动；
 *   没有来源矩形（例如新建书单后自动打开）时退化为原地淡入放大。
 * - 内部复用 BookListStage 的全部交互：扇形展开、悬停抬升、点封面飞到中央、× / Esc / 点空白返回；
 *   再点文件夹正面 / 空白 / 遮罩 / 右上角 × 或按 Esc 收起展示层（带缩回原位的动画）。
 * - 舞台按 --bl-focus-scale 整体等比放大（布局仍按 460px 宽计算扇形，不会挤压花形）。
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { BookList } from '../../core/bookLists'
import {
  FAN_FOLDER_H,
  FAN_FOLDER_TOP,
  FAN_STAGE_H,
} from '../../core/fanLayout'
import { Icon } from '../Icons'
import BookListStage from './BookListStage'

/** 聚焦舞台宽度（未缩放）：扇形按这个宽度计算，再整体缩放显示 */
const FOCUS_STAGE_WIDTH = 460
/** 文件夹中心在舞台里的纵向偏移（相对舞台中心，未缩放 px） */
const FOLDER_CENTER_OFFSET_Y =
  FAN_FOLDER_TOP + FAN_FOLDER_H / 2 - FAN_STAGE_H / 2

interface Props {
  list: BookList
  books: BookMetaLite[]
  transparency: number
  selectedBookId: string | null
  /** 打开的来源文件夹矩形（用于 FLIP 上浮动画）；null = 用原地淡入放大 */
  originRect: DOMRect | null
  onSelectBook: (bookId: string) => void
  onDeselectBook: () => void
  onOpenBook: (book: BookMetaLite) => void
  onEdit: () => void
  onDelete: () => void
  onClose: () => void
  /** 编辑对话框打开时把 Esc 让给它处理 */
  editorOpen: boolean
}

interface FlipMetrics {
  dx: number
  dy: number
  k: number
}

export default function BookListFocus({
  list,
  books,
  transparency,
  selectedBookId,
  originRect,
  onSelectBook,
  onDeselectBook,
  onOpenBook,
  onEdit,
  onDelete,
  onClose,
  editorOpen,
}: Props) {
  /** 聚焦层进入时文件夹先保持合拢（不默认把书全部摊成扇形）；点封面 / 空白才展开 */
  const [open, setOpen] = useState(false)
  const overlayRef = useRef<HTMLDivElement>(null)
  const animRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<HTMLDivElement>(null)
  const metricsRef = useRef<FlipMetrics | null>(null)
  const closingRef = useRef(false)
  const animRef2 = useRef<Animation | null>(null)
  /** 是否仍挂载：StrictMode 会「挂载 → 卸载 → 再挂载」，所以由 effect setup 重置为 true */
  const mountedRef = useRef(true)
  const [closing, setClosing] = useState(false)

  /** 关闭展示层：先播缩回动画，再真正卸载 */
  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    const flip = flipRef.current
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!flip || reduce) {
      onClose()
      return
    }
    setClosing(true)
    animRef2.current?.cancel()
    const m = metricsRef.current
    const keyframes = m
      ? [
          { transform: 'none', opacity: 1 },
          {
            transform: `translate(${m.dx}px, ${m.dy}px) scale(${m.k})`,
            opacity: 0.15,
          },
        ]
      : [
          { transform: 'none', opacity: 1 },
          { transform: 'translateY(10px) scale(0.96)', opacity: 0 },
        ]
    const animation = flip.animate(keyframes, {
      duration: 220,
      easing: 'cubic-bezier(0.4, 0, 1, 1)',
      fill: 'forwards',
    })
    animRef2.current = animation
    animation.finished
      .catch(() => {})
      .finally(() => {
        if (animRef2.current === animation && mountedRef.current) onClose()
      })
  }, [onClose])

  // 挂载标记：卸载后动画回调不再调用 onClose（不在这里 cancel，避免 StrictMode 的
  // cleanup 把紧接着重启的开场动画取消掉；元素卸载后动画本身会随节点释放）
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 打开：FLIP 上浮动画 / 无来源时原地淡入放大；同时把焦点移进对话框
  useLayoutEffect(() => {
    const overlay = overlayRef.current
    const anim = animRef.current
    const flip = flipRef.current
    if (!overlay || !anim || !flip) return
    overlay.focus({ preventScroll: true })
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    // StrictMode 开发模式会再跑一次 layout effect：先取消上一轮，再按同一组解析值重新播放
    animRef2.current?.cancel()
    animRef2.current = null

    let metrics: FlipMetrics | null = null
    if (originRect && originRect.width > 0) {
      const folder = anim.querySelector<HTMLElement>('.bl-folder-front')
      const animRect = anim.getBoundingClientRect()
      if (folder && animRect.width > 0 && anim.offsetWidth > 0 && folder.offsetWidth > 0) {
        // 当前 CSS 缩放系数（.bl-focus-anim 的 --bl-focus-scale），anim 本身不参与 FLIP 动画
        const scale = animRect.width / anim.offsetWidth
        // 目标文件夹（未被 FLIP 变换时）的视觉宽度。不能直接量 folder 的矩形：
        // 重跑时它可能正处于上一轮动画中，量到的会是起点的小尺寸而不是终态。
        const targetWidth = folder.offsetWidth * scale
        const k = originRect.width / targetWidth
        const animCx = animRect.left + animRect.width / 2
        const animCy = animRect.top + animRect.height / 2
        const originCx = originRect.left + originRect.width / 2
        const originCy = originRect.top + originRect.height / 2
        metrics = {
          dx: (originCx - animCx) / scale,
          dy: (originCy - animCy) / scale - FOLDER_CENTER_OFFSET_Y * k,
          k,
        }
      }
    }
    metricsRef.current = metrics

    const keyframes = metrics
      ? [
          {
            transform: `translate(${metrics.dx}px, ${metrics.dy}px) scale(${metrics.k})`,
            opacity: 0,
          },
          { transform: 'none', opacity: 1 },
        ]
      : [
          { transform: 'translateY(18px) scale(0.94)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ]
    const animation = flip.animate(keyframes, {
      duration: metrics ? 540 : 340,
      easing: 'cubic-bezier(0.22, 1.12, 0.36, 1)',
      fill: 'both',
    })
    animRef2.current = animation
    animation.finished
      .catch(() => {})
      .then(() => {
        if (animRef2.current === animation) {
          animation.cancel()
          animRef2.current = null
        }
      })
  }, [originRect])

  const handleBackdrop = () => {
    if (selectedBookId) {
      onDeselectBook()
    } else {
      requestClose()
    }
  }

  /** 点文件夹正面 / 舞台空白：合拢 ↔ 展开扇形（不会直接关闭展示层） */
  const toggleOpen = useCallback(() => {
    if (selectedBookId) {
      onDeselectBook()
      return
    }
    setOpen(value => !value)
  }, [selectedBookId, onDeselectBook])

  // Esc：先退出选中 → 合拢扇形 → 关闭展示层；编辑对话框打开时交给它
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editorOpen || e.defaultPrevented) return
      e.preventDefault()
      if (selectedBookId) {
        onDeselectBook()
      } else if (open) {
        setOpen(false)
      } else {
        requestClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editorOpen, onDeselectBook, open, requestClose, selectedBookId])

  return (
    <div
      className={`bl-focus-overlay${closing ? ' closing' : ''}`}
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`书单「${list.name}」`}
      tabIndex={-1}
      onClick={e => {
        if (e.target === e.currentTarget) handleBackdrop()
      }}
    >
      <div
        className="bl-focus-anim"
        ref={animRef}
        style={{ width: FOCUS_STAGE_WIDTH } as CSSProperties}
      >
        <div className="bl-focus-flip" ref={flipRef}>
          <BookListStage
            list={list}
            books={books}
            open={open}
            selectedBookId={selectedBookId}
            transparency={transparency}
            onToggleOpen={toggleOpen}
            onSelectBook={onSelectBook}
            onDeselectBook={onDeselectBook}
            onOpenBook={onOpenBook}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        </div>
      </div>
      <button
        type="button"
        className="bl-focus-close"
        aria-label="关闭书单展示"
        onClick={requestClose}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  )
}
