/**
 * 阅读日票的 Canvas 绘制
 *
 * 预览和导出的 PNG 共用这一份绘制，保证所见即所得。
 * 所有坐标基于 996 × 1500 的逻辑画布，导出时按 scale 放大（默认 2×）。
 *
 * 两套主题：
 *   - mono  黑白：纸白底 + 墨黑字 + 灰度封面
 *   - color 紫墨：暖纸底 + 墨紫字 + 品牌紫点缀 + 彩色封面
 *
 * 票券外轮廓是一条带上下半圆齿孔、两侧撕口的路径；轮廓外透明，
 * 因此导出的是可直接叠在任意底色上的 PNG。
 */

import {
  TICKET_HEIGHT,
  TICKET_WIDTH,
  type DailyTicketSnapshot,
  type DailyTicketTheme,
} from '../../core/dailyTicket'

export interface TicketCanvasOptions {
  theme: DailyTicketTheme
  /** 已加载完成的封面；null 时绘制文字占位封面 */
  cover?: CanvasImageSource | null
  /** 导出倍率，默认 2（1992 × 3000） */
  scale?: number
}

interface TicketPalette {
  paper: string
  paperAlt: string
  ink: string
  muted: string
  faint: string
  rule: string
  accent: string
  accentSoft: string
  barcode: string
  barSoft: string
}

const PALETTES: Record<DailyTicketTheme, TicketPalette> = {
  mono: {
    paper: '#FDFDFC',
    paperAlt: '#F3F3F1',
    ink: '#141414',
    muted: '#5F5F5F',
    faint: '#8C8C8C',
    rule: '#C8C8C8',
    accent: '#1C1C1C',
    accentSoft: '#EEEEEC',
    barcode: '#111111',
    barSoft: '#E9E9E7',
  },
  color: {
    paper: '#FBF6EF',
    paperAlt: '#F3EAF5',
    ink: '#281E30',
    muted: '#77697E',
    faint: '#A595AA',
    rule: '#D8CADD',
    accent: '#7A2FA8',
    accentSoft: '#EFE4F5',
    barcode: '#3B214D',
    barSoft: '#E9DDED',
  },
}

const SERIF =
  '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", SimSun, Georgia, serif'
const SANS =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'

/** 票券几何：外轮廓、齿孔与内容安全区 */
const T = {
  left: 72,
  right: 924,
  top: 52,
  bottom: 1448,
  notchY: 986,
  notchR: 30,
  edgeNotchCount: 10,
  edgeNotchR: 22,
  contentLeft: 112,
  contentRight: 884,
} as const

interface DrawTextOptions {
  size: number
  color: string
  weight?: number | string
  serif?: boolean
  align?: CanvasTextAlign
  baseline?: CanvasTextBaseline
  letterSpacing?: number
  maxWidth?: number
}

function setFont(
  ctx: CanvasRenderingContext2D,
  size: number,
  weight: number | string = 400,
  serif = false,
): void {
  ctx.font = `${weight} ${size}px ${serif ? SERIF : SANS}`
}

type SpacedCanvasContext = CanvasRenderingContext2D & { letterSpacing?: string }

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: DrawTextOptions,
): void {
  setFont(ctx, options.size, options.weight, options.serif)
  ctx.fillStyle = options.color
  ctx.textAlign = options.align ?? 'left'
  ctx.textBaseline = options.baseline ?? 'alphabetic'
  const spaced = ctx as SpacedCanvasContext
  const previousSpacing = spaced.letterSpacing ?? '0px'
  if (options.letterSpacing) spaced.letterSpacing = `${options.letterSpacing}px`
  ctx.fillText(text, x, y, options.maxWidth)
  if (options.letterSpacing) spaced.letterSpacing = previousSpacing
}

/** 逐步缩小字号，直到单行文本放进 maxWidth；仍放不下则截断加省略号 */
function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: number | string = 600,
  serif = false,
): number {
  for (let size = maxSize; size >= minSize; size -= 1) {
    setFont(ctx, size, weight, serif)
    if (ctx.measureText(text).width <= maxWidth) return size
  }
  return minSize
}

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = Array.from(text)
  while (chars.length > 1) {
    chars.pop()
    if (ctx.measureText(chars.join('') + '…').width <= maxWidth) break
  }
  return chars.join('') + '…'
}

