/**
 * 读树的数据与几何
 *
 * 数据侧：
 *   - 一片叶子 = 一本「读完过」的书。判定优先看 progress.finishedAt（读完后回翻
 *     也不会掉叶子），旧记录若 overall 已越过 0.999 则自动补上完成印记。
 *   - 叶子顺序按首次读完时间从早到晚，新读完的书永远追加在末尾，已有叶子不挪位。
 *
 * 几何侧：
 *   - 树干 / 枝条由固定折线经 Catmull-Rom 转成平滑曲线绘制；
 *   - 48 个手工摆好的叶位分布在枝头，第 49 片起在同一枝头附近按黄金角微偏移；
 *   - 每片叶子的颜色、倾角、大小由书籍 hash 稳定决定，刷新不会变样。
 */

import type { BookMetaLite } from './Book'
import { bookReadingStatus } from './libraryView'
import {
  FINISHED_PROGRESS_THRESHOLD,
  loadAllProgress,
  saveProgress,
  type ReadingProgress,
} from './progress'

/** 树画布坐标系（与 ReadingTree 的 SVG viewBox 一致） */
export const TREE_VIEWBOX = { width: 800, height: 640 } as const

type Point = readonly [number, number]

export interface TreeBranch {
  /** 主枝线宽（单位：viewBox 坐标） */
  width: number
  points: readonly Point[]
}

/** 树干、主枝与细枝的骨架；顺序从粗到细，渲染时先画粗枝 */
export const TREE_BRANCHES: readonly TreeBranch[] = [
  { width: 11, points: [[395, 342], [394, 286], [382, 228], [365, 176], [354, 128], [369, 64]] },
  { width: 10, points: [[389, 348], [350, 329], [313, 300], [278, 264], [247, 228], [216, 196], [190, 160], [173, 130]] },
  { width: 10, points: [[403, 348], [447, 318], [487, 279], [526, 235], [561, 195], [596, 154], [626, 116]] },
  { width: 7.5, points: [[383, 392], [333, 382], [283, 366], [236, 344], [193, 323], [155, 306], [119, 295]] },
  { width: 7.5, points: [[408, 392], [458, 380], [509, 361], [557, 337], [604, 315], [648, 295], [696, 286]] },
  { width: 6.5, points: [[377, 436], [315, 435], [254, 425], [196, 408], [152, 395], [109, 388], [68, 392]] },
  { width: 6.5, points: [[416, 436], [478, 434], [539, 423], [601, 405], [647, 391], [693, 386], [742, 394]] },
  { width: 5.2, points: [[343, 322], [310, 288], [286, 257], [268, 214], [256, 185], [239, 141]] },
  { width: 5.2, points: [[446, 322], [478, 289], [504, 256], [523, 216], [538, 184], [563, 132]] },
  { width: 5, points: [[391, 287], [362, 257], [343, 219], [332, 176], [325, 140], [318, 106]] },
  { width: 5, points: [[397, 273], [430, 244], [451, 211], [466, 172], [477, 143], [500, 96]] },
  { width: 4.6, points: [[365, 177], [391, 150], [406, 117], [407, 80]] },
  { width: 4, points: [[278, 366], [252, 338], [234, 309], [222, 276], [212, 248], [208, 227]] },
  { width: 4, points: [[504, 364], [536, 337], [556, 309], [570, 277], [580, 252], [592, 219]] },
  { width: 4, points: [[264, 423], [229, 438], [193, 447], [154, 445], [132, 442], [111, 438], [92, 432]] },
  { width: 4, points: [[533, 416], [574, 436], [613, 447], [654, 446], [676, 445], [699, 442], [722, 437]] },
]

/**
 * 48 个固定叶位：都贴近某根枝条的末梢，避免叶子悬空。
 * 顺序按树冠两侧交错排开（而不是按枝条成组），所以读完前几本书时叶子
 * 就会散布在整棵树上；第 N 片叶子固定落在第 N 个叶位，后来者不会把旧叶挤走。
 * 坐标是叶片中心；实际摆位时再按颜色 / 角度做稳定的小幅个性化。
 */
