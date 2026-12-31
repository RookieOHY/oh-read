/**
 * 设置页
 *
 * 单页纵向三段（外观 / 快捷键 / 存储和备份），不做标签切换：
 * 三个分组的体量都不大，一屏滚动比来回切标签更直观。
 *
 * - 外观：阅读排版默认值（按中 / 西文各存一组，与阅读页排版胶囊同源）
 *          + 界面风格（像素 / 经典 + 松绿 / 紫墨配色）+ 明暗跟随系统说明
 *          + 书架默认视图 + 侧边栏图标（经典线性 / 手作徽章）
 *          + 已读章印样式
 *          + 写想法标记（小字 / 方框 / 圆章 / 墨印）
 *          + 空态插画（仅像素风：静态 / 动态）
 *          + 书单文件夹样式（档案紫 / 磨砂玻璃）与透明度档位 + 手帐配色
 * - 快捷键：按「全局 / 阅读页」分组的只读一览
 * - 存储和备份：本机占用与书库计数、JSON 备份导出 / 导入、清除阅读统计
 *
 * 所有改动即时生效并自动保存，没有保存 / 取消按钮。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { BookMetaLite } from '../../core/Book'
import { listAllAnnotations } from '../../core/Storage'
import { formatBytes } from '../../core/format'
import { formatError } from '../../core/errors'
import { clearAllStats, loadDailyStats } from '../../core/readingStats'
import { loadLibraryView, saveLibraryView, type LibraryView } from '../../core/libraryView'
import {
  loadStampStyle,
  saveStampStyle,
  STAMP_STYLE_OPTIONS,
  type StampStyleId,
} from '../../core/stampStyle'
import {
  loadSidebarIconStyle,
  saveSidebarIconStyle,
  SIDEBAR_ICON_STYLE_OPTIONS,
  type SidebarIconStyle,
} from '../../core/sidebarIconStyle'
import {
  loadNoteMarkerStyle,
  saveNoteMarkerStyle,
  NOTE_MARKER_STYLE_OPTIONS,
  type NoteMarkerStyle,
} from '../../core/noteMarkerStyle'
import {
  ILLUSTRATION_MOTION_OPTIONS,
  loadIllustrationMotion,
  saveIllustrationMotion,
  type IllustrationMotion,
} from '../../core/illustrationMotion'
import { postageStampFor } from '../../core/postageStamp'
import {
  defaultTypography,
  FONT_OPTIONS,
  FONT_SIZE_STEPS,
  LINE_HEIGHT_STEPS,
  loadTypography,
  MARGIN_STEPS,
  normalizeTypography,
  saveTypography,
  WRITING_MODE_OPTIONS,
  type ReaderTypography,
  type TypographyLanguage,
} from '../../core/typography'
import {
  loadPageLayout,
  PAGE_LAYOUT_OPTIONS,
  savePageLayout,
  type PageLayout,
} from '../../core/pageLayout'
import {
  FOLDER_STYLE_OPTIONS,
  FOLDER_TRANSPARENCY_STEPS,
  loadFolderStyle,
  loadFolderTransparency,
  saveFolderStyle,
  saveFolderTransparency,
  type FolderStyle,
} from '../../core/bookLists'
import {
  loadNotebookPalette,
  NOTEBOOK_PALETTE_OPTIONS,
  saveNotebookPalette,
  type NotebookColorId,
  type NotebookPalette,
  type NotebookPaletteRole,
} from '../../core/notebookPalette'
import {
  PIXEL_PALETTE_OPTIONS,
  UI_STYLE_OPTIONS,
  type PixelPalette,
  type UiStyle,
} from '../../core/uiStyle'
import { parseBackup, summarizeBackup, type BackupFile, type BackupSummary } from '../../core/backup'
import { createBackup, downloadBackup, restoreBackup } from '../../services/backupService'
import PostageStamp from '../Library/PostageStamp'
import { Icon, type IconName } from '../Icons'

/** 供原生菜单 / ⌘, 定位用：shortcuts 会滚动到快捷键段 */
export type SettingsTab = 'appearance' | 'shortcuts' | 'data'