/** 按宽度折行：中文按字、西文按词，最多 maxLines 行，超出用省略号 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  size: number,
  weight: number | string = 400,
  serif = false,
): string[] {
  setFont(ctx, size, weight, serif)
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ['']
  const tokens =
    normalized.match(
      /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]+|\s+/g,
    ) ?? [normalized]
  const lines: string[] = []
  let line = ''

  const pushLine = () => {
    if (line.trim()) lines.push(line.trimEnd())
    line = ''
  }

  const appendOversizedToken = (token: string) => {
    for (const char of Array.from(token)) {
      setFont(ctx, size, weight, serif)
      if (line && ctx.measureText(line + char).width > maxWidth) pushLine()
      line += char
    }
  }

  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      if (line && !line.endsWith(' ')) line += ' '
      continue
    }
    setFont(ctx, size, weight, serif)
    const candidate = line + token
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate
      continue
    }
    if (line.trim()) {
      pushLine()
      line = ''
    }
    if (ctx.measureText(token).width <= maxWidth) {
      line = token
    } else {
      appendOversizedToken(token)
    }
  }
  if (line.trim()) lines.push(line.trimEnd())
  if (lines.length === 0) return ['']
  if (lines.length <= maxLines) return lines

  const clipped = lines.slice(0, maxLines)
  setFont(ctx, size, weight, serif)
  clipped[maxLines - 1] = truncateToWidth(ctx, clipped[maxLines - 1], maxWidth)
  return clipped
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** 票券外轮廓：上下半圆齿孔 + 左右两侧撕口，逆时针走一圈闭合 */
function ticketPath(ctx: CanvasRenderingContext2D): void {
  const { left, right, top, bottom, edgeNotchCount, edgeNotchR, notchY, notchR } = T
  const cell = (right - left) / edgeNotchCount
  ctx.beginPath()
  ctx.moveTo(left, top)
  for (let i = 0; i < edgeNotchCount; i++) {
    const cx = left + cell * (i + 0.5)
    ctx.lineTo(cx - edgeNotchR, top)
    // 上半圆向票面内部（下方）凹进去
    ctx.arc(cx, top, edgeNotchR, Math.PI, 0, true)
  }
  ctx.lineTo(right, top)
  ctx.lineTo(right, notchY - notchR)
  ctx.arc(right, notchY, notchR, -Math.PI / 2, Math.PI / 2, true)
  ctx.lineTo(right, bottom)
  for (let i = edgeNotchCount - 1; i >= 0; i--) {
    const cx = left + cell * (i + 0.5)
    ctx.lineTo(cx + edgeNotchR, bottom)
    // 下半圆向票面内部（上方）凹进去
    ctx.arc(cx, bottom, edgeNotchR, 0, Math.PI, true)
  }
  ctx.lineTo(left, bottom)
  ctx.lineTo(left, notchY + notchR)
  ctx.arc(left, notchY, notchR, Math.PI / 2, -Math.PI / 2, true)
  ctx.closePath()
}

function dottedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  width = 2,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.setLineDash([2.5, 10])
  ctx.lineCap = 'round'
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

function solidLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  width = 1.5,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