export const LEAF_SLOTS: readonly Point[] = [
  // 第一圈：顶中 → 左上 → 右上 → 左中 → 右中 → 树心
  [369, 62], [224, 191], [599, 177], [120, 295], [696, 286], [387, 187],
  // 第二圈：左右下角 → 顶中偏右 → 左右上内圈 → 左右中下
  [112, 407], [691, 403], [406, 80], [239, 141], [563, 132], [318, 286], [489, 285],
  // 第三圈：左右低枝 → 中央两侧 → 内圈左右
  [281, 371], [549, 352], [237, 438], [577, 434], [318, 106], [500, 96], [208, 227], [592, 219],
  // 第四圈：树冠中段与最外侧低枝
  [224, 340], [596, 328], [68, 393], [742, 394], [334, 166], [471, 160],
  // 第五圈：外缘上枝与左右上内圈
  [173, 128], [625, 114], [353, 109], [391, 113], [257, 191], [545, 184],
  // 第六圈：补满下枝、内枝与底部叶位
  [232, 294], [561, 286], [165, 317], [649, 302], [176, 423], [634, 415],
  [285, 254], [508, 248], [266, 243], [536, 236], [275, 183],
  [153, 452], [663, 457], [92, 432], [722, 437],
]

/** 一片叶子在页面上的完整摆位 */
export interface LeafPlacement {
  /** 第几片叶子（0 起，按首次读完时间递增） */
  slot: number
  x: number
  y: number
  /** 叶片朝向（度），由枝条到叶片的向量决定，再叠一点稳定倾斜 */
  angle: number
  /** 绿色色阶 0–5 */
  tone: number
  /** 单叶的稳定大小系数（外层还会按叶子总数统一缩放） */
  scale: number
  /** 连接叶片与最近枝条的细枝路径 */
  stemPath: string
}

/** 读树列表用的已完成书籍（按首次读完时间从早到晚 = 叶子生长顺序） */
export interface FinishedBookEntry {
  book: BookMetaLite
  finishedAt: number
  /** 叶子序号，从 0 开始 */
  leafIndex: number
}

type ProgressLike = Pick<ReadingProgress, 'overall' | 'updatedAt' | 'finishedAt'>

