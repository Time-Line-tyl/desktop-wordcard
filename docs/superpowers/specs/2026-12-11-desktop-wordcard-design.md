# 桌面单词卡（WordCard）设计规格

- 日期：2026-12-11
- 状态：已与用户确认
- 平台：Windows（仅 v1）
- 技术栈：Electron + 原生 HTML/CSS/JS

## 1. 背景与目标

用户需要一个常驻桌面的悬浮单词卡小工具，用于日常浏览背英语单词。核心体验：卡片像便签一样浮在桌面角落，自动轮播单词，点开看释义和权威词典例句；可选地对单词做「认识 / 模糊 / 不认识」标记，由简化的间隔重复算法安排复习。

成功标准：安装即用（内置词库、无需注册）、断网也能正常背词（例例句降级）、重启后进度与窗口状态完整还原。

## 2. 范围

### v1 包含

- 无边框半透明悬浮卡片窗口（Windows）
- 内置考试词库：CET-4、CET-6、考研、雅思、托福
- 自动轮播 + 手动翻卡
- 简化间隔重复（Leitner）：认识 / 模糊 / 不认识 → 到期复习
- Merriam-Webster Learner's 词典 API 例句（本地缓存、可降级）
- 系统托盘（显示/隐藏、下一词、设置、退出）
- 全局快捷键：Alt+W 显隐、Alt+N 下一词
- 设置窗：词库多选、轮播间隔、置顶、不透明度、卡片尺寸、API Key、重置进度
- electron-builder 打包 NSIS 安装包

### v1 不包含（明确排除）

- 单词发音 / TTS（用户在需求确认时未选择）
- 开机自启（未选择）
- 导入自有词表、云同步、多设备
- 学习统计报表、每日任务、打卡
- 深色/浅色主题切换（固定一套深色拟物风格）
- macOS / Linux 适配

## 3. 产品形态与交互

### 3.1 卡片窗口

- `BrowserWindow`：`frame: false`、`transparent: true`、`alwaysOnTop: default true`、`skipTaskbar: true`、不可手动缩放。
- 尺寸三档（设置可选）：紧凑 300×200、标准 340×240（默认）、大 400×300。
- 外观：圆角 16px、深色背景、背景不透明度可调（40%–100%，默认 90%，仅调背景 alpha，文字始终不透明）。
- 拖动：卡片顶部工具条为拖动区（`-webkit-app-region: drag`）；按钮与卡片主体 `no-drag`，保证主体可点击翻面。
- 位置持久化；启动时校验位置落在某个显示器工作区内，否则回正到主屏右下角（距边 24px）。
- 关闭按钮行为：隐藏到托盘（不退出）；退出仅从托盘菜单或设置。

### 3.2 卡片内容

- **正面**：单词（大字）、音标（灰小字，若有）、词库来源标签。
- **背面**：中文释义列表（含词性前缀，如 `n. 苹果`，可滚动）、分隔线、例句区（最多 2 条，目标单词加粗；加载中显示占位，无结果/无 key/断网显示「暂无例句」）。
- 背面底部：「认识 / 模糊 / 不认识」三个标记按钮。
- 翻转动画：CSS 3D `rotateY`，约 300ms。
- 卡片右上角小图标：设置（齿轮）、隐藏（×）。

### 3.3 轮播状态机

设轮播间隔 N（5–60 秒，默认 5 秒，设置可调）：

- 自动轮播开启时：正面停留 N 秒 → 自动翻到背面 → 停留 N 秒 → 切下一词（正面）。
- 鼠标悬停：暂停当前停留计时，移出后恢复剩余时间。
- 手动点击卡片：立即翻面，并重置当前面的停留计时。
- 翻到背面时若无例句缓存，异步请求；轮播模式下预取下一词的例句。
- 标记按钮点击：记录评分 → 立即切下一词。自动模式下下一词从正面开始，计时重置。
- 自动轮播关闭时：只有手动翻面 / Alt+N / 托盘「下一词」切词；无计时器。
- 窗口获得焦点时：空格 = 翻面（与点击等价）。

### 3.4 托盘

- 图标常驻；ToolTip 显示「WordCard」。
- 右键菜单：显示/隐藏、下一词、设置、退出。
- 隐藏状态点击图标/菜单「显示」恢复窗口。

### 3.5 全局快捷键

- `Alt+W`：切换显示/隐藏。
- `Alt+N`：下一词。
- 注册失败（被占用）：托盘气泡提示「快捷键 Alt+W 注册失败」，其余功能照常。

