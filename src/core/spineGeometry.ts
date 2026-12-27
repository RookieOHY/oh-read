/** 书脊几何只依赖内容规模与稳定的书籍种子，不依赖窗口或随机数。 */

export interface SpineGeometry {
  width: number
  height: number
}

export interface SpineContentSource {
  contentLength?: number
  fileSize?: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** FNV-1a：只用于稳定的微小幅差与无封面底色。 */
export function bookSpineSeed(hash: string): number {
  let value = 2166136261
  for (let i = 0; i < hash.length; i++) {
    value ^= hash.charCodeAt(i)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** 新记录读 contentLength；旧记录用原文件大小折算，最后回落到普通单本。 */
export function resolveContentLength(book: SpineContentSource): number {
  if (book.contentLength != null && Number.isFinite(book.contentLength) && book.contentLength > 0) {
    return book.contentLength
  }
  if (book.fileSize != null && Number.isFinite(book.fileSize) && book.fileSize > 0) {
    return book.fileSize / 4
  }
  return 50_000
}

/**
 * 厚度与高度都随内容规模按对数增长，避免百万字小说无限变宽。
 * 同一本书只叠加 ±1px 宽、±2px 高的稳定微差，让整排书自然错落。
 */
export function spineGeometry(seed: number, contentLength: number): SpineGeometry {
  const length = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 50_000
  const widthCurve = 30 + 24 * Math.log10(Math.max(length, 10_000) / 30_000)
  const heightCurve = 154 + 18 * Math.log10(Math.max(length, 20_000) / 20_000)
  const widthJitter = (seed % 3) - 1
  const heightJitter = ((seed >>> 3) % 5) - 2
  return {
    width: clamp(Math.round(widthCurve + widthJitter), 30, 66),
    height: clamp(Math.round(heightCurve + heightJitter), 154, 200),
  }
}
