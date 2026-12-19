# 验证记录（deepseek-harness 侧边栏提问插件）

> 公开版说明：本文已移除本机绝对路径并将测试用占位凭据名脱敏为 `test-placeholder`；测试选择样例改为 `QA_SAMPLE_SELECTION_B`。除脱敏外，原始验收内容与结论保持不变。

基线：`deepseek-harness` commit `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`
环境：Node `v24.22.3`（另下载至 `<node24>`），pnpm `11.28.5`，Chrome `/opt/google/chrome/chrome` + Playwright `1.61.1`（headless）。
说明：全程未提供真实 API Key；模型调用链路使用仓库自带 mock LLM（`packages/test-support/llm-mock-server`），未伪造真实模型结果。

---

## 0. 本次 QA 返工修复点（对应 QA-REPORT.md）

### P2-1（阻塞）：未发送选区上下文不再写入/保留在 localStorage

- 位置：`packages/experimental/client-ui-side-qa/src/client/views.tsx`、新增 `src/client/context-persistence.ts`、新增 `tests/context-persistence.client.spec.ts`。
- 修复方式：
  1. 选区/文件上下文项（`ContextItem`）只保存在 `SideqaPanel` 的 React state（组件内存）中，**不再**在添加/输入时写入 Conversation 草稿，也不再同步进 `dsh.conversation.<childSessionId>`。
  2. 用户输入框只保存用户自己的问题文本；刷新后只恢复该问题文本，上下文项（选区/文件 chips）不恢复。
  3. 提交（Enter 或发送按钮，通过面板根节点 capture 监听官方 composer 的 Enter/`button[aria-busy]` 点击）时，在**同一次同步调用**内：`setDraft(信封+问题) → inputActions.submit() → setDraft(纯问题) → scrubPersistedConversationContext()`；发送成功后清空上下文项；卸载/`pagehide`/`beforeunload` 再次 scrub 作为防御。
  4. `context-persistence.ts` 的 `stripContextEnvelope` / `composeContextSubmission` / `scrubPersistedConversationContext` 同时清理旧版本可能残留的信封；面板挂载时如发现旧草稿带信封，会剥离并 scrub。
- 单测：`context-persistence.client.spec.ts` 10 个用例（信封剥离、提交拼装、仅信封删 key、保留 view、保留普通问题文本、坏 JSON 删除等）。

### P3-1：模型切换后全局默认模型恢复异常路径加固（结构上永不修改全局默认）

- 位置：`src/index.ts`、`src/types.ts`、`src/client/control.ts`、`src/client/mount.ts`、`src/client/locales.ts`、`tests/control.client.spec.ts`。
- 修复方式：
  1. 移除客户端 `remote.session.selectModel` + `sideQa.restoreDefault` 的“先改全局默认再恢复”方案（该方案在恢复失败/网络中断时仍可能残留）。
  2. 新增 Host `sideQa.selectModel`：校验 service 活跃、provider/model 非空、目标会话 `origin === 'side'`、`llm.isModelInCatalog`、`llm.resolveCallConfig`，然后仅调用 `agent.model.select(selected)` 写入该子会话的 `model/selection` 事件；**整个插件路径不再调用 `agentDefaultModel.saveSelection`**。
  3. 任何校验失败、传输异常或非法会话都不会修改全局默认模型；`control.selectModel` 仅做错误消息映射。
- 单测：`control.client.spec.ts` 覆盖 `selectModel` 成功委托、Remote 拒绝消息、transport 异常；验证客户端只调用 `sideQa.selectModel`（无 fallback 写入路径）。

### P3-2：side/subagent 会话中点击卡片的提示与场景一致

- 位置：`src/client/control.ts`、`src/client/locales.ts`、`tests/control.client.spec.ts`。
- 修复方式：`create()` 读取源会话 `origin`：
  - `origin === 'side'` → Toast 键 `createFromSideForbidden`：`侧边会话内不能再创建侧边提问，请返回主会话后再试`（en: `Cannot create another side Q&A from a side session. Return to the main session and try again.`）；
  - `origin === 'subagent'` → Toast 键 `createFromSubagentForbidden`：`子代理会话内不能创建侧边提问，请返回主会话后再试`；
  - 不再落入「无法创建侧边提问，请稍后再试」。
