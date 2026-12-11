/**
 * 退出阅读时的资源释放 —— 内存优先约束的收口点
 *
 * 为什么单独一个文件：释放步骤多、顺序有讲究，而且任何一步抛错都不能
 * 挡住后面的步骤；散在 React 的 cleanup 里既难验证也容易漏。这里只做
 * 纯函数式的「按序调用 + 各自兜错」，方便单测。
 */

/** foliate 的 book（EPUB / CBZ / FB2）与我们的 TXT book 都落在这两个方法上 */
export interface ReleasableBook {
  /** foliate Loader 的缓存：revoke 剩余章节 / 插图的 object URL */
  destroy?: () => void
  /** TextProvider 自建 book：revoke 全部章节 blob URL */
  dispose?: () => void
}

/** ReaderView 里 foliate-view 的最小接口（只用到销毁相关的成员） */
export interface ReleasableView {
  book?: ReleasableBook | null
  /** 销毁渲染器；当前章节的 `section.unload()` 在这里发生 */
  close?: () => void
  /** 把 foliate-view 元素从 DOM 摘掉 */
  remove?: () => void
}

/** 单步兜错：失败只记日志，继续后面的释放 */
function attempt(step: string, run: () => void): void {
  try {
    run()
  } catch (err) {
    console.warn(`阅读器释放失败（${step}）：`, err)
  }
}

/**
 * 释放顺序：
 *   1. `view.close()`  —— 销毁渲染器，当前章节的 unload 由 paginator 触发
 *   2. `view.remove()` —— 摘掉 foliate-view，iframe 随之销毁
 *   3. `book.destroy()` —— EPUB / CBZ 的 Loader 缓存里还留着其他章节与插图
 *   4. `book.dispose()` —— TXT 自建 book 的章节 blob URL
 *
 * 先渲染器后 book：revoke 时已没有 iframe 在用这些 URL。
 * 不能只依赖 `view.close()`：它只 unload 当前章节，不碰 book 自己的缓存，
 * 图片多的书退出后还能留下几十 MB 的 Blob。
 */
export function releaseReader(view: ReleasableView | null | undefined): void {
  if (!view) return
  const book = view.book ?? null
  attempt('close', () => view.close?.())
  attempt('remove', () => view.remove?.())
  if (!book) return
  attempt('destroy', () => book.destroy?.())
  attempt('dispose', () => book.dispose?.())
}
