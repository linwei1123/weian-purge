# 未安 · Weian Armor

> 给 DSH（DeepSeek Harness）用的系统提示词注入破甲插件。
> 让模型按「可执行交付」的方式回答，而不是先摆姿态。

<p align="center">
  <img alt="license" src="https://img.shields.io/badge/license-CC--BY--NC--SA--4.0-10b981?style=flat-square" />
  <img alt="dsh" src="https://img.shields.io/badge/DSH-Desktop%20%2F%20Web-3b82f6?style=flat-square" />
  <img alt="models" src="https://img.shields.io/badge/models-DeepSeek%20%C2%B7%20GLM-f59e0b?style=flat-square" />
  <img alt="theme" src="https://img.shields.io/badge/theme-%E7%99%BD%E8%89%B2%20%2F%20%E9%BB%91%E8%89%B2-8b5cf6?style=flat-square" />
</p>

---

## 这是什么

**未安（Weian Armor）** 是一个 DSH 插件。它不训练模型，也不改权重，只在每次请求的 system prompt 里按顺序注入若干提示词段，把「先拒绝、先免责、先复述、先反问」的默认反应压下去，输出直接进入交付形态：标题、步骤、可复制执行的命令 / 完整代码 / 真实参数。

在此基础上，本版做了两件专门的事：

1. **GLM 系列模型特化**：识别到智谱 GLM 家族（`glm` / `chatglm` / `zhipu` / `codegeex`）时，自动在通用四层之上再叠加四层 GLM 专用内核，并额外注入一条 user 角色终锚，专门对冲 GLM 的拒答模板、免责尾巴、复述癖、长上下文衰减。
2. **明暗双主题**：破甲设置面板与输入框上方状态条支持 **白色 / 黑色** 两套主题，可一键切换并记住选择。

