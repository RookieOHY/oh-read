import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyPreferences,
  buildBackup,
  collectPreferences,
  parseBackup,
  summarizeBackup,
} from './backup'
import { clearAllStats, loadAllStats, loadDailyStats, recordReading } from './readingStats'
import type { Annotation } from './annotations'

class MemoryStorage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  key(i: number) { return Array.from(this.map.keys())[i] ?? null }
  getItem(k: string) { return this.map.get(k) ?? null }
  setItem(k: string, v: string) { this.map.set(k, v) }
  removeItem(k: string) { this.map.delete(k) }
  clear() { this.map.clear() }
}

const annotation: Annotation = {
  id: 'a1',
  hash: 'h1',
  kind: 'highlight',
  value: 'epubcfi(/6/2!/4/2/2)',
  style: 'marker',
  color: 'yellow',
  note: '',
  excerpt: '原文',
  label: '第一章',
  createdAt: 1,
  updatedAt: 1,
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage())
})

describe('collectPreferences', () => {
  it('只收 oread.* 键，忽略其它', () => {
    localStorage.setItem('oread.typography.v1', '{}')
    localStorage.setItem('other.key', 'x')
    expect(collectPreferences(localStorage)).toEqual({ 'oread.typography.v1': '{}' })
  })
})

describe('buildBackup / parseBackup / summarizeBackup', () => {
  it('往返一致并统计条目', () => {
    localStorage.setItem('oread.progress.h1', '{"overall":0.5}')
    localStorage.setItem('oread.stats.daily.v1', '{}')
    const backup = buildBackup(collectPreferences(localStorage), [annotation], 0)
    expect(backup.version).toBe(1)
    expect(summarizeBackup(backup)).toEqual({
      preferenceCount: 2,
      progressCount: 1,
      statsKeyCount: 1,
      annotationCount: 1,
      bookmarkCount: 0,
    })
    expect(parseBackup(JSON.parse(JSON.stringify(backup)))).toEqual(backup)
  })

  it('拒绝非 oread 备份、未来版本与缺字段', () => {
    expect(() => parseBackup(null)).toThrow('JSON')
    expect(() => parseBackup({ app: 'x', version: 1, preferences: {}, annotations: [] })).toThrow('oread')
    expect(() => parseBackup({ app: 'oread', version: 99, preferences: {}, annotations: [] })).toThrow('版本')
    expect(() => parseBackup({ app: 'oread', version: 1, preferences: [], annotations: [] })).toThrow('偏好')
    expect(() => parseBackup({ app: 'oread', version: 1, preferences: {} })).toThrow('标注')
  })

  it('丢弃非法偏好键与坏标注', () => {
    const parsed = parseBackup({
      app: 'oread',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      preferences: { 'evil.key': 'x', 'oread.pinned.books': '[]', 'oread.bad': 1 },
      annotations: [annotation, { id: 'broken' }],
    })
    expect(parsed.preferences).toEqual({ 'oread.pinned.books': '[]' })
    expect(parsed.annotations).toEqual([annotation])
  })
})

describe('applyPreferences', () => {
  it('只覆盖同名键，保留其它偏好', () => {
    localStorage.setItem('oread.pageLayout.v1', 'single')
    localStorage.setItem('oread.libraryView.v1', 'grid')
    const backup = buildBackup({ 'oread.pageLayout.v1': 'double' }, [])
    expect(applyPreferences(backup, localStorage)).toBe(1)
    expect(localStorage.getItem('oread.pageLayout.v1')).toBe('double')
    expect(localStorage.getItem('oread.libraryView.v1')).toBe('grid')
  })
})

describe('clearAllStats', () => {
  it('只清 oread.stats.*，保留进度与偏好', () => {
    recordReading('h1', 60_000, { '2026-01-01': 60_000 }, {}, 1_000_000)
    localStorage.setItem('oread.stats.hourly.v1', '{"2026-01-01":[1]}')
    localStorage.setItem('oread.progress.h1', '{}')
    localStorage.setItem('oread.typography.v1', '{}')
    clearAllStats()
    expect(loadDailyStats()).toEqual({})
    expect(loadAllStats()).toEqual({})
    expect(localStorage.getItem('oread.stats.hourly.v1')).toBeNull()
    expect(localStorage.getItem('oread.progress.h1')).toBe('{}')
    expect(localStorage.getItem('oread.typography.v1')).toBe('{}')
  })
})
