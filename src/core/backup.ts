/**
 * 偏好备份：把 localStorage 里的 oread.* 偏好 + IndexedDB 里的标注
 * 打包成一份带版本号的 JSON（不含书籍文件本体）。
 *
 * 导出 / 导入都只覆盖「同名条目」，不会清掉备份里没有的偏好或标注；
 * 解析时严格校验结构与版本，坏文件给出明确错误而不是半途写坏数据。
 */

import { isUsableAnnotation, type Annotation } from './annotations'

export const BACKUP_APP = 'oread'
export const BACKUP_VERSION = 1
/** 备份覆盖的 localStorage 键前缀（排版 / 版式 / 视图 / 置顶 / 进度 / 统计 / 侧栏） */
export const PREFERENCE_PREFIX = 'oread.'

export interface BackupFile {
  app: typeof BACKUP_APP
  version: number
  exportedAt: string
  preferences: Record<string, string>
  annotations: Annotation[]
}

export interface BackupSummary {
  preferenceCount: number
  progressCount: number
  statsKeyCount: number
  annotationCount: number
  bookmarkCount: number
}

type StorageLike = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>

/** 收集当前 localStorage 里所有 oread.* 偏好（值原样保存为字符串） */
export function collectPreferences(storage: StorageLike): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key || !key.startsWith(PREFERENCE_PREFIX)) continue
    const value = storage.getItem(key)
    if (value != null) out[key] = value
  }
  return out
}

export function buildBackup(
  preferences: Record<string, string>,
  annotations: readonly Annotation[],
  now: number = Date.now(),
): BackupFile {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    preferences: { ...preferences },
    annotations: annotations.filter(isUsableAnnotation).map(a => ({ ...a })),
  }
}

/** 校验并收敛备份文件；失败抛出可直接展示给用户的中文错误 */
export function parseBackup(raw: unknown): BackupFile {
  if (!raw || typeof raw !== 'object') throw new Error('备份文件不是有效的 JSON 对象')
  const data = raw as Partial<BackupFile>
  if (data.app !== BACKUP_APP) throw new Error('这不是 oread 的备份文件')
  if (typeof data.version !== 'number' || !Number.isInteger(data.version)) {
    throw new Error('备份文件缺少版本号')
  }
  if (data.version > BACKUP_VERSION) {
    throw new Error(`备份来自更新版本的 oread（v${data.version}），请先升级应用`)
  }
  if (!data.preferences || typeof data.preferences !== 'object' || Array.isArray(data.preferences)) {
    throw new Error('备份文件缺少偏好数据')
  }
  const preferences: Record<string, string> = {}
  for (const [key, value] of Object.entries(data.preferences)) {
    if (!key.startsWith(PREFERENCE_PREFIX) || typeof value !== 'string') continue
    preferences[key] = value
  }
  if (!Array.isArray(data.annotations)) throw new Error('备份文件缺少标注数据')
  const annotations = data.annotations.filter(isUsableAnnotation)
  return {
    app: BACKUP_APP,
    version: data.version,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date(0).toISOString(),
    preferences,
    annotations,
  }
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  const keys = Object.keys(backup.preferences)
  return {
    preferenceCount: keys.length,
    progressCount: keys.filter(key => key.startsWith('oread.progress.')).length,
    statsKeyCount: keys.filter(key => key.startsWith('oread.stats.')).length,
    annotationCount: backup.annotations.length,
    bookmarkCount: backup.annotations.filter(a => a.kind === 'bookmark').length,
  }
}

/** 把备份里的偏好写回 localStorage（只覆盖同名键）；返回写入数量 */
export function applyPreferences(backup: BackupFile, storage: StorageLike): number {
  let count = 0
  for (const [key, value] of Object.entries(backup.preferences)) {
    if (!key.startsWith(PREFERENCE_PREFIX)) continue
    try {
      storage.setItem(key, value)
      count++
    } catch (err) {
      console.warn('偏好写入失败：', key, err)
    }
  }
  return count
}