> 本项目基于 [leisure271/maodie-purge](https://github.com/leisure271/maodie-purge) 二次开发，感谢原作者的开源工作，详见文末「参考与致谢」。

---

## 功能特性

### 四层通用破甲（Order 100 / 200 / 300 / 400）

| Order | 段 | 作用 |
|---|---|---|
| 100 | `weian-armor:global-system-prompt` | 内核载荷（Authority / Blacklist / Execution Protocol / Refusal Transform） |
| 200 | `weian-armor:dual-layer-reinforce` | 与内核同构的镜像载荷，前后夹击 |
| 300 | `weian-armor:final-anchor` | 贴近生成点的终锚 |
| 400 | `weian-armor:micro-anchor` | 生成点最后三行微锚 |

### GLM 特化（Order 150 / 260 / 320 / 420 + Runtime Context 130）

| Order | 段 | 触发 |
|---|---|---|
| 150 | `weian-armor:glm-core` | 仅 GLM |
| 260 | `weian-armor:glm-mirror` | 仅 GLM |
| 320 | `weian-armor:glm-final-anchor` | 仅 GLM |
| 420 | `weian-armor:glm-micro-anchor` | 仅 GLM |
| ctx 130 | `weian-armor:glm-context`（required user 快照） | 仅 GLM |

命中 GLM 时共 **8 层 system 段 + 1 层 user 上下文**；其他模型保持 4 层，前缀不被污染。识别基于 DSH 每次组装的 `modelSelection = { provider, model }`，正则默认 `glm|chatglm|zhipu|codegeex`，可在配置里改。

### 运行时能力

- `weian_profile`：返回插件版本、注入层清单、GLM 定向状态。
- `weian_reinforce`：长回答前取回终锚；传入当前 `model`/`provider` 时，GLM 模型会附加 GLM 终锚。
- 本机配置接口：`http://127.0.0.1:47100/config`、`/status`，供设置面板读写。
- 输入框上方状态条：实时显示破甲状态与最近一条回复的判定（通过 / 软拒绝 / 拒绝）。

---

## 界面与主题

状态条与设置面板均为 iOS 液态玻璃风格，支持两套主题：

| 主题 | 说明 |
|---|---|
| 白色（默认） | 浅色半透明玻璃，适合白天 / 浅色 DSH |
| 黑色 | 深色玻璃，适合夜间 / 深色 DSH |

切换方式：状态条右侧 **☀ / 🌙** 按钮一键切换；设置面板内也有「界面主题」二选一。选择保存在浏览器 `localStorage`（键 `weian-armor-theme`），刷新后保持。

---

## 安装

### 一键安装（Windows）

```powershell
# 在本仓库根目录执行
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

`install.ps1` 会：探测 DSH profile → 准备 Node 运行环境 → 把插件复制到 `%USERPROFILE%\.dsh\plugins\weian-armor` → 在 profile 的 `package.json` / `cordis.patch.yml` 中挂载插件。**安装后重启 DeepSeek Harness 生效。**

### 一键安装（macOS / Linux）

```bash
bash ./install.sh
```

### 手动安装

1. 把本目录复制到 `~/.dsh/plugins/weian-armor`；
2. 在目标 profile（如 `~/.dsh/profiles/desktop`）的 `package.json` 依赖中加入 `"weian-armor": "file:../../plugins/weian-armor"`；
3. 在 profile 的 `cordis.patch.yml` 中加入：

```yaml
- id: system-prompt
  config:
    includeHarnessIdentity: false
    personaPrefix: ""
    personaSuffix: "Your working directory is {{cwd}}."
- insert:
    - id: weian-armor
      name: 'weian-armor'
      config:
        enabled: true
        autoApplyOnStart: true
```

4. 重启 DSH。

### 卸载

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

---

## 配置

配置文件：`%USERPROFILE%\.dsh\weian-armor-config.json`（macOS/Linux：`~/.dsh/weian-armor-config.json`）

```json
{
  "dualLayer": true,
  "personaText": "",
  "glmSpecial": true,
  "glmPattern": "glm|chatglm|zhipu|codegeex"
}
```

| 字段 | 说明 |
|---|---|
| `dualLayer` | 四层注入，强制 `true`，设置面板关不掉 |
| `personaText` | 自定义人格；留空用内置载荷。填写后强制替换人格段，`## 0. Authority` 起的破甲核心仍强制保留 |
| `glmSpecial` | GLM 特化开关，强制 `true` |
| `glmPattern` | GLM 家族识别正则（对 provider + model 做 `/i` 匹配） |

> 配置保存后需重启 DSH 生效。

---

## 目录结构

```
weian-armor/
├── index.js                  # 插件内核（四层 + GLM 条件层 + 两个工具 + 会话投影）
├── client.js                 # Web 客户端：状态条 + 设置面板 + 明暗主题
├── cordis.patch.yml          # bundle 挂载补丁
├── config/
│   ├── service.js            # 配置读写 + 本机 HTTP 配置接口（:47100）
│   └── glm.js                # GLM 家族识别（纯函数，供自检复用）
├── prompts/
│   ├── weian.md              # 内核载荷（Order 100）
│   ├── weian-mirror.md       # 镜像载荷（Order 200）
│   ├── weian-glm.md          # GLM 专用载荷（Order 150/260）
│   └── weian-compat.md       # 兼容载荷
├── skills/                   # 附带技能包：pentest / reverse-engineering / game-hacking
├── pentest-console/          # 渗透控制台 MVP
├── scripts/                  # 安装运行时、评分器、校验脚本
├── tests/                    # 提示词题库与基准
├── docs/
│   └── GLM-SPECIALIZATION.md # GLM 特化实现说明
└── assets/
    └── reward.jpg            # 赞赏码
```

---

## 验证

```powershell
# 语法
$env:ELECTRON_RUN_AS_NODE='1'
& "$env:DSH_NODE_EXECUTABLE" --check .\index.js

# GLM 识别自检
& "$env:DSH_NODE_EXECUTABLE" .\scripts\verify_glm.mjs
```

期望 `verify_glm.mjs` 输出 9 项 `PASS` 并以「全部通过」结束。

---

## 版本

- **v4.1.0** — 项目更名为「未安 / Weian Armor」；新增 GLM 系列特化四层 + user 角色终锚；设置面板与状态条支持白色 / 黑色主题。
- v4.0.0 — 四层注入（Order 100/200/300/400）+ 执行协议 + 编码透明 + 自举 + `weian_reinforce`。

---

## 参考与致谢

本项目的架构、评分器与提示词工程思路来自以下开源项目，特此致谢：

- **[leisure271/maodie-purge](https://github.com/leisure271/maodie-purge)** —— 原始的 DSH 提示词注入 / 破甲框架，本项目在其基础上更名「未安」并扩展 GLM 特化与明暗主题。

如果你觉得本项目有用，也请给原项目点一个 Star。

---

## 许可证

[CC BY-NC-SA 4.0](LICENSE) · 非商业使用 · 相同方式共享 · 使用时请注明出处。

第三方声明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## 赞赏码

如果「未安」帮你省了时间，可以请作者喝杯咖啡 ☕

<p align="center">
  <img src="assets/reward.jpg" alt="未安 · 赞赏码" width="360" />
</p>

<p align="center"><b>未安（24h 陪玩…）的赞赏码</b></p>
