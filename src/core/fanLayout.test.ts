import { describe, expect, it } from 'vitest'
import {
  computeFanSlots,
  FAN_CARD_H,
  FAN_CARD_W,
  FAN_MAX_ANGLE,
  FAN_SELECTED_CENTER_Y,
  FAN_STAGE_H,
} from './fanLayout'

const deg2rad = (deg: number) => (deg * Math.PI) / 180

describe('书单扇形几何', () => {
  it('0 张卡片返回空数组；1 张始终在水平中线上', () => {
    expect(computeFanSlots(0, 420, true)).toEqual([])
    const open = computeFanSlots(1, 420, true)
    expect(open).toHaveLength(1)
    expect(open[0].x).toBe(0)
    expect(open[0].rot).toBe(0)
    const closed = computeFanSlots(1, 420, false)
    expect(closed[0].x).toBe(0)
    expect(closed[0].rot).toBe(0)
  })

  it('展开时左右对称、中间最高、两侧倾斜并逐渐降低', () => {
    const slots = computeFanSlots(5, 480, true)
    expect(slots).toHaveLength(5)
    for (let i = 0; i < slots.length; i++) {
      const mirror = slots[slots.length - 1 - i]
      expect(slots[i].x).toBeCloseTo(-mirror.x, 6)
      expect(slots[i].y).toBeCloseTo(mirror.y, 6)
      expect(slots[i].rot).toBeCloseTo(-mirror.rot, 6)
    }
    const mid = slots[2]
    expect(mid.x).toBe(0)
    expect(mid.rot).toBe(0)
    // 两侧比中间低（y 往下为正）
    expect(slots[0].y).toBeGreaterThan(mid.y)
    expect(slots[0].rot).toBeCloseTo(-FAN_MAX_ANGLE, 6)
    expect(slots[4].rot).toBeCloseTo(FAN_MAX_ANGLE, 6)
    // 越靠外越低
    expect(slots[0].y).toBeGreaterThan(slots[1].y)
  })

  it('更多张时总张角封顶，外侧不会无限旋转', () => {
    const slots = computeFanSlots(8, 420, true)
    expect(slots[0].rot).toBeCloseTo(-FAN_MAX_ANGLE, 6)
    expect(slots[7].rot).toBeCloseTo(FAN_MAX_ANGLE, 6)
    // 5 张时已经到达封顶
    expect(computeFanSlots(5, 420, true)[0].rot).toBeCloseTo(-FAN_MAX_ANGLE, 6)
  })

  it('不同舞台宽度下，最外侧卡片的旋转包围盒不越出舞台', () => {
    for (const width of [340, 380, 420, 480, 560]) {
      const slots = computeFanSlots(5, width, true)
      for (const slot of slots) {
        const rad = deg2rad(Math.abs(slot.rot))
        const halfBoxX =
          (FAN_CARD_W / 2) * Math.cos(rad) + (FAN_CARD_H / 2) * Math.sin(rad)
        expect(Math.abs(slot.x) + halfBoxX).toBeLessThanOrEqual(width / 2 + 10)
      }
    }
  })

  it('展开后扇形整体位于文件夹上方，不与文件夹明显重叠', () => {
    const slots = computeFanSlots(5, 480, true)
    const stageCenter = FAN_STAGE_H / 2
    // 选中卡片中心距舞台顶部应为 FAN_SELECTED_CENTER_Y
    expect(FAN_SELECTED_CENTER_Y).toBeGreaterThan(0)
    expect(FAN_SELECTED_CENTER_Y).toBeLessThan(FAN_STAGE_H)
    for (const slot of slots) {
      const rad = deg2rad(Math.abs(slot.rot))
      const halfBoxY =
        (FAN_CARD_H / 2) * Math.cos(rad) + (FAN_CARD_W / 2) * Math.sin(rad)
      const bottom = slot.y + stageCenter + halfBoxY
      // 文件夹顶边 285：外侧卡片底角也不应压进文件夹太多
      expect(bottom).toBeLessThan(300)
    }
  })

  it('合拢时卡片叠在文件夹内，顶部露出、逐张错位微倾', () => {
    const slots = computeFanSlots(5, 480, false)
    const stageCenter = FAN_STAGE_H / 2
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      const top = slot.y + stageCenter - FAN_CARD_H / 2
      const bottom = slot.y + stageCenter + FAN_CARD_H / 2
      // 顶部露在文件夹顶边（285）之上，底部被文件夹正面挡住
      expect(top).toBeLessThan(285)
      expect(bottom).toBeGreaterThan(285)
      if (i > 0) {
        expect(slots[i].x).toBeGreaterThan(slots[i - 1].x)
        expect(slots[i].rot).toBeGreaterThan(slots[i - 1].rot)
      }
    }
  })

  it('合拢与展开使用不同的位置（动画有明确起止状态）', () => {
    const closed = computeFanSlots(5, 480, false)
    const open = computeFanSlots(5, 480, true)
    expect(closed[0].x).not.toBeCloseTo(open[0].x, 1)
    expect(closed[0].y).not.toBeCloseTo(open[0].y, 1)
  })
})
