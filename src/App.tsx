/**
 * 应用外壳 + 书架页
 *
 * 结构：
 *   标题栏（原生交通灯 + 侧边栏切换 + 工具按钮）
 *   侧边栏（书架 / 书单 / 读树 / 随记 / 统计 / 设置）
 *   主内容区（书架网格 或 各页占位）
 *   阅读视图（readingBook 非空时覆盖整个工作区）
 *
 * 导入途径：
 *   1. 工具栏「添加」按钮 → 系统文件选择器
 *   2. 把文件直接拖进窗口（任意位置）
 *
 * 数据流：
 *   书架列表 = listBooks() 的轻量投影（不含文件 Blob）；
 *   点开书 = getBook(id) 取完整记录 → 进入阅读视图。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BookMetaLite, BookRecord } from './core/Book'
import { getBook, listBooks } from './core/Storage'
import { formatError } from './core/errors'
import { loadSidebarIconStyle, type SidebarIconStyle } from './core/sidebarIconStyle'
import {
  applyUiStyle,
  loadPixelPalette,
  loadUiStyle,
  savePixelPalette,
  saveUiStyle,
  type PixelPalette,
  type UiStyle,
} from './core/uiStyle'
import { importFiles, summarizeImport, type ImportResult } from './services/importService'
import { removeBook, restoreBooks, type PendingDelete } from './services/deleteService'
import { installAppMenu, type AppMenuHandle } from './services/appMenu'
import { runShortcutOnce, shortcutFromEvent } from './core/shortcuts'
import Library from './components/Library'
import BookLists from './components/BookLists'
import AddToListModal from './components/BookLists/AddToListModal'
import Settings, { type SettingsTab } from './components/Settings'
import Stats from './components/Stats'
import ReadingTree from './components/ReadingTree'
import Notes from './components/Notes'
import ReaderView from './components/Reader/ReaderView'
import Toast, { toastDuration, type ToastState } from './components/Toast'
import InkIllustration from './components/InkIllustration'
import { Icon } from './components/Icons'

const NAV_ITEMS: { id: string; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'library', label: '书架', icon: 'books' },
  { id: 'lists', label: '书单', icon: 'lists' },
  { id: 'tree', label: '读树', icon: 'tree' },
  { id: 'notes', label: '随记', icon: 'notes' },
  { id: 'stats', label: '统计', icon: 'stats' },
]

/** 非书架页的占位文案 */
const PLACEHOLDERS: Record<string, { title: string; hint: string }> = {
  settings: { title: '设置', hint: '外观、存储与快捷键设置' },
}

/** 侧边栏导航图标：手作徽章风格带 26px 陶面圆盘，经典线性保持原样 */
function SidebarNavIcon({
  name,
  style,
}: {
  name: Parameters<typeof Icon>[0]['name']
  style: SidebarIconStyle
}) {
  if (style === 'crafted') {
    return (
      <span className="nav-icon" aria-hidden="true">
        <Icon name={name} variant="crafted" />
      </span>
    )
  }
  return <Icon name={name} />
}

