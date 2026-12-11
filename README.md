# WordCard 桌面单词卡

Windows 桌面悬浮单词卡：内置考试词库、自动轮播、翻转看释义与权威词典例句、简化的间隔重复复习。

## 功能

- 无边框半透明卡片，置顶、可拖动，位置/尺寸/不透明度持久化
- 内置词库：CET-4 / CET-6 / 考研 / 雅思 / 托福（可多选组合）
- 点击翻面；自动轮播（正面 N 秒 → 背面 N 秒 → 下一词，可调 5–60 秒，悬停暂停）
- 评分「认识 / 模糊 / 不认识」→ 简化 Leitner 间隔重复（1/2/4/7/15 天、1 天、10 分钟）
- Merriam-Webster Learner's 词典例句（本地缓存，断网/无 Key 时自动降级）
- 托盘常驻；全局快捷键 Alt+W 显隐、Alt+N 下一词
- 设置内「开机自启」开关（自动维护 Windows 启动项）
- 学习进度与例句缓存存于 `%APPDATA%\wordcard\`

## 例句 API Key（免费）

1. 打开 <https://dictionaryapi.com/register/index> 注册账号（选 Learner's Dictionary）。
2. 注册后在账户页获取 API Key。
3. 卡片齿轮 → 设置 → 粘贴 Key → 保存。

## 安装 / 运行

- **安装版**：运行 Releases 中的 `WordCard-Setup-<版本>.exe`，可自选安装目录（建议 D 盘）。
- **便携版**（公司电脑拦截未签名安装包时使用）：下载 `WordCard-portable-<版本>.zip` 解压到任意目录（如 `D:\WordCard`），双击 `WordCard.exe` 运行；右键该 exe → 发送到 → 桌面快捷方式即可。功能与安装版一致，数据同样存于 `%APPDATA%\WordCard`。
- **开发模式**：见下方「开发」。

## 开发

```bash
# 本机 Node 便携版位于 D:\nodejs（见实施计划 Task 0）
export PATH="/d/nodejs:$PATH"
npm install
npm start        # 开发运行
npm test         # 单元测试（SRS / 存储 / 例句解析 / 词库校验）
npm run icons    # 重新生成图标
npm run fetch:wordbooks   # 重新下载内置词库
npm run dist     # 打包 NSIS 安装包（dist/）
```

## 数据来源与许可

- 本仓库以 [GPL-3.0](LICENSE) 许可证开源。
- 词库数据来自开源项目 [qwerty-learner](https://github.com/RealKai42/qwerty-learner)（GPL-3.0），经 `scripts/fetch-wordbooks.mjs` 转换后打包，遵循其许可证。
- 例句来自 Merriam-Webster Learner's Dictionary API（免费账号，非商业用途）；例句不随仓库分发，仅本地缓存。
- 仅用于个人学习使用。

## 手动冒烟清单

1. 启动 → 卡片出现，置顶，可拖动，位置重启还原。
2. 点击翻面 → 释义/例句正确显示；无 Key 时显示降级提示。
3. 标记三个按钮 → 跳到下一词；重启后到期逻辑生效（不认识 10 分钟后优先出现）。
4. 托盘：隐藏/显示、下一词、设置、退出。
5. 快捷键：Alt+W、Alt+N（含被占用时托盘气泡提示）。
6. 设置：换词库、调间隔/不透明度/尺寸即时生效；重置进度。
7. 断网启动 → 背词正常，例句区降级提示。
8. 安装包安装到 D 盘后重复 1–5。
