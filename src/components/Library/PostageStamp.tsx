/**
 * 纪念邮票：奶油纸面 + 齿孔边 + 双线墨框 + 中央图案 + 面值与邮政标签。
 * 版面数据来自 core/postageStamp.ts，按书籍 hash 确定性生成。
 *
 * 整枚印章画在 inline SVG 里，靠 <mask> 切出齿孔，
 * 外层用 CSS drop-shadow 时阴影会跟随齿孔轮廓。
 */

import { useId } from 'react'
import type { PostageStampSpec, StampMotifId } from '../../core/postageStamp'

const STAMP_FONT = '"Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif'

/** 齿孔圆心：上/下 12 枚、左/右 9 枚，间距对齐 64×48 的版面 */
const HORIZONTAL_HOLES = Array.from({ length: 12 }, (_, i) => 2.67 + i * 5.33)
const VERTICAL_HOLES = Array.from({ length: 9 }, (_, i) => 2.67 + i * 5.33)

const SUN_RAYS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4
  const inner = i % 2 === 0 ? 4.9 : 5.3
  const outer = i % 2 === 0 ? 7.4 : 6.8
  return {
    x1: Math.cos(angle) * inner,
    y1: Math.sin(angle) * inner,
    x2: Math.cos(angle) * outer,
    y2: Math.sin(angle) * outer,
  }
})

function StampMotif({ motif, ink }: { motif: StampMotifId; ink: string }) {
  const stroke = {
    stroke: ink,
    strokeWidth: 1.15,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
  switch (motif) {
    case 'globe':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <circle r="6" />
          <ellipse rx="2.5" ry="6" />
          <path d="M-6 0H6" />
          <path d="M-5.2 -2.9C-2 -1.9 2 -1.9 5.2 -2.9" strokeWidth="0.8" opacity="0.7" />
          <path d="M-5.2 2.9C-2 1.9 2 1.9 5.2 2.9" strokeWidth="0.8" opacity="0.7" />
        </g>
      )
    case 'sun':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <circle r="3.1" />
          {SUN_RAYS.map((ray, index) => (
            <line key={index} x1={ray.x1} y1={ray.y1} x2={ray.x2} y2={ray.y2} />
          ))}
        </g>
      )
    case 'bolt':
      return (
        <g transform="translate(31 24.5)">
          <path
            d="M1.4 -7.5 L-4.2 -0.4 H-0.2 L-1.8 7.5 L4.4 -0.8 H0.2 Z"
            fill={ink}
            stroke={ink}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
        </g>
      )
    case 'book':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <path d="M-6.6 5 V-4.4 C-4.2 -5.6 -1.6 -4.8 0 -3.2 C1.6 -4.8 4.2 -5.6 6.6 -4.4 V5 C4.2 3.8 1.6 4.4 0 5.9 C-1.6 4.4 -4.2 3.8 -6.6 5 Z" />
          <path d="M0 -3.2 V5.9" />
          <path d="M-4.6 -2.4 C-3.4 -2.7 -2.3 -2.5 -1.4 -2" strokeWidth="0.8" opacity="0.7" />
          <path d="M1.4 -2 C2.3 -2.5 3.4 -2.7 4.6 -2.4" strokeWidth="0.8" opacity="0.7" />
        </g>
      )
    case 'moon':
      return (
        <g transform="translate(31 24.5)">
          <path
            d="M1.2 -6.8 A6.8 6.8 0 1 0 5.4 4.2 A5.3 5.3 0 1 1 1.2 -6.8 Z"
            fill={ink}
          />
          <path
            d="M4.8 -4.8 L5.4 -3.2 L7 -2.6 L5.4 -2 L4.8 -0.4 L4.2 -2 L2.6 -2.6 L4.2 -3.2 Z"
            fill={ink}
          />
        </g>
      )
    case 'feather':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <path d="M5.6 -6.8 C0.8 -6.2 -3.8 -2.4 -5.4 4.6 L-2.6 3.2 L-1.4 5.6 C4 4.6 5.8 -0.4 5.6 -6.8 Z" />
          <path d="M-5.4 4.6 C-2.4 1 1 -2 4 -5" strokeWidth="0.9" />
          <path d="M-2.4 -1.4 L-1.2 -3.6 M0 -3 L1.4 -5.2" strokeWidth="0.75" opacity="0.7" />
        </g>
      )
    case 'compass':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <circle r="6.2" />
          <path d="M0 -7.8 V-5.8 M0 7.8 V5.8 M7.8 0 H5.8 M-7.8 0 H-5.8" strokeWidth="0.8" />
          <path d="M0 -4.6 L1.9 0 L0 4.6 L-1.9 0 Z" fill={ink} stroke="none" />
          <circle r="0.8" fill={ink} stroke="none" />
        </g>
      )
    case 'mountain':
      return (
        <g transform="translate(31 24.5)" {...stroke}>
          <path d="M-6.8 5 L-2.2 -3.6 L0.6 0.8 L3 -2.8 L6.8 5 Z" />
          <circle cx="4.2" cy="-4.4" r="1.5" />
          <path d="M-3.4 -1.2 L-2.2 -3.6 L-1 -1.4" strokeWidth="0.8" opacity="0.7" />
        </g>
      )
  }
}

export default function PostageStamp({
  spec,
  className,
}: {
  spec: PostageStampSpec
  className?: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const maskId = `postage-mask-${uid}`
  const paperId = `postage-paper-${uid}`

  return (
    <svg
      className={className}
      viewBox="0 0 64 48"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={paperId} x1="0" y1="0" x2="64" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f8f1e1" />
          <stop offset="1" stopColor="#eee2ca" />
        </linearGradient>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="48">
          <rect width="64" height="48" fill="#fff" />
          <g fill="#000">
            {HORIZONTAL_HOLES.map(x => (
              <g key={x}>
                <circle cx={x} cy="0" r="1.8" />
                <circle cx={x} cy="48" r="1.8" />
              </g>
            ))}
            {VERTICAL_HOLES.map(y => (
              <g key={y}>
                <circle cx="0" cy={y} r="1.8" />
                <circle cx="64" cy={y} r="1.8" />
              </g>
            ))}
          </g>
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <rect width="64" height="48" fill={`url(#${paperId})`} />
        {/* 墨线框：外粗内细，像老式邮票的版框 */}
        <rect x="5" y="5" width="54" height="38" fill="none" stroke={spec.ink} strokeWidth="1.5" />
        <rect
          x="7.3"
          y="7.3"
          width="49.4"
          height="33.4"
          fill="none"
          stroke={spec.ink}
          strokeWidth="0.45"
          opacity="0.55"
        />
        <text
          x="10"
          y="13.5"
          fill={spec.ink}
          fontSize="4.2"
          fontWeight="600"
          letterSpacing="0.55"
          fontFamily={STAMP_FONT}
        >
          POSTES
        </text>
        <text
          x="54.2"
          y="17"
          textAnchor="end"
          fill={spec.ink}
          fontSize="11.5"
          fontWeight="700"
          letterSpacing="0.1"
          fontFamily={STAMP_FONT}
        >
          {spec.denomination}
        </text>
        <StampMotif motif={spec.motif} ink={spec.ink} />
        <text
          x="54.2"
          y="37.4"
          textAnchor="end"
          fill={spec.ink}
          fontSize="3.9"
          fontWeight="600"
          letterSpacing="0.45"
          fontFamily={STAMP_FONT}
        >
          {spec.label}
        </text>
      </g>
    </svg>
  )
}
