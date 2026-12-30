/**
 * 应用图标集 —— 内联 SVG 线性图标
 *
 * 统一风格：24×24 viewBox、stroke currentColor、圆角端点，
 * 颜色随所在文本上下文（currentColor），尺寸由调用方指定。
 * 正文标注与复制/AI 的图标主要取自 Lucide v1.88.0（ISC 许可），
 * 路径原样内联不引依赖；新增的虚线 / 荧光笔与其余图标为本项目自绘，线宽默认 1.6。
 */

import type { ReactNode } from 'react'

export type IconName =
  | 'books'
  | 'reading'
  | 'lists'
  /** 侧边栏：随记（折角便签） / 统计（柱状图） */
  | 'notes'
  | 'stats'
  /** 侧边栏：读树（枝条 + 三片嫩叶） */
  | 'tree'
  /** 阅读页胶囊：页主题（纸张质感） */
  | 'pageTheme'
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
  /** 书架视图切换：封面网格 / 列表 / 卡片 / 书架 */
  | 'grid'
  | 'list'
  | 'displayCard'
  | 'shelf'
  /** 书架统计：本周阅读（时钟） */
  | 'clock'
  /** 阅读抽屉：AI 大纲 */
  | 'ai'
  /** 目录快速定位：回到顶部 / 去底部 / 回到当前 */
  | 'arrowTop'
  | 'arrowBottom'
  | 'locate'
  /** 目录折叠箭头（指向右，展开时旋转 90°） */
  | 'chevron'
  /** 翻页胶囊：上一页（Lucide `chevron-left`） */
  | 'chevronLeft'
  /** 选区工具栏：复制 / 高亮 / 波浪线 / 下划线 / 写想法；样式二级入口复用同为标注画笔的图标 */
  | 'copy'
  | 'marker'
  | 'highlighter'
  | 'squiggly'
  | 'underline'
  | 'dashed'
  | 'thought'
  /** 阅读页顶栏：排版设置（Lucide `type`） */
  | 'type'
  /** 排版胶囊：字号（Lucide `a-large-small`） */
  | 'fontSize'
  /** 排版胶囊：行距（Lucide `align-justify`） */
  | 'lineSpacing'
  /** 排版胶囊：页边距（Lucide `square-dashed`） */
  | 'margins'
  /** 排版胶囊：跟随书籍（Lucide `book-open`） */
  | 'bookOpen'
  /** 排版胶囊：单页/双页（Lucide `columns-2`） */
  | 'columns2'
  /** 设置页分类：外观 / 快捷键 / 存储 */
  | 'appearance'
  | 'keyboard'
  | 'storage'
  /** 右键菜单：书籍详情 / 多选 / 评分 */
  | 'info'
  | 'select'
  | 'star'
  /** 读树：划线与评论引用 */
  | 'quote'
  /** 分享日票：带锯齿边与条码的票券 / 保存图片 */
  | 'ticket'
  | 'download'

