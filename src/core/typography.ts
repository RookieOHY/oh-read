/**
 * 阅读器排版偏好 —— 全局（按语言），不按书。
 *
 * 参照：
 *   - 微信读书 Web：7 档字号 18/21/24/28/32/36/42、行高 1.5、首行缩进 2em、
 *     两端对齐、零段距（纸书习惯）
 *   - Readest：字号 16、行高 1.4、段距 0.6em、左右边距 16px；
 *     中日韩环境行高 1.6、段距 1em、缩进 2em
 *
 * oread 取两者的交集，并把「跟随书籍排版」作为默认：出版社 CSS 对诗歌、
 * 书信、剧本这类特殊版式仍然最可靠；用户一旦调整任意项，就切到自定义排版。
 *
 * 存储按语言拆开（zh / en），因为中文要首行缩进 + 两端对齐，西文不要缩进、
 * 且靠段距分段 —— 同一套数值套到另一种语言上会明显变形。
 */

/** 排版语言档位（只分中/西两类，足够覆盖当前需求） */
export type TypographyLanguage = 'zh' | 'en'

/** 正文正文字体选择（wenkai = 内置霞鹜文楷屏幕阅读版） */
export type TypographyFont = 'book' | 'serif' | 'sans' | 'kai' | 'wenkai'

/** 文字排布方向：auto = 跟随书籍，其余两项显式覆盖书籍 CSS */
export type WritingMode = 'auto' | 'horizontal' | 'vertical'

export interface ReaderTypography {
  /** true = 出版社 CSS 说了算（字号/行距/缩进/边距都不注入） */
  followBook: boolean
  /** 基准字号（px） */
  fontSize: number
  /** 行高倍数 */
  lineHeight: number
  /** 四周留白（px）：分页模式映射到 renderer 的 margin + 栏距，滚动模式映射到内边距 */
  margin: number
  /** 正文字体；book = 跟随书籍 */
  fontFamily: TypographyFont
  /** 文字方向；auto 不注入覆盖，保留竖排 EPUB 等书籍自带方向 */
  writingMode: WritingMode
  /** 首行缩进（em）；不提供 UI，随语言默认值走 */
  textIndent: number
  /** 段后距（em）；不提供 UI，随语言默认值走 */
  paragraphSpacing: number
  /** 这组值属于哪种语言排版 */
  language: TypographyLanguage
}

/** 字号档位：对齐微信读书的「档位」心智，但整体下移适配桌面 */
export const FONT_SIZE_STEPS = [14, 16, 18, 20, 22, 26, 30] as const

/** 行距档位：离散预设，不用连续滑块（对齐微信读书的「紧凑 / 标准 / 宽松」心智） */
export const LINE_HEIGHT_STEPS = [
  { value: 1.4, label: '紧凑' },
  { value: 1.6, label: '标准' },
  { value: 1.8, label: '宽松' },
  { value: 2.1, label: '特宽' },
] as const

/** 页边距档位（px）：同样是离散预设 */
export const MARGIN_STEPS = [
  { value: 16, label: '窄' },
  { value: 32, label: '适中' },
  { value: 48, label: '宽' },
  { value: 64, label: '宽大' },
] as const

/** 字体选项（label 用于面板按钮） */
export const FONT_OPTIONS: { value: TypographyFont; label: string }[] = [
  { value: 'book', label: '书籍' },
  { value: 'serif', label: '宋体' },
  { value: 'sans', label: '黑体' },
  { value: 'kai', label: '楷体' },
  { value: 'wenkai', label: '霞鹜文楷' },
]

/** 文字方向选项（阅读页胶囊与设置页共用） */
export const WRITING_MODE_OPTIONS: { value: WritingMode; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'horizontal', label: '横排' },
  { value: 'vertical', label: '竖排' },
]

const STORAGE_KEY = 'oread.typography.v1'

/** 中文：缩进 2em + 0.4em 段距；西文：不缩进 + 0.6em 段距 */
export function defaultTypography(language: TypographyLanguage): ReaderTypography {
  if (language === 'zh') {
    return {
      followBook: true,
      fontSize: 18,
      lineHeight: 1.6,
      margin: 32,
      fontFamily: 'book',
      writingMode: 'auto',
      textIndent: 2,
      paragraphSpacing: 0.4,
      language,
    }
  }
  return {
    followBook: true,
    fontSize: 16,
    lineHeight: 1.4,
    margin: 32,
    fontFamily: 'book',
    writingMode: 'auto',
    textIndent: 0,
    paragraphSpacing: 0.6,
    language,
  }
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** 吸附到最接近的档位，保证界面上永远有一个选项处于选中态 */
function snapToStep(value: number, steps: readonly { value: number }[]): number {
  let best = steps[0].value
  for (const step of steps) {
    if (Math.abs(step.value - value) < Math.abs(best - value)) best = step.value
  }
  return best
}

const isFiniteNumber = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n)