export default function App() {
  const [active, setActive] = useState('library')
  /** 书架数据（listBooks 的轻量投影，不含文件 Blob） */
  const [books, setBooks] = useState<BookMetaLite[]>([])
  /** 拖拽文件悬停时的全屏提示 */
  const [dragOver, setDragOver] = useState(false)
  /**
   * 侧边栏开合状态：默认收起（首次启动只有标题栏 + 内容区），
   * 用户切换后写入 localStorage 记住偏好。
   */
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(
    () => localStorage.getItem('oread.sidebarOpen') === 'true',
  )
  /** 侧边栏图标风格：经典线性 / 手作徽章（在设置页切换，侧边栏即时生效） */
  const [sidebarIconStyle, setSidebarIconStyle] = useState<SidebarIconStyle>(() =>
    loadSidebarIconStyle(),
  )
  /** 界面风格：像素（默认）/ 经典，以及像素风配色（松绿 / 紫墨） */
  const [uiStyle, setUiStyle] = useState<UiStyle>(() => loadUiStyle())
  const [pixelPalette, setPixelPalette] = useState<PixelPalette>(() => loadPixelPalette())
  /** 底部轻量提示（info=导入汇总 3 秒 / undo=删除撤销 8 秒） */
  const [toast, setToast] = useState<ToastState | null>(null)
  /**
   * 当前正在阅读的书（完整记录，含文件本体；进入阅读时按 id 从库里取）。
   * 方案 B（独立原生窗口）的替换点见 core/readerLauncher.ts。
   */
  const [readingBook, setReadingBook] = useState<BookRecord | null>(null)
  /** 从读树划线进入时要精确定位的 CFI；null = 按上次进度打开 */
  const [readerCfi, setReaderCfi] = useState<string | null>(null)
  /** 阅读视图的目录抽屉开关（提升到 App：原生菜单 ⌘⇧T 也要能切换它） */
  const [tocOpen, setTocOpen] = useState(false)
  /** 设置页当前分段（原生菜单「键盘快捷键」可直接落到快捷键分段） */
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  /**
   * 软删除暂存区：被删除的书籍记录暂存（与 undo toast 同生命周期）。
   * 记录已从数据库移除，撤销窗口内若不恢复，超时后 Blob 由垃圾回收，
   * 数据彻底丢失（内存优先：暂存的是引用，不留副本）。
   */
  const pendingDeleteRef = useRef<PendingDelete[]>([])
  /** 书架多选「分组」的待加入书籍；非空时显示「添加到书单」弹窗 */
  const [groupTargets, setGroupTargets] = useState<BookMetaLite[] | null>(null)
  /** 隐藏的文件选择 input */
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 界面风格通过 html 的 data 属性驱动 pixel.css，切换即时生效
  useEffect(() => {
    applyUiStyle(uiStyle, pixelPalette)
  }, [uiStyle, pixelPalette])

  const changeUiStyle = useCallback((next: UiStyle) => {
    setUiStyle(next)
    saveUiStyle(next)
  }, [])

  const changePixelPalette = useCallback((next: PixelPalette) => {
    setPixelPalette(next)
    savePixelPalette(next)
  }, [])

  // 原生窗口里隐藏 Web 版模拟交通灯，改用系统交通灯（外观跟随系统）
  useEffect(() => {
    if ('__TAURI_INTERNALS__' in window) document.documentElement.classList.add('tauri')
  }, [])

  // 首次挂载时加载书架
  useEffect(() => {
    listBooks().then(setBooks)
  }, [])

  // toast 自动消失：undo 与导入提示的驻留时长不同（见 toastDuration）；
  // 超时同时放弃撤销窗口（软删除的记录此时真正丢弃）
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      pendingDeleteRef.current = []
      setToast(null)
    }, toastDuration(toast))
    return () => clearTimeout(timer)
  }, [toast])

  /** 导入文件（管线见 importService）：完成后刷新书架并汇总结果 */
  const handleImport = useCallback(async (fileList: FileList | File[]) => {
    const result: ImportResult = await importFiles(fileList)
    setBooks(await listBooks())
    const text = summarizeImport(result)
    // 有失败时归入 info 语义（无撤销），否则与之前一致
    setToast({ kind: 'info', text })
  }, [])

  // 全窗口拖拽导入：dragover 持续触发显示蒙层，drop 导入，dragleave（离开窗口）隐藏蒙层
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault()
      setDragOver(true)
    }
    const onDragLeave = (e: DragEvent) => {
      // relatedTarget 为空说明指针已离开窗口，避免子元素间移动导致闪烁
      if (!e.relatedTarget) setDragOver(false)
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      if (e.dataTransfer?.files.length) void handleImport(e.dataTransfer.files)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [handleImport])

  /**
   * 软删除一本书：从库中移除 + 暂存待撤销（不弹确认框，误删可撤销找回）。
   * 同时清理该书的阅读进度（按 hash 关联）。
   */
  const handleDelete = useCallback((book: BookMetaLite) => {
    void (async () => {
      try {
        // 管线见 deleteService：先取完整记录再删除，保留进度快照供撤销恢复
        const pending = await removeBook(book)
        pendingDeleteRef.current.push(pending)
        const count = pendingDeleteRef.current.length
        setBooks(await listBooks())
        // 连续删除多本时批量表述；toast 显示撤销按钮
        setToast({
          kind: 'undo',
          text: count > 1 ? `已删除 ${count} 本` : `已删除《${book.title}》`,
        })
      } catch (err) {
        // 失败原因直接显示出来，方便定位
        console.error('删除失败：', err)
        setToast({ kind: 'info', text: `删除失败：${formatError(err)}` })
      }
    })()
  }, [])

  /** 撤销删除：把暂存的记录原样写回数据库（id/进度/封面全部保留） */
  const handleUndoDelete = useCallback(() => {
    void (async () => {
      try {
        const pending = pendingDeleteRef.current
        pendingDeleteRef.current = []
        // 原样写回完整记录（含 file Blob）+ 进度快照，见 deleteService
        await restoreBooks(pending)
        setBooks(await listBooks())
        setToast(null)
      } catch (err) {
        console.error('撤销失败：', err)
        setToast({ kind: 'info', text: `撤销失败：${formatError(err)}` })
      }
    })()
  }, [])

  /** 分组动作：打开「添加到书单」弹窗，把选中的书加入已有或新建的书单 */
  const handleGroup = useCallback((targets: BookMetaLite[]) => {
    if (targets.length > 0) setGroupTargets(targets)
  }, [])

  /** 点击书籍：取完整记录后进入阅读视图（方案 A 入口；方案 B 见 core/readerLauncher.ts） */
  const handleOpen = useCallback(async (book: BookMetaLite, cfi?: string) => {
    const record = await getBook(book.id)
    if (!record) {
      // 极端场景：书架列表与库不同步（如数据被手动清掉）
      setToast({ kind: 'info', text: `无法打开《${book.title}》，书籍数据不存在` })
      setBooks(await listBooks())
      return
    }
    setReaderCfi(cfi?.trim() || null)
    setReadingBook(record)
  }, [])

  /** 退出阅读视图，回到书架（进度补写在 ReaderView 卸载时统一处理） */
  const closeReader = useCallback(() => {
    setReadingBook(null)
    setReaderCfi(null)
    setTocOpen(false)
  }, [])

  /** 打开设置页：从阅读视图进来时先退出阅读（卸载 cleanup 会补写进度） */
  const openSettings = useCallback(
    (tab?: SettingsTab) => {
      if (tab) setSettingsTab(tab)
      setReadingBook(null)
      setReaderCfi(null)
      setTocOpen(false)
      setActive('settings')
    },
    [],
  )

  /** 切换侧边栏并记住偏好 */
  const toggleSidebar = useCallback(() => {
    setSidebarOpen(open => {
      localStorage.setItem('oread.sidebarOpen', String(!open))
      return !open
    })
  }, [])

  /** 原生菜单句柄（浏览器预览为 null） */
  const menuRef = useRef<AppMenuHandle | null>(null)
  /** 最新界面状态：安装菜单时取初值，避免把状态写进安装 effect 的依赖 */
  const menuStateRef = useRef({ sidebarOpen, reading: readingBook != null })

  // 安装原生菜单栏（命令 + 快捷键提示的「家」，标题栏图标因此可以精简）
  useEffect(() => {
    let cancelled = false
    let handle: AppMenuHandle | null = null
    void installAppMenu(
      {
        onImport: () => fileInputRef.current?.click(),
        onToggleSidebar: toggleSidebar,
        onToggleToc: () => setTocOpen(open => !open),
        onBackToLibrary: closeReader,
        onOpenSettings: () => openSettings(),
        onShowShortcuts: () => openSettings('shortcuts'),
      },
      menuStateRef.current,
    ).then(installed => {
      // StrictMode 下安装可能晚于清理到达：此时直接释放，避免留下两份菜单
      if (cancelled) {
        installed?.dispose()
        return
      }
      handle = installed
      menuRef.current = installed
    })
    return () => {
      cancelled = true
      handle?.dispose()
      menuRef.current = null
    }
  }, [toggleSidebar, closeReader, openSettings])

  // 界面状态 → 菜单文案/可用性（显示/隐藏侧边栏、目录与返回书架的启用态）
  useEffect(() => {
    menuStateRef.current = { sidebarOpen, reading: readingBook != null }
    menuRef.current?.update(menuStateRef.current)
  }, [sidebarOpen, readingBook])

  // JS 快捷键兜底：浏览器预览没有原生菜单；原生环境下与菜单 accelerator
  // 通过 runShortcutOnce 去重，保证一次按键只产生一次语义动作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutFromEvent(e)
      if (!action) return
      // 目录只在阅读视图有意义
      if (action === 'toc' && !readingBook) return
      e.preventDefault()
      runShortcutOnce(action, () => {
        if (action === 'import') fileInputRef.current?.click()
        else if (action === 'sidebar') toggleSidebar()
        else if (action === 'settings') openSettings()
        else setTocOpen(open => !open)
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readingBook, toggleSidebar, openSettings])

  return (
    <div className="app">
      {/* 隐藏的文件选择器：accept 与实际支持的格式一致，multiple 支持一次选多本 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,.txt,.cbz"
        multiple
        hidden
        onChange={e => {
          if (e.target.files?.length) void handleImport(e.target.files)
          // 清空 value，保证同一文件可以重复选择
          e.target.value = ''
        }}
      />

      {/*
       * 书架标题栏：只留「侧边栏」与「添加」两个高频入口。
       * 搜索占位已移除（等书内搜索一起做）；其余命令都在原生菜单栏 + 快捷键。
       * 阅读视图不渲染这条标题栏——reader-bar 自己顶到窗口上沿承载交通灯。
       */}
      {!readingBook && (
        <header className="titlebar" data-tauri-drag-region>
          <div className="traffic-lights" data-tauri-drag-region aria-hidden="true">
            <span className="dot close" />
            <span className="dot minimize" />
            <span className="dot maximize" />
          </div>
          {/* 侧边栏切换按钮：macOS 惯例放在标题栏最左侧（交通灯之后） */}
          <div className="toolbar-left">
            <button
              className={`tool-btn ${sidebarOpen ? 'active' : ''}`}
              title={`${sidebarOpen ? '隐藏' : '显示'}侧边栏 (⌘\\)`}
              aria-label={sidebarOpen ? '隐藏侧边栏' : '显示侧边栏'}
              onClick={toggleSidebar}
            >
              <Icon name="sidebar" />
            </button>
          </div>
          <div className="toolbar">
            <button
              className="tool-btn"
              title="添加书籍 (⌘O)"
              aria-label="添加书籍"
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="plus" />
            </button>
          </div>
        </header>
      )}

      {/* 阅读视图：覆盖整个工作区（reader-bar 顶到窗口上沿，交通灯落在它里面） */}
      {readingBook ? (
        <ReaderView
          book={readingBook}
          initialCfi={readerCfi}
          onBack={closeReader}
          tocOpen={tocOpen}
          onTocOpenChange={setTocOpen}
          onNotify={text => setToast({ kind: 'info', text })}
        />
      ) : (
        <div className={`workspace ${sidebarOpen ? '' : 'no-sidebar'}`}>
          <aside className="sidebar" data-icon-style={sidebarIconStyle}>
            <div className="sidebar-brand">
              <img
                className="sidebar-brand-icon"
                src="/logo-e-solid.svg"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span>oread</span>
            </div>
            <nav className="sidebar-nav" aria-label="主导航">
              {NAV_ITEMS.map(item => (
                <button
                  key={item.id}
                  className={`nav-item ${active === item.id ? 'active' : ''}`}
                  aria-current={active === item.id ? 'page' : undefined}
                  onClick={() => setActive(item.id)}
                >
                  <SidebarNavIcon name={item.icon} style={sidebarIconStyle} />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="sidebar-bottom">
              <button
                className={`nav-item ${active === 'settings' ? 'active' : ''}`}
                aria-current={active === 'settings' ? 'page' : undefined}
                onClick={() => setActive('settings')}
              >
                <SidebarNavIcon name="settings" style={sidebarIconStyle} />
                <span>设置</span>
              </button>
            </div>
          </aside>

          <main className="content">
            {active === 'library' ? (
              books.length > 0 ? (
                <Library
                  books={books}
                  onOpen={handleOpen}
                  onDelete={handleDelete}
                  onGroup={handleGroup}
                  onNotify={text => setToast({ kind: 'info', text })}
                />
              ) : (
                <div className="empty-state empty-state--ink ink-empty-panel">
                  <InkIllustration name="library" />
                  <h1 className="ink-empty-title">书架还是空的</h1>
                  <p className="ink-empty-copy">
                    把书籍拖到这里，或按 <kbd>⌘O</kbd> 导入第一本。
                  </p>
                  <button
                    type="button"
                    className="empty-state-cta"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Icon name="plus" size={15} />
                    <span>导入第一本书</span>
                  </button>
                </div>
              )
            ) : active === 'lists' ? (
              <BookLists books={books} onOpen={handleOpen} />
            ) : active === 'tree' ? (
              <ReadingTree
                books={books}
                onOpenBook={handleOpen}
                onGoLibrary={() => setActive('library')}
                onNotify={text => setToast({ kind: 'info', text })}
              />
            ) : active === 'notes' ? (
              <Notes
                books={books}
                onGoLibrary={() => setActive('library')}
                onNotify={text => setToast({ kind: 'info', text })}
              />
            ) : active === 'stats' ? (
              <Stats />
            ) : active === 'settings' ? (
              <Settings
                books={books}
                tab={settingsTab}
                sidebarIconStyle={sidebarIconStyle}
                onSidebarIconStyleChange={setSidebarIconStyle}
                uiStyle={uiStyle}
                onUiStyleChange={changeUiStyle}
                pixelPalette={pixelPalette}
                onPixelPaletteChange={changePixelPalette}
                onNotify={text => setToast({ kind: 'info', text })}
              />
            ) : (
              (() => {
                const current = PLACEHOLDERS[active] ?? PLACEHOLDERS.settings
                return (
                  <div className="empty-state">
                    <h1>{current.title}</h1>
                    <p>{current.hint}</p>
                  </div>
                )
              })()
            )}
          </main>
        </div>
      )}

      {/* 拖拽导入的全屏提示蒙层 */}
      {dragOver && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <Icon name="plus" size={28} />
            <span>松开以导入书籍</span>
          </div>
        </div>
      )}

      {/* 底部轻量提示（导入汇总 / 删除撤销，见 Toast 组件） */}
      <Toast toast={toast} onUndo={handleUndoDelete} />

      {/* 书架多选「分组」→ 添加到书单弹窗 */}
      {groupTargets && (
        <AddToListModal
          bookIds={groupTargets.map(book => book.id)}
          onClose={() => setGroupTargets(null)}
          onDone={text => setToast({ kind: 'info', text })}
        />
      )}
    </div>
  )
}
