# AGENTS.md — 阿灿看板（Acan Dashboard）

## 1. 项目定位

**阿灿看板**是一款纯前端、本地优先（Local-First）的个人效率与专注工作台，面向日常高强度工作的上班族。核心功能围绕「番茄钟心流专注 + 本地白噪音 + 每日待办看板 + 结构化每日复盘 + Markdown / JSON 导出」构建，所有数据均持久化在浏览器 `localStorage`（`acan_dashboard_data_v1`），零后端依赖。

- **技术栈**：React 19 + TypeScript 5.7 + Vite 6 + Tailwind CSS v4 + `lucide-react`

---

## 2. 目录与文件结构

```text
├── index.html                          # 入口 HTML，固定 dark class 与基础深色背景
├── package.json                        # npm scripts（dev / build / preview）
├── vite.config.ts                      # Vite + React + Tailwind v4 插件配置
└── src/
    ├── main.tsx                        # React 挂载入口
    ├── index.css                       # Bento 玻璃卡样式、点阵纹理、极光与全屏专注动画
    ├── App.tsx                         # 全局状态、番茄钟漂移校准计时、全局快捷键层
    ├── types/
    │   └── dashboard.ts                # 核心 TS 类型（Task, DailyReview, AppData 等）
    ├── components/
    │   ├── AuroraBackground.tsx        # 极光渐变光斑 + 点阵网格 + 暗角背景
    │   ├── HeaderBar.tsx               # 顶部导航：示例模式横幅、日期切换、统计、导出、设置
    │   ├── PomodoroPanel.tsx           # 左栏：模式切换、SVG 进度环、白噪音面板、21 天热力图
    │   ├── TodoWorkspace.tsx           # 右栏待办：快录表单、标签过滤、三栏微看板 / 焦点清单
    │   ├── TaskCard.tsx                # 任务卡片：层级视觉区分、子任务、绑定专注、删除防误触
    │   ├── ReviewWorkspace.tsx         # 右栏复盘：达成率统计、情绪/精力打卡、结构化复盘与随笔
    │   ├── FullscreenFocusOverlay.tsx  # 全屏呼吸专注模式：入场动画、最后 5 秒高潮脉冲、白噪音
    │   ├── MarkdownExportModal.tsx     # 单日 / 时间范围 Markdown 预览、复制与下载弹窗
    │   └── SettingsModal.tsx           # 番茄时长、提示音/通知、标签管理、JSON 备份与恢复
    └── utils/
        ├── audio.ts                    # LocalAudioEngine：Web Audio 本地合成提示音与白噪音
        ├── date.ts                     # 本地日期键（YYYY-MM-DD）格式化与偏移计算
        ├── markdown.ts                 # 带 YAML Frontmatter 的单日/阶段 Markdown 生成
        ├── sampleData.ts               # 欢迎示例数据与空白初始数据构造
        └── storage.ts                  # localStorage 读写、数据结构兜底归一化与文件下载
```

---

## 3. 构建与本地预览命令

- **开发热更新**：
  ```bash
  npm run dev
  ```
- **类型检查与生产构建**（每次改动后必跑）：
  ```bash
  npm run build
  ```
  等价于 `tsc -b && vite build`，产物输出至 `dist/`。
- **本地静态预览（已验证通过）**：
  ```bash
  npx vite preview --port 4173 --strictPort
  ```
  访问地址：`http://localhost:4173/`（或运行 `npm run preview` 使用默认预览端口）。

---

## 4. 视觉设计与交互约定

1. **暗夜极光 Bento 玻璃风**：
   - 底色固定为 `#06080f`（当前版本仅提供深色主题，尚未实现深/浅主题切换），卡片统一使用 `.bento-card` 的半透明渐变底色、`backdrop-filter: blur(22px)` 与 `inset` 顶边微光。
   - 数字（计时器、番茄数、统计指标、日期）统一使用 `.font-mono-num`（等宽表格数字 `tabular-nums`）避免跳动。
2. **任务卡片信息层级分化（`TaskCard.tsx`）**：
   - **今日焦点 MIT（未完成）**：左侧固定 `3px` 琥珀金指示条（`border-l-amber-400`）+ 微弱暖色渐变背景，确保 0.3 秒扫视定位。
   - **高优任务**：高优圆点放大至 `h-2 w-2` 并配玫瑰红荧光描边。
   - **已完成任务（`status === 'done'`）**：默认收起元数据标签与底部操作栏，仅保留勾选图标与划线标题，悬停时再显示展开/删除入口，让已完成项视觉退场。
   - **绑定状态文案精准区分**：已绑定且正在计时显示「专注中」，已绑定但未计时显示「已绑定」。
3. **防误触与安全反馈**：
   - **删除待办**：必须采用两步点击确认（首次点击转为红色 `确认?`，2.6 秒无操作或鼠标移出自动复位），禁止单次点击直接销毁任务。
   - **看板拖拽**：拖动卡片时降低透明度并微缩，悬停目标列时展示虚线发光落点提示。
4. **全屏沉浸体验与键盘快捷键**：
   - **全局快捷键**（`App.tsx`，仅在非输入态且无弹窗/全屏遮罩时生效）：`N` 或 `/` 聚焦新建待办框；`Space` 切换计时开始/暂停；`F` 进入全屏专注；`1` / `2` 切换待办与复盘标签页；`ESC` 关闭弹窗或退出全屏。
   - **全屏专注模式**（`FullscreenFocusOverlay.tsx`）：支持 `focusOverlayIn` / `focusStageIn` 入场过渡动画；区分「开始专注」与暂停后的「继续专注」文案；倒计时最后 5 秒（`isRunning && secondsLeft > 0 && secondsLeft <= 5`）触发数字渐变脉冲与强光环反馈。

---

## 5. 代码与数据维护规范

- **日期键防漂移**：所有日期键统一使用 `src/utils/date.ts` 的 `getTodayKey()` / `formatDateKey()` 生成本地 `YYYY-MM-DD`，禁止用 `toISOString().slice(0, 10)`，避免 UTC 时区偏移导致跨天错乱。
- **计时器抗漂移**：倒计时以 `endTimestampRef` 绝对时间戳为准做差值计算，不依赖 `setInterval` 累加，避免浏览器后台标签页降频导致计时不准。
- **持久化兼容性**：新增 `AppData` 字段时，需同步更新 `src/types/dashboard.ts`、`src/utils/sampleData.ts` 以及 `src/utils/storage.ts` 中的 `normalizeAppData()`，保证旧版 `localStorage` 数据或 JSON 备份导入向后兼容。
- **纯本地零外部资产**：音效与白噪音坚持使用 `src/utils/audio.ts` 的 Web Audio API 实时合成，不引入外链音频资源；图标统一使用 `lucide-react`。