const iconPaths: Record<IconName, ReactNode> = {
  /** 书架：搁板上立着两本书 + 一本斜靠的书 */
  books: (
    <>
      <path d="M3 20h18" />
      <rect x="5" y="4" width="4" height="16" rx="1" />
      <rect x="11" y="7" width="4" height="13" rx="1" />
      <path d="M17 19.5l2-8 2 .5-2 8z" />
    </>
  ),
  /** 正在阅读：摊开的书，右页夹一枚书签（表示读了一半） */
  reading: (
    <>
      <path d="M3 6a2 2 0 0 1 2-2h6v15H5a2 2 0 0 0-2 2z" />
      <path d="M21 6a2 2 0 0 0-2-2h-6v15h6a2 2 0 0 1 2 2z" />
      <path d="M15.5 4v6l1.75-1.4L19 10V4" />
    </>
  ),
  /** 书单：书签 + 右侧条目列表 */
  lists: (
    <>
      <path d="M5 5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v15l-4-3-4 3z" />
      <path d="M16 7h5M16 12h5M16 17h3" />
    </>
  ),
  /** 随记：折角便签 + 两行手记 */
  notes: (
    <>
      <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5v10l-4.5 6.5H6.5A1.5 1.5 0 0 1 5 19.5z" />
      <path d="M14.5 21v-4.5A1.5 1.5 0 0 1 16 15h3" />
      <path d="M8.5 8h7M8.5 12h4.5" />
    </>
  ),
  /** 统计：坐标轴 + 三根高低不同的柱子 */
  stats: (
    <>
      <path d="M3.5 3.5v17h17" />
      <path d="M8.5 16.5v-4M13 16.5V8M17.5 16.5V5.5" />
    </>
  ),
  /** 读树：主干 + 左右枝条 + 三片叶子 */
  tree: (
    <>
      <path d="M12 21V9" />
      <path d="M12 14.5 7 10.5M12 12l5-4.5" />
      <path d="M9.3 6.4C9.3 4.5 10.6 3 12.3 2.8c.1 1.9-1.2 3.4-3 3.6Z" />
      <path d="M14.8 8.2c.2-1.8 1.6-3 3.4-3-.1 1.9-1.5 3.1-3.4 3Z" />
      <path d="M5.5 9.5c.2-1.6 1.4-2.7 3-2.7 0 1.6-1.2 2.8-3 2.7Z" />
    </>
  ),
  /** 页主题：折角纸页 + 一滴墨，区别于普通的文件 / 文档图标 */
  pageTheme: (
    <>
      <path d="M5.75 3.75h7.7l4.8 4.85V20.25H5.75z" />
      <path d="M13.45 3.75v4.85h4.8" />
      <path d="M11.95 11.25c-1.9 2.35-3 4-3 5.55a3 3 0 0 0 6 0c0-1.55-1.1-3.2-3-5.55z" />
    </>
  ),
  /** 设置：线宽与导航图标一致的简化齿轮 */
  settings: (
    <>
      <circle cx="12" cy="12" r="6.3" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 2.8v2.9M12 18.3v2.9M2.8 12h2.9M18.3 12h2.9M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2" />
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
  /** 封面网格：四宫格 */
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </>
  ),
  /** 列表视图：三行横线 */
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  /** 卡片视图：信息卡 + 右上角封面 */
  displayCard: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M7 8.5h6M7 12h4M7 15.5h5" />
      <rect x="14" y="7" width="4" height="6" rx="0.8" />
    </>
  ),
  /** 书架视图：一块搁板上竖立三本书 */
  shelf: (
    <>
      <path d="M3 20h18" />
      <rect x="4" y="8" width="4" height="12" rx="0.8" />
      <rect x="10" y="5" width="4" height="15" rx="0.8" />
      <path d="M17 20V7l3-.8 1 13.3z" />
    </>
  ),
  /** 时钟：本周阅读统计 */
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
  /** AI：Lucide `sparkles`（选区工具栏与「AI 大纲」共用） */
  ai: (
    <>
      <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
      <path d="M20 2v4" />
      <path d="M22 4h-4" />
      <circle cx="4" cy="20" r="2" />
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
  chevronLeft: <path d="M14.5 6 8.5 12l6 6" />,
  /** 复制：Lucide `copy`（ISC，路径原样内联，下同） */
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  /** 马克笔：Lucide `highlighter` */
  marker: (
    <>
      <path d="m9 11-6 6v3h9l3-3" />
      <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
    </>
  ),
  /** 荧光笔：宽头笔斜着拖出一道随手涂开的色带 */
  highlighter: (
    <>
      <path d="M8.5 14.5 14 9l4.5 4.5-5.5 5.5a2 2 0 0 1-2.8 0l-1.7-1.7a2 2 0 0 1 0-2.8Z" />
      <path d="m14 9 1.5-1.5 4.5 4.5-1.5 1.5" />
      <path d="M4 21c2.7-1.8 4.4.3 7.3-1.1 2.3-1.1 4.2-1.5 6.7-1.8 1-.1 1.7-.3 2.5-.6" />
    </>
  ),
  /** 波浪线：Lucide `waves` */
  squiggly: (
    <>
      <path d="M2 12q2.5 2 5 0t5 0 5 0 5 0" />
      <path d="M2 19q2.5 2 5 0t5 0 5 0 5 0" />
      <path d="M2 5q2.5 2 5 0t5 0 5 0 5 0" />
    </>
  ),
  /** 直线：Lucide `underline` */
  underline: (
    <>
      <path d="M6 4v6a6 6 0 0 0 12 0V4" />
      <line x1="4" x2="20" y1="20" y2="20" />
    </>
  ),
  /** 虚线：与直线同形，底线断成短划 */
  dashed: (
    <>
      <path d="M6 4v6a6 6 0 0 0 12 0V4" />
      <path d="M4 20h2.5M10.25 20h3.5M17.5 20H20" />
    </>
  ),
  /** 写想法：Lucide `message-square-text` */
  thought: (
    <>
      <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />
      <path d="M7 11h10" />
      <path d="M7 15h6" />
      <path d="M7 7h8" />
    </>
  ),
  /** 排版：Lucide `type`（大写 T 的线框） */
  type: (
    <>
      <path d="M4 7V4h16v3" />
      <path d="M9 20h6" />
      <path d="M12 4v16" />
    </>
  ),
  /** 字号：Lucide `a-large-small` */
  fontSize: (
    <>
      <path d="m15 16 2.536-7.328a1.02 1.02 1 0 1 1.928 0L22 16" />
      <path d="M15.697 14h5.606" />
      <path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16" />
      <path d="M3.304 13h6.392" />
    </>
  ),
  /** 行距：Lucide `align-justify`（三条等宽线） */
  lineSpacing: (
    <>
      <path d="M3 5h18" />
      <path d="M3 12h18" />
      <path d="M3 19h18" />
    </>
  ),
  /** 页边距：Lucide `square-dashed` */
  margins: (
    <>
      <path d="M5 3a2 2 0 0 0-2 2" />
      <path d="M19 3a2 2 0 0 1 2 2" />
      <path d="M21 19a2 2 0 0 1-2 2" />
      <path d="M5 21a2 2 0 0 1-2-2" />
      <path d="M9 3h1" />
      <path d="M9 21h1" />
      <path d="M14 3h1" />
      <path d="M14 21h1" />
      <path d="M3 9v1" />
      <path d="M21 9v1" />
      <path d="M3 14v1" />
      <path d="M21 14v1" />
    </>
  ),
  /** 跟随书籍：Lucide `book-open` */
  bookOpen: (
    <>
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </>
  ),
  /** 单页/双页：Lucide `columns-2` */
  info: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M12 11v5M12 7.5h.01" />
    </>
  ),
  select: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="m8 12.2 2.6 2.6L16 9.5" />
    </>
  ),
  star: (
    <path d="m12 3.2 2.72 5.51 6.08.88-4.4 4.29 1.04 6.06L12 17.08l-5.44 2.86 1.04-6.06-4.4-4.29 6.08-.88z" />
  ),
  /** 引用：一对开引号 */
  quote: (
    <>
      <path d="M9.5 7H5.5A1.5 1.5 0 0 0 4 8.5v3A1.5 1.5 0 0 0 5.5 13H8v1.5A2.5 2.5 0 0 1 5.5 17H5" />
      <path d="M19.5 7h-4A1.5 1.5 0 0 0 14 8.5v3a1.5 1.5 0 0 0 1.5 1.5H18v1.5a2.5 2.5 0 0 1-2.5 2.5H15" />
    </>
  ),
  /** 分享日票：票券外框 + 两侧半圆撕口 + 短条码 */
  ticket: (
    <>
      <path d="M3.5 6.5h17v3a2 2 0 0 0 0 4v3h-17v-3a2 2 0 0 0 0-4z" />
      <path d="M8 9.5v1.2M8 13.3v1.2M11.5 9.5v1.2M11.5 13.3v1.2M15 9.5v1.2M15 13.3v1.2" />
    </>
  ),
  /** 保存图片：向下的箭头与承接托盘 */
  download: (
    <>
      <path d="M12 3.5v11" />
      <path d="m7.5 10 4.5 4.5 4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  appearance: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </>
  ),
  keyboard: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8" />
    </>
  ),
  storage: (
    <>
      <ellipse cx="12" cy="5.5" rx="7" ry="2.8" />
      <path d="M5 5.5v6c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8v-6" />
      <path d="M5 11.5v6c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8v-6" />
    </>
  ),
  columns2: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M12 3v18" />
    </>
  ),
}

