/**
 * 读树的画面：手绘感枝干 + 枝头可点击的嫩叶
 *
 * 树干与主枝是 SVG，叶子是叠在 SVG 上方的真实按钮 —— 这样每片叶子都有
 * 键盘焦点、读屏名称与清晰的 hover 反馈，而不是只能点的 SVG 图形。
 */

import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import type { BookMetaLite } from '../../core/Book'
import {
  LEAF_SLOTS,
  TREE_BRANCHES,
  TREE_VIEWBOX,
  defaultTwigPaths,
  smoothBranchPath,
  type FinishedBookEntry,
  type LeafPlacement,
} from '../../core/readingTree'

export interface TreeLeaf {
  entry: FinishedBookEntry
  placement: LeafPlacement
}

interface Props {
  leaves: readonly TreeLeaf[]
  /** 当前选中的书（对应叶子会亮一点，下方书目卡片由父组件高亮） */
  selectedBookId?: string | null
  /** 点击叶子：在下方「树上的书」里选中对应的书目（不再直接打开书） */
  onSelectBook: (book: BookMetaLite) => void
}

const BRANCH_PATHS = TREE_BRANCHES.map(branch => ({
  width: branch.width,
  d: smoothBranchPath(branch.points),
}))

const TRUNK_PATH =
  'M367 590 C374 548 371 500 373 451 C374 416 373 379 375 348 ' +
  'C378 334 382 325 385 317 L392 317 C396 326 399 336 402 348 ' +
  'C404 382 403 416 407 452 C412 498 423 547 440 590 ' +
  'C423 598 384 598 367 590 Z'

const TRUNK_HIGHLIGHT =
  'M382 574 C385 524 382 472 383 425 C383 393 383 360 386 335'

/** 叶子越多，单叶越小一点，给新叶留出空间；仍然保持每本一片 */
function leafScaleForCount(count: number): number {
  if (count <= 12) return 1
  if (count <= 24) return 0.9
  if (count <= 36) return 0.82
  if (count <= 48) return 0.76
  if (count <= 64) return 0.7
  return 0.62
}

export default function ReadingTreeArt({
  leaves,
  selectedBookId = null,
  onSelectBook,
}: Props) {
  const twigs = useMemo(() => defaultTwigPaths(), [])
  const leafScale = leafScaleForCount(leaves.length)
  const newestSlot = leaves.length > 0 ? leaves[leaves.length - 1].placement.slot : -1
  /** 第 49 片起的叶位不在固定枝头上，额外把各自的小枝也画出来 */
  const extraStems = leaves
    .filter(leaf => leaf.placement.slot >= LEAF_SLOTS.length)
    .map(leaf => leaf.placement.stemPath)
    .filter(Boolean)

  return (
    <div className="rt-art" style={{ '--rt-leaf-scale': leafScale } as CSSProperties}>
      <svg
        className="rt-svg"
        viewBox={`0 0 ${TREE_VIEWBOX.width} ${TREE_VIEWBOX.height}`}
        role="img"
        aria-label={`阅读树，枝头有 ${leaves.length} 片叶子`}
      >
        <defs>
          <linearGradient id="rt-trunk-gradient" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--rt-trunk-shade)' }} />
            <stop offset="0.46" style={{ stopColor: 'var(--rt-trunk)' }} />
            <stop offset="1" style={{ stopColor: 'var(--rt-trunk-light)' }} />
          </linearGradient>
        </defs>

        <ellipse className="rt-ground-shadow" cx="402" cy="596" rx="88" ry="10" />

        <g className="rt-branches">
          {BRANCH_PATHS.map((branch, index) => (
            <path
              key={index}
              d={branch.d}
              strokeWidth={branch.width}
              className="rt-branch"
            />
          ))}
        </g>

        <g className="rt-twigs" aria-hidden="true">
          {twigs.map((d, index) => (
            <path key={index} d={d} className="rt-twig" />
          ))}
          {extraStems.map((d, index) => (
            <path key={`extra-${index}`} d={d} className="rt-twig" />
          ))}
        </g>

        <path
          className="rt-trunk"
          d={TRUNK_PATH}
          fill="url(#rt-trunk-gradient)"
        />
        <path className="rt-trunk-line" d={TRUNK_HIGHLIGHT} />
        <path className="rt-trunk-line soft" d="M409 572 C407 516 405 468 404 422" />

        <g className="rt-grass" aria-hidden="true">
          <path d="M337 592 C334 583 331 578 326 574" />
          <path d="M345 592 C345 582 348 575 352 571" />
          <path d="M456 592 C459 582 464 576 469 573" />
          <path d="M465 594 C468 587 472 583 477 581" />
        </g>
      </svg>

      <div className="rt-leaves">
        {leaves.map(({ entry, placement }) => {
          const { book } = entry
          const newest = placement.slot === newestSlot
          const selected = selectedBookId === book.id
          const style = {
            left: `${(placement.x / TREE_VIEWBOX.width) * 100}%`,
            top: `${(placement.y / TREE_VIEWBOX.height) * 100}%`,
            '--angle': `${placement.angle}deg`,
            '--leaf-total-scale': leafScale * placement.scale,
            '--leaf-sway': `${(placement.slot % 7) * -0.7}s`,
            '--leaf-delay': `${Math.min(placement.slot, 16) * 18}ms`,
          } as CSSProperties
          return (
            <button
              key={book.id}
              type="button"
              className={`rt-leaf${newest ? ' rt-leaf-new' : ''}${selected ? ' is-selected' : ''}`}
              style={style}
              data-tone={placement.tone}
              data-selected={selected ? 'true' : undefined}
              aria-label={
                selected
                  ? `已选中《${book.title}》，下方书目已高亮`
                  : `在下方选中《${book.title}》`
              }
              onClick={() => onSelectBook(book)}
            >
              <span className="rt-leaf-art" aria-hidden="true">
                <svg viewBox="0 0 34 22" focusable="false">
                  <path
                    className="rt-leaf-fill"
                    d="M3 11.5C8.5 4.5 19.5 1.5 31.5 3.2C29.2 12.4 21 19.6 10.2 19.2C6.5 19.1 3.8 15.7 3 11.5Z"
                  />
                  <path
                    className="rt-leaf-deep"
                    d="M5.8 14.2C13.2 16.7 22 13.7 30 5.2C27.5 13.8 20 19.2 10.2 19.2C8.2 19.2 6.8 16.9 5.8 14.2Z"
                  />
                  <path
                    className="rt-leaf-vein"
                    d="M4.2 12.2C12.2 11.6 21 8.8 29.4 4.4M10.8 11.5 12.2 8.4M15.4 10.5 17.2 7M20 9.3 22 6.1M24.2 7.8 26 5.1"
                  />
                </svg>
              </span>
              <span className="rt-leaf-tip" role="tooltip">
                {selected ? '已选中' : '在下方选中'}《{book.title}》
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