function drawPaperBackdrop(ctx: CanvasRenderingContext2D, palette: TicketPalette, theme: DailyTicketTheme): void {
  ctx.save()
  ticketPath(ctx)
  ctx.clip()
  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, TICKET_WIDTH, TICKET_HEIGHT)

  if (theme === 'color') {
    // 右上与左下两片很淡的紫雾，给暖纸底一点品牌色层次
    ctx.globalAlpha = 0.55
    ctx.fillStyle = palette.accentSoft
    ctx.beginPath()
    ctx.arc(920, 90, 250, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.28
    ctx.beginPath()
    ctx.arc(70, 1335, 190, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  } else {
    ctx.fillStyle = palette.paperAlt
    ctx.globalAlpha = 0.55
    ctx.fillRect(T.left, 386, T.right - T.left, 108)
    ctx.globalAlpha = 1
  }
  ctx.restore()
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  palette: TicketPalette,
): void {
  const { contentLeft, contentRight } = T
  // 左上小标：品牌色只占一个词，主体仍保持票券的克制感
  drawText(ctx, 'oread', contentLeft, 137, {
    size: 27,
    color: palette.accent,
    weight: 700,
    letterSpacing: 2.5,
  })
  drawText(ctx, '阅读日票', contentLeft + 116, 137, {
    size: 24,
    color: palette.muted,
    weight: 500,
    letterSpacing: 4,
  })

  drawText(ctx, '阅读日票', contentLeft, 232, {
    size: 86,
    color: palette.ink,
    weight: 700,
    serif: true,
    letterSpacing: 4,
  })
  drawText(ctx, '今日阅读轨迹', contentLeft + 2, 293, {
    size: 27,
    color: palette.muted,
    weight: 400,
    letterSpacing: 5,
  })

  // 竖向分隔线
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(666, 108)
  ctx.lineTo(666, 352)
  ctx.strokeStyle = palette.rule
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()

  // 右侧：编号 + 状态
  drawText(ctx, `编号  ${ticket.serial}`, contentRight, 130, {
    size: 25,
    color: palette.ink,
    weight: 500,
    serif: true,
    align: 'right',
    letterSpacing: 1.2,
  })
  drawText(ctx, '状态', contentRight, 194, {
    size: 21,
    color: palette.muted,
    align: 'right',
    letterSpacing: 3,
  })

  const statusSize = Array.from(ticket.statusLabel).length >= 3 ? 58 : 76
  setFont(ctx, statusSize, 500, true)
  const statusWidth = Math.min(ctx.measureText(ticket.statusLabel).width, 184)
  const bandWidth = Math.max(128, Math.min(218, statusWidth + 44))
  const bandX = contentRight - bandWidth
  const bandY = 218
  const bandHeight = 98
  roundedRectPath(ctx, bandX, bandY, bandWidth, bandHeight, 16)
  ctx.fillStyle = palette.accentSoft
  ctx.fill()
  drawText(ctx, ticket.statusLabel, contentRight - 14, 291, {
    size: statusSize,
    color: ticket.status === 'reading' ? palette.accent : palette.faint,
    weight: 500,
    serif: true,
    align: 'right',
    maxWidth: 184,
  })

  dottedLine(ctx, contentLeft, contentRight, 374, palette.rule)
}

function drawDateRow(ctx: CanvasRenderingContext2D, ticket: DailyTicketSnapshot, palette: TicketPalette): void {
  const { contentLeft, contentRight } = T
  const columns = [
    { x: contentLeft + 18, label: '当日日期', value: ticket.dateLabel },
    { x: 394, label: '星期', value: ticket.weekdayLabel },
    { x: 672, label: '阅读起始日', value: ticket.startDateLabel },
  ]
  for (const column of columns) {
    drawText(ctx, column.label, column.x, 421, {
      size: 21,
      color: palette.muted,
      letterSpacing: 2,
    })
    drawText(ctx, column.value, column.x, 462, {
      size: 38,
      color: palette.ink,
      weight: 500,
      serif: true,
      letterSpacing: 1,
      maxWidth: 224,
    })
  }
  for (const x of [374, 652]) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x, 400)
    ctx.lineTo(x, 475)
    ctx.strokeStyle = palette.rule
    ctx.lineWidth = 1.3
    ctx.stroke()
    ctx.restore()
  }
  dottedLine(ctx, contentLeft, contentRight, 494, palette.rule)
}

function imageNaturalSize(source: CanvasImageSource): { width: number; height: number } | null {
  const candidate = source as unknown as {
    naturalWidth?: number
    naturalHeight?: number
    width?: number
    height?: number
  }
  const width = Number(candidate.naturalWidth ?? candidate.width ?? 0)
  const height = Number(candidate.naturalHeight ?? candidate.height ?? 0)
  if (!(width > 0) || !(height > 0)) return null
  return { width, height }
}