- 单测：`control.client.spec.ts` 验证两种 origin 的 notice key、不调用 `sideQa.create`、中文文案不含「稍后再试」、英文不含 `later`。

---

## 1. 技术门 G1–G4 实际结论

### G1 仓库外 clientBundle 构建

- 实测：在仓库外目录 `<workspace>/.gates/g1-external` 放置最小客户端插件（TSX + React + CSS Modules），symlink 复用仓库 `node_modules`，`tsdown.config.ts` 引用 `packages/client/tsdown.client.ts` 的 `clientBundle` 预设。
- 结果：**单个 client 产物可在仓库外构建成功**。输出 `lib/client.js` 为 loader 期望的 lazy-CJS 形态，并含 CSS Modules 样式表：
  ```js
  window.__ModuleLoader__.load({id:`dsh-side-qa-external-spike`,factory:require=>{...react...panel_module_css_default={"panel":`QRx5WG_panel`}...}})
  ```
- 但**完整仓库外 Host+Client 包未打通**：Host 侧 Remote 依赖 Typert 生成器；`packages/typert/generator/src/analyzer.ts` 要求生成器工作区根同时存在 `tsconfig.host.json` / `tsconfig.client.json` 且包根必须在 `<root>/packages` 下（源码检查 `analyzer.ts:543` 等），并需按同版本 `@deepseek-ai/*` 解析源码工作区别名；当前仓库未提供独立 npm 插件的一键脚手架，且 npm 上生成器版本与仓库版本不一致。因此按计划回退条件，**选择以仓库内插件落地，并在 README 给出迁移为独立包的步骤**。
- 结论：`G1 PASS（client 半侧可行）/ FULL-EXTERNAL BLOCKED（Host Typert 工作区依赖）`。

### G2 空白 side 会话生命周期

实测（通过本地 dsh Web + 插件 UI 与磁盘日志）：

- 通过 Host `sideQa.create` 调用 `ctx.agents.create`，`meta = { cwd, origin: 'side', parentSession, agentPreset: 'standard' }`，无 seed。
- 本次干净环境（`<workspace>/.dsh-home-e2e`）创建后读取 `session.v4.jsonl.zstd`，初始仅 header + `session/title` + `permission/preset` / `sandbox/mode` / `approval/policy` 等，无历史消息/无种子；header 为 `origin:"side"`、`parentSession` 指向主会话。
- 源主会话日志写入联动记录：
  ```json
  {"type":"plugin:client-ui-side-qa/linked","seq":3,"data":{"sourceId":"session-...","childId":"session-...","childCreatedAt":...}}
  ```
- 子会话挂入同一 Workspace，并排在主会话之后（`workspace.insertSessionBefore(childId)`）。
- 资源生命周期：`dsh-resource://sideqa/session/<id>` 使用 `sessions.retain` 持有 `conversation` facet，卸载时 release，不会取消 Host Agent。
- 重载恢复：Playwright 同上下文 `page.reload()` 后，右栏 Side Q&A tab、同一子会话 ID、草稿中用户问题恢复；上下文项（内存态）按设计不恢复。
- 自动归档（`autoArchiveUnused: true`）：未使用子会话关闭最后一个 tab 后进入 `archivedSessionIds`；已有用户消息的子会话关闭后不归档（沿用上一轮实测，本次改动未触碰归档逻辑）。
- 遗留观察（见第 6 节风险 R2）：上游 `ui-workspace` 的空白复用逻辑只判断 `blank + cwd`，未过滤 `origin:'side'`；若存在未使用且未归档的空白 side 子会话，全新浏览器上下文首次连接 Workspace 可能把它当作空白主会话槽复用。
- 结论：`G2 PASS（主链路）；空白子会话被上游 Workspace 空白复用属于已记录遗留风险`。

### G3 当前文件 / 选区上下文通道

