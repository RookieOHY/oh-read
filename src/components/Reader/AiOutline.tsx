/**
 * 「AI 大纲」占位页（目录抽屉的第三个标签）
 *
 * 应用目前没有任何 AI 能力（没有后端、没有 API Key 配置），
 * 这一栏先保持可见但明确告知「未接入」，不做假数据 ——
 * 免得用户以为大纲生成失败。
 *
 * 后续接入时的落点：
 * - 生成：读 book.sections 的章节标题 + 每章首段，交给模型产出层级大纲
 * - 展示：复用 TocView 的虚拟列表（大纲条目结构与目录一致）
 * - 存储：按书籍 hash 缓存到 IndexedDB，避免每次打开都重新生成
 */

import { Icon } from '../Icons'

export default function AiOutline() {
  return (
    <div className="ai-outline">
      <span className="ai-outline-icon" aria-hidden="true">
        <Icon name="ai" size={26} />
      </span>
      <p className="ai-outline-title">AI 大纲</p>
      <p className="ai-outline-desc">自动提炼全书结构、章节脉络与重点。该能力正在接入，暂未开放。</p>
    </div>
  )
}