/** 黑白主题的封面：在离屏画布上去色并稍微加一点对比，再交给主画布裁切 */
function grayscaleCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
): CanvasImageSource {
  try {
    const limitW = 560
    const limitH = 720
    const ratio = Math.min(limitW / width, limitH / height, 1)
    const w = Math.max(1, Math.round(width * ratio))
    const h = Math.max(1, Math.round(height * ratio))
    const offscreen = document.createElement('canvas')
    offscreen.width = w
    offscreen.height = h
    const off = offscreen.getContext('2d', { willReadFrequently: true })
    if (!off) return source
    off.drawImage(source, 0, 0, w, h)
    const image = off.getImageData(0, 0, w, h)
    const data = image.data
    for (let i = 0; i < data.length; i += 4) {
      let value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      value = Math.max(0, Math.min(255, (value - 128) * 1.08 + 128))
      data[i] = value
      data[i + 1] = value
      data[i + 2] = value
    }
    off.putImageData(image, 0, 0)
    return offscreen
  } catch (err) {
    // 封面跨域或解码异常时退回原图，不打断日票生成
    console.warn('日票封面去色失败：', err)
    void ctx
    return source
  }
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  cover: CanvasImageSource | null | undefined,
  palette: TicketPalette,
  theme: DailyTicketTheme,
): void {
  const x = 612
  const y = 520
  const width = 272
  const height = 360
  const radius = 5
  const coverImage =
    cover && theme === 'mono'
      ? (() => {
          const size = imageNaturalSize(cover)
          return size ? grayscaleCover(ctx, cover, size.width, size.height) : cover
        })()
      : cover
  const size = coverImage ? imageNaturalSize(coverImage) : null

  // 轻微落影，让封面像贴在票面上的小卡
  ctx.save()
  ctx.shadowColor = theme === 'mono' ? 'rgba(0, 0, 0, 0.22)' : 'rgba(57, 31, 74, 0.24)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 10
  roundedRectPath(ctx, x, y, width, height, radius)
  ctx.fillStyle = palette.accentSoft
  ctx.fill()
  ctx.restore()

  ctx.save()
  roundedRectPath(ctx, x, y, width, height, radius)
  ctx.clip()

  if (coverImage && size) {
    const scale = Math.max(width / size.width, height / size.height)
    const dw = size.width * scale
    const dh = size.height * scale
    ctx.drawImage(coverImage, x + (width - dw) / 2, y + (height - dh) / 2, dw, dh)
  } else {
    // 无封面：在主色底上用书名首字与书名做一个克制的小封面
    const gradient = ctx.createLinearGradient(x, y, x + width, y + height)
    if (theme === 'mono') {
      gradient.addColorStop(0, '#3C3C3C')
      gradient.addColorStop(1, '#191919')
    } else {
      gradient.addColorStop(0, '#7A2FA8')
      gradient.addColorStop(1, '#34204C')
    }
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, width, height)

    const initial = Array.from(ticket.title)[0] ?? '书'
    drawText(ctx, initial, x + width / 2, y + 172, {
      size: 118,
      color: 'rgba(255, 255, 255, 0.92)',
      weight: 700,
      serif: true,
      align: 'center',
    })
    setFont(ctx, 20, 500, false)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)'
    ctx.textAlign = 'center'
    ctx.fillText(truncateToWidth(ctx, ticket.title, width - 44), x + width / 2, y + 240)
    drawText(ctx, '阅读日票', x + width / 2, y + 318, {
      size: 15,
      color: 'rgba(255, 255, 255, 0.6)',
      weight: 600,
      letterSpacing: 4,
      align: 'center',
    })
  }

  // 轻微暗角，避免浅色封面与纸面糊在一起
  const vignette = ctx.createLinearGradient(x, y, x, y + height)
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(0.78, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.16)')
  ctx.fillStyle = vignette
  ctx.fillRect(x, y, width, height)
  ctx.restore()

  ctx.save()
  roundedRectPath(ctx, x, y, width, height, radius)
  ctx.strokeStyle = theme === 'mono' ? 'rgba(0, 0, 0, 0.18)' : 'rgba(68, 38, 86, 0.16)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.restore()

  // 封面下方的小字：品牌与票种
  drawText(ctx, 'oread 阅读日票', x + width, y + height + 28, {
    size: 17,
    color: palette.faint,
    align: 'right',
    letterSpacing: 1.5,
  })
}

