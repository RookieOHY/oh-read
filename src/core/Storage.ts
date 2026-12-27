/**
 * 本地存储层 —— 基于 IndexedDB
 *
 * 设计要点：
 * - 书籍文件以 Blob 存入 IndexedDB，由浏览器负责磁盘化存储与内存回收，
 *   应用进程里不会长期持有整本书的内容（内存优先约束）。
 * - 所有操作均为异步（Promise），UI 层不感知 IndexedDB 细节。
 * - 读写完成后立即 close()，避免连接长期占用。
 * - 列表查询（listBooks）只投影元数据字段，**不拉取文件本体**；
 *   阅读时用 getBook(id) 按需取完整记录。
 */

import type { BookMetaLite, BookRecord, TxtChapter, TxtChapterMeta } from './Book'
import { isUsableAnnotation, type Annotation } from './annotations'

/** 数据库名与版本（结构变更时递增 DB_VERSION 并在 onupgradeneeded 里做迁移） */
const DB_NAME = 'oread'
const DB_VERSION = 5
/** 书籍表名 */
const BOOK_STORE = 'books'
/** v3 的 TXT 整本缓存（v5 起只作为一次性迁移来源，不再写入） */
const TXT_CACHE_STORE = 'txtCache'
/** v5：TXT 元信息（每章标题 + 进度权重），不存正文 */
const TXT_META_STORE = 'txtMeta'
/** v5：TXT 每章正文（key = [hash, index]），按需读取 */
const TXT_CHAPTER_STORE = 'txtChapters'
/** 标注表（高亮 / 书签 / 笔记，key = 标注 id，按 hash 索引） */
const ANNOTATION_STORE = 'annotations'

/** 打开数据库（首次运行时自动建表） */
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    // 数据库首次创建 / 版本升级时触发，负责建表和索引
    // 统一逻辑：无论新建还是升级，都保证表与索引齐全
    request.onupgradeneeded = () => {
      const db = request.result
      const store = db.objectStoreNames.contains(BOOK_STORE)
        ? request.transaction!.objectStore(BOOK_STORE)
        : db.createObjectStore(BOOK_STORE, { keyPath: 'id' })
      // addedAt：按导入时间查询；hash：内容指纹去重
      if (!store.indexNames.contains('addedAt')) {
        store.createIndex('addedAt', 'addedAt')
      }
      if (!store.indexNames.contains('hash')) {
        store.createIndex('hash', 'hash', { unique: false })
      }
      // v3：TXT 章节缓存（避免每次打开全量重新切分）
      if (!db.objectStoreNames.contains(TXT_CACHE_STORE)) {
        db.createObjectStore(TXT_CACHE_STORE)
      }
      // v4：标注（高亮 / 书签 / 笔记）。keyPath=id，按 hash 建索引 ——
      // 列表按书读取、删书时按 hash 整批清理都走这个索引。
      if (!db.objectStoreNames.contains(ANNOTATION_STORE)) {
        const ann = db.createObjectStore(ANNOTATION_STORE, { keyPath: 'id' })
        ann.createIndex('hash', 'hash', { unique: false })
      }
      // v5：TXT 正文从「整本一条记录」拆成「每章一条」——
      // 整本缓存一读就是几十 MB 的 structured clone，内存优先约束下不可接受。
      if (!db.objectStoreNames.contains(TXT_META_STORE)) {
        db.createObjectStore(TXT_META_STORE, { keyPath: 'hash' })
      }
      if (!db.objectStoreNames.contains(TXT_CHAPTER_STORE)) {
        db.createObjectStore(TXT_CHAPTER_STORE, { keyPath: ['hash', 'index'] })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * 在事务里执行一次操作的小工具：完成后自动关库。
 *
 * 泛型约定：run 必须返回 IDBRequest<T>（IndexedDB 的所有操作都返回 request），
 * 事务完成后把 request.result 交给 postProcess 处理并 resolve。
 */
function withTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  postProcess?: (result: T) => T,
): Promise<T> {
  return openDB().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(BOOK_STORE, mode)
        const store = tx.objectStore(BOOK_STORE)
        const request = run(store)
        tx.oncomplete = () => {
          db.close()
          resolve(postProcess ? postProcess(request.result) : request.result)
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }),
  )
}

