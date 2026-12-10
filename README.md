# 键盘工具 · Keyboard Tools for Maka

**v0.4.0** 全面接入 [Apache Maka PR #7724](https://github.com/apache/maka/pull/7724) 官方 Karabiner 风格 **`keyMapping v2`** 底座，新增 **Caps Lock 轻按/长按（Tap-Hold）**、**Hyper 键**、**独立左右修饰键映射**、**按应用生效/排除条件（Per-App Conditions）** 与 **71 个 macOS 键位支持（含 F1–F12 与导航键）**，并对 `v0.3.0` 已有用户规则保持 100% 无损向后兼容。

**v0.4.0** upgrades to the official [Apache Maka PR #7724](https://github.com/apache/maka/pull/7724) Karabiner-style **`keyMapping v2`** engine — adding **Caps Lock Tap-Hold**, **Hyper key**, **standalone left/right modifier remaps**, **per-app conditions (`frontmostApplicationIf` / `frontmostApplicationUnless`)**, and **71 supported macOS keys (including F1–F12 and navigation keys)**, with 100% lossless backward compatibility for `v0.3.0` rules.

---

## 版本要求 · Maka Version Requirements

- **完整 `v0.4.0`（`keyMapping v2`）能力**：需要包含 [Apache Maka PR #7724](https://github.com/apache/maka/pull/7724) 的 macOS 桌面版 Maka（最新 `main` / 含 `#7724` 的 Nightly，预计 `>= 0.3.0-nightly.20261209`）。
- **向后兼容**：如果你仍在运行 `v0.3.0` 的 Maka Nightly（`>= 0.3.0-nightly.20261207.68`，仅含 `#7673`），纯快捷键组合规则（不含修饰键/Tap-Hold/应用条件）仍会按 v1 兼容格式下发，且原有本地存储配置自动无损迁移。

- **Full `v0.4.0` (`keyMapping v2`) features**: requires Maka Desktop for macOS with [Apache Maka PR #7724](https://github.com/apache/maka/pull/7724) (latest `main` / Nightly builds containing `#7724`).
- **Backward compatibility**: existing `v0.3.0` chord-only configurations migrate losslessly on load, and unconditional chord-only rule sets continue to send the v1-compatible apply payload.

---

## `v0.4.0` 新特性 · What's New in `v0.4.0`

- **Karabiner 风格一键快速预设 / One-Click Karabiner Presets**：
  - **Caps Lock 轻按 Esc / 长按左 Ctrl**（`Tap: Escape` / `Hold: Left Control`）
  - **Caps Lock 轻按 Esc / 长按 Hyper**（`Tap: Escape` / `Hold: Ctrl+Option+Shift+Cmd`）
  - **Caps Lock → 左 Ctrl**（1:1 独立修饰键映射）
  - **右 Cmd → 右 Option**（独立区分左右修饰键）
  - 完整保留并升级为一键开关的经典预设：Vim 方向键、Emacs 导航、快速取消、Windows 编辑习惯、终端编辑；互斥的 Caps Lock 预设一键切换时自动暂停冲突规则。
- **三模式自定义规则编辑器 / Three-Mode Rule Editor**：
  - **轻按 / 长按（Tap-Hold）**：支持任意触发键（含 Caps Lock、独立左右修饰键与普通键）、长按输出 **Hyper** 或任意 **侧边区分左右修饰键（`toWhileHeldKeys`）**、可选轻按输出（`toIfAlone`）与自定义判定时长（`50–2000 ms`，默认 `250 ms`）。
  - **独立修饰键（Modifier Remap）**：将 Caps Lock 或 8 个独立左右修饰键 1:1 映射为任意独立修饰键或普通键。
  - **快捷键组合（Shortcut Chord）**：支持 62 个普通键（含新增的 `F1–F12`、`Home`、`End`、`Page Up`、`Page Down`、`Forward Delete`）与 4 位修饰键组合。
- **应用作用域条件 / Per-App Conditions**：
  - 每条规则均可配置「所有应用」「仅在指定应用生效（`frontmostApplicationIf`）」或「在指定应用排除（`frontmostApplicationUnless`）」。
  - 内置常见 macOS 应用快捷选项（Terminal / iTerm2 / Ghostty / VS Code / Cursor / Xcode / Safari / Chrome / Warp），并支持手动输入任意自定义 Bundle ID（如 `com.jetbrains.intellij`）。
- **Caps Lock HID 状态感知 / Caps Lock Status Awareness**：完整支持 `#7724` 新增的 `hidMappingUnavailable` 降级运行态提示，外接键盘重连后点击刷新即可恢复。

---

## 一键安装 · Installation

### 在 Maka 应用内安装（推荐） / Install in Maka (Recommended)

1. 打开 macOS 桌面版 Maka → **设置 → 插件 → 社区插件**；
2. 搜索 **「键盘工具」**、**「键位映射」** 或 **`Keyboard Tools`**，点击一键安装并启用。

1. Open Maka Desktop for macOS → **Settings → Plugins → Community**;
2. Search **`Keyboard Tools`** or **`Remap keys`** and click **Install**.

### 通过 CLI 安装 / Install via CLI

```sh
maka application install-url \
  --url https://github.com/ARE404/maka-plugin-keyboard/releases/latest/download/plugin.maka-plugin
```

---

## 系统权限与安全说明 · Permissions & Safety

- **所需 macOS 权限 / Required macOS Permissions**：在「系统设置 → 隐私与安全性」中同时为 Maka 授予 **辅助功能（Accessibility）** 与 **输入监控（Input Monitoring）** 权限（如系统提示请重启 Maka）。
- **显式租约确认 / Explicit Lease Approval**：每次启用映射或修改已启用规则集合时，插件会基于当前生效规则（含应用条件与 Tap-Hold 配置）生成确定性 `scopeDigest`，并通过 Maka 原生租约对话框请求授权；你可以随时在插件页或 Maka 设置中一键撤销租约。
- **安全输入自动暂停 / Automatic Secure Input Pause**：在密码框等 macOS Secure Input 场景下，映射会自动暂停并在离开后自动恢复。

---

## 支持的映射范围 · Supported Mapping Scope

严格对齐 Apache Maka PR #7724 `CompiledRuleSet::compile_v2` 契约（零无效选项）：

- **71 个 macOS Carbon 虚拟按键**：
  - Caps Lock + 8 个独立左右修饰键（Left/Right Control、Option、Shift、Command，共 9 个）
  - 字母 `A–Z`（26 个）与数字 `0–9`（10 个）
  - 编辑与导航键：`Return`、`Tab`、`Space`、`Delete`、`Escape`、`Home`、`End`、`Page Up`、`Page Down`、`Forward Delete`（10 个）
  - 方向键：`Left`、`Right`、`Down`、`Up`（4 个）
  - 功能键：`F1–F12`（12 个）
- **规则上限**：三类规则总计最多同时启用 **64** 条；单条规则最多 32 个应用 Bundle ID 条件；自动拦截自循环、同表重复与跨表冲突。
- **快捷面板语法**：在快捷面板输入 `remap ctrl+j = down`、`remap capslock = lctrl` 或 `改键 rcmd = ropt` 即可快速添加规则。

---

## 本地开发与校验 · Development

```sh
npm test       # 运行单元测试 (node --test)
npm run build  # 构建 dist/plugin.maka-plugin
npm run check  # 校验 manifest、ui.js 与 plugin.maka-plugin
```

## 历史版本 · Previous Releases

- **v0.5.0** — 新增 Windows 桌面版全局键位映射适配（对齐 [Apache Maka PR #7794](https://github.com/apache/maka/pull/7794)，支持 Windows 71 键键帽、安全预设、旧宿主区分、不兼容规则保留与 12 语言文案）
- [v0.4.1](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.4.1) — 修复 `v0.4.0` 快捷面板工具 `tool.render` 参数解构与 macOS 桌面平台守卫回归
- [v0.4.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.4.0) — 官方 PR #7724 `keyMapping v2` 底座（Karabiner 风格 Caps Lock Tap-Hold、Hyper 键、独立左右修饰键、Per-App 应用作用域条件）
- [v0.3.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.3.0) — 官方 PR #7673 底座（支持官方 Nightly `>= 0.3.0-nightly.20261207.68`）
- [v0.2.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.2.0) — 旧版 PR #7511 原型宿主适配
- [v0.1.0](https://github.com/ARE404/maka-plugin-keyboard/releases/tag/v0.1.0) — 旧版 Keyboard Preview 原型
