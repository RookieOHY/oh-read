/**
 * 分享日票弹窗
 *
 * 触发：书架右键菜单「分享日票」。
 * 内容：按当前书籍的真实阅读数据生成一张竖版日票，支持黑白 / 紫墨彩色两套主题，
 * 可保存为高清 PNG（支持 Web Share 的环境会先调起系统分享面板）。
 *
 * 票面不包含「剩余阅读进度」——只展示已发生的阅读：
 * 起始日、累计时长、本次 / 今日时长与翻页数、当前进度。
 *
 * 数据读取时机：弹窗由点击触发，此时从阅读页返回的 cleanup 已经完成落盘，
 * 因此打开弹窗时现读进度与统计，而不是复用书架渲染时的旧映射。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookMetaLite } from '../../core/Book'
import {
  buildDailyTicket,
  type DailyTicketTheme,
} from '../../core/dailyTicket'
import { loadProgress } from '../../core/progress'
import { loadBookStats } from '../../core/readingStats'
import { Icon } from '../Icons'
import { dailyTicketPngBlob, renderDailyTicket } from './ticketCanvas'

interface Props {
  book: BookMetaLite
  onClose: () => void
  onNotify: (message: string) => void
}

const THEME_OPTIONS: Array<{ value: DailyTicketTheme; label: string; hint: string }> = [
  { value: 'mono', label: '黑白', hint: '纸白与墨黑，封面转为灰度' },
  { value: 'color', label: '彩色', hint: '暖纸、墨紫文字与品牌紫点缀' },
]

/** 文件名里去掉路径分隔符等不合法字符，保留书名可读性 */
function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .split('')
    .filter(char => char.charCodeAt(0) >= 32)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return (cleaned || '未命名书籍').slice(0, 48)
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export default function BookTicketModal({ book, onClose, onNotify }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** 打开弹窗的时间：固定下来，避免重绘时日期 / 编号跨午夜变化 */
  const [openedAt] = useState(() => Date.now())
  const [theme, setTheme] = useState<DailyTicketTheme>('color')
  const [cover, setCover] = useState<CanvasImageSource | null>(null)
  const [busy, setBusy] = useState(false)

  const ticket = useMemo(
    () =>
      buildDailyTicket(
        book,
        loadProgress(book.hash),
        loadBookStats(book.hash),
        openedAt,
      ),
    [book, openedAt],
  )

  // Esc 关闭；打开时把焦点移进弹窗，读屏能感知模态
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // 封面：object URL → Image，解码完成后才重绘；卸载时释放 URL（内存优先）
  useEffect(() => {
    const blob = book.cover
    if (!blob) return
    let cancelled = false
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      if (!cancelled) setCover(image)
    }
    image.onerror = () => {
      if (!cancelled) setCover(null)
    }
    image.src = url
    return () => {
      cancelled = true
      image.onload = null
      image.onerror = null
      URL.revokeObjectURL(url)
    }
  }, [book.cover])

  // 主题 / 封面变化时重绘预览（同一份 Canvas 绘制逻辑用于导出的 PNG）
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      renderDailyTicket(canvas, ticket, { theme, cover, scale: 2 })
    } catch (err) {
      console.warn('日票预览绘制失败：', err)
      onNotify('日票预览生成失败，请重试')
    }
  }, [cover, onNotify, theme, ticket])

  /** 保存 / 分享：优先调起系统分享面板，不支持或失败时下载 PNG */
  const handleSave = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      const blob = await dailyTicketPngBlob(ticket, { theme, cover, scale: 2 })
      const themeLabel = theme === 'mono' ? '黑白' : '彩色'
      const fileName = `oread-日票-${safeFileName(book.title)}-${ticket.serial.slice(1)}-${themeLabel}.png`
      const file = new File([blob], fileName, { type: 'image/png' })
      const shareData = { files: [file], title: `《${book.title}》阅读日票` }
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean
        share?: (data: ShareData) => Promise<void>
      }
      let handled = false

      if (
        typeof nav.share === 'function' &&
        typeof nav.canShare === 'function' &&
        nav.canShare(shareData)
      ) {
        try {
          await nav.share(shareData)
          handled = true
          onNotify('日票已分享')
        } catch (err) {
          // 用户主动取消不当成失败，也不回退成下载
          if (isAbortError(err)) handled = true
        }
      }

      if (!handled) {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = fileName
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        onNotify('日票已保存为 PNG 图片')
      }
    } catch (err) {
      console.warn('保存日票失败：', err)
      onNotify('保存日票失败，请重试')
    } finally {
      setBusy(false)
    }
  }, [book.title, busy, cover, onNotify, theme, ticket])

  return (
    <div
      className="modal-overlay ticket-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="ticket-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ticket-modal-title"
        tabIndex={-1}
        ref={panelRef}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          className="ticket-close"
          title="关闭"
          aria-label="关闭"
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </button>

        <header className="ticket-modal-head">
          <span className="ticket-modal-badge" aria-hidden="true">
            <Icon name="ticket" size={22} strokeWidth={1.7} />
          </span>
          <div className="ticket-modal-heading">
            <h2 id="ticket-modal-title">分享日票</h2>
            <p title={book.title}>《{book.title}》的今日阅读轨迹</p>
          </div>
        </header>

        <div className="ticket-stage" data-theme={theme}>
          <canvas
            ref={canvasRef}
            className="ticket-preview-canvas"
            role="img"
            aria-label={`《${book.title}》阅读日票${theme === 'mono' ? '黑白' : '彩色'}预览`}
          />
        </div>

        <div className="ticket-controls">
          <div className="ticket-themes" role="radiogroup" aria-label="日票配色">
            {THEME_OPTIONS.map(option => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={theme === option.value}
                title={option.hint}
                className={`ticket-theme${theme === option.value ? ' active' : ''}`}
                onClick={() => setTheme(option.value)}
              >
                <span className={`ticket-swatch ${option.value}`} aria-hidden="true" />
                <span>{option.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ticket-save"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            <Icon name="download" size={16} />
            <span>{busy ? '正在生成…' : '保存图片'}</span>
          </button>
        </div>

        <p className="ticket-note">保存为高清 PNG，可分享到聊天或社交平台。</p>
      </div>
    </div>
  )
}
