import { describe, expect, it } from 'vitest'
import {
  groupLineRects,
  normalizeGhostText,
  updateShowthrough,
  type LineRect,
} from './pageShowthrough'

function rect(left: number, top: number, width: number, height: number): LineRect {
  return { left, top, right: left + width, bottom: top + height, width, height }
}

describe('透字文本规范化', () => {
  it('合并空白并去首尾空白', () => {
    expect(normalizeGhostText('  她走了，\n  也许还  会回来。 ')).toBe('她走了， 也许还 会回来。')
    expect(normalizeGhostText('\t\n ')).toBe('')
  })
})

describe('行框归并', () => {
  it('水平排版按 top 归并同一行的碎片，容差 1.5px', () => {
    const groups = groupLineRects(
      [
        rect(10, 100, 40, 24),
        rect(52, 100.8, 30, 24), // 同一行，微小 y 偏差
        rect(10, 130, 80, 24), // 下一行
      ],
      false,
    )
    expect(groups).toHaveLength(2)
    expect(groups[0].left).toBe(10)
    expect(groups[0].right).toBe(82)
    expect(groups[0].top).toBe(100)
    expect(groups[1].top).toBe(130)
  })

  it('竖排按 left 归并同一列，忽略宽为高、高为宽的尺寸', () => {
    const groups = groupLineRects(
      [
        rect(300, 20, 28, 60),
        rect(300.5, 82, 28, 40), // 同一列（按 left 对齐）
        rect(268, 20, 28, 100), // 左侧下一列
      ],
      true,
    )
    expect(groups).toHaveLength(2)
    expect(groups[0].left).toBe(300)
    expect(groups[0].top).toBe(20)
    expect(groups[0].bottom).toBe(122)
    expect(groups[1].left).toBe(268)
  })

  it('跳过零面积矩形', () => {
    expect(groupLineRects([rect(0, 0, 0, 0), rect(5, 5, 0, 0)], false)).toEqual([])
    expect(groupLineRects([], false)).toEqual([])
  })
})

describe('透字层刷新', () => {
  it('没有章节文档 / 舞台不可见时清空容器且不抛错', () => {
    const ghost = document.createElement('div')
    ghost.appendChild(document.createElement('span'))
    const stage = document.createElement('div')
    expect(() => updateShowthrough(ghost, stage, null)).not.toThrow()
    expect(ghost.childNodes).toHaveLength(0)

    ghost.appendChild(document.createElement('span'))
    // jsdom 里 getBoundingClientRect 尺寸为 0 → 清空
    expect(() => updateShowthrough(ghost, stage, document)).not.toThrow()
    expect(ghost.childNodes).toHaveLength(0)
  })
})