/** 把任意来源的数据收敛到合法区间（localStorage 可能被手改或来自旧版本） */
export function normalizeTypography(input: Partial<ReaderTypography>): ReaderTypography {
  const language: TypographyLanguage = input.language === 'en' ? 'en' : 'zh'
  const base = defaultTypography(language)
  const fontFamily: TypographyFont =
    input.fontFamily === 'serif' ||
    input.fontFamily === 'sans' ||
    input.fontFamily === 'kai' ||
    input.fontFamily === 'wenkai' ||
    input.fontFamily === 'book'
      ? input.fontFamily
      : base.fontFamily
  const writingMode: WritingMode =
    input.writingMode === 'horizontal' || input.writingMode === 'vertical'
      ? input.writingMode
      : 'auto'

  return {
    followBook: input.followBook ?? base.followBook,
    fontSize: isFiniteNumber(input.fontSize)
      ? Math.round(clamp(input.fontSize, 10, 48))
      : base.fontSize,
    lineHeight: isFiniteNumber(input.lineHeight)
      ? snapToStep(clamp(input.lineHeight, 1, 3), LINE_HEIGHT_STEPS)
      : base.lineHeight,
    margin: isFiniteNumber(input.margin)
      ? snapToStep(Math.round(clamp(input.margin, 0, 144)), MARGIN_STEPS)
      : base.margin,
    fontFamily,
    writingMode,
    textIndent: isFiniteNumber(input.textIndent)
      ? Math.round(clamp(input.textIndent, -2, 4) * 100) / 100
      : base.textIndent,
    paragraphSpacing: isFiniteNumber(input.paragraphSpacing)
      ? Math.round(clamp(input.paragraphSpacing, 0, 4) * 100) / 100
      : base.paragraphSpacing,
    language,
  }
}

type Store = Partial<Record<TypographyLanguage, Partial<ReaderTypography>>>

function readStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Store
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** 读取某语言的排版偏好；没有记录时返回该语言默认值 */
export function loadTypography(language: TypographyLanguage): ReaderTypography {
  const stored = readStore()[language]
  return normalizeTypography({ ...defaultTypography(language), ...stored, language })
}

/** 保存一组排版偏好（按它自己的 language 归档） */
export function saveTypography(typography: ReaderTypography): void {
  try {
    const store = readStore()
    store[typography.language] = typography
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch (err) {
    // 存储异常不应打断阅读
    console.warn('排版偏好保存失败：', err)
  }
}

/** 字号档位步进：向上/向下找最近的档位 */
export function stepFontSize(current: number, delta: 1 | -1): number {
  if (delta > 0) {
    return FONT_SIZE_STEPS.find(size => size > current) ?? FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1]
  }
  return (
    [...FONT_SIZE_STEPS].reverse().find(size => size < current) ?? FONT_SIZE_STEPS[0]
  )
}

/**
 * 从书元数据判断排版语言。
 * 没有 language（TXT、老旧 EPUB）时按中文处理 —— 本项目的目标读者以中文书为主。
 */
export function detectTypographyLanguage(
  language: string | null | undefined,
  isTxt = false,
): TypographyLanguage {
  if (isTxt) return 'zh'
  const tag = String(language ?? '').toLowerCase()
  if (!tag) return 'zh'
  return tag.startsWith('zh') ? 'zh' : 'en'
}

/**
 * 版心宽度（px）。
 * 中文按一行约 40 字算，西文按约 68 字符算（em 宽度约为汉字的一半）。
 * 用 em 而不是固定 720px：字号变大时每行字数保持不变，不会越调越大越挤。
 */
export function maxInlineSize(fontSize: number, language: TypographyLanguage): number {
  return Math.round(fontSize * (language === 'zh' ? 40 : 34))
}

/**
 * 把「四周留白（px）」换算成 foliate 的 gap 百分比。
 *
 * foliate 的 gap 同时用于页边内缩与分栏间距：分页流里外侧网格留白
 * 与 html padding 各占 gap/2，滚动流里 html padding 直接等于 gap。
 * 两种模式最终都是「每边 gap」。按容器宽度反解 gap = pct/(1-pct)*宽度，
 * 得到 pct = margin/(宽度+margin)。
 *
 * 分页流的宽度是中心列（比整个 view 略窄），这里用 view 宽度近似，
 * 实际留白会略小于设定值（约 5%），对滑块而言可以接受。
 */
export function gapPercent(marginPx: number, viewportWidth: number): number {
  const width = Math.max(1, viewportWidth)
  const pct = (marginPx / (width + marginPx)) * 100
  return Math.round(clamp(pct, 0, 20) * 100) / 100
}
