/**
 * 「写想法」的「注」字标记样式 —— 全局偏好，不按书。
 *
 * 以前点「写想法」会先落一条紫色直线，再打开笔记面板；现在改落一条独立的
 * note 标注，只展示一个「注」字标记，样式在设置页「外观 → 写想法标记」里选，
 * 存 localStorage 的 oread.noteMarkerStyle.v1：
 * - glyph 小字：行末一个轻盈的「注」字
 * - box   方框：细线方框里的「注」
 * - round 圆章：圆形印章里的「注」
 * - ink   墨印：实心墨块，镂空「注」
 * 绘制见 components/Reader/noteMarker.ts；已有划线不受影响。
 */

export type NoteMarkerStyle = 'glyph' | 'box' | 'round' | 'ink'

export interface NoteMarkerStyleOption {
  id: NoteMarkerStyle
  label: string
  hint: string
}

export const NOTE_MARKER_STYLE_STORAGE_KEY = 'oread.noteMarkerStyle.v1'

export const DEFAULT_NOTE_MARKER_STYLE: NoteMarkerStyle = 'box'

export const NOTE_MARKER_STYLE_OPTIONS: readonly NoteMarkerStyleOption[] = [
  { id: 'glyph', label: '小字', hint: '行末右上角一个轻盈的「注」字' },
  { id: 'box', label: '方框', hint: '细线方框里的「注」' },
  { id: 'round', label: '圆章', hint: '圆形印章里的「注」' },
  { id: 'ink', label: '墨印', hint: '实心墨块，镂空「注」' },
]

export function normalizeNoteMarkerStyle(input: unknown): NoteMarkerStyle {
  return NOTE_MARKER_STYLE_OPTIONS.some(option => option.id === input)
    ? (input as NoteMarkerStyle)
    : DEFAULT_NOTE_MARKER_STYLE
}

export function loadNoteMarkerStyle(): NoteMarkerStyle {
  try {
    return normalizeNoteMarkerStyle(localStorage.getItem(NOTE_MARKER_STYLE_STORAGE_KEY))
  } catch {
    return DEFAULT_NOTE_MARKER_STYLE
  }
}

export function saveNoteMarkerStyle(style: NoteMarkerStyle): void {
  try {
    localStorage.setItem(NOTE_MARKER_STYLE_STORAGE_KEY, style)
  } catch (err) {
    // 存储异常不应打断浏览
    console.warn('写想法标记样式保存失败：', err)
  }
}
