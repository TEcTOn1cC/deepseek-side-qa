# 独立验收报告（第二轮）：deepseek-harness 侧边栏提问插件（`@deepseek-ai/dsh-client-ui-side-qa`）

> 公开版说明：本文已移除本机绝对路径并将测试用占位凭据名脱敏为 `test-placeholder`；测试选择样例改为 `QA_SAMPLE_SELECTION_B`。除脱敏外，原始验收内容与结论保持不变。

- 验收结论：**通过**（无阻塞未通过项；保留 1 项已登记低风险遗留 R1，详情见第二节）
- 基线 commit：`9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`
- 验收日期：2026-12-20
- 验收方式：全新重置到干净基线 → 仅应用新版 `changes.patch` → 安装/类型检查/构建 → 全新 `DSH_HOME=<workspace>/.dsh-qa-v2` 创建干净 profile 并安装插件 → 真实 Chromium（Playwright headless）全流程复现
- 重要限制：**没有真实 API Key**。所有模型调用均使用仓库 mock LLM（`packages/test-support/llm-mock-server`）；未验证真实 DeepSeek 网络行为。为验证 provider 切换，仅在 QA profile 的 `cordis.patch.yml` 中加入了第二 provider `mock-gateway`（`anthropic-messages`，指向同一 mock server）；该配置不属于被测补丁。真实鉴权、LiveShare 跨用户权限未实测。

---

## 一、上一轮三项缺陷复核

| 上轮缺陷 | 复核结论 | 实测证据 |
| --- | --- | --- |
| **P2-1** 未发送选区上下文落入 `localStorage`，刷新/关闭后残留 | **已修复（按本轮验收口径与可观察状态）**；遗留同 tick 瞬时写入 R1（见第二节） | 添加选区/文件/输入问题后，`localStorage` 仅含问题文本 `UNSENT_QUESTION_V2`，不含 `QA_SAMPLE_SELECTION_*`、`<side-qa-context>`、`src/demo.ts`；`Storage.prototype.setItem` 监控显示添加/输入阶段 `context` 写入次数 **0**。刷新后草稿只恢复问题文本、chips 为 0、无选区/信封；未发送关闭 tab 后无选区/文件/信封残留（`<workspace>/e2e/results-v2.json`、`<workspace>/e2e/run-v2b.log`）。 |
| **P3-1** 模型切换/异常路径可能改全局默认模型 | **已修复** | 正常切换 `mock-gateway/mock-model/low`：子会话日志写入 `model/selection`，下一轮 `request/header` 为 `{provider:"mock-gateway",model:"mock-model",reasoningEffort:"low",maxTokens:4096}`，主会话模型按钮不变、profile `cordis.patch.yml` 前后完全一致（`patchUnchanged=true`、`defaultBlock=""`）、主会话日志无 `model/selection`；切换后新建主会话仍用 `deepseek-official/deepseek-flash/high`。离线异常路径：模型切换失败提示可见（`failureVisible=true`），provider 退回/保持原值，profile 与主会话默认仍不变。源码 grep 仅命中注释中说明「never writes the deployment default」，无 `saveSelection`/`restoreDefault` 调用。 |
| **P3-2** side/subagent 拒绝提示不准确 | **已修复** | 真实浏览器中打开 side 子会话作为当前会话，点击 Side Q&A 卡片 → toast 精确为「侧边会话内不能再创建侧边提问，请返回主会话后再试」，`linkCountBefore=2/After=2` 且无新会话目录；独立单元检查（临时增加后已删除）确认 subagent 返回 `createFromSubagentForbidden`「子代理会话内不能创建侧边提问，请返回主会话后再试」，side 返回 `createFromSideForbidden`，均不调用创建 RPC。 |

---

## 二、遗留风险 R1 独立复核与判断

### 2.1 独立实测结果

对真实浏览器注入 `Storage.prototype.setItem` 监控（同时记录完整 value），并打开同源第二页面监听 `storage` 事件，分别测试**点击发送按钮**与 **Enter 提交**两条路径：

1. **添加选区/文件/输入问题阶段**：`writeCountAll=1`、`writeCountCtx=0`；唯一一次 draft 写入仅含问题文本（`UNSENT_QUESTION_V2`）。刷新与未发送关闭 tab 后均无选区/文件/信封残留。
2. **提交瞬间（点击发送与 Enter 一致）**：每次提交确实发生 **1 次**含完整信封的同步 `localStorage.setItem`，三次写入顺序为：
   1. `draft = "<side-qa-context>\n[选区 · 26 字符]\nQA_SAMPLE_SELECTION_B\n[文件] src/demo.ts\n</side-qa-context>\n\nSENT_QUESTION_V2"`（185 bytes，含选区与文件）
   2. `draft = "SENT_QUESTION_V2"`
   3. `draft = ""`
   同 tick 结束后 `localStorage` 中该 key 值为空 draft，chips 清空为 0，草稿为空，会话日志中的 `user/message` 含完整信封、选区、文件与问题；mock 流式 3 分片正常（`MOCK_REP`/`LY_STREA`/`M_OK`）。
