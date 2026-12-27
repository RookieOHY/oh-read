/**
 * 备份导出 / 恢复的编排层：localStorage 偏好 + IndexedDB 标注。
 * 不包含书籍文件本体（Blob 体积大、也不适合走 JSON）。
 */

import { applyPreferences, buildBackup, collectPreferences, type BackupFile } from '../core/backup'
import { listAllAnnotations, putAnnotation } from '../core/Storage'

/** 汇总当前数据并生成备份对象 */
export async function createBackup(): Promise<BackupFile> {
  const preferences = collectPreferences(localStorage)
  const annotations = await listAllAnnotations()
  return buildBackup(preferences, annotations)
}

/** 把备份写回本机：偏好覆盖同名键，标注按 id 覆盖写入 */
export async function restoreBackup(backup: BackupFile): Promise<{ preferences: number; annotations: number }> {
  const preferences = applyPreferences(backup, localStorage)
  let annotations = 0
  for (const annotation of backup.annotations) {
    await putAnnotation(annotation)
    annotations++
  }
  return { preferences, annotations }
}

/** 触发浏览器下载（导出文件名带日期时间） */
export function downloadBackup(backup: BackupFile): void {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `oread-backup-${stamp}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 交给浏览器发起下载后立即释放 object URL（内存优先）
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
