# 键盘工具 · Keyboard Tools for Maka

**v0.3.0** 已完整迁移至 [Apache Maka PR #7673](https://github.com/apache/maka/pull/7673) 正式官方底座（`ctx.desktop.leases` + 纯 Rust macOS `CGEventTap` `ctx.desktop.keyMapping`），**现已直接支持官方 Maka Nightly `>= 0.3.0-nightly.20261207.68`，无需自定义宿主构建**。

**v0.3.0** is built directly on the official [Apache Maka PR #7673](https://github.com/apache/maka/pull/7673) desktop capability lease (`ctx.desktop.leases`) and pure-Rust macOS `CGEventTap` (`ctx.desktop.keyMapping`) APIs. **Works out of the box on official Maka Nightly `>= 0.3.0-nightly.20261207.68` — no custom host build required.**

---

## 一键安装 · Installation

### 在 Maka 应用内安装（推荐） / Install in Maka (Recommended)

1. 打开 Maka（macOS 桌面版 `>= 0.3.0-nightly.20261207.68`）→ **设置 → 插件 → 社区插件**；
2. 搜索 **「键盘工具」**、**「键位映射」** 或 **`Keyboard Tools`**，点击一键安装并启用。

1. Open Maka Desktop for macOS (`>= 0.3.0-nightly.20261207.68`) → **Settings → Plugins → Community**;
2. Search **`Keyboard Tools`** or **`Remap keys`** and click **Install**.

### 通过 CLI 安装 / Install via CLI

```sh
maka application install-url \
  --url https://github.com/ARE404/maka-plugin-keyboard/releases/latest/download/plugin.maka-plugin
```

---

## 系统权限与安全说明 · Permissions & Safety

- **所需 macOS 权限 / Required macOS Permissions**：在「系统设置 → 隐私与安全性」中同时为 Maka 授予 **辅助功能（Accessibility）** 与 **输入监控（Input Monitoring）** 权限（如系统提示请重启 Maka）。
- **显式租约确认 / Explicit Lease Approval**：每次启用映射或修改已启用规则集合时，插件会基于规则集合生成确定性 `scopeDigest`，并通过 Maka 原生租约对话框请求授权；你可以随时在插件页或 Maka 设置中一键撤销租约，撤销后底层 `CGEventTap` 会立即卸载并释放按住的键。
- **安全输入自动暂停 / Automatic Secure Input Pause**：在密码框等 macOS Secure Input 场景下，映射会自动暂停并在离开后自动恢复，状态栏会实时提示当前状态。

---

## 支持的映射范围 · Supported Mapping Scope

严格对齐 Maka 官方 `CompiledRuleSet` 引擎能力（零无效选项）：

- **45 个 macOS Carbon 虚拟按键**：
  - 字母 `A–Z`（26 个）
  - 数字 `0–9`（10 个）
  - 控制与编辑键：`Return`、`Tab`、`Space`、`Delete`、`Escape`（5 个）
  - 方向键：`Left`、`Right`、`Down`、`Up`（4 个）
- **4 位修饰键组合**：`Shift (⇧)`、`Control (⌃)`、`Option (⌥)`、`Command (⌘)` 任意组合（`0..15`）
- **规则上限**：最多同时启用 **64** 条规则，自动拦截自循环与重复源快捷键
- **说明**：官方 `#7673` `CGEventTap` 引擎暂不包含 `CapsLock` 或独立修饰键（`flagsChanged`）映射，因此编辑器仅暴露真实可编译生效的按键与组合
- **内置一键预设**：
  - Vim 方向键（`Ctrl+H/J/K/L → ←/↓/↑/→`）
  - Emacs 导航（`Ctrl+P/N/B/F → ↑/↓/←/→`）
  - 快速取消（`Ctrl+G → Escape`）
  - Windows 编辑习惯（`Ctrl+C/V/X/Z → Cmd+C/V/X/Z`）
  - 终端编辑（`Ctrl+H → Delete`、`Ctrl+M → Return`）
- **快捷面板语法**：在快捷面板输入 `remap ctrl+j = down`（或 `改键 ctrl+g = esc`）即可快速添加规则

---

## 本地开发与校验 · Development

```sh
npm test       # 运行单元测试 (node --test)
npm run build  # 构建 dist/plugin.maka-plugin
npm run check  # 校验 manifest、ui.js 与 plugin.maka-plugin
```

## 历史版本 · Previous Releases

- [v0.3.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.3.0) — 官方 PR #7673 底座（推荐，支持官方 Nightly `>= 0.3.0-nightly.20261207.68`）
- [v0.2.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.2.0) — 旧版 PR #7511 原型宿主适配
- [v0.1.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.1.0) — 旧版 Keyboard Preview 原型
