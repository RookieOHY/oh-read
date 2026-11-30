import { describe, it, expect } from 'vitest'
import { matchChapterNumber, parseChapterInput } from './tocJump'

describe('matchChapterNumber', () => {
  it('行首纯数字（英文目录常见）', () => {
    expect(matchChapterNumber('190 A FOUR-LEAVED CLOVER', 190)).toBe(true)
    expect(matchChapterNumber('190. 结尾', 190)).toBe(true)
  })

  it('Chapter / 第 前缀', () => {
    expect(matchChapterNumber('Chapter 190. The Chase', 190)).toBe(true)
    expect(matchChapterNumber('第190章 决战', 190)).toBe(true)
    expect(matchChapterNumber('第 190 章', 190)).toBe(true)
  })

  it('Part / Book / Section 前缀', () => {
    expect(matchChapterNumber('Part 12 · 归途', 12)).toBe(true)
    expect(matchChapterNumber('Book 3', 3)).toBe(true)
  })

  it('数字不同不命中', () => {
    expect(matchChapterNumber('Chapter 19', 190)).toBe(false)
    expect(matchChapterNumber('1901', 190)).toBe(false)
    expect(matchChapterNumber('Chapter 190', 19)).toBe(false)
  })

  it('没有章号的行不命中', () => {
    expect(matchChapterNumber('前言', 1)).toBe(false)
    expect(matchChapterNumber('', 1)).toBe(false)
    expect(matchChapterNumber('PROLOGUE', 1)).toBe(false)
  })

  it('数字在行中不命中（避免误伤「1900 年」这类标题）', () => {
    expect(matchChapterNumber('关于 190 的记忆', 190)).toBe(false)
  })
})

describe('parseChapterInput', () => {
  it('接受裸数字与带前缀写法', () => {
    expect(parseChapterInput('190')).toBe(190)
    expect(parseChapterInput('第190章')).toBe(190)
    expect(parseChapterInput(' 第 190 章 ')).toBe(190)
  })

  it('没有数字返回 null', () => {
    expect(parseChapterInput('')).toBeNull()
    expect(parseChapterInput('abc')).toBeNull()
  })
})
