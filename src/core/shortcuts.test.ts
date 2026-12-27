/**
 * 快捷键解析与双通道去重测试
 *
 * 去重窗口用注入的 now 驱动（不依赖 fake timers），保证确定性。
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { shortcutFromEvent, runShortcutOnce, resetShortcutGate } from './shortcuts'

/** 构造一个按键事件形状（只含解析需要的字段） */
function key(k: string, mods: Partial<{ meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }> = {}) {
  return {
    key: k,
    metaKey: mods.meta ?? false,
    ctrlKey: mods.ctrl ?? false,
    altKey: mods.alt ?? false,
    shiftKey: mods.shift ?? false,
  }
}

beforeEach(() => resetShortcutGate())

describe('shortcutFromEvent（按键 → 动作）', () => {
  it('⌘O / Ctrl+O → 导入', () => {
    expect(shortcutFromEvent(key('o', { meta: true }))).toBe('import')
    expect(shortcutFromEvent(key('O', { ctrl: true }))).toBe('import')
  })

  it('⌘\\ → 侧边栏', () => {
    expect(shortcutFromEvent(key('\\', { meta: true }))).toBe('sidebar')
  })

  it('⌘⇧T → 目录（大小写都要认）', () => {
    expect(shortcutFromEvent(key('T', { meta: true, shift: true }))).toBe('toc')
    expect(shortcutFromEvent(key('t', { ctrl: true, shift: true }))).toBe('toc')
  })

  it('⌘, → 打开设置', () => {
    expect(shortcutFromEvent(key(',', { meta: true }))).toBe('settings')
    expect(shortcutFromEvent(key(',', { ctrl: true }))).toBe('settings')
  })

  it('无修饰键 / 带 Option / 未绑定组合 → null', () => {
    expect(shortcutFromEvent(key('o'))).toBeNull()
    expect(shortcutFromEvent(key('o', { meta: true, alt: true }))).toBeNull()
    expect(shortcutFromEvent(key('s', { meta: true }))).toBeNull()
    expect(shortcutFromEvent(key('t', { meta: true }))).toBeNull()
    expect(shortcutFromEvent(key('|', { meta: true, shift: true }))).toBeNull()
  })
})

describe('runShortcutOnce（原生菜单 + JS 双通道去重）', () => {
  it('同一动作在窗口内只执行一次', () => {
    let calls = 0
    expect(runShortcutOnce('sidebar', () => calls++, 1000)).toBe(true)
    expect(runShortcutOnce('sidebar', () => calls++, 1100)).toBe(false)
    expect(calls).toBe(1)
  })

  it('超过窗口后允许再次执行', () => {
    let calls = 0
    runShortcutOnce('sidebar', () => calls++, 1000)
    expect(runShortcutOnce('sidebar', () => calls++, 1400)).toBe(true)
    expect(calls).toBe(2)
  })

  it('不同动作互不影响', () => {
    let sidebar = 0
    let imp = 0
    runShortcutOnce('sidebar', () => sidebar++, 1000)
    expect(runShortcutOnce('import', () => imp++, 1050)).toBe(true)
    expect(sidebar).toBe(1)
    expect(imp).toBe(1)
  })
})
