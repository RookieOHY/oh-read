/**
 * 阅读节律卡 —— 24 小时环（「最近常在」）
 *
 * 纯展示组件：数据由 summarizeReadingRhythm 算好后传入。
 *   - 24 个等宽扇形从正上方 0 点顺时针排开，一格 = 一小时
 *   - 颜色深浅 = 该小时秒数 / 24 个桶的最大值（0 值保留最浅底格）
 *   - 圆心：最近常在 / 时段名（清晨…夜里）/ 峰值 HH:00
 *   - 无数据时只显示底格与空态文案，不编造峰值
 */

import { formatReadingTime } from '../../core/format'
import { formatClockHour, type ReadingRhythmSummary } from '../../core/readingRhythm'

const VIEW_WIDTH = 260
const VIEW_HEIGHT = 250
const CENTER_X = VIEW_WIDTH / 2
const CENTER_Y = VIEW_HEIGHT / 2
/** 环的外 / 内半径与分段几何（与参考图比例一致） */
const OUTER_RADIUS = 80
const INNER_RADIUS = 60
const SEGMENT_WIDTH = 14.8
const SEGMENT_HEIGHT = OUTER_RADIUS - INNER_RADIUS
const SEGMENT_RADIUS = 3
const LABEL_RADIUS = 94

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const TICKS = [0, 6, 12, 18]

/** 钟面标签坐标：0 在正上方，顺时针 */
function labelPosition(hour: number): { x: number; y: number } {
  const radians = ((hour * 15 - 90) * Math.PI) / 180
  return {
    x: CENTER_X + Math.cos(radians) * LABEL_RADIUS,
    y: CENTER_Y + Math.sin(radians) * LABEL_RADIUS,
  }
}

export default function ReadingRhythmCard({ summary }: { summary: ReadingRhythmSummary }) {
  const description = summary.hasData
    ? `最近 ${summary.windowDays} 天常在${summary.peakPeriod} ${summary.peakTime} 阅读，累计 ${formatReadingTime(summary.totalSeconds)}，${summary.activeDays} 天有阅读`
    : `最近 ${summary.windowDays} 天暂无阅读时段记录`

  return (
    <div className="rhythm-card" role="img" aria-label={description}>
      <svg
        className="rhythm-ring"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        aria-hidden="true"
        focusable="false"
      >
        {/* 底格：24 小时都保留，0 值也看得见环的结构 */}
        {HOURS.map(hour => (
          <rect
            key={`base-${hour}`}
            className="rhythm-seg-base"
            x={CENTER_X - SEGMENT_WIDTH / 2}
            y={CENTER_Y - OUTER_RADIUS}
            width={SEGMENT_WIDTH}
            height={SEGMENT_HEIGHT}
            rx={SEGMENT_RADIUS}
            transform={`rotate(${hour * 15} ${CENTER_X} ${CENTER_Y})`}
          />
        ))}
        {/* 数据层：透明度 = 该小时相对最大值的比例 */}
        {summary.hours.map(bucket => (
          <rect
            key={`value-${bucket.hour}`}
            className="rhythm-seg-value"
            x={CENTER_X - SEGMENT_WIDTH / 2}
            y={CENTER_Y - OUTER_RADIUS}
            width={SEGMENT_WIDTH}
            height={SEGMENT_HEIGHT}
            rx={SEGMENT_RADIUS}
            transform={`rotate(${bucket.hour * 15} ${CENTER_X} ${CENTER_Y})`}
            style={{ fillOpacity: bucket.ratio }}
          >
            {bucket.seconds > 0 && (
              <title>{`${formatClockHour(bucket.hour)}–${formatClockHour(bucket.hour + 1)} · ${formatReadingTime(bucket.seconds)}`}</title>
            )}
          </rect>
        ))}
        {TICKS.map(hour => {
          const { x, y } = labelPosition(hour)
          return (
            <text
              key={`tick-${hour}`}
              className="rhythm-tick"
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {hour}
            </text>
          )
        })}
      </svg>

      <div className="rhythm-center" aria-hidden="true">
        {summary.hasData ? (
          <>
            <span className="rhythm-kicker">最近常在</span>
            <strong className="rhythm-period">{summary.peakPeriod}</strong>
            <span className="rhythm-time">{summary.peakTime}</span>
          </>
        ) : (
          <>
            <span className="rhythm-kicker">最近 {summary.windowDays} 天</span>
            <strong className="rhythm-empty">暂无记录</strong>
          </>
        )}
      </div>
    </div>
  )
}