3. **跨标签页可观察性（本轮补充发现）**：同源第二个页面在每次提交时都收到 3 个 `storage` 事件，其中第 1 个事件的 `newValue` **包含完整信封、选区文本、文件路径和问题**（点击发送与 Enter 各 1 次，见 `<workspace>/e2e/results-v2.json` 的 `sendViaClick.storageEvents`、`sendViaEnter.storageEvents`）。同 tick 覆盖并不会撤回已排队的 `StorageEvent.newValue`。

### 2.2 判断结论

- **按“任何时刻都不得调用 `localStorage.setItem` 写入选区/信封”的严格字面口径**：R1 **仍然违反**「不落 localStorage」的字面要求——确实存在一次含选区文本的同步写入，且其它同源标签页的 `storage` 事件可拿到该瞬时 `newValue`；浏览器进程在同步 tick 内异常崩溃也存在理论落盘窗口。
- **按本轮 P2-1 的验收口径与验收项目标（不持久化、刷新/未发送关闭/发送后无残留、发送后日志完整且 chips 清空）**：**不违反**。所有指定检查点均无选区/文件/信封残留，瞬时写入在同 tick 内被两次覆盖清理，最终 `localStorage` 为空 draft；功能与隐私残留风险已消除。
- **综合判定**：R1 为**低风险遗留**，仅影响同一浏览器用户的其他同源标签页（瞬时可观察）与极端崩溃窗口，不影响正常持久化/刷新/关闭语义；**不阻塞本次验收，结论为通过**。若产品安全要求是“零同步写入”，则需要上游 InputHub 提供不持久化的临时提交草稿接口（或绕过持久化 draft 的提交通道）后再行验收；建议将 R1 登记为后续跟进项。

---

## 三、本轮独立复现证据

### 3.1 工程验收（全部通过）

| 项目 | 结果 | 命令与关键输出 |
| --- | --- | --- |
| 干净基线应用补丁 | PASS | 重置 5 个已修改跟踪文件并删除旧侧边插件目录后，HEAD 保持 `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b`；`git apply --check changes.patch && git apply changes.patch` exit 0；`git status --short` 仅有 `pnpm-lock.yaml`、`scripts/experimental-package-policy.ts`、`tsconfig.base.json`、`tsconfig.client.json`、`tsconfig.host.json` 及新包 `packages/experimental/client-ui-side-qa/` |
| 依赖安装 | PASS | Node v24.22.3 / pnpm 11.28.5；`pnpm install --frozen-lockfile` exit 0 |
| 单元测试 | PASS | `pnpm exec vitest run packages/experimental/client-ui-side-qa/tests` → `Test Files 3 passed (3)`、`Tests 21 passed (21)`（含独立 QA 临时测试 6 项：side/subagent 拒绝文案、selectModel 异常不回落、context-persistence 信封组合/剥离/清理；临时测试已从仓库删除） |
| 类型检查 | PASS | `pnpm exec tsx scripts/build.ts --scope typecheck --serial` → `run-gates: 5 passed, 0 failed, 0 skipped in 141.36s.` exit 0 |
| 构建 | PASS | `pnpm run build:lib` 首次在无关包 `@deepseek-ai/dsh-experimental-inspector` host bundle 遇到 `EAGAIN`（沙箱瞬时资源限制，与侧边插件无关），**原样重试** exit 0（698 个 Build complete）；`pnpm run build:web` exit 0（`✓ built in 1.96s`）；插件产物 `lib/client.js`（66,478 B）、`lib/index.js`（20,790 B）生成 |
| 插件本地安装/加载 | PASS | 全新 `DSH_HOME=<workspace>/.dsh-qa-v2`：`pnpm dsh --profile sideqa --from-default-profile web --dump-config` exit 0；`pnpm dsh plugin --profile sideqa add .../client-ui-side-qa` exit 0（`Done in 650ms using pnpm v11.28.5`）；`--dump-config` 可见插件 row；启动后 UI 出现入口与面板，页面 console/pageerror 计数 0（仅日志中 HMR 因沙箱 inotify 上限报 ENOSPC，与上一轮相同，非插件问题） |

### 3.2 功能与安全回归（全部通过）

