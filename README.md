# DeepSeek Side Q&A

为 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 实现的右侧边栏侧边提问插件：在当前主会话旁边打开一个独立的侧边会话，复用现有 Conversation 组件，并可在插件内临时切换模型，而不影响主会话与全局默认模型。

本项目以「独立仓库」形式开源，当前通过补丁方式集成到 deepseek-harness（见下方说明与 `patch/changes.patch`）。

---

## 功能特性

- **右侧边栏入口**：右侧边栏 Start 页提供 Side Q&A 引导卡片，同时注册 `/sideqa` 命令（Web Linux 默认快捷键受上游策略限制未绑定；macOS/Windows Web 与桌面端为 `Ctrl/Cmd+Alt+J`）。
- **空白 `origin:'side'` 子会话**：通过 Host `sideQa.create` 创建空白子会话，`parentSession` 指向当前主会话、无种子历史；子会话挂入当前 Workspace，并在源会话写入联动记录。
- **嵌入现有 Conversation**：侧边会话完整复用 deepseek-harness 的输入、流式消息、工具展示与历史恢复能力，而不是另起一套聊天 UI。
- **插件内会话级模型切换**：顶部模型栏读取 `remote.models.catalog`，支持 Provider、Model 与 reasoning effort（思考强度）选择；切换仅写入该侧边子会话的 `model/selection` 事件，**不会修改 dsh 全局默认模型**，主会话不受影响。
- **选区与文件上下文**：支持引用浏览器选区（或输入框选区）以及填写工作区相对路径文件；上下文项只保存在当前面板内存中，发送时以 `<side-qa-context>` 信封随消息记录进会话日志，刷新或关闭后不残留。
- **场景化提示**：在 side 会话内点击入口会提示「侧边会话内不能再创建侧边提问，请返回主会话后再试」；在 subagent 会话内会提示对应的拒绝原因。
- **自动归档未使用会话**：关闭最后一个可见 tab 时，对没有任何使用事件的空白侧边会话静默归档；已有对话的侧边会话保留。

---

## 兼容版本

