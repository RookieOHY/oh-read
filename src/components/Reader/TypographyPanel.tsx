/**
 * 「Aa」排版面板（阅读页右侧居中的竖向胶囊）
 *
 * 四个入口：字号 / 行距 / 页边距 / 字体，外加「跟随书籍排版」开关。
 * 面板本身不持有状态：值由 ReaderView 统一管理并写入 localStorage，
 * 这里只负责显示与把改动回传（任何改动都会让 ReaderView 关闭「跟随书籍」）。
 */

import type { RefObject } from 'react'
import {
  FONT_OPTIONS,
  FONT_SIZE_STEPS,
  LINE_HEIGHT_RANGE,
  MARGIN_RANGE,
  stepFontSize,
  type ReaderTypography,
} from '../../core/typography'

interface Props {
  value: ReaderTypography
  /** 局部更新；ReaderView 负责补 followBook=false 并持久化 */
  onChange: (patch: Partial<ReaderTypography>) => void
  /** 面板根元素（ReaderView 用来判断点在外面） */
  panelRef: RefObject<HTMLDivElement | null>
}

export default function TypographyPanel({ value, onChange, panelRef }: Props) {
  const fontSizeIndex = FONT_SIZE_STEPS.indexOf(value.fontSize as (typeof FONT_SIZE_STEPS)[number])
  const atMin = fontSizeIndex === 0 || (fontSizeIndex < 0 && value.fontSize <= FONT_SIZE_STEPS[0])
  const atMax =
    fontSizeIndex === FONT_SIZE_STEPS.length - 1 ||
    (fontSizeIndex < 0 && value.fontSize >= FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1])

  return (
    <div
      className={`type-panel ${value.followBook ? 'follow' : ''}`}
      role="dialog"
      aria-label="排版设置"
      ref={panelRef}
    >
      <div className="type-head">
        <span className="type-title">排版</span>
        <button
          type="button"
          role="switch"
          aria-checked={value.followBook}
          aria-label="跟随书籍排版"
          className={`type-follow ${value.followBook ? 'on' : ''}`}
          onClick={() => onChange({ followBook: !value.followBook })}
        >
          <span className="type-follow-label">跟随书籍</span>
          <span className={`type-switch ${value.followBook ? 'on' : ''}`}>
            <span className="type-switch-knob" />
          </span>
        </button>
      </div>

      <div className="type-block">
        <span className="type-label">字号</span>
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
      </div>

      <div className="type-block">
        <div className="type-block-head">
          <label className="type-label" htmlFor="type-line-height">
            行距
          </label>
          <span className="type-value">{value.lineHeight.toFixed(2)}</span>
        </div>
        <input
          id="type-line-height"
          type="range"
          min={LINE_HEIGHT_RANGE.min}
          max={LINE_HEIGHT_RANGE.max}
          step={LINE_HEIGHT_RANGE.step}
          value={value.lineHeight}
          onChange={e => onChange({ lineHeight: Number(e.target.value) })}
        />
      </div>

      <div className="type-block">
        <div className="type-block-head">
          <label className="type-label" htmlFor="type-margin">
            页边距
          </label>
          <span className="type-value">{value.margin}</span>
        </div>
        <input
          id="type-margin"
          type="range"
          min={MARGIN_RANGE.min}
          max={MARGIN_RANGE.max}
          step={MARGIN_RANGE.step}
          value={value.margin}
          onChange={e => onChange({ margin: Number(e.target.value) })}
        />
      </div>

      <div className="type-block">
        <span className="type-label">字体</span>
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
      </div>

      {value.followBook && <p className="type-hint">调整任意一项即改用自定义排版</p>}
    </div>
  )
}
