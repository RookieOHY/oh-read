/**
 * 从书籍封面提取轮播面板的环境主色。
 *
 * 只读取缩小后的 32×32 像素，不保留位图；忽略纯白、纯黑与灰度像素，
 * 选权重最高的颜色桶并生成「亮顶部 / 主色 / 深底部」三段渐变。
 */

export interface CoverPalette {
  top: string
  mid: string
  bottom: string
}

type RGB = readonly [number, number, number]

const BRAND_PURPLE: RGB = [122, 47, 168]

/** 没有封面、封面解码失败或图片过于中性时的品牌紫兜底 */
export const DEFAULT_COVER_PALETTE: CoverPalette = {
  top: 'rgb(145 79 187)',
  mid: 'rgb(122 47 168)',
  bottom: 'rgb(47 18 67)',
}

const clamp = (value: number, min = 0, max = 255) => Math.min(max, Math.max(min, value))

const mix = (a: RGB, b: RGB, amount: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * amount),
  Math.round(a[1] + (b[1] - a[1]) * amount),
  Math.round(a[2] + (b[2] - a[2]) * amount),
]

const cssRgb = (color: RGB) => `rgb(${clamp(color[0])} ${clamp(color[1])} ${clamp(color[2])})`

function paletteFromBase(base: RGB): CoverPalette {
  return {
    top: cssRgb(mix(base, [255, 255, 255], 0.1)),
    mid: cssRgb(mix(base, [0, 0, 0], 0.17)),
    // 底部强制压暗，保证白色书名、作者与进度条始终清晰
    bottom: cssRgb(mix(base, [8, 4, 18], 0.66)),
  }
}

/** 纯函数：JS 侧可直接单测，不依赖 DOM */
export function paletteFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): CoverPalette {
  interface Bucket {
    weight: number
    r: number
    g: number
    b: number
  }

  const buckets = new Map<number, Bucket>()
  const pixelCount = Math.min(width * height, Math.floor(data.length / 4))

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4
    const r = data[offset]
    const g = data[offset + 1]
    const b = data[offset + 2]
    const alpha = data[offset + 3]
    if (alpha < 128) continue

    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const chroma = (max - min) / 255
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255

    // 白纸、黑边和浅灰页边不参与主色投票
    if (max - min < 14 && (luminance < 0.12 || luminance > 0.86)) continue
    if (luminance > 0.965 || luminance < 0.025) continue

    const weight = (0.18 + chroma * 1.2) * (0.55 + 1 - Math.abs(luminance - 0.52) * 1.2)
    if (weight <= 0) continue

    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.weight += weight
      bucket.r += r * weight
      bucket.g += g * weight
      bucket.b += b * weight
    } else {
      buckets.set(key, {
        weight,
        r: r * weight,
        g: g * weight,
        b: b * weight,
      })
    }
  }

  if (buckets.size === 0) return DEFAULT_COVER_PALETTE

  const topBuckets = [...buckets.values()].sort((a, b) => b.weight - a.weight).slice(0, 3)
  const totalWeight = topBuckets.reduce((sum, bucket) => sum + bucket.weight, 0)
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) return DEFAULT_COVER_PALETTE

  const averaged: RGB = [
    topBuckets.reduce((sum, bucket) => sum + bucket.r, 0) / totalWeight,
    topBuckets.reduce((sum, bucket) => sum + bucket.g, 0) / totalWeight,
    topBuckets.reduce((sum, bucket) => sum + bucket.b, 0) / totalWeight,
  ]

  const spread = Math.max(...averaged) - Math.min(...averaged)
  // 封面主要是灰白文字时，用品牌紫保留可辨识的环境色
  const base = spread < 20 ? mix(BRAND_PURPLE, averaged, 0.22) : averaged
  return paletteFromBase(base)
}

/** 从已经解码的封面图提取小尺寸主色；任何浏览器限制都回落到品牌紫 */
export function extractCoverPalette(image: HTMLImageElement): CoverPalette | null {
  if (!image.naturalWidth || !image.naturalHeight) return null
  try {
    const size = 32
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(image, 0, 0, size, size)
    const imageData = context.getImageData(0, 0, size, size)
    return paletteFromImageData(imageData.data, size, size)
  } catch {
    return null
  }
}

/** 面板实际使用的背景：顶部亮区 + 斜向暗渐变，文字区域落在深色底部 */
export function buildCoverBackdrop(palette: CoverPalette): string {
  return `radial-gradient(120% 88% at 50% 12%, ${palette.top} 0%, ${palette.top} 18%, transparent 70%), linear-gradient(155deg, ${palette.top} 0%, ${palette.mid} 48%, ${palette.bottom} 100%)`
}