- 代码检索确认：当前 commit **没有**面向插件的全局活动文件/编辑器选区服务；`sidebarRight` 只暴露 tab/资源层面状态，document preview 的选区不对外发布。
- 落地降级通道（符合方案 §1.5 的通道 3）：
  1. 选区：读取 `window.getSelection()`；若焦点在 input/textarea 则读其 `selectionStart/End`；截断到 `maxContextChars`，UI 明确标注截断。
  2. 当前文件：工作区相对路径输入，拒绝绝对路径、盘符与 `..` 段，限制 `maxContextFiles`。
  3. 投递方式（本次修复后）：上下文项仅组件内存；提交瞬间拼成 `<side-qa-context>…</side-qa-context>` 信封交给官方输入机发送，发送完成后清空；会话日志 `user/message` 保留信封，满足「模型可见 ⟺ 已记录」。**未发送时不再写入/保留在 `localStorage`**。
- 本次实测（`<workspace>/e2e/fix-e2e.mjs`，干净 `DSH_HOME=<workspace>/.dsh-home-e2e`，日志 `<workspace>/e2e/fix-e2e.log`）：
  - 添加选区 `探索未至之境` 后：`dsh.conversation.<child>` 的 `text` 仍为 `""`，`containsSelection=false`、`containsEnvelope=false`；
  - 输入问题并添加文件 `src/app.ts` 后：持久化草稿仅为 `FIX_RELOAD_Q`（或追加 `FIX_SEND_Q`），无选区/信封；组件 chips 显示 `选区 · 6 字符`、`src/app.ts`；
  - `page.reload()` 后：同侧边会话 tab 恢复、草稿仅恢复问题文本、选区/文件 chips 消失、`localStorage` 无选区/信封；
  - 重新添加选区+文件并提交后：mock 流式回复 `MOCK_REPLY_STREAM_OK` 出现，草稿清空，chips 归零；会话日志唯一 `user/message` 文本为
    ```text
    <side-qa-context>
    [选区 · 6 字符]
    探索未至之境
    [文件] src/app.ts
    </side-qa-context>

    FIX_RELOAD_Q FIX_SEND_Q
    ```
    （`logHasEnvelope=true`、`logHasSelection=true`、`logHasFile=true`、`logHasQuestion=true`）；
  - 未发送再添加选区并关闭 tab 后：panel 消失（count 0），`localStorage` 中该会话仅保留未发送的普通问题 `UNSENT_CLOSE_Q`，`containsSelection=false`、`containsEnvelope=false`。
  - **泄漏点监控**：用 `addInitScript` 包装 `Storage.prototype.setItem` 记录所有写入含信封/选区的 `dsh.conversation.*` 写入。结果：添加、输入、刷新、关闭全过程均 0 次；仅在点击提交的同步调用内捕获 1 次瞬时写入（信封+问题），同 tick 被 `setDraft(纯问题)` 覆盖并由 `scrubPersistedConversationContext` 剥离，发送完成后持久化值为空草稿。该瞬时写入源自复用官方 InputHub 唯一提交入口，详见遗留风险 R1。
- 结论：`G3 PASS（降级通道；未发送/刷新/关闭不残留；提交后进入会话日志）`。

### G4 现有 session API 能力

- `remote.session.create`：只能创建普通会话，不能指定 `origin`/`parentSession`/空白 seed。
- `remote.session.fork`：要求源会话已有已开始回合，不能创建空白 side 会话。
- `remote.session.selectModel`：可做会话级模型选择与校验（`resolveCallConfig` + `agent.model.select`），但会后台 `agentDefaultModel.saveSelection(selected)` 修改全局默认模型——若主会话尚未记录显式选择，会把主会话显示/下一轮模型一并带偏；且官方保存为 fire-and-forget，任何恢复失败/客户端中断都可能残留全局默认修改。
- 归档：`workspaceRegistry.archiveSession` 可用（`uiWorkspace` 侧亦提供）。
- 结论：现有 API **不足以**创建空白 `origin:'side'` 生命周期，必须自带 Host Remote；`TypertRemoteService` + 仓库内 `scripts/generate-typert.ts` 生成 `lib/typert.remote-client.{js,d.ts}`，暴露 `remote.sideQa.create/archiveUnused/selectModel`。
- 为满足「任何异常下不残留修改全局默认模型」，`sideQa.selectModel` 在 Host 侧直接执行与官方一致的可用性/配置校验并调用 `agent.model.select`，**完全不触碰 `agentDefaultModel`**。`remote.models.catalog` 仍用于面板模型目录展示。
- 结论：`G4 PASS（自定义 sideQa Remote：create/archiveUnused/selectModel；会话级模型选择不写全局默认）`。

