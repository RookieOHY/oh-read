/**
 * 选区工具栏把功能相近的画笔各自合并：
 * 高亮 → 马克笔 / 荧光笔，下划线 → 直线 / 虚线。
 * 点一级入口只展开选择，不落笔；点二级选项才落到对应的 AnnotationStyle。
 */

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectionToolbar } from './SelectionToolbar'
import type { PendingSelection } from './useAnnotations'

const selection: PendingSelection = {
  cfi: 'epubcfi(/6/2!/4/2,/1:0,/1:4)',
  text: '测试选区',
  geometry: {
    box: { left: 240, top: 300, bottom: 330, width: 180 },
    start: { x: 330, y: 288 },
    end: { x: 330, y: 336 },
  },
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT
})

function renderToolbar(onMark = vi.fn()) {
  act(() => {
    root.render(
      createElement(SelectionToolbar, {
        selection,
        onCopy: vi.fn(),
        onMark,
        onThought: vi.fn(),
        onAi: vi.fn(),
        onDismiss: vi.fn(),
      }),
    )
  })
  return onMark
}

function buttonByLabel(label: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find(
    item => item.getAttribute('aria-label') === label || item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`找不到按钮：${label}`)
  return button
}

function click(button: HTMLButtonElement): void {
  act(() => button.click())
}

function labels(): string[] {
  const buttons = container.querySelectorAll(
    '.selection-toolbar > .selection-item, .selection-group > .selection-item',
  )
  return Array.from(buttons).map(button => button.textContent?.trim() ?? '')
}

describe('SelectionToolbar 合并样式入口', () => {
  it('一级工具栏只有六项，不再平铺四种同类画笔', () => {
    renderToolbar()
    expect(labels()).toEqual(['复制', '高亮', '波浪线', '下划线', '写想法', 'AI问书'])
    expect(container.querySelector('.selection-picker')).toBeNull()
  })

  it('高亮先展开马克笔 / 荧光笔，再按所选样式落笔', () => {
    const onMark = renderToolbar()
    click(buttonByLabel('高亮：马克笔 / 荧光笔'))
    expect(container.querySelector('.selection-picker')).not.toBeNull()
    expect(container.querySelectorAll('.selection-option')).toHaveLength(2)
    expect(onMark).not.toHaveBeenCalled()

    click(buttonByLabel('荧光笔'))
    expect(onMark).toHaveBeenCalledTimes(1)
    expect(onMark).toHaveBeenCalledWith('highlighter')
    expect(container.querySelector('.selection-picker')).toBeNull()
  })

  it('下划线展开直线 / 虚线，虚线落成 dashed', () => {
    const onMark = renderToolbar()
    click(buttonByLabel('下划线：直线 / 虚线'))
    click(buttonByLabel('虚线'))
    expect(onMark).toHaveBeenCalledTimes(1)
    expect(onMark).toHaveBeenCalledWith('dashed')
  })

  it('再点一次一级入口收起选择浮层，且同时只开一组', () => {
    const onMark = renderToolbar()
    click(buttonByLabel('高亮：马克笔 / 荧光笔'))
    expect(container.querySelectorAll('.selection-picker')).toHaveLength(1)

    click(buttonByLabel('下划线：直线 / 虚线'))
    expect(container.querySelectorAll('.selection-picker')).toHaveLength(1)
    expect(buttonByLabel('虚线').closest('.selection-picker')).not.toBeNull()

    click(buttonByLabel('下划线：直线 / 虚线'))
    expect(container.querySelector('.selection-picker')).toBeNull()
    expect(onMark).not.toHaveBeenCalled()
  })
})