function validTimestamp(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

/**
 * 选出已读完过的书并排成叶子生长顺序。
 * 只有仍在书架上的书会出现；标记为读完过但最近在回翻的书仍保留叶子。
 */
export function collectFinishedBooks(
  books: readonly BookMetaLite[],
  progressByHash: Readonly<Record<string, ProgressLike | undefined>>,
  now: number = Date.now(),
): FinishedBookEntry[] {
  const finished: Array<Omit<FinishedBookEntry, 'leafIndex'>> = []
  for (const book of books) {
    const progress = progressByHash[book.hash]
    if (!progress) continue
    const markedAt = validTimestamp(progress.finishedAt)
    const justFinished =
      markedAt == null &&
      Number.isFinite(progress.overall) &&
      progress.overall >= FINISHED_PROGRESS_THRESHOLD
    if (markedAt == null && !justFinished) continue
    const finishedAt =
      markedAt ??
      validTimestamp(progress.updatedAt) ??
      (Number.isFinite(now) && now > 0 ? now : 0)
    finished.push({ book, finishedAt })
  }
  return finished
    .sort(
      (a, b) =>
        a.finishedAt - b.finishedAt ||
        a.book.addedAt - b.book.addedAt ||
        a.book.id.localeCompare(b.book.id),
    )
    .map((entry, leafIndex) => ({ ...entry, leafIndex }))
}

/**
 * 为旧版本的已读完进度补上完成时间。
 * 只处理「overall 已读完但还没有 finishedAt」的记录，使用原 updatedAt 作为读完时间；
 * 删除重导 / 备份恢复留下的旧数据因此也能在第一次打开读树时保留下来。
 */
export function backfillCompletionStamps(now: number = Date.now()): void {
  for (const progress of loadAllProgress()) {
    if (bookReadingStatus(progress.overall) !== 'finished') continue
    if (validTimestamp(progress.finishedAt) != null) continue
    const finishedAt = validTimestamp(progress.updatedAt) ?? now
    saveProgress(progress.hash, { ...progress, finishedAt })
  }
}

/** 32 位稳定 hash（同字符串跨会话得到同一结果；仅用于审美摆位） */
function hashString(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Catmull-Rom 样条 → 三次贝塞尔 path，让主枝不是硬折线 */
export function smoothBranchPath(points: readonly Point[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`
  const commands: string[] = [`M ${points[0][0]} ${points[0][1]}`]
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    commands.push(`C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0]} ${p2[1]}`)
  }
  return commands.join(' ')
}

/** 离给定点最近的枝条采样点（线段投影） */
export function nearestTreePoint(x: number, y: number): { x: number; y: number } {
  let bestX = x
  let bestY = y
  let bestDistance = Number.POSITIVE_INFINITY
  for (const branch of TREE_BRANCHES) {
    for (let i = 0; i < branch.points.length - 1; i++) {
      const [x1, y1] = branch.points[i]
      const [x2, y2] = branch.points[i + 1]
      const dx = x2 - x1
      const dy = y2 - y1
      const lengthSquared = dx * dx + dy * dy
      const t =
        lengthSquared === 0
          ? 0
          : clamp(((x - x1) * dx + (y - y1) * dy) / lengthSquared, 0, 1)
      const px = x1 + dx * t
      const py = y1 + dy * t
      const distance = (x - px) ** 2 + (y - py) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        bestX = px
        bestY = py
      }
    }
  }
  return { x: bestX, y: bestY }
}

/** 枝条 → 叶片的嫩枝曲线；微小弯折让线条不像机械直线 */
function stemPathFor(x: number, y: number, index: number): { path: string; attach: { x: number; y: number } } {
  const attach = nearestTreePoint(x, y)
  const dx = x - attach.x
  const dy = y - attach.y
  const reach = Math.hypot(dx, dy)
  if (reach < 0.5) return { path: '', attach }
  const bend = (index % 2 === 0 ? 1 : -1) * Math.min(7, reach * 0.22)
  const midX = (attach.x + x) / 2 - (dy / reach) * bend
  const midY = (attach.y + y) / 2 + (dx / reach) * bend
  return {
    path: `M ${attach.x.toFixed(1)} ${attach.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${x} ${y}`,
    attach,
  }
}

/**
 * 第 index 片叶子的摆位。
 * 前 48 片用固定叶位；之后在同一枝头周围按黄金角散开，避免读完很多书时叶子全部叠在一点。
 */
export function leafPlacement(index: number, bookHash: string = ''): LeafPlacement {
  const safeIndex = Math.max(0, Math.floor(index))
  const baseIndex = safeIndex % LEAF_SLOTS.length
  const lap = Math.floor(safeIndex / LEAF_SLOTS.length)
  const [baseX, baseY] = LEAF_SLOTS[baseIndex]
  let x = baseX
  let y = baseY
  if (lap > 0) {
    // 黄金角 137.5°：每多一圈就绕开已有叶子一点
    const radians = ((safeIndex * 137.508 + baseIndex * 19) * Math.PI) / 180
    const spread = Math.min(30, 9 + lap * 5)
    x = clamp(baseX + Math.cos(radians) * spread, 18, TREE_VIEWBOX.width - 18)
    y = clamp(baseY + Math.sin(radians) * spread, 18, 474)
  }
  const { path, attach } = stemPathFor(x, y, safeIndex)
  const hash = hashString(bookHash || String(safeIndex))
  const lean = ((hash >>> 8) % 25) - 12
  const direction = (Math.atan2(y - attach.y, x - attach.x) * 180) / Math.PI
  return {
    slot: safeIndex,
    x,
    y,
    angle: Math.round((direction + lean) * 10) / 10,
    tone: hash % 6,
    scale: 0.88 + ((hash >>> 4) % 19) / 100,
    stemPath: path,
  }
}

/** 整棵树上默认的细枝（即使还没有叶子，树冠也保持完整） */
export function defaultTwigPaths(): string[] {
  return LEAF_SLOTS.map(([x, y], index) => stemPathFor(x, y, index).path).filter(Boolean)
}