/** 在事务里执行一次操作的小工具（用于 books 之外的表，如 txtCache） */
function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDB().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode)
        const request = run(tx.objectStore(storeName))
        tx.oncomplete = () => {
          db.close()
          resolve(request.result)
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }),
  )
}

/** 新增一本书 */
export async function addBook(record: BookRecord): Promise<void> {
  await withTransaction('readwrite', store => store.add(record))
}

/**
 * 读取书架列表（轻量投影，不含文件本体；按导入时间倒序：最新导入的排最前）。
 * 注意：返回值里的 cover 仍是 Blob（书架封面显示需要），
 * IndexedDB 的 Blob 是磁盘 backed 对象，读取不会整块进内存。
 */
export async function listBooks(): Promise<BookMetaLite[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BOOK_STORE, 'readonly')
    const out: BookMetaLite[] = []
    const request = tx.objectStore(BOOK_STORE).openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        db.close()
        out.sort((a, b) => b.addedAt - a.addedAt)
        resolve(out)
        return
      }
      // 投影：只挑列表展示所需字段，file Blob 不进列表
      const r = cursor.value as BookRecord
      out.push({
        id: r.id,
        hash: r.hash,
        title: r.title,
        author: r.author,
        format: r.format,
        cover: r.cover,
        fileName: r.fileName,
        addedAt: r.addedAt,
        contentLength: r.contentLength,
        fileSize: r.fileSize ?? r.file?.size,
      })
      cursor.continue()
    }
    request.onerror = () => {
      db.close()
      reject(request.error)
    }
  })
}

/** 按完整记录读取一本书（阅读视图打开时用；含文件本体） */
export async function getBook(id: string): Promise<BookRecord | null> {
  const record = await withTransaction<BookRecord | undefined>('readonly', store => store.get(id))
  return record ?? null
}

/** 删除一本书 */
export async function deleteBook(id: string): Promise<void> {
  await withTransaction('readwrite', store => store.delete(id))
}

/** 按内容指纹查询一本书（导入去重用；不存在时返回 null） */
export async function getBookByHash(hash: string): Promise<BookRecord | null> {
  const list = await withTransaction<BookRecord[]>(
    'readonly',
    store => store.index('hash').getAll(hash),
    result => result,
  )
  return list?.[0] ?? null
}

// ---------------------------------------------------------------------------
// TXT 章节缓存（v5：元信息与正文分开存）
// ---------------------------------------------------------------------------

/**
 * 保存整本 TXT 切分结果：元信息 + 每章正文，单事务写入。
 *
 * 为什么按章拆开：老实现是 `store.put(chapters, hash)`，读缓存时要把整本
 * 正文 structured clone 回内存（24 MB 文件 ≈ 17 MB JS 字符串常驻），
 * 与「章节懒加载」的约束相悖。现在打开时只读元信息，正文用一章取一章。
 */
export async function saveTxtBook(hash: string, chapters: TxtChapter[]): Promise<void> {
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TXT_META_STORE, TXT_CHAPTER_STORE], 'readwrite')
    tx.objectStore(TXT_META_STORE).put({
      hash,
      chapters: chapters.map(chapter => ({
        title: chapter.title,
        size: Math.max(1, chapter.text.length + chapter.title.length),
      })),
    })
    const texts = tx.objectStore(TXT_CHAPTER_STORE)
    chapters.forEach((chapter, index) => texts.put({ hash, index, text: chapter.text }))
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    const fail = () => {
      db.close()
      reject(tx.error)
    }
    tx.onerror = fail
    tx.onabort = fail
  })
}

/** 读取 TXT 元信息（未切分过时返回 null） */
export async function loadTxtMeta(hash: string): Promise<TxtChapterMeta[] | null> {
  const record = await withStore<{ chapters: TxtChapterMeta[] } | undefined>(
    TXT_META_STORE,
    'readonly',
    store => store.get(hash),
  )
  return record?.chapters ?? null
}

