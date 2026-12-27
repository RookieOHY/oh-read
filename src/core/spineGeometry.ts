/** 书脊几何只依赖内容规模与稳定的书籍种子，不依赖窗口或随机数。 */

export interface SpineGeometry {
  width: number
  height: number
}

export type SpinePoseKind = 'upright' | 'lean-left' | 'lean-right' | 'fallen'

export interface SpinePose {
  kind: SpinePoseKind
  /** 直立书绕底边中心旋转的角度；负值向左靠，正值向右靠 */
  angle: number
  /** 与右边下一本书之间的间隙 */
  gap: number
}

export interface SpineFootprint {
  /** flex 项需要占用的横向宽度，包含倾斜后的全部投影与两侧 3px 留白 */
  itemWidth: number
  /** 书脊未旋转框的 left；旋转后仍完全落在 itemWidth 内 */
  frameLeft: number
  transformOrigin: 'left bottom' | 'right bottom'
  rotation: number
}

export interface SpineContentSource {
  contentLength?: number
  fileSize?: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** 把低熵输入（连续数字等）也均匀扩散到全部 32 位，供姿态各分段稳定取值。 */
function mixSeed(seed: number): number {
  let value = seed >>> 0
  value ^= value >>> 16
  value = Math.imul(value, 0x7feb352d)
  value ^= value >>> 15
  value = Math.imul(value, 0x846ca68b)
  value ^= value >>> 16
  return value >>> 0
}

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
  // 电子书的“厚度”只给一个小幅视觉提示：普通单本约 30px，超长合集最多 46px。
  const widthCurve = 20 + 18 * Math.log10(Math.max(length, 10_000) / 30_000)
  const heightCurve = 154 + 18 * Math.log10(Math.max(length, 20_000) / 20_000)
  const widthJitter = (seed % 3) - 1
  const heightJitter = ((seed >>> 3) % 5) - 2
  return {
    width: clamp(Math.round(widthCurve + widthJitter), 22, 46),
    height: clamp(Math.round(heightCurve + heightJitter), 154, 200),
  }
}

/** 稳定生成摆放姿态：大部分直立，约 1/11 横放，其余向某一侧轻靠。 */
export function spinePose(seed: number): SpinePose {
  const mixed = mixSeed(seed)
  const fallenRoll = mixed % 100
  if (fallenRoll < 9) return { kind: 'fallen', angle: 0, gap: 12 }

  const gapRoll = (mixed >>> 8) % 100
  const gap = gapRoll < 38 ? 0 : gapRoll < 70 ? 3 : gapRoll < 88 ? 8 : gapRoll < 96 ? 16 : 24
  const leanRoll = (mixed >>> 16) % 100
  if (leanRoll < 28) {
    return { kind: 'lean-left', angle: -(3 + ((mixed >>> 24) % 4)), gap }
  }
  if (leanRoll < 56) {
    return { kind: 'lean-right', angle: 3 + ((mixed >>> 24) % 4), gap }
  }
  return { kind: 'upright', angle: 0, gap }
}

/** 把姿态换算成不会互相覆盖的横向占位。 */
export function spineFootprint(geometry: SpineGeometry, pose: SpinePose): SpineFootprint {
  if (pose.kind === 'fallen') {
    const itemWidth = geometry.height + 6
    return {
      itemWidth,
      frameLeft: itemWidth - 3,
      transformOrigin: 'left bottom',
      rotation: -90,
    }
  }

  const radians = Math.abs(pose.angle) * Math.PI / 180
  const extent = geometry.width * Math.cos(radians) + geometry.height * Math.sin(radians)
  const itemWidth = Math.ceil(extent) + 6
  if (pose.angle < 0) {
    return {
      itemWidth,
      frameLeft: itemWidth - 3 - geometry.width,
      transformOrigin: 'right bottom',
      rotation: pose.angle,
    }
  }
  return {
    itemWidth,
    frameLeft: 3,
    transformOrigin: 'left bottom',
    rotation: pose.angle,
  }
}