function drawBook(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  palette: TicketPalette,
): void {
  const { contentLeft } = T
  drawText(ctx, '当前阅读', contentLeft, 556, {
    size: 23,
    color: palette.muted,
    letterSpacing: 3,
  })

  const titleSize = 40
  const titleLines = wrapText(ctx, ticket.title, 462, 2, titleSize, 600, true)
  titleLines.forEach((line, index) => {
    drawText(ctx, line, contentLeft, 608 + index * 50, {
      size: titleSize,
      color: palette.ink,
      weight: 600,
      serif: true,
      maxWidth: 462,
    })
  })
  const authorY = 608 + (titleLines.length - 1) * 50 + 51
  drawText(ctx, '作者', contentLeft, authorY, {
    size: 21,
    color: palette.muted,
    letterSpacing: 2,
  })
  drawText(ctx, ticket.author, contentLeft + 68, authorY, {
    size: 26,
    color: palette.ink,
    maxWidth: 394,
  })

  // 累计阅读时长（「剩余阅读进度」按要求不展示）
  drawText(ctx, '累计阅读时长', contentLeft, 812, {
    size: 21,
    color: palette.muted,
    letterSpacing: 2,
  })
  const totalFont = fitFontSize(ctx, ticket.totalTimeLabel, 410, 40, 28, 600, true)
  drawText(ctx, ticket.totalTimeLabel, contentLeft, 858, {
    size: totalFont,
    color: palette.ink,
    weight: 600,
    serif: true,
    maxWidth: 410,
  })

  // 进度条
  const barX = contentLeft
  const barY = 900
  const barW = 464
  const barH = 12
  roundedRectPath(ctx, barX, barY, barW, barH, barH / 2)
  ctx.fillStyle = palette.paperAlt
  ctx.fill()
  const fillW = Math.max(0, Math.min(barW, barW * ticket.progressRatio))
  if (fillW > 0) {
    ctx.save()
    roundedRectPath(ctx, barX, barY, barW, barH, barH / 2)
    ctx.clip()
    if (palette === PALETTES.color) {
      const fill = ctx.createLinearGradient(barX, 0, barX + barW, 0)
      fill.addColorStop(0, '#B486D0')
      fill.addColorStop(1, '#7A2FA8')
      ctx.fillStyle = fill
    } else {
      ctx.fillStyle = palette.accent
    }
    ctx.fillRect(barX, barY, fillW, barH)
    ctx.restore()
  }

  // 进度的文字：左边是位置（没有位置记录时显示「全书进度」），右边是百分比
  const leftLabel = ticket.locationLabel ? `${ticket.locationLabel} 位置` : '全书进度'
  drawText(ctx, leftLabel, contentLeft, 947, {
    size: 24,
    color: palette.ink,
    weight: 500,
    maxWidth: 330,
  })
  drawText(ctx, `${ticket.progressPercent}%`, barX + barW, 947, {
    size: 28,
    color: palette.ink,
    weight: 600,
    serif: true,
    align: 'right',
  })
}

