/**
 * 目录「跳到第 N 章」
 *
 * 目录条目的 label 五花八门：`190 A FOUR-LEAVED CLOVER`、
 * `Chapter 190. The Chase`、`第 190 章 决战`、`190. 结尾`……
 * 这里只认行首的数字（可带「第」或「Chapter」前缀），够覆盖绝大多数排版。
 *
 * 为什么不做全文模糊匹配：目录条目是章节标题，用户在「跳到第 N 章」里
 * 输入的一定是章号；模糊匹配反而会把「1900 年」这种标题误命中。
 */

/** label 的章号是否等于 n */
export function matchChapterNumber(label: string, n: number): boolean {
  const text = (label ?? '').trim()
  if (!text || !Number.isFinite(n)) return false
  // 行首：可选的「第」/「Chapter」前缀 + 数字，数字后不能紧跟数字
  const m =
    text.match(/^(?:第\s*)?(\d{1,6})(?!\d)/) ??
    text.match(/^chapter\s+(\d{1,6})(?!\d)/i) ??
    text.match(/^(?:part|book|section)\s+(\d{1,6})(?!\d)/i)
  if (!m) return false
  return Number.parseInt(m[1], 10) === n
}

/** 从输入框里取章号：允许「190」「第190章」「第 190 章」这类写法 */
export function parseChapterInput(input: string): number | null {
  const digits = (input ?? '').match(/\d{1,6}/)
  if (!digits) return null
  const n = Number.parseInt(digits[0], 10)
  return Number.isFinite(n) && n > 0 ? n : null
}