## 4. 背词机制（简化 Leitner）

### 4.1 进度模型

每个单词独立记录（键为小写单词，跨词库共享）：

```json
{
  "apple": { "box": 1, "due": 1797000000000, "lastRating": "know", "lastAt": 1796880000000 }
}
```

- `box`：0–4 等级；`due`：到期时间戳（ms）。
- 无记录 = 新词，`box = 0`。

### 4.2 评分规则

| 评分 | 动作 |
|---|---|
| 认识（know） | `due = now + 间隔[box] 天`，随后 `box = min(box+1, 4)`；间隔阶梯 `[1, 2, 4, 7, 15]` 天 |
| 模糊（fuzzy） | `box` 不变，`due = now + 1 天` |
| 不认识（unknown） | `box = 0`，`due = now + 10 分钟` |

说明：连续「认识」时复习间隔为 1 → 2 → 4 → 7 → 15 天，之后保持 15 天。

### 4.3 出词顺序

1. **到期复习词优先**：所有 `due <= now` 的单词按 `due` 升序轮转出词；一个词被展示而未评分时轮转到队尾，避免卡在同一词上。
2. 无到期词时按当前合并词表顺序循环出词。
3. 合并词表 = 选中词库按固定顺序（CET-4 → CET-6 → 考研 → 雅思 → 托福）**逐词轮转交错**后按单词去重。
4. 顺序进度持久化：记录当前组合的「下一个词」；启动时若词库组合未变则从上次位置继续，组合变化则从头开始。
5. 词表走到末尾后从头循环。

## 5. 数据与技术架构

### 5.1 进程结构

- **主进程**（`src/main/main.js`）：
  - 创建/管理卡片窗口、设置窗口；托盘；全局快捷键。
  - 全部磁盘读写：`config.json`、`progress.json`、`example-cache.json`（存于 `app.getPath('userData')`）。
  - Merriam-Webster API 请求（主进程发起，规避渲染进程 CORS 限制）与缓存管理。
  - IPC handlers，见 5.4。
- **preload**（`src/preload.js`）：`contextBridge` 暴露 `window.api`，`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。
- **渲染进程**（`src/renderer/`）：原生 HTML/CSS/JS，无框架、无构建步骤。负责卡片 UI、翻转动画、轮播计时、设置面板逻辑。

### 5.2 纯函数模块

`src/main/srs.js`（无 Electron 依赖，可单测）：

- `rate(progressEntry, rating, now) → newEntry`：按 4.2 规则计算新 box/due。
- `pickNextWord({ words, progress, cursor, lastShownDueWord, now }) → { word, nextCursor, nextShownDueWord }`：按 4.3 规则选词。
- `buildMergedList(bookIds, books) → Word[]`：合并去重。

### 5.3 词库数据

- 来源：qwerty-learner 开源词表（GitHub，MIT 许可），含单词、英式/美式音标、中文释义。
- 一次性脚本 `scripts/fetch-wordbooks.mjs` 下载并转换为统一格式，产物提交进仓库；README 注明来源与许可。
- 统一格式（`assets/wordbooks/<id>.json`）：

```json
{
  "id": "cet4",
  "name": "CET-4",
  "source": "https://github.com/Kaiyiwing/qwerty-learner",
  "words": [{ "w": "apple", "ph": "ˈæpl", "tr": ["n. 苹果"] }]
}
```

- 词库文件损坏/缺失：启动日志报错，回退到第一个可读词库；全部不可读时显示错误卡片提示。

### 5.4 IPC 接口（preload 暴露）

| API | 说明 |
|---|---|
| `getState()` | 启动数据：配置、当前词、进度摘要、到期数量 |
| `nextWord()` | 取下一词（含到期优先逻辑），返回 word + 例句缓存 |
| `rate(word, rating)` | 记录评分并持久化，返回更新后的到期数 |
| `getExamples(word)` | 返回缓存例句；无缓存则触发网络请求（异步返回或推送） |
| `updateConfig(patch)` | 保存配置并应用（置顶、不透明度、尺寸、轮播间隔等） |
| `openSettings()` | 打开设置窗口 |
| `resetProgress()` | 清空进度（设置内二次确认） |
| `hideCard()` | 隐藏到托盘 |
| 事件 `onExamplesLoaded` | 例句异步就绪通知 |

（实现时可以合并/调整上述接口形状，行为语义不变。）

### 5.5 Merriam-Webster 例句集成

- 端点：`https://dictionaryapi.com/api/v3/references/learners/json/{word}?key={key}`
- Key：用户在设置里粘贴（dictionaryapi.com 免费注册），存于 `config.json`（userData，不进仓库）。
- 解析：遍历 `entry.def[].sseq` 嵌套数组，收集 `t === "vis"` 的例句文本；清除 M-W 标记（`{b}…{/b}` → 纯文本、`{bc}…{/bc}` → 分隔符），最多保留 2 条。
- 响应为字符串数组 = 查无结果。
- 缓存：成功与「查无结果」都写入 `example-cache.json`；**网络失败不缓存**（下次重试）。单词原文查不到时小写重试一次。
- 无 key / 断网：直接返回空，例句区显示「暂无例句」（无 key 时额外提示去设置填写）。
- 请求节流：同一词的并发请求合并为一次。

