/**
 * 档案紫文件夹的居中聚焦展示层（视频同款样式与动画；外壳用产品紫，纸页与背景保持原色）。
 *
 * 点击网格里的档案夹：整只文件夹从卡片位置「浮」到窗口中央放大，**保持合拢**，
 * 不会默认把书单里的书全部摊开。再点一下封面才开始视频同款的开合动画：
 *   closed → out（书页从封面背后滑出到右侧，背面朝外，竖排 DO NOT OPEN）
 *          → front（书页滑回前方并翻到正面：书名 / 作者 / 封面照片）
 * 一次只展示一本；点击书页、翻页条或 ←/→ 键切换下一本，切换时复刻视频的
 * 翻面 → 滑出 → 收回 → 再滑出 → 翻正 的完整序列。点封面（或 Esc）合上档案夹，
 * 点遮罩 / × 关闭展示层（会带 FLIP 缩回来源卡片）；「开始阅读」打开当前书。
 *
 * 书页的每一段动画都由 data-phase 驱动纯 CSS transition，这里只按相同节拍用定时器
 * 推进状态，方便 `prefers-reduced-motion` / StrictMode / 中途关闭时统一收口。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent } from 'react'
import type { BookMetaLite } from '../../core/Book'
import type { BookList } from '../../core/bookLists'
import { Icon } from '../Icons'
import {
  ArchiveBookPage,
  ArchiveCover,
  ArchiveVerticalLabel,
} from './ArchiveFolderParts'

/** 聚焦舞台的布局尺寸（未缩放）：装得下文件夹 + 抽出到右侧的整张书页 */
export const AF_STAGE_W = 640
export const AF_STAGE_H = 560
/** 文件夹在舞台里的位置与尺寸（未缩放） */
export const AF_FOLDER_W = 360
export const AF_FOLDER_H = 446
const AF_FOLDER_TOP = 44
/** 文件夹中心相对舞台中心的纵向偏移（未缩放 px） */
const AF_FOLDER_CENTER_OFFSET_Y =
  AF_FOLDER_TOP + AF_FOLDER_H / 2 - AF_STAGE_H / 2
/** 书页完全抽到右侧时，整组内容需要的对称宽度（用于按视口缩放） */
const AF_FIT_W = 1040

/** 与 styles.css 里 .af-doc 的 left / transform transition 时长保持一致 */
const T_LEFT = 260
const T_FLIP = 380

type Phase = 'closed' | 'out' | 'outAbove' | 'backFront' | 'front'

interface Props {
  list: BookList
  books: BookMetaLite[]
  /** 网格里（或新建书单自动打开时为 null）来源封面的矩形，供 FLIP 上浮动画使用 */
  originRect: DOMRect | null
  onOpenBook: (book: BookMetaLite) => void
  onClose: () => void
  /** 编辑对话框打开时把 Esc 让给它处理 */
  editorOpen: boolean
}

interface FlipMetrics {
  dx: number
  dy: number
  k: number
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

/** 舞台整体缩放：窗口越矮 / 越窄越小，保证文件夹和抽出的书页都在视口内 */
function computeFit(): number {
  if (typeof window === 'undefined') return 1.2
  const fit = Math.min(
    1.35,
    (window.innerWidth - 40) / AF_FIT_W,
    (window.innerHeight - 48) / AF_STAGE_H,
  )
  return Math.max(0.5, fit)
}

export default function ArchiveFolderFocus({
  list,
  books,
  originRect,
  onOpenBook,
  onClose,
  editorOpen,
}: Props) {
  const listBooks = useMemo(
    () =>
      list.bookIds
        .map(id => books.find(book => book.id === id))
        .filter((book): book is BookMetaLite => book != null),
    [list.bookIds, books],
  )
  const total = listBooks.length

  const overlayRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const flipRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLButtonElement>(null)
  const metricsRef = useRef<FlipMetrics | null>(null)
  const animRef = useRef<Animation | null>(null)
  const timersRef = useRef<number[]>([])
  const closingRef = useRef(false)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)

  /** 当前展示的书（只在书页藏起来之后才切换，避免翻面中途换字） */
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('closed')
  const [busy, setBusy] = useState(false)
  const [fit, setFit] = useState(computeFit)
  const [closing, setClosing] = useState(false)

  const currentBook = listBooks[Math.min(index, Math.max(total - 1, 0))] ?? null
  const uiOpen = phase === 'front' && !busy