const LANG_OPTIONS: { value: TypographyLanguage; label: string }[] = [
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'English' },
]

/** 设置页样章里展示的示例读完日期（实际日期取进度记录里的 finishedAt） */
const STAMP_PREVIEW_DATE = '2026.12.30'

const VIEW_OPTIONS: { value: LibraryView; label: string }[] = [
  { value: 'grid', label: '封面网格' },
  { value: 'list', label: '列表' },
]

/** 只读快捷键一览（与 appMenu.ts 的 accelerator / App.tsx 的 keydown 保持一致） */
const SHORTCUT_GROUPS: { title: string; items: { label: string; keys: string[] }[] }[] = [
  {
    title: '全局',
    items: [
      { label: '导入书籍', keys: ['⌘', 'O'] },
      { label: '显示 / 隐藏侧边栏', keys: ['⌘', '\\'] },
      { label: '打开设置', keys: ['⌘', ','] },
    ],
  },
  {
    title: '阅读页',
    items: [
      { label: '目录', keys: ['⌘', '⇧', 'T'] },
      { label: '下一条搜索结果', keys: ['⌘', 'G'] },
      { label: '上一条搜索结果', keys: ['⇧', '⌘', 'G'] },
      { label: '关闭浮层 / 返回书架', keys: ['Esc'] },
    ],
  },
]

type DialogState =
  | { kind: 'clear' }
  | { kind: 'import'; backup: BackupFile; summary: BackupSummary }

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div className="settings-seg" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? 'active' : ''}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function SectionHead({ id, icon, title }: { id: string; icon: IconName; title: string }) {
  return (
    <div className="settings-section-head">
      <span className="settings-section-icon" aria-hidden="true">
        <Icon name={icon} size={17} />
      </span>
      <h2 id={id}>{title}</h2>
    </div>
  )
}

function Field({ label, extra, children }: { label: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-field">
      <div className="settings-field-label">
        <span>{label}</span>
        {extra && <em>{extra}</em>}
      </div>
      {children}
    </div>
  )
}

