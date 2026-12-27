/**
 * 排版胶囊（阅读页右侧垂直居中）
 *
 * 胶囊常驻，点击其中一个按钮才展开对应设置，一次只显示一组，
 * 避免整块面板遮住正文。底部还承载两个直接动作：
 * 上一页 / 下一页，以及「跟随书籍排版」开关（品牌紫为开）。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { Icon, type IconName } from '../Icons'
import {
  PAGE_LAYOUT_OPTIONS,
  type PageLayout,
} from '../../core/pageLayout'
import {
  FONT_OPTIONS,
  FONT_SIZE_STEPS,
  LINE_HEIGHT_STEPS,
  MARGIN_STEPS,
  WRITING_MODE_OPTIONS,
  type ReaderTypography,
} from '../../core/typography'
import { PAGE_THEME_OPTIONS, type PageTheme } from '../../core/pageTheme'

/** 胶囊里可展开的设置组（跟随书籍是直接开关，不在此列） */
export type TypeSection = 'fontSize' | 'spacing' | 'layout' | 'fontFamily' | 'pageTheme'

/** 无操作多久后淡出（毫秒） */
const IDLE_MS = 3000

interface Props {
  value: ReaderTypography
  /** 局部更新；ReaderView 负责补 followBook=false 并持久化 */
  onChange: (patch: Partial<ReaderTypography>) => void
  /** 单页 / 双页 / 自动 */
  pageLayout: PageLayout
  onPageLayoutChange: (layout: PageLayout) => void
  /** 页主题：默认 / 纸张 / 类纸（全局记忆） */
  pageTheme: PageTheme
  onPageThemeChange: (theme: PageTheme) => void
  /** TXT 等滚动模式：分页版式不生效 */
  scrollFlow: boolean
  /** 翻页动作（和设置按钮一起收进右侧胶囊） */
  onPrevPage: () => void
  onNextPage: () => void
  /** 当前展开的设置组；null 表示全部收起 */
  section: TypeSection | null
  onSectionChange: (section: TypeSection | null) => void
  /** 胶囊根元素（ReaderView 用来判断点在外面） */
  dockRef: RefObject<HTMLDivElement | null>
}

interface SectionProps {
  id: TypeSection
  label: string
  icon: IconName
  section: TypeSection | null
  onSectionChange: (section: TypeSection | null) => void
  children: ReactNode
}

/** 胶囊里的一个按钮 + 它的弹出层（弹出层定位在按钮左侧） */
function DockSection({ id, label, icon, section, onSectionChange, children }: SectionProps) {
  const open = section === id
  return (
    <div className="type-dock-item">
      <button
        type="button"
        className={`type-dock-btn ${open ? 'active' : ''}`}
        aria-label={`${label}设置`}
        aria-expanded={open}
        title={label}
        onClick={() => onSectionChange(open ? null : id)}
      >
        <Icon name={icon} size={19} strokeWidth={1.75} />
      </button>
      {open && (
        <div className="type-pop" role="dialog" aria-label={`${label}设置`}>
          {children}
        </div>
      )}
    </div>
  )
}

