/**
 * 应用图标集 —— 内联 SVG 线性图标
 *
 * 统一风格：24×24 viewBox、stroke currentColor、1.6 线宽、圆角端点，
 * 颜色随所在文本上下文（currentColor），尺寸由调用方指定。
 */

import type { ReactNode } from 'react'

export type IconName =
  | 'books'
  | 'reading'
  | 'lists'
  | 'settings'
  | 'plus'
  | 'search'
  | 'sidebar'
  | 'toc'
  /** 选择模式操作条 */
  | 'trash'
  | 'folder'
  | 'pin'
  | 'pinOff'
  | 'close'
  | 'check'
  /** 卡片右上角「更多」（书籍信息） */
  | 'more'
  /** 阅读抽屉：AI 大纲 */
  | 'ai'
  /** 目录快速定位：回到顶部 / 去底部 / 回到当前 */
  | 'arrowTop'
  | 'arrowBottom'
  | 'locate'
  /** 目录折叠箭头（指向右，展开时旋转 90°） */
  | 'chevron'
  /** 选区工具栏：复制 / 马克笔 / 波浪线 / 直线 / 写想法 */
  | 'copy'
  | 'marker'
  | 'squiggly'
  | 'underline'
  | 'thought'

const iconPaths: Record<IconName, ReactNode> = {
  books: (
    <>
      <rect x="3" y="4" width="14" height="16" rx="2" />
      <path d="M7 4v16" />
    </>
  ),
  reading: (
    <>
      <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v16H5.5A2.5 2.5 0 0 0 3 21.5z" />
      <path d="M21 5.5A2.5 2.5 0 0 0 18.5 3H13v16h5.5a2.5 2.5 0 0 1 2.5 2.5z" />
    </>
  ),
  lists: (
    <>
      <path d="M9 6h12M9 12h12M9 18h12" />
      <circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.12.4.5.7.94.7H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.3z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  /** 侧边栏切换图标：外框 + 左侧竖条分隔线 */
  sidebar: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9.5 4v16" />
    </>
  ),
  /** 目录图标：三条层次递减的横线（缩进表示章节层级） */
  toc: (
    <>
      <path d="M4 6h16M4 12h11M4 18h13" />
    </>
  ),
  /** 移出书架 */
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7l.8 12.5h9.4L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  /** 分组 / 收藏夹 */
  folder: (
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  ),
  /** 置顶（图钉） */
  pin: (
    <>
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </>
  ),
  /** 取消置顶（图钉 + 斜线） */
  pinOff: (
    <>
      <path d="M12 17v5" />
      <path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89" />
      <path d="m2 2 20 20" />
      <path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11" />
    </>
  ),
  /** 关闭 / 取消 */
  close: <path d="M6 6l12 12M18 6 6 18" />,
  /** 选中对勾 */
  check: <path d="M5 12.5 9.5 17 19 7" />,
  /** 更多操作：横向三点 */
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  /** AI：一大一小两颗四角星 */
  ai: (
    <>
      <path d="M10.5 4 12.2 8.8 17 10.5 12.2 12.2 10.5 17 8.8 12.2 4 10.5 8.8 8.8z" />
      <path d="M17.5 14.5l.75 1.95 1.95.75-1.95.75-.75 1.95-.75-1.95-1.95-.75 1.95-.75z" />
    </>
  ),
  /** 回到顶部：箭头 + 顶线 */
  arrowTop: (
    <>
      <path d="M12 19V8" />
      <path d="m7.5 12.5 4.5-4.5 4.5 4.5" />
      <path d="M5 4.5h14" />
    </>
  ),
  /** 去底部：箭头 + 底线 */
  arrowBottom: (
    <>
      <path d="M12 5v11" />
      <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
  /** 回到当前位置：准星 */
  locate: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  /** 折叠箭头：指向右（展开态由 CSS 旋转 90°） */
  chevron: <path d="M9.5 6 15.5 12 9.5 18" />,
  /** 复制：两张叠放的纸 */
  copy: (
    <>
      <rect x="8" y="8" width="12" height="13" rx="2.5" />
      <path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17H8" />
    </>
  ),
  /** 马克笔：字母 A + 半透明色块 */
  marker: (
    <>
      <rect x="5" y="9" width="14" height="9" rx="1" fill="currentColor" stroke="none" opacity="0.28" />
      <path d="M8 17.5 12 4.5l4 13M9.6 13h4.8" />
    </>
  ),
  /** 波浪线：字母 A + 波浪下划线 */
  squiggly: (
    <>
      <path d="M8 15 12 4l4 11M9.6 11h4.8" />
      <path d="M4 20c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0" />
    </>
  ),
  /** 直线：字母 A + 下划线 */
  underline: (
    <>
      <path d="M8 14.5 12 4l4 10.5M9.6 10h4.8" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  /** 写想法：带笔的对话气泡 */
  thought: (
    <>
      <path d="M21 11.5a8 8 0 0 1-8 8H8l-5 3 1.4-4.3A8 8 0 0 1 12.5 3.5 8 8 0 0 1 21 11.5z" />
      <path d="m12 13.5.2-1.8 3.9-3.9a1.2 1.2 0 0 1 1.7 1.7l-3.9 3.9z" />
    </>
  ),
}

export function Icon({
  name,
  size = 18,
  className,
  strokeWidth = 1.6,
}: {
  name: IconName
  size?: number
  /** 额外 class（例如导航胶囊里的方向翻转） */
  className?: string
  strokeWidth?: number
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {iconPaths[name]}
    </svg>
  )
}