| 验收项 | 结果 | 实测证据（`<workspace>/e2e/run-v2b.log` / `results-v2.json`） |
| --- | --- | --- |
| 侧边栏入口 / 空白 side 会话 | PASS | 右栏 `data-sidebar-right-guide-entry="sideqa"` 可见；点击创建子会话，header：`origin:"side"`、`parentSession:"session-269c9ff6-..."`、`isSeeded:false`、`cwd:"<workspace>/qa-workspace"`；标题 `Side Q&A`，初始事件无 `user/message`/`turn/start`/`command/run` |
| mock 流式返回 | PASS | 点击发送与 Enter 两条路径均收到 `MOCK_REPLY_STREAM_OK`；会话日志 `assistant/message.stream.text-chunks = ["MOCK_REP","LY_STREA","M_OK"]`；mock SSE 多分片 |
| 模型切换隔离 | PASS | 目录含 `deepseek-official`/`mock-gateway` 两个 provider、`deepseek-flash`/`mock-model` 等模型、`off/low/high/max` 推理档；切到 `mock-gateway/mock-model/low` 后 `model/selection` 两条、请求 body `model=mock-model`、`thinking={type:"enabled",budget_tokens:2048,display:"summarized"}`；主会话模型按钮始终 `DeepSeek-V4.1-Flash / High`；profile patch 未变；新主会话请求仍 `deepseek-official/deepseek-flash/high` |
| 模型切换异常路径 | PASS | 浏览器离线时切换 provider：出现失败提示 `failureVisible=true`，provider 保持 `deepseek-official`，profile patch 与主会话默认均未变；插件源码无 `saveSelection`/`restoreDefault`/写全局默认调用 |
| 选区与文件上下文 | PASS | 选区 `26 字符` 与 `src/demo.ts` 进入发送信封；`../outside.ts`、`/etc/passwd` 均被拒绝并提示相对路径；空选区提示「未检测到选中文本，请先选中页面文字」；发送后 `user/message` 日志完整包含 `<side-qa-context>`、选区文本、文件路径与问题；点击发送与 Enter 均只产生 1 条真实用户消息（无重复发送） |
| 发送后清理 | PASS | 两条发送路径发送后 `chipsAfter=0`、`draftAfter=""`、`localStorage` 中 `dsh.conversation.*` 均为空 draft，无选区/文件/信封 |
| 刷新恢复 | PASS | `page.reload()` 后：主会话历史恢复、右栏 Side Q&A 面板恢复、两轮问题与回复恢复、模型选择恢复 `[mock-gateway, mock-model, low]`、chips=0、无上下文残留；未发送刷新只恢复问题文本，无选区/文件/信封 |
| 归档策略 | PASS | 关闭含未发送选区/文件的空白 side tab 后：`archivedSessionIds` 新增该未使用 child（`session-a4effc75-...`），`localStorage` 无选区/文件/信封残留；已有两轮对话的已使用 child（`session-ec76a742-...`）关闭后仍未归档 |
| 无 API Key 持久化 | PASS | 对 `<workspace>/.dsh-qa-v2`（排除 node_modules）`grep -RIn 'test-placeholder'` 无命中；`.credentials.yaml` 无 `test-placeholder`；`localStorage` 无 `test-placeholder`；插件源码/产物无凭据读写或外网请求代码 |
| 主会话关键路径回归 | PASS | 主会话首次发送与切换后新主会话发送均正常返回；主会话模型按钮、请求模型与 profile 默认均保持原值；E2E 全流程无 console/page 错误 |

---

## 四、未通过项

- **无**（本轮所有重点复核项与回归项均通过）。
- 遗留风险 **R1** 的证据与判断见第二节：严格字面「零 setItem 写入」不满足（且同源其他标签页能收到含完整信封的 `storage` 事件 `newValue`）；按验收项 6 的可观察/无残留口径满足；作为低风险遗留登记，不阻塞验收。

---

## 五、证据文件索引

- 补丁与共享输入：`仓库内 `{patch/changes.patch,docs/VERIFICATION.md}``
- 本轮 E2E 脚本/日志/结构化结果：`<workspace>/e2e/run-v2.mjs`、`<workspace>/e2e/run-v2b.log`、`<workspace>/e2e/results-v2.json`、`<workspace>/e2e/final-v2.png`
- 上一轮 P2-1 复现对照（保留作历史证据）：`<workspace>/e2e/localstorage-test2.log`
- 构建/类型检查/单测/安装日志：`<workspace>/qa2-typecheck.log`、`<workspace>/qa2-vitest.log`、`<workspace>/qa2-build-lib2.log`、`<workspace>/qa2-build-web.log`、`<workspace>/qa2-plugin-add.log`、`<workspace>/qa2-dsh.log`
- mock 请求记录（含模型与 thinking 参数）：`<workspace>/e2e/mock-requests.jsonl`
- QA profile（含第二 mock provider 测试配置，非被测补丁）：`<workspace>/.dsh-qa-v2/profiles/sideqa/cordis.patch.yml`