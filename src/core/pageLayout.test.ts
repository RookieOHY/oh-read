/**
 * 分页版式偏好测试
 *
 * 关注：
 *   1. 默认「自动」，脏数据收敛
 *   2. localStorage 往返
 *   3. 双页时把版心收窄到容器宽度的 75% 以内（foliate 才会分两栏）
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadPageLayout,
  maxInlineForLayout,
  normalizePageLayout,
  savePageLayout,
} from './pageLayout'

class MemoryStorage {
  private map = new Map<string, string>()
  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value)
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  clear(): void {
    this.map.clear()
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

describe('normalizePageLayout', () => {
  it('只接受 single / double，其余一律自动', () => {
    expect(normalizePageLayout('single')).toBe('single')
    expect(normalizePageLayout('double')).toBe('double')
    expect(normalizePageLayout('auto')).toBe('auto')
    expect(normalizePageLayout('two')).toBe('auto')
    expect(normalizePageLayout(null)).toBe('auto')
  })
})

describe('load / save', () => {
  it('默认自动，保存后可读回', () => {
    expect(loadPageLayout()).toBe('auto')
    savePageLayout('double')
    expect(loadPageLayout()).toBe('double')
    savePageLayout('single')
    expect(loadPageLayout()).toBe('single')
  })

  it('localStorage 里的脏值收敛为自动', () => {
    localStorage.setItem('oread.pageLayout.v1', 'spread')
    expect(loadPageLayout()).toBe('auto')
  })
})

describe('maxInlineForLayout', () => {
  it('自动 / 单页不动版心', () => {
    expect(maxInlineForLayout('auto', 720, 566)).toBe(720)
    expect(maxInlineForLayout('single', 720, 566)).toBe(720)
  })

  it('双页把版心压到容器宽度的 75%，保证 ceil(宽/版心) ≥ 2', () => {
    expect(maxInlineForLayout('double', 720, 566)).toBe(424)
    expect(maxInlineForLayout('double', 544, 800)).toBe(544)
  })

  it('窄窗口下不无限压小版心', () => {
    expect(maxInlineForLayout('double', 720, 200)).toBe(160)
  })
})