  // 挂载标记 + 清理定时器（StrictMode 的「挂载 → 卸载 → 再挂载」会把 setup 重跑，标记在这里复位）
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      for (const id of timersRef.current) window.clearTimeout(id)
      timersRef.current = []
    }
  }, [])

  // 窗口尺寸变化时重新计算舞台缩放
  useEffect(() => {
    const onResize = () => setFit(computeFit())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  /** 按节拍推进：只在仍挂载时执行 */
  const after = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      if (!mountedRef.current) return
      fn()
    }, ms)
    timersRef.current.push(id)
  }, [])

  /** 开始 / 结束一次转场：busy 期间忽略封面点击与翻页 */
  const setBusyBoth = useCallback((value: boolean) => {
    busyRef.current = value
    setBusy(value)
  }, [])

  /**
   * 开场：合拢 → 书页从封面背后滑出（out）→ 滑回前方翻到正面（front）。
   * 不会默认展开所有书。
   */
  const openFolder = useCallback(() => {
    if (busyRef.current || phase !== 'closed' || total === 0) return
    if (prefersReducedMotion()) {
      setPhase('front')
      return
    }
    setBusyBoth(true)
    setPhase('out')
    after(T_LEFT, () => {
      setPhase('front')
      after(T_FLIP + 40, () => setBusyBoth(false))
    })
  }, [after, phase, setBusyBoth, total])

  /** 合上档案夹（停在聚焦层）：翻回背面 → 滑到右侧 → 收回封面背后 */
  const closeFolder = useCallback(() => {
    if (busyRef.current || phase !== 'front') return
    if (prefersReducedMotion()) {
      setPhase('closed')
      coverRef.current?.focus({ preventScroll: true })
      return
    }
    setBusyBoth(true)
    setPhase('backFront')
    after(T_FLIP, () => {
      setPhase('outAbove')
      after(T_LEFT, () => {
        setPhase('closed')
        after(T_LEFT, () => {
          setBusyBoth(false)
          coverRef.current?.focus({ preventScroll: true })
        })
      })
    })
  }, [after, phase, setBusyBoth])

  /**
   * 切换到另一本书：完全复刻视频的序列——
   * 翻到背面 → 滑到右侧 → 收回封面背后（换页）→ 再滑出 → 翻回正面。
   */
  const switchTo = useCallback(
    (delta: number) => {
      if (busyRef.current || phase !== 'front' || total < 2) return
      const target = (index + delta + total) % total
      if (target === index) return
      if (prefersReducedMotion()) {
        setIndex(target)
        return
      }
      setBusyBoth(true)
      setPhase('backFront')
      after(T_FLIP, () => {
        setPhase('outAbove')
        after(T_LEFT, () => {
          setPhase('closed')
          after(T_LEFT, () => {
            setIndex(target)
            setPhase('out')
            after(T_LEFT, () => {
              setPhase('front')
              after(T_FLIP + 40, () => setBusyBoth(false))
            })
          })
        })
      })
    },
    [after, index, phase, setBusyBoth, total],
  )

  /** 关闭展示层：取消转场、把书页收回、整只文件夹 FLIP 缩回来源卡片 */
  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
    busyRef.current = true
    setBusy(true)
    setPhase('closed')

    const flip = flipRef.current
    if (!flip || prefersReducedMotion()) {
      onClose()
      return
    }
    setClosing(true)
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
    animRef.current?.cancel()
    const animation = flip.animate(keyframes, {
      duration: 240,
      easing: 'cubic-bezier(0.4, 0, 1, 1)',
      fill: 'forwards',
    })
    animRef.current = animation
    animation.finished
      .catch(() => {})
      .finally(() => {
        if (animRef.current === animation && mountedRef.current) onClose()
      })
  }, [onClose])

  // 打开：根据来源封面的矩形做 FLIP；没有来源（新建书单自动打开）就原地淡入放大
  useLayoutEffect(() => {
    const overlay = overlayRef.current
    const stage = stageRef.current
    const flip = flipRef.current
    if (!overlay || !stage || !flip) return
    overlay.focus({ preventScroll: true })
    if (prefersReducedMotion()) return
    animRef.current?.cancel()
    animRef.current = null

    let metrics: FlipMetrics | null = null
    if (originRect && originRect.width > 0) {
      const stageRect = stage.getBoundingClientRect()
      if (stageRect.width > 0 && stage.offsetWidth > 0) {
        // 舞台当前的 CSS 缩放系数（--af-focus-scale），用布局宽度反推，避免受 FLIP 动画影响
        const scale = stageRect.width / stage.offsetWidth
        const k = originRect.width / (AF_FOLDER_W * scale)
        const stageCx = stageRect.left + stageRect.width / 2
        const stageCy = stageRect.top + stageRect.height / 2
        const originCx = originRect.left + originRect.width / 2
        const originCy = originRect.top + originRect.height / 2
        metrics = {
          dx: (originCx - stageCx) / scale,
          dy:
            (originCy - stageCy) / scale -
            AF_FOLDER_CENTER_OFFSET_Y * k,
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
      duration: metrics ? 540 : 360,
      easing: 'cubic-bezier(0.22, 1.12, 0.36, 1)',
      fill: 'both',
    })
    animRef.current = animation
    animation.finished
      .catch(() => {})
      .then(() => {
        if (animRef.current === animation) {
          animation.cancel()
          animRef.current = null
        }
      })
  }, [originRect])

  // Esc：先合上档案夹（若已打开），再按一次关闭展示层；编辑对话框打开时交给它
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editorOpen || e.defaultPrevented) return
      e.preventDefault()
      if (closingRef.current) return
      if (busyRef.current) {
        requestClose()
      } else if (phase !== 'closed') {
        closeFolder()
      } else {
        requestClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeFolder, editorOpen, phase, requestClose])

  // ← / → 切上一本 / 下一本（只在书页摊开时生效）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editorOpen || e.defaultPrevented || closingRef.current || busyRef.current) return
      if (phase !== 'front') return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        switchTo(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        switchTo(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editorOpen, phase, switchTo])

  const handleCoverClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (closingRef.current || busyRef.current) return
    if (phase === 'closed') openFolder()
    else if (phase === 'front') closeFolder()
  }

  const handleDocClick = (e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (closingRef.current || busyRef.current) return
    if (phase === 'front') switchTo(1)
  }

  const padIndex = (value: number) => String(value).padStart(2, '0')

  return (
    <div
      className={`bl-focus-overlay af-overlay${closing ? ' closing' : ''}`}
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`书单「${list.name}」的档案夹`}
      tabIndex={-1}
      onClick={e => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        className="af-stage"
        ref={stageRef}
        style={{ '--af-focus-scale': fit } as CSSProperties}
      >
        <div className="af-flip" ref={flipRef}>
          <div className="af-scene">
            <div
              className="af-folder"
              data-phase={phase}
              data-multi={total > 1 ? 'true' : 'false'}
            >
              <span className="af-back" aria-hidden="true" />

              {/* 白色档案书页：背面朝外时只看到竖排 DO NOT OPEN；正面是书名 / 作者 / 封面照片 */}
              <div
                className="af-doc"
                aria-hidden={phase !== 'front'}
                inert={phase !== 'front'}
                onClick={handleDocClick}
              >
                <div className="af-doc-face af-doc-back">
                  <ArchiveVerticalLabel />
                </div>
                <div className="af-doc-face af-doc-front">
                  {currentBook && (
                    <ArchiveBookPage
                      list={list}
                      book={currentBook}
                      index={index}
                      total={total}
                      onOpenBook={onOpenBook}
                    />
                  )}
                </div>
              </div>

              <ArchiveCover
                list={list}
                count={total}
                coverRef={coverRef}
                label={
                  phase === 'closed' || phase === 'out'
                    ? `翻开档案夹「${list.name}」`
                    : `合上档案夹「${list.name}」`
                }
                ariaExpanded={phase !== 'closed'}
                onClick={handleCoverClick}
              />
            </div>
          </div>

          {total > 0 ? (
            <div
              className="af-pager"
              data-visible={uiOpen ? 'true' : 'false'}
              aria-hidden={!uiOpen}
            >
              <button
                type="button"
                className="af-pager-btn"
                aria-label="上一本"
                disabled={total < 2 || !uiOpen}
                onClick={() => switchTo(-1)}
              >
                <Icon name="chevronLeft" size={16} />
              </button>
              <span className="af-pager-count">
                {padIndex(Math.min(index, total - 1) + 1)} / {padIndex(total)}
              </span>
              <button
                type="button"
                className="af-pager-btn"
                aria-label="下一本"
                disabled={total < 2 || !uiOpen}
                onClick={() => switchTo(1)}
              >
                <Icon name="chevron" size={16} />
              </button>
            </div>
          ) : (
            <p className="af-empty-note">
              这个书单还没有书 · 点右上角 × 返回，在卡片右下角「⋯ → 管理书籍」里添加
            </p>
          )}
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
