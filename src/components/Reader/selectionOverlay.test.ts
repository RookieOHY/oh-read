/**
 * 选区自绘色块的几何测试
 *
 * 关注：
 *   1. 横排：按给定墨迹厚度收窄，并在行盒里垂直居中
 *   2. 竖排：收窄的是宽度，水平居中
 *   3. 滚动流的文档坐标补偿
 *
 * 墨迹厚度由 canvas 量（inkThickness），这里只测「拿到厚度之后怎么摆」。
 */

import { describe, expect, it } from 'vitest'
import { selectionChip } from './selectionOverlay'

const rect = { left: 100, top: 200, width: 200, height: 32 }

describe('selectionChip', () => {
  it('横排：高度收窄到给定厚度，并垂直居中于行盒', () => {
    const chip = selectionChip(rect, 23.2, false)
    expect(chip.width).toBe(200)
    expect(chip.height).toBeCloseTo(23.2)
    expect(chip.left).toBe(100)
    // (32 - 23.2) / 2 = 4.4
    expect(chip.top).toBeCloseTo(204.4)
  })

  it('行盒比色块还薄时不放大色块', () => {
    const chip = selectionChip({ ...rect, height: 18 }, 23.2, false)
    expect(chip.height).toBe(18)
    expect(chip.top).toBe(200)
  })

  it('竖排：宽度收窄到给定厚度，并水平居中', () => {
    const chip = selectionChip({ left: 300, top: 40, width: 30, height: 180 }, 23.2, true)
    expect(chip.width).toBeCloseTo(23.2)
    expect(chip.height).toBe(180)
    expect(chip.left).toBeCloseTo(303.4)
    expect(chip.top).toBe(40)
  })

  it('滚动流：视口坐标加上滚动偏移', () => {
    const chip = selectionChip({ left: 10, top: 20, width: 100, height: 20 }, 18.56, false, 5, 300)
    expect(chip.left).toBe(15)
    expect(chip.top).toBeCloseTo(300 + 20 + (20 - 18.56) / 2)
  })
})