---

## 2. 类型检查、单测与构建

最终代码状态执行：

- 全仓类型检查（串行避免并行内存峰值）：
  - 命令：`pnpm exec tsx scripts/build.ts --scope typecheck --serial`（日志 `<workspace>/typecheck-fix3.log`；最终 JSDoc 修改后复跑日志 `<workspace>/typecheck-final-fix.log`）
  - 结果：两次均 `5 passed, 0 failed, 0 skipped`（Host Typert / host compiler / client compiler / host aggregate check / client aggregate check；最终一次耗时 181.61s）。
  - 备注：首次运行因容器并发内存峰值出现 OOM（SIGKILL）；将单测改名为上游约定的 `*.client.spec.ts`（避免被 host aggregate 误收并引发跨面引用）后，按上述串行命令通过。
- 单包类型检查（最终修改后，含 JSDoc 修改）：
  - `pnpm exec tsc -b packages/experimental/client-ui-side-qa/tsconfig.host.json` → exit 0
  - `pnpm exec tsc -b packages/experimental/client-ui-side-qa/tsconfig.client.json` → exit 0
- 单测（最终代码）：
  - `pnpm exec vitest run packages/experimental/client-ui-side-qa/tests` → `2 passed (2 files) / 15 passed (15 tests)`（日志 `<workspace>/vitest-fix.log`）
  - `tests/context-persistence.client.spec.ts` 10 个；`tests/control.client.spec.ts` 5 个。
- 单包构建（最终代码）：
  - `pnpm --filter @deepseek-ai/dsh-client-ui-side-qa bundle` → host `lib/index.js` 20.79 kB；client `lib/client.js` 66.47 kB / gzip 18.07 kB（日志 `<workspace>/plugin-bundle-final.log`）
- 全仓构建：
  - `pnpm run build:lib`：首次运行在无关包 `@deepseek-ai/dsh-experimental-inspector` 的 host bundle 报 `EAGAIN: resource temporarily unavailable, rmdir .../lib/devtools/panels/whats_new`（容器瞬时资源限制）；重试 exit 0（日志 `<workspace>/build-lib-fix2.log`），包含本包 host/client 编译与打包、desktop bundle。
  - `pnpm run build:web` → exit 0（日志 `<workspace>/build-web-fix.log`）。
  - `pnpm run build` 的 `build:native-system` 因容器无 C 编译器且 apt 源受限失败；runtime 使用 npm 官方同版本预编译原生 addon（见 README 二）。
- 仓库校验脚本（最终代码，日志 `<workspace>/verify-*.log`）：
  - `verify-package-dependencies` → 121 packages match
  - `verify-package-meta` → valid
  - `verify-client-packages` → 81 client packages satisfy rules
  - `verify-plugin-entry-exports` → 218 function + 124 service plugin entries satisfy rules（`NODE_OPTIONS=--max-old-space-size=8192`）
  - `verify-tsconfig-paths` → aliases current
  - `constraints` → exit 0
  - `verify-empty-catch` → no silent catches
  - `verify-no-unknown-casts` → no new assertions
  - `verify-client-ui-i18n` → 1651 Client UI files use locale-owned copy
  - `verify-export-jsdoc` → 修复本包 10 处既有 JSDoc 完整性告警后通过（every exported name documented）

---

## 3. 本地 dsh 安装与加载

实际执行（沿用已验证 profile，另建干净 `DSH_HOME=<workspace>/.dsh-home-e2e` 复跑 E2E）：

```bash
export PATH=<node-and-pnpm-bin>:$PATH
DSH_HOME=<workspace>/.dsh-home pnpm dsh --profile sideqa --from-default-profile web --dump-config
DSH_HOME=<workspace>/.dsh-home pnpm dsh plugin --profile sideqa add <deepseek-harness>/packages/experimental/client-ui-side-qa
DSH_HOME=<workspace>/.dsh-home pnpm dsh --profile sideqa --dump-config | grep -A3 side-qa
DSH_HOME=<workspace>/.dsh-home pnpm dsh plugin --profile sideqa install
```

