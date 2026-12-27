/**
 * 统计页
 *
 * 目前只有「阅读节律」一张卡：24 小时环回答「最近常在什么时段读」。
 * 数据口径见 core/readingRhythm.ts：
 *   - 窗口 7 天 / 30 天 / 季度（90 天）/ 年度（365 天）都是含今天的滚动窗口
 *   - 每小时桶按累计阅读秒数统计
 *   - 小时分布从 oread.stats.hourly.v1 现读；旧数据没有小时维度，不回填
 */

import { useMemo, useState } from 'react'
import { loadHourlyStats } from '../../core/readingStats'
import {
  RHYTHM_RANGES,
  summarizeReadingRhythm,
  type RhythmRange,
} from '../../core/readingRhythm'
import ReadingRhythmCard from './ReadingRhythmCard'

export default function Stats() {
  const [range, setRange] = useState<RhythmRange>('30d')
  /** 挂载时固定「今天」，同一次打开统计页内切换范围不会跨日漂移 */
  const [now] = useState(() => Date.now())
  /** 进入统计页时现读一次；从阅读页回来会重新挂载，拿到刚落盘的小时数据 */
  const hourly = useMemo(() => loadHourlyStats(), [])
  const summary = useMemo(
    () => summarizeReadingRhythm(hourly, range, now),
    [hourly, range, now],
  )

  return (
    <div className="stats-page" role="region" aria-label="统计">
      <header className="stats-head">
        <h1>统计</h1>
        <div className="stats-seg" role="group" aria-label="统计范围">
          {RHYTHM_RANGES.map(option => (
            <button
              key={option.value}
              type="button"
              className={option.value === range ? 'active' : ''}
              aria-pressed={option.value === range}
              onClick={() => setRange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      <div className="stats-rhythm">
        <ReadingRhythmCard summary={summary} />
        {!summary.hasData && (
          <p className="stats-hint">阅读时长会按小时记录，读一会儿后这里会出现你的阅读作息。</p>
        )}
      </div>
    </div>
  )
}