### 5.6 配置项（config.json）

```json
{
  "books": ["cet4"],
  "autoRotate": true,
  "rotateIntervalSec": 5,
  "alwaysOnTop": true,
  "opacity": 0.9,
  "size": "standard",
  "mwApiKey": "",
  "windowBounds": { "x": null, "y": null }
}
```

### 5.7 存储可靠性

- 写入采用「临时文件 + rename」原子替换；进度写入做 300ms 防抖。
- JSON 解析失败：备份损坏文件为 `*.corrupt-<时间戳>`，用默认值重建，并在控制台记录。

## 6. 错误处理与边界

| 场景 | 行为 |
|---|---|
| 无网络 / API 失败 | 例句区「暂无例句」，背词不受影响；不缓存失败结果 |
| 无 API Key | 同上，并提示到设置填写 |
| 词库全部不可读 | 窗口内错误卡片提示，托盘仍可退出/设置 |
| 快捷键被占用 | 托盘气泡提示，其余功能正常 |
| 窗口位置越界（拔显示器等） | 启动时回正到主屏右下角 |
| 轮播中用户正在翻看背面 | 标记或点击后按状态机重置计时，不跳词 |
| 设置中取消所有词库 | 禁止保存，至少保留 1 个 |
| 重置进度 | 设置内二次确认后清空 progress.json |

## 7. 测试计划

- **单元测试**（`node:test`，`test/srs.test.js`）：
  - `rate`：三种评分 → box/due 正确；认识间隔阶梯 1/2/4/7/15 天；box 上限 4；模糊不改 box；不认识重置 box。
  - `pickNextWord`：到期词优先且按 due 轮转；无到期词按顺序循环；词表末尾回绕；组合变化后从头开始。
  - `buildMergedList`：跨词库去重、顺序固定。
- **手动冒烟清单**（写入 README）：
  1. 启动 → 卡片出现，置顶，可拖动，位置重启还原。
  2. 点击翻面 → 释义/例句正确显示；无 key 时显示降级提示。
  3. 标记三个按钮 → 跳到下一词；重启后到期逻辑生效（不认识 10 分钟后优先出现）。
  4. 托盘：隐藏/显示、下一词、设置、退出。
  5. 快捷键：Alt+W、Alt+N（含被占用时的提示）。
  6. 设置：换词库、调间隔/不透明度/尺寸即时生效；重置进度。
  7. 断网启动 → 背词正常，例句区降级。
- **打包冒烟**：`npm run dist` 生成 NSIS 安装包，安装到 D 盘运行，验证托盘与快捷键在安装态可用。

## 8. 项目结构

```
G:\desktop-wordcard\
  package.json
  electron-builder.yml
  scripts/fetch-wordbooks.mjs
  src\
    main\main.js        # 窗口/托盘/快捷键/设置窗/IPC/例句查询/存储调用
    main\srs.js         # 纯函数：评分调度、出词选择、词表合并
    main\store.js       # JSON 读写（原子写、损坏恢复）
    main\mw.js          # M-W API 请求与解析、缓存
    preload.js
    renderer\index.html
    renderer\style.css
    renderer\app.js
    renderer\settings.html
    renderer\settings.js
  assets\
    wordbooks\cet4.json / cet6.json / kaoyan.json / ielts.json / toefl.json
    tray.png
    icon.png
  test\srs.test.js
  README.md
  docs\superpowers\specs\2026-12-11-desktop-wordcard-design.md
```

## 9. 交付

- `npm start` 开发运行；`npm test` 单测；`npm run dist` 产出 `dist\` 下 NSIS 安装包。
- README：安装/使用说明、M-W key 注册步骤、词库来源与许可、手动冒烟清单。
