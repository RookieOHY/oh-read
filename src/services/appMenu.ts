/**
 * 原生菜单栏（macOS）
 *
 * 为什么要有它：
 *   标题栏图标精简后，命令的「家」搬到菜单栏——这是 macOS 的惯例
 *   （菜单栏承载完整命令 + 快捷键提示，工具栏只是可选加速器）。
 *   原生 accelerator 由系统派发，不受焦点在书页 iframe 里的影响，
 *   比纯 JS keydown 稳；JS 侧仍保留一份 keydown 兜底（见 core/shortcuts 的去重）。
 *
 * 注意：
 *   - 「编辑」子菜单必须保留（拷贝/粘贴/全选等预定义项），
 *     否则 WKWebView 里选中文字复制、⌘A 全选会失效。
 *   - 菜单实体活在 Rust 侧，前端只持有句柄：必须一直持有引用，
 *     卸载时 close() 释放。
 *   - 只在 Tauri 环境安装；浏览器预览返回 null（走 JS keydown）。
 */

import { runShortcutOnce } from '../core/shortcuts'
import type { Menu } from '@tauri-apps/api/menu'

/** 菜单项触发的动作（由 App 提供实现） */
export interface AppMenuHandlers {
  onImport: () => void
  onToggleSidebar: () => void
  onToggleToc: () => void
  onBackToLibrary: () => void
  onOpenSettings: () => void
  onShowShortcuts: () => void
}

/** 影响菜单文案/可用性的界面状态 */
export interface AppMenuState {
  sidebarOpen: boolean
  reading: boolean
}

export interface AppMenuHandle {
  /** 状态变化时同步文案与可用性 */
  update: (state: AppMenuState) => void
  /** 释放菜单资源 */
  dispose: () => void
}

/** 是否运行在 Tauri 原生窗口里 */
export function isTauri(): boolean {
  return '__TAURI_INTERNALS__' in window
}

/** 侧边栏菜单项文案：macOS 惯例用「显示/隐藏」而不是「切换」 */
function sidebarText(open: boolean): string {
  return open ? '隐藏侧边栏' : '显示侧边栏'
}

/**
 * 安装应用菜单。非 Tauri 环境返回 null。
 * 动态 import：菜单 API 只在原生窗口用得上，不拖累浏览器预览的启动体积。
 */
export async function installAppMenu(
  handlers: AppMenuHandlers,
  initial: AppMenuState,
): Promise<AppMenuHandle | null> {
  if (!isTauri()) return null

  const { Menu, MenuItem, Submenu, PredefinedMenuItem } = await import('@tauri-apps/api/menu')
  const sep = () => PredefinedMenuItem.new({ item: 'Separator' })

  // ── 应用菜单（macOS 要求第一个子菜单是应用自身） ──
  const appSubmenu = await Submenu.new({
    text: 'oread',
    items: [
      await PredefinedMenuItem.new({ item: { About: null }, text: '关于 oread' }),
      await sep(),
      await MenuItem.new({
        id: 'settings',
        text: '设置…',
        accelerator: 'CmdOrCtrl+,',
        action: () => runShortcutOnce('settings', handlers.onOpenSettings),
      }),
      await sep(),
      await PredefinedMenuItem.new({ item: 'Services' }),
      await sep(),
      await PredefinedMenuItem.new({ item: 'Hide', text: '隐藏 oread' }),
      await PredefinedMenuItem.new({ item: 'HideOthers', text: '隐藏其他' }),
      await PredefinedMenuItem.new({ item: 'ShowAll', text: '显示全部' }),
      await sep(),
      await PredefinedMenuItem.new({ item: 'Quit', text: '退出 oread' }),
    ],
  })

  // ── 文件 ──
  const backItem = await MenuItem.new({
    id: 'back',
    text: '返回书架',
    enabled: initial.reading,
    action: () => handlers.onBackToLibrary(),
  })
  const fileSubmenu = await Submenu.new({
    text: '文件',
    items: [
      await MenuItem.new({
        id: 'import',
        text: '导入书籍…',
        accelerator: 'CmdOrCtrl+O',
        action: () => runShortcutOnce('import', handlers.onImport),
      }),
      await sep(),
      backItem,
      await PredefinedMenuItem.new({ item: 'CloseWindow', text: '关闭窗口' }),
    ],
  })

  // ── 编辑（必须保留：WKWebView 的复制/粘贴/全选依赖这些预定义项） ──
  const editSubmenu = await Submenu.new({
    text: '编辑',
    items: [
      await PredefinedMenuItem.new({ item: 'Undo', text: '撤销' }),
      await PredefinedMenuItem.new({ item: 'Redo', text: '重做' }),
      await sep(),
      await PredefinedMenuItem.new({ item: 'Cut', text: '剪切' }),
      await PredefinedMenuItem.new({ item: 'Copy', text: '拷贝' }),
      await PredefinedMenuItem.new({ item: 'Paste', text: '粘贴' }),
      await PredefinedMenuItem.new({ item: 'SelectAll', text: '全选' }),
    ],
  })

  // ── 显示 ──
  const sidebarItem = await MenuItem.new({
    id: 'sidebar',
    text: sidebarText(initial.sidebarOpen),
    accelerator: 'CmdOrCtrl+Backslash',
    action: () => runShortcutOnce('sidebar', handlers.onToggleSidebar),
  })
  const tocItem = await MenuItem.new({
    id: 'toc',
    text: '目录',
    accelerator: 'CmdOrCtrl+Shift+T',
    enabled: initial.reading,
    action: () => runShortcutOnce('toc', handlers.onToggleToc),
  })
  const viewSubmenu = await Submenu.new({
    text: '显示',
    items: [
      sidebarItem,
      tocItem,
      await sep(),
      await PredefinedMenuItem.new({ item: 'Fullscreen', text: '进入全屏幕' }),
    ],
  })

  // ── 窗口 ──
  const windowSubmenu = await Submenu.new({
    text: '窗口',
    items: [
      await PredefinedMenuItem.new({ item: 'Minimize', text: '最小化' }),
      await PredefinedMenuItem.new({ item: 'Maximize', text: '缩放' }),
      await sep(),
      await PredefinedMenuItem.new({ item: 'BringAllToFront', text: '全部置于前面' }),
    ],
  })

  // ── 帮助（图标精简后，快捷键在这里可查） ──
  const helpSubmenu = await Submenu.new({
    text: '帮助',
    items: [
      await MenuItem.new({
        id: 'shortcuts',
        text: '键盘快捷键',
        action: () => handlers.onShowShortcuts(),
      }),
    ],
  })

  const menu: Menu = await Menu.new({
    items: [appSubmenu, fileSubmenu, editSubmenu, viewSubmenu, windowSubmenu, helpSubmenu],
  })
  const previous = await menu.setAsAppMenu()
  await previous?.close()

  return {
    update(state) {
      // 文案/可用性同步是「尽力而为」：失败不该打断界面
      void sidebarItem.setText(sidebarText(state.sidebarOpen)).catch(() => {})
      void backItem.setEnabled(state.reading).catch(() => {})
      void tocItem.setEnabled(state.reading).catch(() => {})
    },
    dispose() {
      void menu.close().catch(() => {})
    },
  }
}

/** 帮助菜单里展示的快捷键一览（与菜单 accelerator 保持一致） */
export const SHORTCUT_HINT = '⌘O 导入 · ⌘\\ 侧边栏 · ⌘, 设置 · ⌘⇧T 目录 · Esc 返回书架'