/** 读取一章正文（按需；找不到返回 null） */
export async function loadTxtChapter(hash: string, index: number): Promise<string | null> {
  const record = await withStore<{ text: string } | undefined>(
    TXT_CHAPTER_STORE,
    'readonly',
    store => store.get([hash, index]),
  )
  return record?.text ?? null
}

/** 读取 v3/v4 的整本缓存（只用于迁移到按章存储） */
export async function loadTxtCache(hash: string): Promise<TxtChapter[] | null> {
  const cached = await withStore<TxtChapter[] | undefined>(
    TXT_CACHE_STORE,
    'readonly',
    store => store.get(hash),
  )
  return cached ?? null
}

/** 迁移完成后删掉整本缓存，别让同一本书在库里存两份 */
export async function dropTxtCache(hash: string): Promise<void> {
  await withStore(TXT_CACHE_STORE, 'readwrite', store => store.delete(hash))
}

/**
 * 删除一本书的 TXT 章节缓存（元信息 + 每章正文 + v3/v4 的整本旧记录）。
 *
 * 删书时必须调用：按章拆开后正文是 200 条独立记录，不清理的话文件从书架
 * 移除后几十 MB 正文还会永久留在库里。撤销删除不恢复缓存 —— 记录里有原始
 * 文件，重开时重新切分一次即可，比在撤销窗口里常驻整本正文划算。
 */
export async function clearTxtBook(hash: string): Promise<void> {
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TXT_META_STORE, TXT_CHAPTER_STORE, TXT_CACHE_STORE], 'readwrite')
    tx.objectStore(TXT_META_STORE).delete(hash)
    tx.objectStore(TXT_CACHE_STORE).delete(hash)
    // 键是 [hash, index]：用范围一次性删掉该书的全部章节，不用先读 key 列表
    tx.objectStore(TXT_CHAPTER_STORE).delete(IDBKeyRange.bound([hash, 0], [hash, Infinity]))
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    const fail = () => {
      db.close()
      reject(tx.error)
    }
    tx.onerror = fail
    tx.onabort = fail
  })
}

// ---------------------------------------------------------------------------
// 标注（高亮 / 书签 / 笔记）
// ---------------------------------------------------------------------------

/**
 * 写入一条标注（新增与更新同一个入口：id 已存在就覆盖）。
 * 用 put 而不是 add —— 改色、写笔记都是「同一条记录更新」。
 */
export async function putAnnotation(record: Annotation): Promise<void> {
  await withStore(ANNOTATION_STORE, 'readwrite', store => store.put(record))
}

/**
 * 读取某本书的全部标注。
 * 坏记录（缺 CFI / kind）在 isUsableAnnotation 里丢弃 ——
 * 它们无法绘制也无法跳转，留着只会让列表出现点不动的死条目。
 */
export async function listAnnotations(hash: string): Promise<Annotation[]> {
  const list = await withStore<Annotation[]>(
    ANNOTATION_STORE,
    'readonly',
    store => store.index('hash').getAll(hash),
  )
  return (list ?? []).filter(isUsableAnnotation)
}

/** 读取全部书的标注（设置页统计与备份导出用） */
export async function listAllAnnotations(): Promise<Annotation[]> {
  const list = await withStore<Annotation[]>(
    ANNOTATION_STORE,
    'readonly',
    store => store.getAll(),
  )
  return (list ?? []).filter(isUsableAnnotation)
}

/** 删除单条标注（改错、清笔记用） */
export async function deleteAnnotationRecord(id: string): Promise<void> {
  await withStore(ANNOTATION_STORE, 'readwrite', store => store.delete(id))
}

/**
 * 清空某本书的全部标注（删书时调用）。
 * 不能用 withStore：索引查询要在**同一个事务里**拿到 key 再逐个删，
 * 分两次开事务会有「查到 key 但事务已关」的竞态。
 */
export async function clearAnnotations(hash: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ANNOTATION_STORE, 'readwrite')
    const store = tx.objectStore(ANNOTATION_STORE)
    const request = store.index('hash').getAllKeys(hash)
    request.onsuccess = () => {
      // getAllKeys 已把结果物化成数组，遍历中删除是安全的
      for (const key of request.result) store.delete(key)
    }
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error)
    }
  })
}
