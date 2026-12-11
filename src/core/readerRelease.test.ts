/**
 * 退出阅读时的释放顺序与兜错
 *
 * 关注：
 *   1. 先 close / remove，再 book.destroy / dispose（revoke 时已无 iframe 在用）
 *   2. foliate 的 book 与 TXT 的 book 都覆盖（destroy / dispose）
 *   3. 任一步抛错不能挡住后面的步骤
 *   4. view 为空（打开失败）时安全返回
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { releaseReader, type ReleasableView } from './readerRelease'

function fakeView(order: string[]) {
  const book = {
    destroy: () => order.push('destroy'),
    dispose: () => order.push('dispose'),
  }
  const view: ReleasableView = {
    book,
    close: () => order.push('close'),
    remove: () => order.push('remove'),
  }
  return view
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('releaseReader', () => {
  it('按 close → remove → destroy → dispose 的顺序释放', () => {
    const order: string[] = []
    releaseReader(fakeView(order))
    expect(order).toEqual(['close', 'remove', 'destroy', 'dispose'])
  })

  it('EPUB 没有 dispose、TXT 没有 destroy 时只调存在的方法', () => {
    const order: string[] = []
    releaseReader({ book: { destroy: () => order.push('destroy') }, close: () => order.push('close') })
    expect(order).toEqual(['close', 'destroy'])

    const txtOrder: string[] = []
    releaseReader({ book: { dispose: () => txtOrder.push('dispose') }, close: () => txtOrder.push('close') })
    expect(txtOrder).toEqual(['close', 'dispose'])
  })

  it('某一步抛错时继续释放后面的资源', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const order: string[] = []
    const view: ReleasableView = {
      book: { destroy: () => order.push('destroy') },
      close: () => {
        throw new Error('renderer already gone')
      },
      remove: () => order.push('remove'),
    }
    expect(() => releaseReader(view)).not.toThrow()
    expect(order).toEqual(['remove', 'destroy'])
  })

  it('view 为空时安全返回', () => {
    expect(() => releaseReader(null)).not.toThrow()
    expect(() => releaseReader(undefined)).not.toThrow()
  })
})
