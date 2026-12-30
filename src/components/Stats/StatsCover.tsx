/**
 * 统计页小封面
 *
 * 封面 object URL 由 Stats 页统一创建并按 hash 缓存（打开页面创建一次、卸载时 revoke），
 * 这里只负责渲染：有 URL 用真实封面，缺封面 / 解码失败时用按 hash 稳定的配色首字块。
 */

import { useState } from 'react'

/** 按 hash 稳定生成色相（0–359），无封面书籍也有可区分的底色 */
export function hueForHash(hash: string): number {
  let value = 0
  for (let i = 0; i < hash.length; i++) {
    value = (value * 31 + hash.charCodeAt(i)) >>> 0
  }
  return value % 360
}

export default function StatsCover({
  hash,
  title,
  url,
  className = '',
}: {
  hash: string
  title: string
  url?: string
  className?: string
}) {
  /** 记录解码失败的 URL：换新 URL 后自然重试，不需要 effect 重置 */
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  if (url && failedUrl !== url) {
    return (
      <img
        className={`stats-cover${className ? ` ${className}` : ''}`}
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFailedUrl(url)}
      />
    )
  }

  const hue = hueForHash(hash)
  const initial = Array.from(title.trim())[0]?.toUpperCase() || '书'
  return (
    <span
      className={`stats-cover stats-cover-fallback${className ? ` ${className}` : ''}`}
      style={{
        background: `linear-gradient(150deg, hsl(${hue} 46% 64%), hsl(${(hue + 34) % 360} 40% 42%))`,
      }}
      aria-hidden="true"
    >
      {initial}
    </span>
  )
}