- 目标仓库：[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- 适配 commit：`9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`
- 插件包名：`@deepseek-ai/dsh-client-ui-side-qa`（版本 `0.3.0-rc.4`，跟随目标仓库包版本）
- 环境要求：Node.js 24+、pnpm 11+；Web 端使用现代 Chromium/Firefox/Safari。构建与运行依赖见目标仓库根目录 `package.json`。

> 说明：上游 commit 之后如果 Typert 契约生成、Session 投影或 Client slot 接口发生变化，补丁可能需要相应调整。

---

## 仓库结构

```text
deepseek-side-qa-repo/
├─ README.md                    项目说明
├─ LICENSE                      MIT（保留上游版权声明）
├─ NOTICE                       上游来源、修改范围与交互参考说明
├─ UPLOAD-TO-GITHUB.md          纯网页上传到 GitHub 的步骤
├─ .gitignore
├─ patch/
│  └─ changes.patch             应用到 deepseek-harness 的完整补丁
├─ src/
│  └─ client-ui-side-qa/        新增包源码与测试快照（对应补丁里的 packages/experimental/client-ui-side-qa）
│     ├─ package.json / cordis.patch.yml
│     ├─ tsconfig*.json / tsdown.config.ts
│     ├─ src/                   Host + Client 源码
│     └─ tests/                 Client 单元测试
└─ docs/
   ├─ VERIFICATION.md           开发与回归验证记录
   └─ QA-REPORT.md              独立质检验收报告（第二轮）
```

---

## 打补丁与构建

当前独立插件仓库以补丁方式交付。原因是插件的 Host Remote 依赖 deepseek-harness 的 Typert 生成器，而生成器要求工作区内同时存在 `tsconfig.host.json`、`tsconfig.client.json` 与 `packages/` 目录结构（详见 `docs/VERIFICATION.md` 的 G1）。因此请先准备目标仓库，再应用补丁：

### 1. 准备目标仓库

```bash
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
git checkout 9e7a0955611d0ce6ad198b8b750cbb90ee1d120b
```

### 2. 应用补丁

把本仓库放到任意目录（例如 `~/deepseek-side-qa-repo`），在 deepseek-harness 根目录执行：

```bash
git apply --check /path/to/deepseek-side-qa-repo/patch/changes.patch
git apply /path/to/deepseek-side-qa-repo/patch/changes.patch
```

补丁包含：

- 新增包 `packages/experimental/client-ui-side-qa/`（与本仓库 `src/client-ui-side-qa/` 内容一致）
- 仓库级集成：`scripts/experimental-package-policy.ts`、`tsconfig.base.json`、`tsconfig.host.json`、`tsconfig.client.json`、`pnpm-lock.yaml`

### 3. 安装依赖、类型检查与构建

```bash
pnpm install --frozen-lockfile
pnpm run typecheck          # Host Typert + Host/Client 编译与聚合检查
pnpm run build:lib          # Host + Client 编译与打包
pnpm run build:web          # Web 前端构建
```

单包迭代与测试：

```bash
pnpm exec tsc -b packages/experimental/client-ui-side-qa/tsconfig.host.json
pnpm exec tsc -b packages/experimental/client-ui-side-qa/tsconfig.client.json
pnpm --filter @deepseek-ai/dsh-client-ui-side-qa bundle
pnpm exec vitest run packages/experimental/client-ui-side-qa/tests
```

> 若容器/机器缺少 C 编译工具链导致原生 addon 编译失败，请安装系统构建工具或参考 deepseek-harness 自身的原生依赖说明。

---

## 在本地 dsh 中安装与加载

以下命令都在 deepseek-harness 根目录执行。建议用独立 `DSH_HOME` 避免影响已有配置：

```bash
export DSH_HOME="$HOME/.dsh-sideqa"

# 1) 从默认 Web 模板创建 profile
pnpm dsh --profile sideqa --from-default-profile web --dump-config >/dev/null

# 2) 把刚打补丁生成的插件包安装/链接到 profile
pnpm dsh plugin --profile sideqa add \
  "$(pwd)/packages/experimental/client-ui-side-qa"

# 3) 确认 profile 包含插件 row（应能看到 side-qa）
pnpm dsh --profile sideqa --dump-config | grep -A3 side-qa

# 4) 启动本地 Web
pnpm dsh --profile sideqa --host 127.0.0.1 --port 3210 --no-open
```

打开启动日志中打印的完整地址（其中包含一次性登录参数，请直接复制完整链接）。进入任意主会话后展开右侧边栏，在 Start 页看到 **Side Q&A** 卡片；点击或执行 `/sideqa` 即可创建侧边会话。

---

## 模型配置说明

- **API Key 不进插件配置**：插件只负责模型路由、会话级模型事件与 UI，模型目录、Provider 凭证、请求发送仍走 dsh 现有的 Provider/凭证体系（dsh 设置页、profile 配置或环境变量）。请勿把 API Key 写进本仓库或提交到 Git。
- **切换模型**：侧边面板顶部的模型栏来自 `remote.models.catalog`；选择后调用插件自带 Host Remote `sideQa.selectModel`，仅对侧边子会话记录 `model/selection`。该路径从不调用 `agentDefaultModel.saveSelection`，所以主会话和其他跟随默认模型的会话不会被带偏。
- **默认模型（可选）**：可以在 profile 的 `cordis.patch.yml` 中按插件 id `side-qa` 覆盖插件配置，例如：

```yaml
- id: side-qa
  name: "@deepseek-ai/dsh-client-ui-side-qa"
  config:
    tabTitle: "Side Q&A"
    defaultProvider: "deepseek-official"
    defaultModel: "deepseek-flash"
    defaultReasoningEffort: "high"
    includeSelection: true
    includeCurrentFile: true
    maxContextFiles: 5
    maxContextChars: 8000
    keepMounted: false
    autoArchiveUnused: true
```

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `tabTitle` | `Side Q&A` | 右栏 tab 标题与子会话初始标题前缀 |
| `defaultProvider` | `""` | 新建侧边会话的 provider；空则跟随 dsh 默认模型 |
| `defaultModel` | `""` | 新建侧边会话的 model；需与 `defaultProvider` 同时配置，否则回退系统默认并提示 |
| `defaultReasoningEffort` | `""` | 新建侧边会话的思考强度；空则使用适配器默认 |
| `includeSelection` | `true` | 是否显示「引用选区」 |
| `includeCurrentFile` | `true` | 是否显示工作区文件路径输入 |
| `maxContextFiles` | `5` | 单次提问最多附加的文件路径数 |
| `maxContextChars` | `8000` | 单条选区文本最大字符数，超出截断 |
| `keepMounted` | `false` | 非激活 tab 是否保持挂载 |
| `autoArchiveUnused` | `true` | 关闭最后一个可见 tab 时归档未使用的侧边会话 |

- **无真实 Key 的本地调试**：可使用 deepseek-harness 自带 mock LLM（`packages/test-support/llm-mock-server`），把 `DEEPSEEK_BASE_URL` 指向本地 mock 地址并设置任意占位 `DEEPSEEK_API_KEY` 即可验证链路；mock 输出不代表真实模型效果。

---

## 验证与验收

- `docs/VERIFICATION.md`：技术门 G1–G4 结论、类型检查/单测/构建命令、Playwright + mock LLM 回归结果与遗留风险。
- `docs/QA-REPORT.md`：第二轮独立质检报告，结论为通过；保留 1 项低风险遗留 R1（提交瞬间复用官方输入机产生一次同 tick 的瞬时 `localStorage` 写入，刷新/关闭/发送后均无残留）。

---

## 已知限制

- **补丁形态**：尚未打通完全独立的 npm 包发布；Host Remote 依赖上游 monorepo 的 Typert 工作区生成流程，因此目前需应用 `patch/changes.patch` 到 deepseek-harness 后构建。独立仓库保存源码快照与补丁，便于分发与审阅。
- **未验证真实 DeepSeek API**：验证环境无真实 API Key，仅使用 mock LLM 覆盖创建、流式回复、日志落盘、模型切换与失败提示；真实网络鉴权与模型行为请自行在本地配置后验证。
- **无自动「当前打开文件」API**：目标 commit 的 Client 没有面向插件的全局活动文件/编辑器选区服务，因此采用「浏览器选区 + 工作区相对路径输入」的降级通道。
- **上下文提交瞬时写入（R1）**：上下文项只在面板内存中，未发送/刷新/关闭/发送后 `localStorage` 无选区或信封；但为复用官方输入机，提交时会在同一次同步调用内临时写入草稿信封、随后立即覆盖并清理，同源其他标签页理论上能观察到该瞬时 `storage` 事件的 `newValue`。若需要“零同步写入”，需上游提供不经持久化的提交草稿接口。
- **上游空白会话复用（R2）**：deepseek-harness 当前的 Workspace 空白会话复用只判断 `blank + cwd`，未排除 `origin:'side'`。若存在未使用且未归档的空白侧边子会话，全新浏览器上下文首次连接 Workspace 时可能复用该空白 side 会话作为主视图空白槽；正常关闭侧边 tab 会自动归档未使用会话，从而规避该路径。
- **Web Linux 快捷键**：受上游 `dsh-client-shortcuts` 保留策略限制，Linux Web 未绑定默认快捷键；卡片与 `/sideqa` 命令可用。

---

## 许可证与致谢

- 本项目基于 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（commit `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`，MIT）修改与扩展。
- 本项目采用 MIT 许可证：保留上游 `Copyright (c) 2026 DeepSeek`，新增代码版权为 `Copyright (c) 2026 deepseek-side-qa contributors`。完整条款见 `LICENSE`，修改范围见 `NOTICE`。
- 交互设计上参考了侧边栏聊天类产品的使用习惯；Antigravity 仅作为交互参考，未复制其代码或素材，本项目与其无关联或背书关系。