export type IconVariant = 'linear' | 'crafted'

/**
 * 「手作徽章」风格导航图标：粗圆线 + 纸白填充 + 产品紫点缀。
 * 只覆盖侧边栏用到的 6 枚，其余图标沿用上面的经典线性版本。
 */
const craftedIconPaths: Partial<Record<IconName, ReactNode>> = {
  books: (
    <>
      <path d="M3.2 20.9h17.8" strokeWidth={2.5} />
      <rect x="5.3" y="4.1" width="4.7" height="16.4" rx="1.7" fill="var(--icon-shape)" strokeWidth={2.5} />
      <rect x="12.1" y="7.6" width="4.5" height="12.9" rx="1.7" fill="var(--icon-shape)" strokeWidth={2.5} />
      <rect
        x="17.4"
        y="7.9"
        width="4.3"
        height="12.6"
        rx="1.6"
        fill="var(--icon-shape)"
        strokeWidth={2.5}
        transform="rotate(13 19.55 20.5)"
      />
      <circle cx="7.65" cy="8.5" r="1.3" fill="var(--accent)" stroke="none" />
    </>
  ),
  lists: (
    <>
      <path
        d="M5.9 4.3A1.8 1.8 0 0 1 7.7 2.5h3.1a1.8 1.8 0 0 1 1.8 1.8v16.4l-3.35-2.35L5.9 20.7z"
        fill="var(--icon-shape)"
        strokeWidth={2.5}
      />
      <path d="M16 7.3h4.1" strokeWidth={2.5} />
      <path d="M16 12.1h2.5" stroke="var(--accent)" strokeWidth={2.8} />
      <path d="M16 16.8h3.6" strokeWidth={2.5} />
    </>
  ),
  tree: (
    <>
      <path d="M12 21v-8.6" strokeWidth={2.5} />
      <path d="M12 15.5c-2.2-.3-3.9-1.5-5-3.3" strokeWidth={2.5} />
      <path d="M12 13.7c1.9-.3 3.4-1.4 4.4-3.1" strokeWidth={2.5} />
      <ellipse cx="12" cy="5.1" rx="3" ry="2.05" transform="rotate(-38 12 5.1)" fill="var(--icon-shape)" strokeWidth={2.5} />
      <ellipse cx="5.5" cy="9.9" rx="2.65" ry="1.9" transform="rotate(30 5.5 9.9)" fill="var(--icon-shape)" strokeWidth={2.5} />
      <ellipse cx="18.6" cy="9.9" rx="2.65" ry="1.9" transform="rotate(-28 18.6 9.9)" fill="var(--icon-shape)" strokeWidth={2.5} />
      <circle cx="8.7" cy="14.2" r="1.25" fill="var(--accent)" stroke="none" />
    </>
  ),
  notes: (
    <>
      <path
        d="M5 6.4A2.9 2.9 0 0 1 7.9 3.5h8.2A2.9 2.9 0 0 1 19 6.4v7.4l-6.3 6.7H7.9A2.9 2.9 0 0 1 5 17.6z"
        fill="var(--icon-shape)"
        strokeWidth={2.5}
      />
      <path d="M19 13.8h-3.4a2 2 0 0 0-2 2v4.7" strokeWidth={2.5} />
      <path d="M8.4 8.5h7" strokeWidth={2.5} />
      <path d="M8.4 12.5h3.7" stroke="var(--accent)" strokeWidth={2.8} />
    </>
  ),
  stats: (
    <>
      <rect x="4" y="13" width="4.2" height="7.6" rx="2.1" fill="var(--accent)" stroke="var(--accent)" strokeWidth={2.5} />
      <rect x="9.9" y="8.3" width="4.2" height="12.3" rx="2.1" fill="var(--icon-shape)" strokeWidth={2.5} />
      <rect x="15.8" y="3.8" width="4.2" height="16.8" rx="2.1" fill="var(--icon-shape)" strokeWidth={2.5} />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="6.2" fill="var(--icon-shape)" strokeWidth={2.5} />
      <path
        d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.65 1.65M17.05 17.05l1.65 1.65M18.7 5.3l-1.65 1.65M6.95 17.05 5.3 18.7"
        strokeWidth={2.5}
      />
      <circle cx="12" cy="12" r="2.35" fill="var(--accent)" stroke="none" />
    </>
  ),
}

export function Icon({
  name,
  size = 18,
  className,
  strokeWidth = 1.6,
  variant = 'linear',
}: {
  name: IconName
  size?: number
  /** 额外 class（例如导航胶囊里的方向翻转） */
  className?: string
  strokeWidth?: number
  /** 侧边栏「手作徽章」风格；默认经典线性 */
  variant?: IconVariant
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
      {(variant === 'crafted' && craftedIconPaths[name]) || iconPaths[name]}
    </svg>
  )
}
