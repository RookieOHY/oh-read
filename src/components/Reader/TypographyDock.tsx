/**
 * 排版胶囊（阅读页右侧垂直居中）
 *
 * 胶囊常驻，点击其中一个按钮才展开对应设置，一次只显示一组，
 * 避免整块面板遮住正文。底部还承载两个直接动作：
 * 上一页 / 下一页，以及「跟随书籍排版」开关（蓝色为开）。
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
  LINE_HEIGHT_RANGE,
  MARGIN_RANGE,
  stepFontSize,
  type ReaderTypography,
} from '../../core/typography'

/** 胶囊里可展开的设置组（跟随书籍是直接开关，不在此列） */
export type TypeSection = 'fontSize' | 'lineHeight' | 'margin' | 'layout' | 'fontFamily'

/** 无操作多久后淡出（毫秒） */
const IDLE_MS = 3000

interface Props {
  value: ReaderTypography
  /** 局部更新；ReaderView 负责补 followBook=false 并持久化 */
  onChange: (patch: Partial<ReaderTypography>) => void
  /** 单页 / 双页 / 自动 */
  pageLayout: PageLayout
  onPageLayoutChange: (layout: PageLayout) => void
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
  scrollFlow,
  onPrevPage,
  onNextPage,
  section,
  onSectionChange,
  dockRef,
}: Props) {
  const fontSizeIndex = FONT_SIZE_STEPS.indexOf(value.fontSize as (typeof FONT_SIZE_STEPS)[number])
  const atMin = fontSizeIndex === 0 || (fontSizeIndex < 0 && value.fontSize <= FONT_SIZE_STEPS[0])
  const atMax =
    fontSizeIndex === FONT_SIZE_STEPS.length - 1 ||
    (fontSizeIndex < 0 && value.fontSize >= FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1])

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
        </div>
        <div className="type-stepper">
          <button
            type="button"
            aria-label="减小字号"
            disabled={atMin}
            onClick={() => onChange({ fontSize: stepFontSize(value.fontSize, -1) })}
          >
            A−
          </button>
          <span className="type-value" aria-live="polite">
            {value.fontSize}
          </span>
          <button
            type="button"
            aria-label="增大字号"
            disabled={atMax}
            onClick={() => onChange({ fontSize: stepFontSize(value.fontSize, 1) })}
          >
            A+
          </button>
        </div>
        {hint}
      </DockSection>

      <DockSection
        id="lineHeight"
        label="行距"
        icon="lineSpacing"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <label className="type-label" htmlFor="dock-line-height">
            行距
          </label>
          <span className="type-value">{value.lineHeight.toFixed(2)}</span>
        </div>
        <input
          id="dock-line-height"
          type="range"
          min={LINE_HEIGHT_RANGE.min}
          max={LINE_HEIGHT_RANGE.max}
          step={LINE_HEIGHT_RANGE.step}
          value={value.lineHeight}
          onChange={e => onChange({ lineHeight: Number(e.target.value) })}
        />
        {hint}
      </DockSection>

      <DockSection
        id="margin"
        label="页边距"
        icon="margins"
        section={section}
        onSectionChange={changeSection}
      >
        <div className="type-pop-head">
          <label className="type-label" htmlFor="dock-margin">
            页边距
          </label>
          <span className="type-value">{value.margin}</span>
        </div>
        <input
          id="dock-margin"
          type="range"
          min={MARGIN_RANGE.min}
          max={MARGIN_RANGE.max}
          step={MARGIN_RANGE.step}
          value={value.margin}
          onChange={e => onChange({ margin: Number(e.target.value) })}
        />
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
          <span className="type-label">版式</span>
        </div>
        <div className="type-seg" role="group" aria-label="单页或双页">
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
