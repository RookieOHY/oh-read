/**
 * 黑白手绘空态插画
 *
 * 三张图统一放在 public/illustrations/oread-ink/，由本地加载。
 * 空态的标题和按钮已经说清状态，插画只负责情绪补充，所以对读屏隐藏，
 * 不进入 tab 顺序，也不承载任何操作。
 *
 * 两套资产都是透明底单色墨线：亮色用深墨，暗色用暖纸色墨线（由 <picture>
 * 按 prefers-color-scheme 切换）。不铺白底卡片，也不对同一张图做反相。
 */

const INK_ART = {
  library: {
    light: '/illustrations/oread-ink/01-first-book-light.png',
    dark: '/illustrations/oread-ink/01-first-book-dark.png',
    width: 1076,
    height: 756,
  },
  lists: {
    light: '/illustrations/oread-ink/02-first-list-light.png',
    dark: '/illustrations/oread-ink/02-first-list-dark.png',
    width: 1029,
    height: 1344,
  },
  tree: {
    light: '/illustrations/oread-ink/03-first-leaf-light.png',
    dark: '/illustrations/oread-ink/03-first-leaf-dark.png',
    width: 1041,
    height: 787,
  },
} as const

export type InkIllustrationName = keyof typeof INK_ART

interface Props {
  name: InkIllustrationName
  /** 额外的布局类（例如放进树舞台时限制宽度） */
  className?: string
}

export default function InkIllustration({ name, className }: Props) {
  const art = INK_ART[name]
  return (
    <span
      className={`ink-illustration ink-illustration--${name}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      <picture>
        <source media="(prefers-color-scheme: dark)" srcSet={art.dark} />
        <img
          src={art.light}
          width={art.width}
          height={art.height}
          alt=""
          draggable={false}
          decoding="async"
        />
      </picture>
    </span>
  )
}
