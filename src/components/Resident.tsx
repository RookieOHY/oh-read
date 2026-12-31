/**
 * 界面小住客（彩蛋）：藏在界面角落的三张原创墨线小画。
 *
 * - 虫：阅读页右下角，指针靠近才探一下头
 *
 * 只在经典风（html[data-ui-style='classic']）显示；像素风有自己的像素画体系。
 * 亮 / 暗由 <picture> 按系统外观切，墨线在暗色下换成暖灰（图片已预处理）。
 * 纯装饰：aria-hidden + 不接收指针事件，不参与阅读、不挡按钮，也不写任何数据。
 */

import type { CSSProperties } from 'react'

export type ResidentName = 'bug'

interface ResidentArt {
  light: string
  dark: string
  width: number
  height: number
}

const ART: Record<ResidentName, ResidentArt> = {
  bug: {
    light: '/illustrations/oread-ink/residents/bug-light.png',
    dark: '/illustrations/oread-ink/residents/bug-dark.png',
    width: 640,
    height: 391,
  },
}

interface Props {
  name: ResidentName
  className?: string
  style?: CSSProperties
}

export default function Resident({ name, className, style }: Props) {
  const art = ART[name]
  return (
    <picture
      className={`resident resident--${name}${className ? ` ${className}` : ''}`}
      style={style}
      aria-hidden="true"
    >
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
  )
}
