import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addBooksToList,
  BOOK_LIST_FOLDER_STORAGE_KEY,
  BOOK_LIST_NAME_MAX,
  BOOK_LISTS_STORAGE_KEY,
  createBookList,
  DEFAULT_FOLDER_TRANSPARENCY,
  DEFAULT_FOLDER_STYLE,
  deleteBookList,
  FOLDER_STYLE_OPTIONS,
  FOLDER_STYLE_STORAGE_KEY,
  FOLDER_TRANSPARENCY_STEPS,
  loadFolderStyle,
  loadBookLists,
  loadFolderTransparency,
  MAX_FOLDER_TRANSPARENCY,
  normalizeBookListName,
  normalizeBookLists,
  normalizeFolderStyle,
  normalizeFolderTransparency,
  removeBooksFromList,
  renameBookList,
  saveBookLists,
  saveFolderStyle,
  saveFolderTransparency,
  setListBooks,
  snapFolderTransparency,
  type BookList,
} from './bookLists'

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

const sample: BookList[] = [
  { id: 'a', name: '想读', bookIds: ['b1', 'b2'], createdAt: 1, updatedAt: 2 },
  { id: 'b', name: '经典', bookIds: ['b2', 'b3'], createdAt: 3, updatedAt: 4 },
]

describe('书单数据清洗', () => {
  it('非数组与非法项被丢弃，重复 id 只保留第一条', () => {
    expect(normalizeBookLists(null)).toEqual([])
    expect(normalizeBookLists('x')).toEqual([])
    expect(
      normalizeBookLists([
        null,
        42,
        { id: '', name: '空 id' },
        { id: 'l1', name: '   ' },
        { id: 'l2', name: '  想读   的书  ', bookIds: ['b1', 'b1', '', 3] },
        { id: 'l2', name: '重复 id' },
        { id: 'l3', name: '缺字段' },
      ]),
    ).toEqual([
      { id: 'l2', name: '想读 的书', bookIds: ['b1'], createdAt: 0, updatedAt: 0 },
      { id: 'l3', name: '缺字段', bookIds: [], createdAt: 0, updatedAt: 0 },
    ])
  })

  it('同一个书 id 可以出现在不同书单里', () => {
    const result = normalizeBookLists([
      { id: 'a', name: 'A', bookIds: ['b1'] },
      { id: 'b', name: 'B', bookIds: ['b1'] },
    ])
    expect(result.map(list => list.bookIds)).toEqual([['b1'], ['b1']])
  })

  it('书单名压缩空白并截断到上限', () => {
    expect(normalizeBookListName('  想读\t的\n书  ')).toBe('想读 的 书')
    expect(normalizeBookListName('书'.repeat(BOOK_LIST_NAME_MAX + 5))).toHaveLength(BOOK_LIST_NAME_MAX)
  })
})

describe('书单读写', () => {
  it('保存后能原样读回，坏数据回落为空数组', () => {
    saveBookLists(sample)
    expect(loadBookLists()).toEqual(sample)
    localStorage.setItem(BOOK_LISTS_STORAGE_KEY, '{bad json')
    expect(loadBookLists()).toEqual([])
    localStorage.removeItem(BOOK_LISTS_STORAGE_KEY)
    expect(loadBookLists()).toEqual([])
  })
})

describe('书单增删改', () => {
  it('新建书单排在最前、去重书籍、名称为空不创建', () => {
    const now = 1000
    const { lists, list } = createBookList(sample, '  新 书单 ', ['b1', 'b1', 'b9'], now)
    expect(list).not.toBeNull()
    expect(list!.name).toBe('新 书单')
    expect(list!.bookIds).toEqual(['b1', 'b9'])
    expect(list!.createdAt).toBe(now)
    expect(list!.updatedAt).toBe(now)
    expect(lists).toHaveLength(3)
    expect(lists[0].id).toBe(list!.id)
    expect(sample).toHaveLength(2)

    const empty = createBookList(sample, '   ')
    expect(empty.list).toBeNull()
    expect(empty.lists).toEqual(sample)
  })

  it('重命名只改目标书单并更新 updatedAt', () => {
    const next = renameBookList(sample, 'b', ' 必读 ', 500)
    expect(next[1].name).toBe('必读')
    expect(next[1].updatedAt).toBe(500)
    expect(next[1].bookIds).toEqual(sample[1].bookIds)
    expect(next[0]).toBe(sample[0])
    expect(sample[1].name).toBe('经典')
    // 未变化返回等值拷贝
    expect(renameBookList(sample, 'b', '经典')).toEqual(sample)
  })

  it('删除书单', () => {
    const next = deleteBookList(sample, 'a')
    expect(next).toEqual([sample[1]])
    expect(deleteBookList(sample, 'missing')).toEqual(sample)
  })

  it('追加书籍去重且保序，没有新增时数据不变', () => {
    const next = addBooksToList(sample, 'a', ['b2', 'b3', 'b3'], 700)
    expect(next[0].bookIds).toEqual(['b1', 'b2', 'b3'])
    expect(next[0].updatedAt).toBe(700)
    expect(next[1]).toBe(sample[1])

    const same = addBooksToList(sample, 'a', ['b1'])
    expect(same).toEqual(sample)
  })

  it('移除书籍', () => {
    const next = removeBooksFromList(sample, 'a', ['b1'], 800)
    expect(next[0].bookIds).toEqual(['b2'])
    expect(next[0].updatedAt).toBe(800)
    expect(removeBooksFromList(sample, 'a', ['nope'])).toEqual(sample)
  })

  it('整体设置书单书籍：去重、保序、内容一致时不变', () => {
    const next = setListBooks(sample, 'a', ['b9', 'b1', 'b9'], 900)
    expect(next[0].bookIds).toEqual(['b9', 'b1'])
    expect(next[0].updatedAt).toBe(900)
    expect(setListBooks(sample, 'a', ['b1', 'b2'], 900)).toEqual(sample)
    expect(setListBooks(sample, 'missing', ['b1'], 900)).toEqual(sample)
  })
})