export default function Settings({
  books,
  tab,
  sidebarIconStyle,
  onSidebarIconStyleChange,
  uiStyle,
  onUiStyleChange,
  pixelPalette,
  onPixelPaletteChange,
  onNotify,
}: {
  books: BookMetaLite[]
  tab: SettingsTab
  /** 侧边栏图标风格由 App 持有，切换后侧边栏即时更新 */
  sidebarIconStyle: SidebarIconStyle
  onSidebarIconStyleChange: (next: SidebarIconStyle) => void
  /** 界面风格（像素 / 经典）与像素配色由 App 持有并同步到 <html> */
  uiStyle: UiStyle
  onUiStyleChange: (next: UiStyle) => void
  pixelPalette: PixelPalette
  onPixelPaletteChange: (next: PixelPalette) => void
  onNotify: (text: string) => void
}) {
  /** 中 / 西文各存一组排版默认值（与阅读页排版胶囊同源） */
  const [typographyByLang, setTypographyByLang] = useState<
    Record<TypographyLanguage, ReaderTypography>
  >(() => ({ zh: loadTypography('zh'), en: loadTypography('en') }))
  const [lang, setLang] = useState<TypographyLanguage>('zh')
  const typography = typographyByLang[lang]

  const [pageLayout, setPageLayout] = useState<PageLayout>(() => loadPageLayout())
  const [libraryView, setLibraryView] = useState<LibraryView>(() => loadLibraryView())
  /** 卡片视图已读章印的样式（全局记忆，即时生效） */
  const [stampStyle, setStampStyle] = useState<StampStyleId>(() => loadStampStyle())
  /** 写想法时的「注」字标记样式（全局记忆，下次绘制标注时生效） */
  const [noteMarkerStyle, setNoteMarkerStyle] = useState<NoteMarkerStyle>(() =>
    loadNoteMarkerStyle(),
  )
  /** 空态插画是否播放小动效（全局记忆，下次进入空态时生效） */
  const [illustrationMotion, setIllustrationMotion] = useState<IllustrationMotion>(() =>
    loadIllustrationMotion(),
  )
  /** 书单文件夹外观：档案紫（默认）/ 磨砂玻璃，以及玻璃样式用的全局透明度档位 */
  const [folderStyle, setFolderStyle] = useState<FolderStyle>(() => loadFolderStyle())
  const [folderTransparency, setFolderTransparency] = useState<number>(() =>
    loadFolderTransparency(),
  )
  /** 手帐配色：书壳 / 页码 / 日期 三处分别选色（全局记忆） */
  const [notebookPalette, setNotebookPalette] = useState<NotebookPalette>(() =>
    loadNotebookPalette(),
  )
  /** 手帐配色一有变化就落盘（用 effect 保证同一轮里的多次点击不会互相覆盖） */
  useEffect(() => {
    saveNotebookPalette(notebookPalette)
  }, [notebookPalette])

  const [annotationStats, setAnnotationStats] = useState({ total: 0, bookmarks: 0 })
  const [activeDays, setActiveDays] = useState(
    () => Object.values(loadDailyStats()).filter(seconds => seconds > 0).length,
  )
  const [usage, setUsage] = useState<{ used: number | null; quota: number | null }>({
    used: null,
    quota: null,
  })
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [busy, setBusy] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  /** 重新读取存储占用、标注数与阅读天数（导入 / 清除后刷新） */
  const refreshData = useCallback(async () => {
    setActiveDays(Object.values(loadDailyStats()).filter(seconds => seconds > 0).length)
    try {
      const annotations = await listAllAnnotations()
      setAnnotationStats({
        total: annotations.length,
        bookmarks: annotations.filter(a => a.kind === 'bookmark').length,
      })
    } catch (err) {
      console.warn('读取标注统计失败：', err)
    }
    try {
      if (navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate()
        setUsage({ used: estimate.usage ?? 0, quota: estimate.quota ?? null })
      }
    } catch (err) {
      console.warn('读取存储占用失败：', err)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void refreshData(), 0)
    return () => window.clearTimeout(timer)
  }, [refreshData])

  // 从原生菜单「键盘快捷键」进来时定位到快捷键段
  useEffect(() => {
    if (tab !== 'shortcuts') return
    const timer = window.setTimeout(() => {
      document.getElementById('settings-shortcuts')?.scrollIntoView({ block: 'start' })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [tab])

  // 弹窗打开时 Esc 关闭
  useEffect(() => {
    if (!dialog) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDialog(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog])

  /** 与 ReaderView 同一套语义：改动任意项即切到自定义排版并持久化 */
  const updateTypography = useCallback(
    (patch: Partial<ReaderTypography>) => {
      setTypographyByLang(prev => {
        const next = normalizeTypography({
          ...prev[lang],
          ...patch,
          followBook: 'followBook' in patch ? Boolean(patch.followBook) : false,
        })
        saveTypography(next)
        return { ...prev, [lang]: next }
      })
    },
    [lang],
  )

  const resetTypography = () => {
    const next = defaultTypography(lang)
    saveTypography(next)
    setTypographyByLang(prev => ({ ...prev, [lang]: next }))
    onNotify(lang === 'zh' ? '中文排版已恢复默认' : '英文排版已恢复默认')
  }

  const changePageLayout = (next: PageLayout) => {
    setPageLayout(next)
    savePageLayout(next)
  }

  const changeLibraryView = (next: LibraryView) => {
    setLibraryView(next)
    saveLibraryView(next)
  }

  const changeStampStyle = (next: StampStyleId) => {
    if (next === stampStyle) return
    setStampStyle(next)
    saveStampStyle(next)
  }

  const changeNoteMarkerStyle = (next: NoteMarkerStyle) => {
    if (next === noteMarkerStyle) return
    setNoteMarkerStyle(next)
    saveNoteMarkerStyle(next)
  }

  const changeIllustrationMotion = (next: IllustrationMotion) => {
    if (next === illustrationMotion) return
    setIllustrationMotion(next)
    saveIllustrationMotion(next)
  }

  const changeSidebarIconStyle = (next: SidebarIconStyle) => {
    if (next === sidebarIconStyle) return
    saveSidebarIconStyle(next)
    onSidebarIconStyleChange(next)
  }

  const changeFolderStyle = (next: FolderStyle) => {
    setFolderStyle(next)
    saveFolderStyle(next)
  }

  const changeFolderTransparency = (next: number) => {
    setFolderTransparency(next)
    saveFolderTransparency(next)
  }

  const changeNotebookColor = (role: NotebookPaletteRole, color: NotebookColorId) => {
    setNotebookPalette(prev => ({ ...prev, [role]: color }))
  }

  const handleExport = async () => {
    if (busy) return
    setBusy(true)
    try {
      const backup = await createBackup()
      downloadBackup(backup)
      onNotify('备份已导出')
    } catch (err) {
      console.error('导出备份失败：', err)
      onNotify(`导出失败：${formatError(err)}`)
    } finally {
      setBusy(false)
    }
  }

  const handlePickBackup = async (file: File) => {
    try {
      const raw: unknown = JSON.parse(await file.text())
      const backup = parseBackup(raw)
      setDialog({ kind: 'import', backup, summary: summarizeBackup(backup) })
    } catch (err) {
      onNotify(`导入失败：${err instanceof Error ? err.message : formatError(err)}`)
    }
  }

  const confirmDialog = async () => {
    if (!dialog || busy) return
    setBusy(true)
    try {
      if (dialog.kind === 'clear') {
        clearAllStats()
        setDialog(null)
        await refreshData()
        onNotify('阅读统计已清除')
      } else {
        const result = await restoreBackup(dialog.backup)
        setDialog(null)
        setTypographyByLang({ zh: loadTypography('zh'), en: loadTypography('en') })
        setPageLayout(loadPageLayout())
        setLibraryView(loadLibraryView())
        setStampStyle(loadStampStyle())
        setNoteMarkerStyle(loadNoteMarkerStyle())
        setIllustrationMotion(loadIllustrationMotion())
        onSidebarIconStyleChange(loadSidebarIconStyle())
        await refreshData()
        onNotify(`已导入：${result.preferences} 项偏好 · ${result.annotations} 条标注`)
      }
    } catch (err) {
      console.error('恢复备份失败：', err)
      onNotify(`操作失败：${formatError(err)}`)
    } finally {
      setBusy(false)
    }
  }

  const usageText = usage.used == null ? '计算中…' : formatBytes(usage.used)
  const quotaDesc =
    usage.quota != null
      ? `本机可用配额约 ${formatBytes(usage.quota)}`
      : '本机 IndexedDB 与 localStorage 占用'

  return (
    <div className="settings" role="region" aria-label="设置">
      <header className="settings-head">
        <h1>设置</h1>
      </header>

      {/* ── 外观 ── */}
      <section className="settings-section" aria-labelledby="settings-appearance">
        <SectionHead id="settings-appearance" icon="appearance" title="外观" />
        <div className="settings-grid">
          <div className="settings-card settings-card-main">
            <div className="settings-card-head">
              <h3>阅读排版默认值</h3>
              <Segmented label="排版语言" value={lang} options={LANG_OPTIONS} onChange={setLang} />
            </div>
            <div className="settings-fields">
              <div className="settings-toggle-row">
                <div className="settings-field-label"><span>跟随书籍排版</span></div>
                <label className="settings-switch">
                  <input
                    type="checkbox"
                    aria-label="跟随书籍排版"
                    checked={typography.followBook}
                    onChange={e => updateTypography({ followBook: e.target.checked })}
                  />
                  <i aria-hidden="true" />
                </label>
              </div>

              <Field label="字号" extra={`${typography.fontSize}px`}>
                <div className="settings-chips" role="group" aria-label="字号">
                  {FONT_SIZE_STEPS.map(size => (
                    <button
                      key={size}
                      type="button"
                      className={`settings-chip ${typography.fontSize === size ? 'active' : ''}`}
                      aria-pressed={typography.fontSize === size}
                      aria-label={`字号 ${size}px`}
                      onClick={() => updateTypography({ fontSize: size })}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </Field>

              <div className="settings-pair">
                <Field label="行距">
                  <div className="settings-chips" role="group" aria-label="行距">
                    {LINE_HEIGHT_STEPS.map(option => (
                      <button
                        key={option.value}
                        type="button"
                        className={`settings-chip ${typography.lineHeight === option.value ? 'active' : ''}`}
                        aria-pressed={typography.lineHeight === option.value}
                        onClick={() => updateTypography({ lineHeight: option.value })}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="页边距">
                  <div className="settings-chips" role="group" aria-label="页边距">
                    {MARGIN_STEPS.map(option => (
                      <button
                        key={option.value}
                        type="button"
                        className={`settings-chip ${typography.margin === option.value ? 'active' : ''}`}
                        aria-pressed={typography.margin === option.value}
                        onClick={() => updateTypography({ margin: option.value })}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>

              <Field label="正文字体">
                <div className="settings-chips" role="group" aria-label="正文字体">
                  {FONT_OPTIONS.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={`settings-chip ${typography.fontFamily === option.value ? 'active' : ''}`}
                      aria-pressed={typography.fontFamily === option.value}
                      onClick={() => updateTypography({ fontFamily: option.value })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </Field>

              <div className="settings-pair">
                <Field label="分页版式">
                  <Segmented
                    label="分页版式"
                    value={pageLayout}
                    options={PAGE_LAYOUT_OPTIONS}
                    onChange={changePageLayout}
                  />
                </Field>
                <Field label="文字方向">
                  <Segmented
                    label="文字方向"
                    value={typography.writingMode}
                    options={WRITING_MODE_OPTIONS}
                    onChange={writingMode => updateTypography({ writingMode })}
                  />
                </Field>
              </div>
            </div>
            <div className="settings-card-foot">
              <button type="button" className="settings-btn subtle" onClick={resetTypography}>
                恢复默认
              </button>
            </div>
          </div>

          <div className="settings-side">
            <div className="settings-card">
              <div className="settings-card-head">
                <h3>界面风格</h3>
              </div>
              <Segmented
                label="界面风格"
                value={uiStyle}
                options={UI_STYLE_OPTIONS.map(option => ({
                  value: option.id,
                  label: option.label,
                }))}
                onChange={onUiStyleChange}
              />
              {uiStyle === 'pixel' ? (
                <div className="settings-ui-palette">
                  <Field label="像素配色">
                    <div className="settings-chips" role="group" aria-label="像素配色">
                      {PIXEL_PALETTE_OPTIONS.map(option => (
                        <button
                          key={option.id}
                          type="button"
                          className={`settings-chip ${
                            pixelPalette === option.id ? 'active' : ''
                          }`}
                          aria-pressed={pixelPalette === option.id}
                          title={option.hint}
                          onClick={() => onPixelPaletteChange(option.id)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                  <p className="settings-folder-note">
                    {PIXEL_PALETTE_OPTIONS.find(option => option.id === pixelPalette)?.hint}
                    ：奶油点阵纸面、2px 描边与硬投影；夜间随系统切到深色。
                  </p>
                </div>
              ) : (
                <p className="settings-folder-note">
                  经典风格保留原有系统字体与卡片样式；切换即时生效，阅读页正文排版仍按上方默认值。
                </p>
              )}
            </div>

            {uiStyle === 'pixel' && (
              <div className="settings-card">
                <div className="settings-card-head">
                  <h3>空态插画</h3>
                </div>
                <Segmented
                  label="空态插画动效"
                  value={illustrationMotion}
                  options={ILLUSTRATION_MOTION_OPTIONS.map(option => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  onChange={changeIllustrationMotion}
                />
                <p className="settings-folder-note settings-illustration-note">
                  像素风空态可切静态 / 动态；动态版给书架 / 书单 / 读树加上热气、双脚交替、
                  书页光点和嫩芽星芒，系统开启「减少动态效果」时自动停用。经典风格沿用原手绘墨线插画。
                </p>
              </div>
            )}

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>明暗外观</h3>
              </div>
              <div className="settings-mode">
                <span className="settings-mode-badge">
                  <Icon name="appearance" size={16} />
                  跟随系统
                </span>
              </div>
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>书架默认视图</h3>
              </div>
              <Segmented
                label="书架默认视图"
                value={libraryView}
                options={VIEW_OPTIONS}
                onChange={changeLibraryView}
              />
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>侧边栏图标</h3>
              </div>
              <div className="settings-icon-grid" role="group" aria-label="侧边栏图标样式">
                {SIDEBAR_ICON_STYLE_OPTIONS.map(option => (
                  <button
                    key={option.id}
                    type="button"
                    className={`settings-icon-option ${
                      sidebarIconStyle === option.id ? 'active' : ''
                    }`}
                    aria-pressed={sidebarIconStyle === option.id}
                    aria-label={`侧边栏图标：${option.label}`}
                    title={option.label}
                    onClick={() => changeSidebarIconStyle(option.id)}
                  >
                    <span className="settings-icon-tile" aria-hidden="true">
                      <span className="settings-icon-glyphs">
                        {option.id === 'crafted' ? (
                          <>
                            <span className="nav-icon">
                              <Icon name="books" variant="crafted" />
                            </span>
                            <span className="nav-icon">
                              <Icon name="lists" variant="crafted" />
                            </span>
                            <span className="nav-icon">
                              <Icon name="tree" variant="crafted" />
                            </span>
                          </>
                        ) : (
                          <>
                            <Icon name="books" />
                            <Icon name="lists" />
                            <Icon name="tree" />
                          </>
                        )}
                      </span>
                    </span>
                    <span className="settings-icon-label">{option.label}</span>
                  </button>
                ))}
              </div>
              <p className="settings-folder-note settings-stamp-note">
                经典线性保留原细线图标；手作徽章用粗圆线与纸白填充，产品紫点睛，并配一枚圆盘底。
              </p>
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>已读章印</h3>
              </div>
              <div className="settings-stamp-grid" role="group" aria-label="已读章印样式">
                {STAMP_STYLE_OPTIONS.map(option => (
                  <button
                    key={option.id}
                    type="button"
                    className={`settings-stamp-option ${stampStyle === option.id ? 'active' : ''}`}
                    aria-pressed={stampStyle === option.id}
                    aria-label={`章印样式：${option.label}`}
                    title={option.label}
                    onClick={() => changeStampStyle(option.id)}
                  >
                    <span className="settings-stamp-tile" aria-hidden="true">
                      <span className="feature-card-philately" data-style={option.id}>
                        <span className="feature-card-philately-pair">
                          <PostageStamp
                            spec={postageStampFor(`settings-${option.id}`)}
                            className="feature-card-postage"
                          />
                          <span className="feature-card-stamp-group" data-style={option.id}>
                            <span className="feature-card-stamp" data-style={option.id}>
                              <span aria-hidden="true">读毕</span>
                            </span>
                          </span>
                          <span className="feature-card-cancel" aria-hidden="true">
                            <svg viewBox="0 0 24 20" fill="none">
                              <path
                                d="M0 4.4Q3 2.2 6 4.4T12 4.4T18 4.4T24 4.4M0 8.6Q3 6.4 6 8.6T12 8.6T18 8.6T24 8.6M0 12.8Q3 10.6 6 12.8T12 12.8T18 12.8T24 12.8M0 17Q3 14.8 6 17T12 17T18 17T24 17"
                                stroke="currentColor"
                                strokeWidth="1.05"
                                strokeLinecap="round"
                              />
                            </svg>
                          </span>
                        </span>
                        <span className="feature-card-stamp-date" aria-hidden="true">
                          {STAMP_PREVIEW_DATE}
                        </span>
                      </span>
                    </span>
                    <span className="settings-stamp-label">{option.label}</span>
                  </button>
                ))}
              </div>
              <p className="settings-folder-note settings-stamp-note">
                每本读完的书都会按自己的印记配一枚纪念邮票；章印选在这里，下方是读完日期。
              </p>
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>写想法标记</h3>
              </div>
              <div className="settings-note-marker-grid" role="group" aria-label="写想法标记样式">
                {NOTE_MARKER_STYLE_OPTIONS.map(option => (
                  <button
                    key={option.id}
                    type="button"
                    className={`settings-note-marker-option ${
                      noteMarkerStyle === option.id ? 'active' : ''
                    }`}
                    aria-pressed={noteMarkerStyle === option.id}
                    aria-label={`写想法标记：${option.label}`}
                    title={option.hint}
                    onClick={() => changeNoteMarkerStyle(option.id)}
                  >
                    <span
                      className="settings-note-marker-tile"
                      data-style={option.id}
                      aria-hidden="true"
                    >
                      <span className="settings-note-marker-line" />
                      <span className="settings-note-marker-glyph">注</span>
                    </span>
                    <span className="settings-note-marker-label">{option.label}</span>
                  </button>
                ))}
              </div>
              <p className="settings-folder-note settings-note-marker-note">
                选中文字点「写想法」后，书页上显示的是「注」字标记；再点标记即可修改想法。
                已有划线保持原样。
              </p>
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>书单文件夹</h3>
              </div>
              <Field label="样式">
                <div className="settings-chips" role="group" aria-label="书单文件夹样式">
                  {FOLDER_STYLE_OPTIONS.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={`settings-chip ${folderStyle === option.value ? 'active' : ''}`}
                      aria-pressed={folderStyle === option.value}
                      onClick={() => changeFolderStyle(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </Field>
              {folderStyle === 'glass' ? (
                <Field label="透明度">
                  <div className="settings-chips" role="group" aria-label="书单文件夹透明度">
                    {FOLDER_TRANSPARENCY_STEPS.map(option => (
                      <button
                        key={option.value}
                        type="button"
                        className={`settings-chip ${folderTransparency === option.value ? 'active' : ''}`}
                        aria-pressed={folderTransparency === option.value}
                        onClick={() => changeFolderTransparency(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </Field>
              ) : (
                <p className="settings-folder-note">
                  档案紫是纸质档案夹（白色书页滑出 / 翻面）；透明度档位仅对磨砂玻璃生效。
                </p>
              )}
            </div>

            <div className="settings-card">
              <div className="settings-card-head">
                <h3>手帐配色</h3>
              </div>
              <div className="settings-notebook-colors">
                {(
                  [
                    ['cover', '书壳'],
                    ['pageNumber', '页码'],
                    ['date', '日期'],
                  ] as const
                ).map(([role, label]) => (
                  <div className="settings-color-row" key={role}>
                    <span className="settings-color-label">{label}</span>
                    <div
                      className="settings-swatches"
                      role="group"
                      aria-label={`手帐${label}颜色`}
                    >
                      {NOTEBOOK_PALETTE_OPTIONS.map(option => (
                        <button
                          key={option.id}
                          type="button"
                          className={`settings-swatch ${
                            notebookPalette[role] === option.id ? 'active' : ''
                          }`}
                          style={{
                            background:
                              role === 'cover'
                                ? `linear-gradient(155deg, ${option.coverLight.a}, ${option.coverLight.b})`
                                : option.swatch,
                          }}
                          aria-label={`${label}：${option.label}`}
                          aria-pressed={notebookPalette[role] === option.id}
                          title={option.label}
                          onClick={() => changeNotebookColor(role, option.id)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 快捷键 ── */}
      <section className="settings-section" aria-labelledby="settings-shortcuts">
        <SectionHead id="settings-shortcuts" icon="keyboard" title="快捷键" />
        <div className="settings-shortcut-groups">
          {SHORTCUT_GROUPS.map(group => (
            <div key={group.title} className="settings-card">
              <div className="settings-card-head">
                <h3>{group.title}</h3>
              </div>
              <ul className="settings-shortcut-list">
                {group.items.map(item => (
                  <li key={item.label} className="settings-shortcut">
                    <span>{item.label}</span>
                    <span className="settings-keys">
                      {item.keys.map((key, index) => (
                        <kbd key={`${key}-${index}`}>{key}</kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ── 存储和备份 ── */}
      <section className="settings-section" aria-labelledby="settings-data">
        <SectionHead id="settings-data" icon="storage" title="存储和备份" />
        <div className="settings-grid">
          <div className="settings-card">
            <div className="settings-card-head">
              <h3>本机存储</h3>
            </div>
            <div className="settings-usage">{usageText}</div>
            <p className="settings-quota">{quotaDesc}</p>
            <div className="settings-stats">
              <span><b>{books.length}</b>本书</span>
              <span><b>{annotationStats.total}</b>条标注</span>
              <span><b>{annotationStats.bookmarks}</b>条书签</span>
              <span><b>{activeDays}</b>天阅读记录</span>
            </div>
          </div>

          <div className="settings-card settings-card-main">
            <div className="settings-card-head">
              <h3>数据</h3>
            </div>
            <div className="settings-actions">
              <div className="settings-action">
                <b>导出备份</b>
                <button
                  type="button"
                  className="settings-btn"
                  disabled={busy}
                  onClick={() => void handleExport()}
                >
                  导出…
                </button>
              </div>
              <div className="settings-action">
                <b>从备份导入</b>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void handlePickBackup(file)
                  }}
                />
                <button
                  type="button"
                  className="settings-btn"
                  disabled={busy}
                  onClick={() => importInputRef.current?.click()}
                >
                  选择文件…
                </button>
              </div>
              <div className="settings-action">
                <b>清除阅读统计</b>
                <button
                  type="button"
                  className="settings-btn danger"
                  disabled={busy}
                  onClick={() => setDialog({ kind: 'clear' })}
                >
                  清除…
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {dialog && (
        <div className="settings-dialog-backdrop" onClick={() => !busy && setDialog(null)}>
          <div
            className="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-dialog-title"
            onClick={e => e.stopPropagation()}
          >
            <h3 id="settings-dialog-title">
              {dialog.kind === 'clear' ? '清除阅读统计？' : '导入这份备份？'}
            </h3>
            <p>
              {dialog.kind === 'clear'
                ? '将清空所有书籍的阅读时长与每日统计记录，书籍、阅读进度、标注和排版设置不受影响。此操作无法撤销。'
                : `包含 ${dialog.summary.preferenceCount} 项偏好（其中 ${dialog.summary.progressCount} 条阅读进度、${dialog.summary.statsKeyCount} 条统计）和 ${dialog.summary.annotationCount} 条标注（含 ${dialog.summary.bookmarkCount} 条书签）。同名条目会被覆盖，其余保持不变。`}
            </p>
            <div className="settings-dialog-actions">
              <button
                type="button"
                className="settings-btn subtle"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                取消
              </button>
              <button
                type="button"
                className={`settings-btn ${dialog.kind === 'clear' ? 'danger-solid' : 'primary'}`}
                disabled={busy}
                onClick={() => void confirmDialog()}
              >
                {dialog.kind === 'clear' ? '清除' : '导入'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
