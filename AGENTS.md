# oread 开发约定

阅读器：Tauri v2 + React + foliate-js。约束优先级：**内存优先 > 打开速度 > 视觉打磨**。

## UI 约定（长期有效，改动时不要违反）

- **图标在上、文本在下**：胶囊/操作条里的按钮统一竖排（图标上、文字下），不要改成「图标左、文字右」的横排。
  当前实现见 `src/styles.css` 的 `.selection-action`（`flex-direction: column`）。
- 阅读页右侧常驻「Aa」排版胶囊（`Reader/TypographyDock.tsx`）：字号 / 间距 / 版式 / 字体四个按钮竖排，点一个才在按钮左侧弹出对应设置，一次只开一组；字号弹层给 `FONT_SIZE_STEPS` 的 7 个预设档位直接点选（不做 A−/A+ 加减步进）；行距（`LINE_HEIGHT_STEPS`）与页边距（`MARGIN_STEPS`）合并进「间距」弹层，各 4 个预设档位按钮，不用连续滑块，旧值在 `normalizeTypography` 里吸附到最近档位。下方分隔线之后是「上一页 / 下一页」和底部的书本图标（「跟随书籍排版」开关，蓝色＝开）。翻页走 `foliate-view.goLeft()/goRight()`，RTL 书由 view 自己换向。静止 3 秒淡出到 35%，指针移入 / 键盘聚焦 / 打开弹层恢复。胶囊与弹出层用 `--menu-solid` 不透明近似色——半透明 + `backdrop-filter` 在 iframe 书页上不会模糊，只会透字。
- 单页 / 双页（`core/pageLayout.ts`）三档：自动（默认，横屏且够宽才两栏）/ 单页 / 双页，全局记忆、不按书。落点是 renderer 的 `columns` 属性（vendor 对 foliate 的扩展，`auto`/`1`/`2`），双页还会把 `max-inline-size` 压到容器宽度的 75% 以内，否则 `ceil(宽/版心)` 仍是一栏；切换时按当前 CFI 恢复位置。TXT 滚动模式不适用，面板里禁用并提示。优化时不要改回只设 `max-column-count`：它在竖屏容器里不生效。
- 文字方向（`TypographyDock`「版式」弹层 + 设置页）三档：自动（默认，跟随书籍 CSS）/ 横排 / 竖排，按中 / 西文排版偏好记忆。竖排注入 `writing-mode: vertical-rl`，即使「跟随书籍排版」开启也生效；TXT 滚动模式同样支持。foliate 只在章节 load 时读取 writing-mode，切换方向必须经 `renderer.reload()` 按当前 CFI / 章内比例重载当前章，不能只 `render()`；竖排双页要把版心压到容器**高度**的 75% 以内（横排用宽度），因为 foliate 竖排按高度分页。
- 选中文字的高亮是**自绘**的（`Reader/selectionOverlay.ts`）：原生 `::selection` 铺满整条行盒，行距调大后色块能有两倍字高；现在把原生高亮设为透明，按行盒中线画一条色块。厚度不用固定的 em 值——用 canvas 的 `actualBoundingBox` 量选中文字的真实墨迹高度 ×1.04（中文方块字只占 em 框约 0.88，固定 1.16em 仍显胖），量不到时退回 1.16em；竖排书收窄宽度。覆盖层直接放进章节 iframe，翻页/缩放/滚动跟着文档走。清掉覆盖层即恢复原生选区，不要改成只改 `::selection` 颜色——高度问题还在。
- 选中文字工具栏（`.selection-toolbar`）也悬在 iframe 上，底色必须用 `--menu-solid`，不要改回半透明 + `backdrop-filter`。
- Apple HIG：跟随系统明暗（`prefers-color-scheme`），不提供应用内主题切换。
- 产品强调色取自 Logo 紫（`--brand: #7a2fa8`）：亮色 `--accent: var(--brand)`，暗色提亮为 `#ad69d3` 以保住对比度。它用于选中态、进度、主按钮、阅读设置开关，以及正文选区、搜索高亮和直线/波浪线的默认紫色；不要把正文或大面积背景染成紫色。
- App 图标在界面里的常驻位置是**侧边栏顶部**（`App.tsx` 的 `.sidebar-brand`：20px 图标 + `oread` 字标），和导航同列；收起侧栏时随之隐藏。标题栏和书架页标题不再重复放图标。
- 书架卡片文本区固定两行：书名（单行省略）+ 阅读百分比；**不展示作者**。
- 书架主视图（`Library/index.tsx`）：顶部阅读概览 Bento（「继续阅读」主卡 + 本周阅读 / 累计阅读统计卡），下方筛选胶囊（全部 / 在读 / 已完成 / 未读）+ 封面网格（默认）、列表、卡片或书架视图，右上角四个图标分别切换。视图偏好存 `localStorage` 的 `oread.libraryView.v1`（`core/libraryView.ts`，值为 `grid` / `list` / `cards` / `shelf`），筛选与状态阈值也在该模块。封面网格用 2:3 封面 + 书名/百分比两行（不再在封面底边重复画进度线）；列表视图每行小封面 + 书名/作者 + 进度条/百分比 + 状态胶囊 + 阅读时长；卡片视图用封面主色做底部渐变，顶部浅色信息区展示书名/作者，右上叠放封面，底部展示状态、大号百分比和进度圆环；书架视图按固定行高绘制木搁板，把封面裁成宽窄与高度稳定的竖立书脊，书名竖排在书脊正面（长标题缩字号并截断，完整标题保留在 tooltip）。书脊厚薄与高矮按导入时保存的 `contentLength`（中文按字、西文按词的等效字数）做对数映射，旧记录用 `fileSize` 兜底；同一 hash 还稳定决定直立、向左右轻靠或少量横放，以及书本之间的间隙；倾斜与横放按旋转后的实际横向投影占位，允许贴靠但不能遮住邻书（`core/spineGeometry.ts`），无封面时由 hash 生成稳定底色。四种视图共享同一套卡片语义：长按进入选择模式、选中蓝圈 √、hover「⋯」书籍信息、右键菜单、底部选择操作条。顶部继续阅读区是可左右切换的封面轮播（在读按最近阅读 → 已读完 → 未读，默认停在第一本；两侧露出相邻封面，支持箭头 / 侧封面 / 横向拖动 / 键盘左右切换）；书架统计挂载后异步重读一次，承接从阅读页返回时尚未落盘的时长。
- 卡片不用 hover × 删除：长按进入选择模式（封面右下角蓝色圆形 √），底部居中胶囊操作条承载「移出 / 分组 / 置顶（取消置顶）/ 取消」。右键菜单带图标：置顶 / 取消置顶、书籍详情、多选、分隔线、删除（危险色）；7 天内导入的书（`libraryView.ts` 的 `isNewBook`）在书名行右侧显示绿色「新增」字块。
- 卡片 hover 右上角浮现「⋯」→ 书籍信息模态（`Library/BookInfoModal.tsx`，参考 Readest BookDetailModal）：**纯信息展示**（格式/大小/导入时间/进度/文件名），不放动作按钮；打开/置顶/移出走卡片本身与右键菜单。置顶图钉放封面**左上角**，右上角留给「⋯」；隐藏态的浮现按钮必须 `pointer-events: none`，否则会拦截卡片点击。
- 标题栏交通灯由原生 `trafficLightPosition` 垂直居中，左侧留白用 `--traffic-gutter`，不要写死像素。
- **命令的家是原生菜单栏**（`src/services/appMenu.ts`），标题栏只留高频入口：书架＝侧边栏切换 + 添加；阅读视图不渲染 App 标题栏，由 `reader-bar` 顶到窗口上沿承载交通灯。
- 字体中的「霞鹜文楷」是内置字体（`lxgw-wenkai-screen-webfont` 1.7.0，OFL-1.1），文件放 `public/fonts/lxgw-wenkai-screen/`，@font-face 原文在 `src/core/lxgwWenkaiScreenCss.ts`（TS 模块而非 `?raw` 导入，否则 Vitest 拿不到内容）。只在选中该字体时注入 97 个 woff2 分片，按 `unicode-range` 惰性加载；地址要补成基于页面 origin 的绝对地址，因为章节正文在 blob iframe 里相对路径会失效。
- 快捷键：⌘O 导入、⌘\ 侧边栏、⌘, 打开设置、⌘⇧T 目录、Esc 关排版弹出层/目录/返回书架。原生菜单 accelerator 与 JS keydown 双通道并存，必须经 `core/shortcuts.ts` 的 `runShortcutOnce` 去重。
- 设置页（`Settings/index.tsx`）：单页纵向三段（外观 / 快捷键 / 存储和备份），内容限宽 1040px，外观段为「阅读排版默认值」主卡 + 右侧两张小卡；改动即时生效、无保存按钮。外观只展示「跟随系统」不提供主题切换，排版默认值与阅读页胶囊共用 `oread.typography.v1` / `oread.pageLayout.v1`。存储和备份的 JSON 备份只含 `oread.*` 偏好与标注（`core/backup.ts`），不含书籍文件本体；清除统计只删 `oread.stats.*`。
- 自定义 app menu 时**必须保留「编辑」子菜单**（拷贝/粘贴/全选预定义项），否则 WKWebView 里复制/全选会失效。
- 阅读进度补写放在 `ReaderView` 卸载 cleanup 里，保证任何退出路径（按钮/Esc/菜单）都不丢进度。
- 阅读页正文跟随系统深色：`core/readerTheme.ts` 把样式注入 foliate 的 `renderer.setStyles()`（样式自带 `@media (prefers-color-scheme: dark)`，每章 load 时调用即可），页边底色用 `foliate-paginator::part(filter)` 兜底。这两处硬编码的 `#1d1d1f` / `#f5f5f7` 必须与 `--bg-window` / `--text-primary` 的暗色值保持一致。
- 阅读页渲染区（`.reader-stage`）是窗口内缩的圆角书页卡片：外框只作用在 foliate 渲染容器上（圆角、边框、阴影、overflow hidden），不挪动顶栏、交通灯、右侧排版胶囊或翻页按钮的位置。
- App 图标源文件是 `public/logo-e-solid.svg`（手绘书形的紫底白线版）。改图后跑 `npx tauri icon public/logo-e-solid.svg -o src-tauri/icons`，然后删掉它顺带生成的 `icons/ios`、`icons/android`、`Square*.png`、`StoreLogo.png` —— 本项目只做桌面端，这些是噪音。
- **换完图标必须强制重编 Rust 侧**：dev 模式的 Dock 图标是 Tauri 从 `generate_context!` 内嵌的 PNG 在运行时设的，而 cargo 不把 `icons/*` 当源文件（只改图标时 `tauri dev` 不会重编，Dock 一直是旧图）。做法：`touch src-tauri/src/lib.rs`（或改任意 .rs）后重启 `npm run tauri dev`，或直接 `cd src-tauri && cargo build`。注意别只看二进制体积判断有没有更新——Mach-O 段对齐会把几 KB 的差异吸收掉。

