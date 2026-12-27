/**
 * 快捷键：事件解析 + 双通道去重
 *
 * 为什么需要去重：
 *   命令同时挂在「原生菜单 accelerator」和「JS keydown」两条通道上——
 *   原生菜单负责在菜单栏显示 ⌘O 之类的提示，并且不受焦点在书页 iframe 里的影响；
 *   JS keydown 负责浏览器预览（没有原生菜单）以及个别焦点场景的兜底。
 *   某些情况下同一次按键会先后命中两条通道，若不去重，
 *   「切换侧边栏」这类开关动作会被执行两次（等于没按）。
 *   这里用「同一动作 300ms 内只执行一次」把两条通道收敛成一次语义动作。
 */

/** 目前支持的全局动作（与原生菜单项一一对应） */
export type ShortcutAction = 'import' | 'sidebar' | 'toc' | 'settings'

/** 去重窗口：短于人手连按间隔，又足够覆盖两条通道的派发时差 */
const DEDUPE_MS = 300

/** 解析键盘事件 → 动作；只认 Cmd/Ctrl 组合，避免与普通输入冲突 */
export function shortcutFromEvent(e: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}): ShortcutAction | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null
  const key = e.key.toLowerCase()
  if (key === 'o' && !e.shiftKey) return 'import'
  if (e.key === '\\' && !e.shiftKey) return 'sidebar'
  if (key === 't' && e.shiftKey) return 'toc'
  if (key === ',' && !e.shiftKey) return 'settings'
  return null
}

const lastRun = new Map<ShortcutAction, number>()

/**
 * 执行一次动作；若同一动作刚在去重窗口内执行过则跳过。
 * @returns 是否真的执行了（false = 被去重吞掉）
 */
export function runShortcutOnce(
  action: ShortcutAction,
  run: () => void,
  now: number = Date.now(),
): boolean {
  const prev = lastRun.get(action)
  if (prev != null && now - prev < DEDUPE_MS) return false
  lastRun.set(action, now)
  run()
  return true
}

/** 清空去重记录（测试用） */
export function resetShortcutGate(): void {
  lastRun.clear()
}