export default function TypographyDock({
  value,
  onChange,
  pageLayout,
  onPageLayoutChange,
  pageTheme,
  onPageThemeChange,
  scrollFlow,
  onPrevPage,
  onNextPage,
  section,
  onSectionChange,
  dockRef,
}: Props) {
  /** 跟随书籍时，弹出层里的改动会切到自定义排版，给一行轻提示 */
  const hint = value.followBook ? (
    <p className="type-pop-hint">调整后改用自定义排版</p>
  ) : null

  /**
   * 静止 3 秒后淡出成半透明，pointerenter / focus / 打开弹层时立即恢复。
   * 鼠标悬停期间不淡出——否则用户正要点按钮时它先暗下去。
   */
  const [idle, setIdle] = useState(false)
  const idleTimer = useRef<number | undefined>(undefined)
  const hovering = useRef(false)
  /** 当前是否有弹层展开（给定时器用，避免闭包读到旧值） */
  const sectionRef = useRef(section)

  useEffect(() => {
    sectionRef.current = section
  }, [section])

  const scheduleIdle = useCallback(() => {
    window.clearTimeout(idleTimer.current)
    if (hovering.current || sectionRef.current) return
    idleTimer.current = window.setTimeout(() => {
      if (!sectionRef.current) setIdle(true)
    }, IDLE_MS)
  }, [])

  const wake = useCallback(() => {
    setIdle(false)
    scheduleIdle()
  }, [scheduleIdle])

  // 弹层开着时不淡出；收起后重新开始 3 秒计时。
  // 这里只排定时器，不直接 setState，避免 effect 里同步改状态触发级联渲染。
  useEffect(() => {
    window.clearTimeout(idleTimer.current)
    if (section) return
    scheduleIdle()
    return () => window.clearTimeout(idleTimer.current)
  }, [section, scheduleIdle])

  /** 点胶囊里的按钮先「唤醒」，再切设置组（键盘激活也走这条） */
  const changeSection = useCallback(
    (next: TypeSection | null) => {
      wake()
      onSectionChange(next)
    },
    [wake, onSectionChange],
  )

  const dimmed = idle && !section

  return (
    <div
      className={`type-dock ${dimmed ? 'idle' : ''}`}
      role="toolbar"
      aria-label="阅读工具"
      aria-orientation="vertical"
      ref={dockRef}
      onPointerEnter={() => {
        hovering.current = true
        wake()
      }}
      onPointerLeave={() => {
        hovering.current = false
        scheduleIdle()
      }}
      onFocusCapture={wake}
    >
      <DockSection
        id="fontSize"
        label="字号"
        icon="fontSize"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <span className="type-label">字号</span>
          <span className="type-value" aria-live="polite">
            {value.fontSize}
          </span>
        </div>
        <div className="type-sizes" role="group" aria-label="字号档位">
          {FONT_SIZE_STEPS.map(size => (
            <button
              key={size}
              type="button"
              className={`type-size ${value.fontSize === size ? 'active' : ''}`}
              aria-pressed={value.fontSize === size}
              aria-label={`字号 ${size}px`}
              onClick={() => onChange({ fontSize: size })}
            >
              {size}
            </button>
          ))}
        </div>
        {hint}
      </DockSection>

      <DockSection
        id="spacing"
        label="间距"
        icon="lineSpacing"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <span className="type-label">行距</span>
        </div>
        <div className="type-sizes" role="group" aria-label="行距">
          {LINE_HEIGHT_STEPS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-size ${value.lineHeight === option.value ? 'active' : ''}`}
              aria-pressed={value.lineHeight === option.value}
              aria-label={`行距 ${option.label} ${option.value}`}
              onClick={() => onChange({ lineHeight: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="type-pop-head">
          <span className="type-label">页边距</span>
        </div>
        <div className="type-sizes" role="group" aria-label="页边距">
          {MARGIN_STEPS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-size ${value.margin === option.value ? 'active' : ''}`}
              aria-pressed={value.margin === option.value}
              aria-label={`页边距 ${option.label} ${option.value}px`}
              onClick={() => onChange({ margin: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        {hint}
      </DockSection>

      <DockSection
        id="layout"
        label="版式"
        icon="columns2"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <span className="type-label">分页</span>
        </div>
        <div className="type-seg" role="group" aria-label="分页版式">
          {PAGE_LAYOUT_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-font ${pageLayout === option.value ? 'active' : ''}`}
              aria-pressed={pageLayout === option.value}
              disabled={scrollFlow}
              onClick={() => onPageLayoutChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="type-pop-hint">
          {scrollFlow
            ? '滚动模式下不支持分页版式'
            : pageLayout === 'single'
              ? '始终显示一页'
              : pageLayout === 'double'
                ? '始终并排两页'
                : '窗口够宽才并排两页'}
        </p>
        <div className="type-pop-head">
          <span className="type-label">文字方向</span>
        </div>
        <div className="type-seg" role="group" aria-label="文字方向">
          {WRITING_MODE_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-font ${value.writingMode === option.value ? 'active' : ''}`}
              aria-pressed={value.writingMode === option.value}
              onClick={() => onChange({ writingMode: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="type-pop-hint">
          {value.writingMode === 'vertical'
            ? '中文与日文从右向左竖排'
            : value.writingMode === 'horizontal'
              ? '始终从左向右横排'
              : '跟随书籍自带的文字方向'}
        </p>
      </DockSection>

      <DockSection
        id="fontFamily"
        label="字体"
        icon="type"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <span className="type-label">字体</span>
        </div>
        <div className="type-fonts" role="group" aria-label="正文字体">
          {FONT_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-font ${value.fontFamily === option.value ? 'active' : ''}`}
              aria-pressed={value.fontFamily === option.value}
              onClick={() => onChange({ fontFamily: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        {hint}
      </DockSection>

      <DockSection
        id="pageTheme"
        label="页主题"
        icon="pageTheme"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <span className="type-label">页主题</span>
        </div>
        <div className="type-themes" role="group" aria-label="页主题">
          {PAGE_THEME_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className={`type-theme ${pageTheme === option.value ? 'active' : ''}`}
              aria-pressed={pageTheme === option.value}
              aria-label={`页主题：${option.label}（${option.hint}）`}
              onClick={() => onPageThemeChange(option.value as PageTheme)}
            >
              <span
                className={`type-theme-swatch swatch-${option.value}`}
                aria-hidden="true"
              >
                <i />
                <i />
                <i />
              </span>
              <span className="type-theme-text">
                <span className="type-theme-name">{option.label}</span>
                <span className="type-theme-hint">{option.hint}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="type-pop-hint">
          纸张是米白薄纸，背面真实字迹微微透出；类纸为牛皮纸质感。
        </p>
      </DockSection>

      <span className="type-dock-sep" aria-hidden="true" />

      <div className="type-dock-item">
        <button
          type="button"
          className="type-dock-btn"
          aria-label="上一页"
          title="上一页"
          onClick={onPrevPage}
        >
          <Icon name="chevronLeft" size={19} strokeWidth={1.75} />
        </button>
      </div>
      <div className="type-dock-item">
        <button
          type="button"
          className="type-dock-btn"
          aria-label="下一页"
          title="下一页"
          onClick={onNextPage}
        >
          <Icon name="chevron" size={19} strokeWidth={1.75} />
        </button>
      </div>

      <div className="type-dock-item">
        <button
          type="button"
          className={`type-dock-btn ${value.followBook ? 'on' : ''}`}
          aria-label="跟随书籍排版"
          aria-pressed={value.followBook}
          title={value.followBook ? '跟随书籍排版：开' : '跟随书籍排版：关'}
          onClick={() => onChange({ followBook: !value.followBook })}
        >
          <Icon name="bookOpen" size={19} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  )
}
