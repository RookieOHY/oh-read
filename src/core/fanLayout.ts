/**
 * 书单扇形卡片几何（纯函数）。
 *
 * 舞台坐标系：x 以舞台水平中线为 0，y 以舞台垂直中线（FAN_STAGE_H / 2）为 0，
 * 单位 px。组件把结果写到每张封面的 CSS 变量上：
 *   transform: translate(-50%, -50%) translate(var(--tx), var(--ty)) rotate(var(--rot));
 *
 * 合拢：卡片竖着叠放在文件夹里，只有上半截从文件夹顶边露出来；
 * 展开：沿一条圆弧向左右摊开，中间最高、两侧逐渐降低并向外倾斜，像手持扑克牌。
 */

export const FAN_CARD_W = 132
export const FAN_CARD_H = 198
/** 舞台高度：扇形区 + 文件夹（书名已印在文件夹表面，底部只留少量呼吸空间） */
export const FAN_STAGE_H = 448
/** 扇形最多展示的封面数（其余通过“管理书籍”查看） */
export const FAN_MAX_SHOWN = 8
/** 扇形最外侧倾角（度） */
export const FAN_MAX_ANGLE = 24
/** 展开时中间卡片的中心 y（绝对值，舞台顶部为 0） */
export const FAN_OPEN_CENTER_Y = 122
/**
 * 合拢时卡片中心 y：顶边 231，只从文件夹顶边（285）露出约 54px（一小截）。
 * 卡片下半截压在文件夹正面之下；超出文件夹底边的部分由 .bl-covers 的 clip-path 裁掉。
 */
export const FAN_CLOSED_CENTER_Y = 330
/** 选中后卡片飞向舞台中部时的中心 y */
export const FAN_SELECTED_CENTER_Y = 168
/** 选中后的放大倍数 */
export const FAN_SELECTED_SCALE = 1.28
/** 文件夹几何（正面） */
export const FAN_FOLDER_TOP = 285
export const FAN_FOLDER_W = 260
export const FAN_FOLDER_H = 142
/** 合拢时封面只有顶部露出一截（FAN_CLOSED_CENTER_Y - FAN_CARD_H / 2 到 FAN_FOLDER_TOP 的距离） */
export const FAN_CLOSED_PEEK = 54
/**
 * 网格里的紧凑文件夹卡片：只摆合拢态的文件夹 + 露头的封面，
 * 不再为扇形预留上方空白；点击后由聚焦展示层放大并展开扇形。
 */
export const COMPACT_STAGE_H = 214
export const COMPACT_FOLDER_TOP = 66

export interface FanSlot {
  /** 相对舞台水平中线的位移 */
  x: number
  /** 相对舞台垂直中线的位移 */
  y: number
  /** 旋转角度（度，顺时针为正） */
  rot: number
}

/** 计算 count 张卡片的槽位（合拢 / 展开） */
export function computeFanSlots(count: number, stageWidth: number, open: boolean): FanSlot[] {
  const slots: FanSlot[] = []
  if (count <= 0) return slots
  const mid = (count - 1) / 2
  const centerY = FAN_STAGE_H / 2

  if (!open) {
    for (let i = 0; i < count; i++) {
      const t = i - mid
      // 叠放时逐张轻微错位、微倾，像一沓照片/书封
      slots.push({
        x: t * 7,
        y: FAN_CLOSED_CENTER_Y + t * 2.6 - centerY,
        rot: t * 2.4,
      })
    }
    return slots
  }

  // 总张角最多 48°：5 张时约 ±24°，更多张时外侧角度不再增加（重叠更密）
  const maxAngle = count <= 1 ? 0 : Math.min(FAN_MAX_ANGLE, (count - 1) * 6)
  // 横向半展开宽度随舞台收缩，保证外侧倾斜后的卡片仍在舞台内
  const spreadX = Math.max(48, Math.min(146, stageWidth / 2 - 104))
  const radius = maxAngle > 0 ? spreadX / Math.sin((maxAngle * Math.PI) / 180) : 0
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1
    const angle = t * maxAngle
    const rad = (angle * Math.PI) / 180
    slots.push({
      x: t * spreadX,
      // 绕下方圆心旋转：|t| 越大，落得越低
      y: FAN_OPEN_CENTER_Y + radius * (1 - Math.cos(rad)) - centerY,
      rot: angle,
    })
  }
  return slots
}