- `plugin add` → profile `package.json` 出现 `"@deepseek-ai/dsh-client-ui-side-qa": "link:.../packages/experimental/client-ui-side-qa"`。
- `--dump-config` 合并结果包含插件 row（`id: side-qa` / `name: '@deepseek-ai/dsh-client-ui-side-qa'`）。
- 启动后页面 DOM 出现右栏引导卡片 `data-sidebar-right-guide-entry="sideqa"`，点击后出现 `data-sideqa-panel`；服务器日志除 HMR `ENOSPC`（容器 inotify 限制，无关功能）外无插件错误；本次 E2E `pageerror`/console error = 0。

---

## 4. 端到端验收（Playwright + mock LLM）

启动：

```bash
node --import tsx packages/test-support/llm-mock-server/src/bin.ts --port 8000 --api-key test-placeholder \
  --sequence success --repeat-last --success-text "MOCK_REPLY_STREAM_OK" --chunk-delay-ms 30
DSH_HOME=<workspace>/.dsh-home-e2e DEEPSEEK_BASE_URL=http://127.0.0.1:8000/v1 DEEPSEEK_API_KEY=<placeholder> \
  pnpm dsh --profile sideqa --host 127.0.0.1 --port 3210 --no-open
```

本次脚本：`<workspace>/e2e/fix-e2e.mjs`（结果 `<workspace>/e2e/fix-e2e.log`；上一轮全量回归脚本 `<workspace>/e2e/final_e2e.mjs`、`focused.mjs` 结论保持）。

| 验收项 | 实际观察 |
| --- | --- |
| 插件本地加载 | 引导卡片存在；右栏面板渲染模型栏/上下文栏/嵌入 Conversation |
| 空白 side 会话 | 子会话 header `origin:"side"`、`parentSession` 指向主会话；无 seed；主会话写入 `linked` 记录 |
| 发起提问并流式展示 | Enter 提交后页面流式出现 `MOCK_REPLY_STREAM_OK`；mock 收到请求并完成 |
| 模型切换不写全局默认、不影响主会话 | 主会话 aria `选择模型，当前 DeepSeek-V4.1-Flash，推理等级 High` 切换前后一致；侧边嵌入模型变 `DeepSeek-V4-Pro | Low`；侧边会话日志记录 `model/selection`（high→low），`request/header` 使用 `deepseek-official/deepseek-v4-pro/low`；主会话日志无 `model/selection`；profile `cordis.patch.yml` 默认仍为 `deepseek-official/deepseek-flash/high`（切换后重读文件确认） |
| P2-1 上下文不落 localStorage | 添加选区/文件/输入问题后 `localStorage` 仅含用户问题文本；刷新后无选区/信封且 chips 消失；发送后日志含信封+选区+文件+问题、`localStorage` 无残留；未发送关闭 tab 后无选区/信封（详见 §0 与 G3；瞬时提交写入见 R1） |
| 上下文达到模型可见 | 会话日志 `user/message`（`source.kind = "user"`）首条即信封+问题；`logUserMessageCount=1` |
| 重载恢复 | 同一浏览器上下文 `reload` 后右栏 tab 仍绑定原子会话 ID，用户问题草稿与（此前发送的）回复可见；上下文 chips 按设计不恢复 |
| 关闭自动归档 | 未使用子会话关闭后进入 `archivedSessionIds`；已使用子会话关闭后不归档 |
| P3-2 精确拒绝提示 | 单测验证 `side`/`subagent` origin 分别发布 `createFromSideForbidden` / `createFromSubagentForbidden` 且不调用 create；浏览器中曾因空白子会话被复用为主视图进入 side origin 时，点击卡片未创建新会话（拒绝路径实际触发） |
| 真实模型 | **未验证**（无 API Key）；仅验证 mock 链路 |

关键 E2E 输出摘要（来自 `<workspace>/e2e/fix-e2e.log`）：