## 代码约定

- 破坏性/有竞态的数据操作收口到 `src/services/*`（如 `deleteService`、`importService`），并配单测。
- 退出阅读时的释放统一走 `core/readerRelease.ts`：`view.close()` **只 unload 当前章节**，EPUB/CBZ 的 `book.destroy()`（Loader 缓存里其余章节与插图的 object URL）和 TXT 的 `dispose()` 必须补上；顺序与兜错有单测，不要在 ReaderView 里另写一套。
- 章节文档（iframe）的引用只保留**当前这一章**：`useAnnotations` 的 `boundDocRef` 换章即摘监听并清覆盖层。改成数组累积会强引用已销毁的整章 DOM（含解码后的图片），翻几十章等于几十份死文档。
- TXT 正文**不进内存常驻**：`txtMeta` 只存每章标题与字数，正文在 `txtChapters` 按 `[hash, index]` 现取（`saveTxtBook` / `loadTxtChapter`）。不要退回「整本 chapters 数组读进内存」或往 `txtCache` 写整本（该表只是 v3/v4 的一次性迁移来源）。`section.load()` 因此允许返回 Promise。
- 轻量偏好（进度、置顶、侧栏开合）走 `localStorage`；书籍文件走 IndexedDB（`src/core/Storage.ts`）。
- 阅读时长统计走**活跃心跳**（`core/readingStats.ts` + `Reader/useReadingClock.ts`）：10s tick / 5 分钟无操作暂停 / 单次间隔 >60s 丢弃 / 30s 落盘；只有窗口可见且聚焦时计时，章节 iframe 内的 pointer/key/wheel 与 relocate 要显式上报 `noteReadingActivity`。数据键 `oread.stats.<hash>`（每本累计）与 `oread.stats.daily.v1`（每日，删书时保留历史不回滚）；删书快照并在撤销时恢复本书统计。书籍信息面板打开时现读 `loadBookStats`——Library 的渲染早于 ReaderView 卸载 cleanup 里的最后一次落盘，不能在挂载时缓存成映射。
- 封面 Blob 用 object URL 渲染，卸载必须 `revokeObjectURL`。
- 提交前跑：`npm run build`、`npx vitest run`、`npx eslint src`（0 error）。
- 不要用 `prettier --write` 全量格式化：仓库手写风格是 `arrowParens: avoid`，与 `.prettierrc` 默认值不一致。
