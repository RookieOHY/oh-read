/**
 * 空态插画（经典手绘墨线 / 像素风静态 PNG / 分层动画 SVG）
 *
 * 三张图统一放在 public/illustrations/oread-ink/，由本地加载。
 * 空态的标题和按钮已经说清状态，插画只负责情绪补充，所以对读屏隐藏，
 * 不进入 tab 顺序，也不承载任何操作。
 *
 * - 经典风格（html[data-ui-style='classic']）：沿用原来的手绘墨线插画
 *   （classic/ 子目录），只有亮 / 暗两份，跟随系统外观。
 * - 像素风格：112px 网格像素画，松绿 / 紫墨两套配色，各含亮 / 暗两份
 *   透明底资产；亮暗由 <picture> 按 prefers-color-scheme 切换，配色跟着
 *   html[data-ui-palette] 走（见 styles.css 的 .ink-art--*）。
 *   设置页「外观 → 空态插画」可在静态 PNG（oread.illustrationMotion.v1 =
 *   static）与动态 SVG（motion，默认）之间切换；动画 SVG 放 motion/ 子目录，
 *   内部自带 prefers-reduced-motion 停用规则。
 */

import { useSyncExternalStore } from 'react'
import { loadIllustrationMotion } from '../core/illustrationMotion'
import { normalizeUiStyle, type UiStyle } from '../core/uiStyle'

const MOTION_DIR = '/illustrations/oread-ink/motion'
const CLASSIC_DIR = '/illustrations/oread-ink/classic'

const CLASSIC_ART = {
  library: {
    width: 1076,
    height: 756,
    light: `${CLASSIC_DIR}/01-first-book-light.png`,
    dark: `${CLASSIC_DIR}/01-first-book-dark.png`,
  },
  lists: {
    width: 1029,
    height: 1344,
    light: `${CLASSIC_DIR}/02-first-list-light.png`,
    dark: `${CLASSIC_DIR}/02-first-list-dark.png`,
  },
  tree: {
    width: 1041,
    height: 787,
    light: `${CLASSIC_DIR}/03-first-leaf-light.png`,
    dark: `${CLASSIC_DIR}/03-first-leaf-dark.png`,
  },
} as const

const INK_ART = {
  library: {
    width: 159,
    height: 112,
    static: {
      pine: {
        light: '/illustrations/oread-ink/01-first-book-light.png',
        dark: '/illustrations/oread-ink/01-first-book-dark.png',
      },
      plum: {
        light: '/illustrations/oread-ink/01-first-book-plum-light.png',
        dark: '/illustrations/oread-ink/01-first-book-plum-dark.png',
      },
    },
    motion: {
      pine: {
        light: `${MOTION_DIR}/01-first-book-pine-light.svg`,
        dark: `${MOTION_DIR}/01-first-book-pine-dark.svg`,
      },
      plum: {
        light: `${MOTION_DIR}/01-first-book-plum-light.svg`,
        dark: `${MOTION_DIR}/01-first-book-plum-dark.svg`,
      },
    },
  },
  lists: {
    width: 86,
    height: 112,
    static: {
      pine: {
        light: '/illustrations/oread-ink/02-first-list-light.png',
        dark: '/illustrations/oread-ink/02-first-list-dark.png',
      },
      plum: {
        light: '/illustrations/oread-ink/02-first-list-plum-light.png',
        dark: '/illustrations/oread-ink/02-first-list-plum-dark.png',
      },
    },
    motion: {
      pine: {
        light: `${MOTION_DIR}/02-first-list-pine-light.svg`,
        dark: `${MOTION_DIR}/02-first-list-pine-dark.svg`,
      },
      plum: {
        light: `${MOTION_DIR}/02-first-list-plum-light.svg`,
        dark: `${MOTION_DIR}/02-first-list-plum-dark.svg`,
      },
    },
  },
  tree: {
    width: 148,
    height: 112,
    static: {
      pine: {
        light: '/illustrations/oread-ink/03-first-leaf-light.png',
        dark: '/illustrations/oread-ink/03-first-leaf-dark.png',
      },
      plum: {
        light: '/illustrations/oread-ink/03-first-leaf-plum-light.png',
        dark: '/illustrations/oread-ink/03-first-leaf-plum-dark.png',
      },
    },
    motion: {
      pine: {
        light: `${MOTION_DIR}/03-first-leaf-pine-light.svg`,
        dark: `${MOTION_DIR}/03-first-leaf-pine-dark.svg`,
      },
      plum: {
        light: `${MOTION_DIR}/03-first-leaf-plum-light.svg`,
        dark: `${MOTION_DIR}/03-first-leaf-plum-dark.svg`,
      },
    },
  },
} as const

export type InkIllustrationName = keyof typeof INK_ART

function getUiStyle(): UiStyle {
  if (typeof document === 'undefined') return 'pixel'
  return normalizeUiStyle(document.documentElement.dataset.uiStyle)
}

function subscribeUiStyle(onChange: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {}
  }
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-ui-style'],
  })
  return () => observer.disconnect()
}

interface Props {
  name: InkIllustrationName
  /** 额外的布局类（例如放进树舞台时限制宽度） */
  className?: string
}

export default function InkIllustration({ name, className }: Props) {
  const uiStyle = useSyncExternalStore(subscribeUiStyle, getUiStyle, getUiStyle)
  const spanClass = `ink-illustration ink-illustration--${name}${className ? ` ${className}` : ''}`

  if (uiStyle === 'classic') {
    const classic = CLASSIC_ART[name]
    return (
      <span className={spanClass} data-art-style="classic" aria-hidden="true">
        <picture className="ink-art ink-art--classic">
          <source media="(prefers-color-scheme: dark)" srcSet={classic.dark} />
          <img
            src={classic.light}
            width={classic.width}
            height={classic.height}
            alt=""
            draggable={false}
            decoding="async"
          />
        </picture>
      </span>
    )
  }

  const art = INK_ART[name]
  const kind = loadIllustrationMotion()
  return (
    <span
      className={spanClass}
      data-art-style="pixel"
      data-art-kind={kind}
      aria-hidden="true"
    >
      {(['pine', 'plum'] as const).map(palette => {
        const src = art[kind][palette]
        return (
          <picture
            key={palette}
            className={`ink-art ink-art--${palette}`}
            data-palette={palette}
          >
            <source media="(prefers-color-scheme: dark)" srcSet={src.dark} />
            <img
              src={src.light}
              width={art.width}
              height={art.height}
              alt=""
              draggable={false}
              decoding="async"
            />
          </picture>
        )
      })}
    </span>
  )
}