describe('文件夹透明度（全局档位）', () => {
  it('档位表：不透明 / 微透 / 适中 / 通透，默认值 45 是其中一档', () => {
    expect(FOLDER_TRANSPARENCY_STEPS.map(step => step.label)).toEqual([
      '不透明',
      '微透',
      '适中',
      '通透',
    ])
    expect(FOLDER_TRANSPARENCY_STEPS.map(step => step.value)).toEqual([0, 25, 45, 70])
    expect(FOLDER_TRANSPARENCY_STEPS.some(step => step.value === DEFAULT_FOLDER_TRANSPARENCY)).toBe(
      true,
    )
  })

  it('规范化到整数范围，非法值回落默认', () => {
    expect(normalizeFolderTransparency(45)).toBe(45)
    expect(normalizeFolderTransparency('30')).toBe(30)
    expect(normalizeFolderTransparency(-5)).toBe(0)
    expect(normalizeFolderTransparency(999)).toBe(MAX_FOLDER_TRANSPARENCY)
    expect(normalizeFolderTransparency(12.6)).toBe(13)
    expect(normalizeFolderTransparency(null)).toBe(DEFAULT_FOLDER_TRANSPARENCY)
    expect(normalizeFolderTransparency('abc')).toBe(DEFAULT_FOLDER_TRANSPARENCY)
  })

  it('吸附到最近的档位', () => {
    expect(snapFolderTransparency(0)).toBe(0)
    expect(snapFolderTransparency(8)).toBe(0)
    expect(snapFolderTransparency(13)).toBe(25)
    expect(snapFolderTransparency(46)).toBe(45)
    expect(snapFolderTransparency(50)).toBe(45)
    expect(snapFolderTransparency(62)).toBe(70)
    expect(snapFolderTransparency(90)).toBe(70)
  })

  it('保存后读回为单个全局值；未保存时用默认值', () => {
    expect(loadFolderTransparency()).toBe(DEFAULT_FOLDER_TRANSPARENCY)
    saveFolderTransparency(70)
    expect(localStorage.getItem(BOOK_LIST_FOLDER_STORAGE_KEY)).toBe('70')
    expect(loadFolderTransparency()).toBe(70)
    // 保存前先吸附到合法档位
    saveFolderTransparency(46)
    expect(localStorage.getItem(BOOK_LIST_FOLDER_STORAGE_KEY)).toBe('45')
  })

  it('兼容旧数据：单个数字 / 按书单 id 的映射 / 纯数字字符串都能迁移', () => {
    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, '46')
    expect(loadFolderTransparency()).toBe(45)

    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, '{"*":25,"list-1":70}')
    expect(loadFolderTransparency()).toBe(25)

    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, '{"list-1":70,"list-2":45}')
    expect(loadFolderTransparency()).toBe(70)

    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, '{"list-1":"abc"}')
    expect(loadFolderTransparency()).toBe(DEFAULT_FOLDER_TRANSPARENCY)

    localStorage.setItem(BOOK_LIST_FOLDER_STORAGE_KEY, '{bad json')
    expect(loadFolderTransparency()).toBe(DEFAULT_FOLDER_TRANSPARENCY)
  })
})

describe('书单文件夹样式', () => {
  it('默认是档案蓝，未知值回落默认', () => {
    expect(DEFAULT_FOLDER_STYLE).toBe('archive')
    expect(normalizeFolderStyle(undefined)).toBe('archive')
    expect(normalizeFolderStyle(null)).toBe('archive')
    expect(normalizeFolderStyle('')).toBe('archive')
    expect(normalizeFolderStyle('unknown')).toBe('archive')
    expect(normalizeFolderStyle(42)).toBe('archive')
    expect(normalizeFolderStyle('archive')).toBe('archive')
    expect(normalizeFolderStyle('glass')).toBe('glass')
  })

  it('兼容 JSON 字符串与旧对象形态', () => {
    expect(normalizeFolderStyle(JSON.stringify('glass'))).toBe('glass')
    expect(normalizeFolderStyle('"archive"')).toBe('archive')
    expect(normalizeFolderStyle({ style: 'glass' })).toBe('glass')
    expect(normalizeFolderStyle({ style: 'nope' })).toBe('archive')
  })

  it('提供两个样式选项，value 唯一', () => {
    expect(FOLDER_STYLE_OPTIONS.map(o => o.value)).toEqual(['archive', 'glass'])
    expect(FOLDER_STYLE_OPTIONS.every(o => o.label.length > 0)).toBe(true)
  })

  it('没存过时读取为档案蓝；保存后能读回', () => {
    expect(loadFolderStyle()).toBe('archive')
    saveFolderStyle('glass')
    expect(localStorage.getItem(FOLDER_STYLE_STORAGE_KEY)).toBe('"glass"')
    expect(loadFolderStyle()).toBe('glass')
    saveFolderStyle('archive')
    expect(loadFolderStyle()).toBe('archive')
  })

  it('坏数据回退默认', () => {
    localStorage.setItem(FOLDER_STYLE_STORAGE_KEY, '{bad json')
    expect(loadFolderStyle()).toBe('archive')
    localStorage.setItem(FOLDER_STYLE_STORAGE_KEY, '"nope"')
    expect(loadFolderStyle()).toBe('archive')
  })
})