function drawSummary(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  palette: TicketPalette,
): void {
  const { contentLeft, contentRight } = T
  drawText(ctx, '今日小结', contentLeft, 1080, {
    size: 34,
    color: palette.ink,
    weight: 700,
    serif: true,
    letterSpacing: 2,
  })
  solidLine(ctx, contentLeft, contentRight, 1098, palette.rule, 1.6)

  const groups = [
    { center: 304, start: contentLeft, end: 488, label: '本次' },
    { center: 694, start: 504, end: contentRight, label: '今日' },
  ]
  for (const group of groups) {
    drawText(ctx, group.label, group.center, 1134, {
      size: 23,
      color: palette.muted,
      align: 'center',
      letterSpacing: 4,
    })
    setFont(ctx, 23, 400)
    const half = ctx.measureText(group.label).width / 2 + 20
    solidLine(ctx, group.start, group.center - half, 1127, palette.rule, 1.2)
    solidLine(ctx, group.center + half, group.end, 1127, palette.rule, 1.2)
  }

  for (const x of [300, 496, 696]) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x, 1148)
    ctx.lineTo(x, 1218)
    ctx.strokeStyle = palette.rule
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.restore()
  }

  const columns = [
    { x: 206, label: '阅读时长', value: ticket.sessionTimeLabel },
    { x: 398, label: '阅读页数', value: ticket.sessionPagesLabel },
    { x: 596, label: '阅读时长', value: ticket.todayTimeLabel },
    { x: 790, label: '阅读页数', value: ticket.todayPagesLabel },
  ]
  for (const column of columns) {
    drawText(ctx, column.label, column.x, 1168, {
      size: 21,
      color: palette.muted,
      align: 'center',
      letterSpacing: 1.5,
    })
    const size = fitFontSize(ctx, column.value, 172, 42, 23, 600, true)
    drawText(ctx, column.value, column.x, 1215, {
      size,
      color: palette.ink,
      weight: 600,
      serif: true,
      align: 'center',
      maxWidth: 172,
    })
  }
  dottedLine(ctx, contentLeft, contentRight, 1244, palette.rule)
}

/** 确定性伪随机：同一张日票每次导出的条码一致 */
function seededRandom(seed: string): () => number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  let state = hash >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function drawBarcode(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  palette: TicketPalette,
): void {
  const x1 = T.contentLeft
  const x2 = T.contentRight
  const y = 1272
  const height = 74
  const rand = seededRandom(`${ticket.serial}|${ticket.title}`)
  ctx.save()
  ctx.fillStyle = palette.barcode
  let x = x1
  let index = 0
  while (x < x2 - 3) {
    const widthOptions = index % 4 === 0 ? [5, 6, 7] : [2, 3, 4]
    const width = widthOptions[Math.floor(rand() * widthOptions.length)]
    if (x + width > x2) break
    const trim = rand() < 0.18 ? Math.floor(rand() * 5) : 0
    ctx.fillRect(x, y, width, height - trim)
    x += width + 2 + Math.floor(rand() * 4)
    index++
  }
  ctx.restore()
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  ticket: DailyTicketSnapshot,
  palette: TicketPalette,
): void {
  const center = (T.contentLeft + T.contentRight) / 2
  drawText(ctx, `阅读记录 · 日票 ${ticket.serial}`, center, 1402, {
    size: 21,
    color: palette.ink,
    align: 'center',
    letterSpacing: 2,
  })
  ctx.save()
  ctx.fillStyle = palette.muted
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath()
    ctx.arc(center + i * 17, 1416, 2.4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/** 把日票画到目标 canvas 上（会重置其尺寸与变换） */
export function renderDailyTicket(
  canvas: HTMLCanvasElement,
  ticket: DailyTicketSnapshot,
  options: TicketCanvasOptions,
): void {
  const scale = options.scale ?? 2
  canvas.width = Math.round(TICKET_WIDTH * scale)
  canvas.height = Math.round(TICKET_HEIGHT * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建日票画布')

  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, TICKET_WIDTH, TICKET_HEIGHT)
  const palette = PALETTES[options.theme]

  drawPaperBackdrop(ctx, palette, options.theme)
  ticketPath(ctx)
  ctx.strokeStyle = palette.ink
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.stroke()

  drawHeader(ctx, ticket, palette)
  drawDateRow(ctx, ticket, palette)
  drawCover(ctx, ticket, options.cover, palette, options.theme)
  drawBook(ctx, ticket, palette)
  drawSummary(ctx, ticket, palette)
  drawBarcode(ctx, ticket, palette)
  drawFooter(ctx, ticket, palette)
}

/** 生成 PNG Blob（导出用；轮廓外透明） */
export async function dailyTicketPngBlob(
  ticket: DailyTicketSnapshot,
  options: TicketCanvasOptions,
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  renderDailyTicket(canvas, ticket, options)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('生成日票图片失败'))
    }, 'image/png')
  })
}
