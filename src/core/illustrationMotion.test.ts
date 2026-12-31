import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ILLUSTRATION_MOTION,
  ILLUSTRATION_MOTION_OPTIONS,
  ILLUSTRATION_MOTION_STORAGE_KEY,
  loadIllustrationMotion,
  normalizeIllustrationMotion,
  saveIllustrationMotion,
} from './illustrationMotion'

class MemoryStorage {
  private map = new Map<string, string>()
  get length(): number {
    return this.map.size
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }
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

describe('空态插画动效选项', () => {
  it('提供静态 / 动态两档，默认动态', () => {
    expect(ILLUSTRATION_MOTION_OPTIONS.map(option => option.value)).toEqual([
      'static',
      'motion',
    ])
    expect(DEFAULT_ILLUSTRATION_MOTION).toBe('motion')
  })
})

describe('空态插画动效读取与清洗', () => {
  it('合法值保留，非法值回落默认', () => {
    expect(normalizeIllustrationMotion('static')).toBe('static')
    expect(normalizeIllustrationMotion('motion')).toBe('motion')
    expect(normalizeIllustrationMotion('animate')).toBe(DEFAULT_ILLUSTRATION_MOTION)
    expect(normalizeIllustrationMotion(null)).toBe(DEFAULT_ILLUSTRATION_MOTION)
  })

  it('保存后可读回，坏数据与异常环境回落默认', () => {
    saveIllustrationMotion('static')
    expect(localStorage.getItem(ILLUSTRATION_MOTION_STORAGE_KEY)).toBe('static')
    expect(loadIllustrationMotion()).toBe('static')
    localStorage.setItem(ILLUSTRATION_MOTION_STORAGE_KEY, 'nope')
    expect(loadIllustrationMotion()).toBe(DEFAULT_ILLUSTRATION_MOTION)
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadIllustrationMotion()).toBe(DEFAULT_ILLUSTRATION_MOTION)
    spy.mockRestore()
  })
})
