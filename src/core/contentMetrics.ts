/**
 * 书籍内容规模的轻量估算。
 *
 * 统一单位是“等效字数”：中文按字、西文按词。结果只用于书架书脊的
 * 高矮胖瘦，不参与阅读进度；导入时算一次，书架渲染不再读取正文。
 */

const positiveFinite = (value: number, fallback: number) =>
  Number.isFinite(value) && value > 0 ? value : fallback

function isUtf8Sample(sample: Uint8Array): boolean {
  // 抽样可能正好截断最后一个多字节字符，最多回退 3 字节再试。
  for (let back = 0; back <= Math.min(3, sample.length); back++) {
    const end = sample.length - back
    if (end <= 0) continue
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(sample.subarray(0, end))
      return true
    } catch {
      // 继续回退，看看是否只是抽样边界截断了 UTF-8 字符。
    }
  }
  return false
}

/**
 * 从文件大小与头部字节估算 TXT 等效字数。
 * - 中文 UTF-8 约 3 字节/字，GBK 约 2 字节/字；
 * - 西文约按 6 字节计一词（平均词长 + 空格）；
 * - 只读取抽样，不把整本 TXT 加载进内存。
 */
export function estimateTextContentLength(totalBytes: number, sample: Uint8Array): number {
  const total = positiveFinite(totalBytes, 0)
  if (total <= 0) return 1
  if (sample.length === 0) return Math.max(1, Math.round(total / 2.5))

  let highBytes = 0
  for (const byte of sample) {
    if (byte >= 0x80) highBytes++
  }
  const highRatio = highBytes / sample.length
  if (highRatio < 0.02) return Math.max(1, Math.round(total / 6))

  const utf8 = isUtf8Sample(sample)
  const cjkBytes = utf8 && highRatio >= 0.12 ? 3 : 2
  const equivalent =
    total * ((1 - highRatio) / 6 + highRatio / cjkBytes)
  return Math.max(1, Math.round(equivalent))
}

/**
 * EPUB 直接读取 ZIP 目录里的未压缩文档大小，不解压正文。
 * 文本文档大小按 6 字节折合 1 个等效字/词；固定版式书的 XHTML
 * 很短，再按书脊页数补一个下限，避免图册被算得过薄。
 */
export function estimateEpubContentLength(
  textBytes: number,
  spineItems: number,
  fileBytes: number,
): number {
  const textEstimate = positiveFinite(textBytes, 0) / 6
  const pageEstimate = positiveFinite(spineItems, 0) * 300
  const estimate = Math.max(textEstimate, pageEstimate)
  if (estimate > 0) return Math.max(1, Math.round(estimate))
  return estimateBinaryContentLength(fileBytes)
}

/** PDF 等暂不解析正文的格式：文件大小只作稳定兜底。 */
export function estimateBinaryContentLength(fileBytes: number): number {
  return Math.max(1, Math.round(positiveFinite(fileBytes, 1) / 4))
}