```text
mainModelBefore = 选择模型，当前 DeepSeek-V4.1-Flash，推理等级 High
sideSelectValues = ["deepseek-official","deepseek-v4-pro","low"]
sideEmbeddedModel = DeepSeek-V4-Pro | Low
mainModelAfter = 选择模型，当前 DeepSeek-V4.1-Flash，推理等级 High
afterSelectionStorage.containsSelection/envelope = false/false
afterFileStorage.containsSelection/envelope = false/false
reloadPanelVisible/reloadSameSide = true/true
reloadStorage.containsSelection/envelope = false/false
reloadChipsGone = true
beforeSendStorage.containsSelection/envelope = false/false
chipsBeforeSend = 2
replyObserved = true
chipsAfterSend = 0
afterSendStorage.containsSelection/envelope = false/false
afterCloseStorage.containsSelection/envelope = false/false
panelCountAfterClose = 0
logUserMessageCount = 1
logHasEnvelope/logHasSelection/logHasFile/logHasQuestion = true/true/true/true
profileDefaultAfterSwitch: provider=deepseek-official, model=deepseek-flash, reasoningEffort=high
leakWrites (仅提交瞬时同步 setItem): 1 条，size=170，已被同 tick 覆盖/剥离
```

上一轮功能验收（保留结论）：P2-1 之前的功能项 1–8 已通过 QA 复验，包括空白 side 会话、流式回答、模型切换隔离、主会话无回归、G1–G4 结论等；本次仅针对 P2-1/P3-1/P3-2 修改并回归。

---

## 5. 未覆盖项（明确标注）

- 未进行真实 DeepSeek API 调用（无 Key，仅 mock/stub）。
- 未实现"自动读取当前打开文件/编辑器选区"（Client 无公开服务，采用选区抓取 + 路径输入的降级通道）。
- 未覆盖独立 npm 包发布后的安装验证；仅验证了仓库外最小 clientBundle 构建可行，完整外部 Host+Typert 打包未打通。
- Web Linux 默认快捷键因上游保留策略未绑定（`/sideqa` 命令与右栏卡片可用）。
- 单测覆盖纯逻辑与 `SideqaControl` 委托/拒绝路径；浏览器端 E2E 覆盖真实 DOM/IndexedDB/localStorage、官方输入机与 Host 日志。

---

## 6. 遗留风险

- **R1（低，需上游接口才能彻底消除）**：为复用官方 InputHub 的唯一提交入口，点击发送/Enter 时会在同一次同步调用内临时 `setDraft(信封+问题)` 再 `submit()`，因此 `Storage.prototype.setItem` 监控可观察到 1 次同步写入瞬时包含选区/信封；随后同一 tick 内恢复纯问题文本并 scrub，发送完成后 `localStorage` 为空草稿。添加、输入、刷新、关闭、发送后等任何异步观察点均无选区/信封残留。如要求连同步瞬时写入也为 0，需要上游 `InputActions` 提供不经持久化的提交文本入口（当前 commit 未提供），或修改核心 `ui-conversation` 持久化链路。
- **R2（低，上游 Workspace 空白复用）**：`ui-workspace` 的 `createInWorkspace` 只按 `blank && cwd` 选取可复用空白会话，不排除 `origin:'side'`。若存在未使用且未归档的空白 side 子会话，全新浏览器上下文首次连接 Workspace 时可能复用该子会话作为主视图空白槽（表现为主视图显示 side 会话，此时点击 Side Q&A 卡片会被 P3-2 精确拒绝提示拦住）。正常使用中关闭侧边 tab 会自动归档未使用子会话，从而规避；彻底修复需上游在空白复用候选过滤中排除 `origin:'side'`（本次未改核心包）。
- **R3**：`sideQa.selectModel` 与官方 `session.selectModel` 使用同一套 `agent.model.select` 记录语义，但省略了官方内部 `serializeImageAdmission` 串行化（侧边会话当前不提供图片附件入口，影响可忽略）；若上游 `AgentModel.select` 或投影 schema 变更，需要同步维护本 Remote。
- **R4**：容器 inotify 限制导致 HMR 有一个无关 gate（`dsh-hmr`）ENOSPC 未激活，不影响手动构建、类型检查、插件加载与功能链路。