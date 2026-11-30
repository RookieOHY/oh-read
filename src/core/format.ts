/**
 * 展示用格式化（书籍信息面板等）
 *
 * 纯函数，便于单测；不做 i18n，当前界面是中文。
 */

import type { BookFormat } from './Book'

/** 文件大小：B / KB / MB / GB（1024 进制，保留一位小数；≥100 取整） */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '未知'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[i]}`
}

/** 导入时间：YYYY/MM/DD（本地时区） */
export function formatDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '未知'
  const d = new Date(ts)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}/${mm}/${dd}`
}

/** 阅读进度：未打开过显示「未读」 */
export function formatPercent(progress?: number): string {
  if (progress == null || !Number.isFinite(progress)) return '未读'
  return `${Math.round(progress * 100)}%`
}

/**
 * 格式标签：优先看扩展名（CBZ 在数据模型里归为 other，但展示要准确），
 * 兜底用记录里的 format。
 */
export function bookFormatLabel(fileName: string, format: BookFormat): string {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'epub') return 'EPUB'
  if (ext === 'txt') return 'TXT'
  if (ext === 'cbz') return 'CBZ'
  if (ext === 'pdf') return 'PDF'
  return format === 'other' ? '其他' : format.toUpperCase()
}
