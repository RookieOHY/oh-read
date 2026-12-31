/**
 * 空态插画的动效偏好 —— 全局开关，不按书。
 *
 * 书架 / 书单 / 读树 三个空态默认用分层 SVG 小动效（热气、眨眼、星芒），
 * 设置页「外观 → 空态插画」可以切回静态 PNG；存 localStorage 的
 * oread.illustrationMotion.v1。系统开启「减少动态效果」时 SVG 内部的
 * @media (prefers-reduced-motion: reduce) 会自动停用动画。
 */

export type IllustrationMotion = 'static' | 'motion'

export interface IllustrationMotionOption {
  value: IllustrationMotion
  label: string
}

export const ILLUSTRATION_MOTION_STORAGE_KEY = 'oread.illustrationMotion.v1'

export const DEFAULT_ILLUSTRATION_MOTION: IllustrationMotion = 'motion'

export const ILLUSTRATION_MOTION_OPTIONS: readonly IllustrationMotionOption[] = [
  { value: 'static', label: '静态' },
  { value: 'motion', label: '动态' },
]

export function normalizeIllustrationMotion(input: unknown): IllustrationMotion {
  return input === 'static' || input === 'motion' ? input : DEFAULT_ILLUSTRATION_MOTION
}

export function loadIllustrationMotion(): IllustrationMotion {
  try {
    return normalizeIllustrationMotion(
      localStorage.getItem(ILLUSTRATION_MOTION_STORAGE_KEY),
    )
  } catch {
    return DEFAULT_ILLUSTRATION_MOTION
  }
}

export function saveIllustrationMotion(motion: IllustrationMotion): void {
  try {
    localStorage.setItem(ILLUSTRATION_MOTION_STORAGE_KEY, motion)
  } catch (err) {
    console.warn('空态插画动效设置保存失败：', err)
  }
}
