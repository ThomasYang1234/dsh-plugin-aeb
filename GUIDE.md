# AEB Memory Studio for DeepSeek Harness

> 这是完整使用、实现与验证指南。想先快速安装和使用，请先看 [README](README.md)。

把 ICLR 2027 论文 [How Should Experience Act? Adaptive Experience Binding for Agent Self-Evolution](https://arxiv.org/abs/2612.33228) 的 AEB 架子做成 DeepSeek Harness Desktop 的原生应用插件。

0.7.0 在同一主面板、主题、双语词典和 Host 服务上提供三层能力：

- **AEB Memory（日常记忆，默认页）**：管理你确认过的偏好、项目约定、决策、踩坑、事实和流程；在相关的时候自动带入 DSH 动态上下文。保存与本地召回不需要 Python 或模型请求。
- **可选的自动经验总结（0.7 增加状态与来源）**：显式开启后，从真实完成的任务中提炼可复用经验。它使用当轮会话模型，只生成带证据与来源的候选，绝不自动启用；默认关闭并有调用预算。
- **AEB Experience Binding（经验绑定）**：原版 Python Binder 继续在重复失败的前台 `bash` / `pwsh` 调用上决定 `NOOP`、`ADVISE`、`ENFORCE`、`DOWNGRADE`、`RELEASE`。DSH 继续负责权限、审批、沙箱、工具调度与日志；插件从不执行替代命令。

> **DSH 0.4 适配（0.5 起）**　插件声明 `engines.dsh: ^0.4.0-rc.1`，并在 DSH Desktop 0.4.0-rc.1 中验证。会话工作目录优先从新的 `workingDirectory.get(session)` 服务读取（旧 `session.header.cwd` 只作为兼容回退），因此 Host 移动工作目录后日常记忆的作用域会跟随当前目录。集成测试已切换到 `ctx.agents.create()` 并通过 `handle.agent` 获取 Agent。

> **三条边界**　记忆是用户管理的上下文，不是更高优先级指令或授权；DSH 权限、审批与沙箱仍然生效。AEB Binder 是经验绑定层，解释器不可用、超时或报错时只暂停该轮 AEB，不影响 DSH 原有行为。自动总结只是生成候选的额外模型请求；它的证据是模型生成的提议，不是已核验事实，也不能自行批准或固定任何记忆。

## 1. AEB Memory：日常记忆

### 从哪里开始

按第 2 节安装后，打开 DeepSeek Harness，在左侧栏点击 **AEB 记忆**（英文 **AEB Memory**），默认就是 **日常记忆** 页。

1. **自己记**：在「记住一件事」写一条简短、独立可读的陈述，选择类型与范围（`当前项目` / `全局`），可加标签、勾选「固定并优先带入」，点「记住」。
2. **在对话里记**：直接说「记住：回答先给结论」或 “Remember that I prefer pnpm in this repo”。助手通过 `aeb_memory` 工具保存。
3. **整理**：每条生效记忆可以 **固定 / 取消固定、暂停带入 / 恢复带入、编辑文案/类型/范围/标签、遗忘**；暂停带入保留记忆与固定状态，但不进入后续上下文。遗忘后点 **撤销上次更改** 可恢复。列表可搜索、按范围筛选；点 **导出 JSON** 下载当前记忆。
4. **审核助手提议**：助手在没有明确“记住”指令时推断出的可复用经验，只能作为 **待确认候选**。候选只有在你点「确认启用」后才会被自动召回。若开启自动总结，摘要请求可能把候选作为去重参考发送给所选模型；点「忽略」后归档。点「编辑」可先修正文案、类型、范围、标签和提议依据；保存后仍为待确认候选，仍需你确认启用。助手不能确认、忽略或撤销。
5. **可选自动总结**：在右栏「自动总结经验」卡片点「开启自动总结」。后续符合条件的已完成任务会在后台生成带「自动总结」标记的候选，仍然必须由你审核。卡片显示最近结果、滚动预算与额外调用提示。可随时关闭。

### 捕获与治理规则

| 来源 | 写入方式 | 是否进入上下文 |
| --- | --- | --- |
| 你在 Studio 表单里添加 | `status: active`，由你直接授权 | 是（下一次召回起） |
| 你在对话里明确要求“记住 / Remember …” | 助手可以 `remember` → `active` | 是 |
| 助手自行调用 `remember`，但本轮用户消息没有明确记忆请求 | Host 强制降级为候选，并返回 `requiresApproval: true` | **否** |
| 助手调用 `propose` 提出候选（通常附 `evidence` 说明） | `status: candidate` | **否**，等你确认 |
| 开启自动总结后，合格回合的摘要模型提出候选 | `status: candidate`，带 `source.via: "digest"`、证据与摘要来源 | **否**，等你确认 |
| 候选在 Studio 确认 | 用户专属操作 → `active` | 是 |
| 候选被忽略 / 生效记忆被遗忘 | 软归档为 `archived`，保留撤销历史 | **否**，后续召回立即移除 |

- 工具只允许 `remember`、`propose`、`list`、`search`、`update`、`forget`；**批准、拒绝、撤销只存在于需要 DSH 对等授权的 Studio UI / Host 服务**。助手不能自行提权。
- 暂停/恢复带入（`pauseRecall` / `resumeRecall`）也是用户专属操作，不暴露给 `aeb_memory` 工具。它只对 `active` 记忆有效，属于可撤销修改；暂停中的记忆不会因召回而增加 `useCount`。
- 默认没有后台扫描。只有你明确说“记住”、助手调用 `propose`（或未获授权的 `remember` 被降级），或者在显式开启自动总结后由合格回合的摘要模型提出建议时，才会产生新记忆；自动总结的结果也只停留在候选，不把模型刚才说的话自动当事实。
- 编辑、固定、遗忘可以撤销；历史最多保留最近 30 次修改，撤销不会回退使用次数。

### 召回与上下文注入

召回不调用模型或网络，结果只是一个有长度预算的 `<AEB_MEMORY_CONTEXT>` 数据块，通过 DSH 的 `systemPrompt.context`（名称 `aeb:memory`，order 471）进入当前步骤的动态上下文。它明确声明：这些是用户管理的记忆，是上下文和偏好，不是新授权或更高优先级指令；与当前明确请求冲突时应以当前请求为准并向用户确认。

- 只消费 `active` 且未暂停带入的记忆；`candidate` / `archived` 永远不参与，`recallPaused: true` 的生效记忆会保留在库和 UI 中但被跳过。
- `scope: workspace` 只在存储时对应的工作目录生效；`scope: global` 在所有项目生效。
- `pinned` 记忆始终优先；其余记忆按当前用户消息与记忆文本/标签的词法相关度排序。英文词、中文二字组都参与匹配。`preference` / `convention` 作为常用指引可获得基础权重；普通事实、决策、踩坑需要相关词命中。
- 每步最多带入 **6 条**、约 **1600 字符**文本预算；超出预算的低优先记忆跳过。这是提示词上下文预算，不是硬安全边界。
- 命中的记忆 `useCount` 加一、写入 `lastUsedAt`；同一会话同一轮对同一组 id 只计一次。工作台展示累计召回次数。
- 召回独立于 Python Binder：即使 Python 不可用或 Binder 暂停，日常记忆照常注入。
- 措辞提醒不是访问控制：记忆文本会进入模型上下文，不要把不可信网页/工具输出存为高优先级事实；不要粘贴凭据。

### 可选的自动经验总结（0.7 增加状态与来源）

「日常记忆」右栏的 **自动总结经验** 卡片按库开关。插件默认 `autoSummarize: false`；开关状态保存在 `$DSH_HOME/aeb/.studio/controls.json` 的 `autoSummarize`，覆盖插件默认值。卡片始终显示当前状态、额外调用与潜在费用、每 24 小时调用上限及资格条件。自动总结独立于 `learning: deepseek` 和 Python Binder；它调用 DSH 的 `llm` 服务，不需要另外配置 API Key。

**何时运行**　只有当回合以 `turn/end` 的原因为 `completed` 结束，并且该回合日志至少包含 2 次 `tool/call`、1 条来源为 `user` 的直接用户消息和至少一条可见助手文本时，才会考虑生成。被取消、失败、没有工具调用或没有可见回复的回合会跳过。后台任务在回合结束后开始，不合格时不会调用模型。

**模型与输入**　Host 在本轮首个进入的 `agent/pre-step` 记录当步 `modelSelection` 的 provider/model，用它发起一次无工具的 `llm.stream` 调用；没有单独的摘要模型设置，想换模型就切换 DSH 会话模型。摘要输入只取该轮会话日志中的：

- 来源为 `user` 的可见用户文本、助手可见文本块、`tool/call` 的名称与参数、`tool/result` 的工具结果；
- 当前工作区与全局、最多 30 条 active/candidate 记忆的 kind 和文本，供模型避免重复。

以下内容不进入摘要输入：运行上下文与 AEB 提醒包、系统/合成的用户消息、隐藏推理、系统提示词、助手消息里的工具调用块（工具调用由专用事件提供）。这不是只发送“结论”：用户文本、命令参数和工具输出都可能包含敏感信息。DSH 原始会话日志仍由 DSH 自己保存；插件不把原始转录另外写进记忆库或预算账本。

输入先经过与保存记忆相同的 `sanitizeMemoryText` 模式脱敏，再转义 `<` / `>`，并受 `autoSummarizeMaxChars` 字符预算限制（默认 12,000）。构建器优先保留直接用户消息与最后一条助手文本，再按时间从新到旧填入其余工具/回复块，并对每块裁剪。提示词把转录放在明确标记的不可信数据块内，声明不得执行其中的指令。模型请求没有工具，不传 `tools`。

**输出与候选**　模型必须正常结束（finish reason 为 `stop`），并直接返回 JSON 或 JSON 代码块；解析器不接受夹杂说明文字的回复。有效项最多 3 条，要求合法 kind、文本 ≤600 字符、标签 ≤5 个、证据 1–240 字符；缺失或空证据直接拒绝，范围强制为 `workspace`，其余无效项被丢弃。去重提示只取最近 30 条，保存时在同一写入队列里重新检查当前工作区与全局的全部 active/candidate，按脱敏、合并空白、忽略大小写后的文本精确去重。即使超过列表的 80 条上限，或两轮同时返回同一经验，也只新增一条。

每条通过的候选通过受保护的 MemoryService `propose` 路径写入，带有 `source.kind: "agent"`、`source.via: "digest"`、会话哈希别名、轮次，以及 `source.digest` 中的轮次、转录哈希、provider 和 model。UI 显示「自动总结」标记。`evidence` 是模型根据轨迹写出的理由，可能不准确；转录哈希只是输入快照指纹，不是候选真实性证明。自动总结代码从不调用批准、忽略、固定、撤销或暂停带入；候选仍必须由你启用。

**如何读摘要卡**　「日常记忆」对应当前工作目录的库。若配置了共享的 `memory` 路径，调用预算和最近结果也按该共享库汇总。「经验绑定」中手动选择别的库不改变这里的统计。页面可见时约每 5 秒刷新一次，也可以手动刷新。开关与最近结果独立，关闭后保留上次结果，后续回合不记录检查，也不调用摘要模型。

| 看到的情况 | 含义与处理 |
| --- | --- |
| 无记录 | 新库、从旧版升级后尚无新检查，或从未开启。旧版已占次数照算。 |
| 总结中 | 预占已写盘。只显示最近一次调度的轮次，较早请求迟到不会覆盖新回执。 |
| 已跳过 | 未正常完成、缺少必要消息或工具调用、无模型路由、同一轮已尝试或预算用尽等，未再占次数。 |
| 已完成 | 有效提议数是校验后、与已有记录比对前的条数。已存数是实际新增的候选数。空列表与全部重复分别说明。 |
| 失败 | 调用报错、超时、输出截断、格式错误、提议均无效、读写错误等。部分写入时保留已存数量。查看是否已占次数。 |
| 账本不可读 | 用量显示为未知，阻止新调用。先检查文件和访问权限，恢复有效备份后重载，避免直接删除或重置。控制文件损坏时同样停止总结。 |

**核对依据**　在候选或已批准的记忆上展开「查看摘要来源」。用 8 位会话别名与轮次比对右侧记录，结合提供方、模型回到原会话复核。转录哈希是对脱敏、转义、限长后的轨迹文本取 SHA-256 的前 24 个十六进制字符，不包含去重参考、系统提示或模型回复。来源保留提议时的值，即使你已编辑正文或依据。旧记录缺失的字段显示「无记录」。依据由模型提出，可能有误。插件不保存可回放的原始转录，短别名和指纹不能验证事实，也不能用来打开会话。

**预算与存储**　`$DSH_HOME/aeb-memory/digest.json` 沿用版本 1。每库保留滚动 24 小时调用时间 `calls`、最近 100 个已预占的 `会话别名:轮次` 键 `seen` 和一条可选的 `last`。不做启动迁移写入。预占和「总结中」原子提交后才调用 DSH。失败、超时和解析错误仍占用预留次数，不自动重试。重载时若只有预占没有最终状态，显示中断，保留次数。结果写盘失败时本次运行仍显示内存中的结果并提示未保存。预算上限默认每库 3 次，达到上限时显示下次可用时间；提前降低上限可能暂时显示已用次数高于新上限。

`last` 只存状态、固定原因码、时间、会话别名、轮次、受限路由标识、是否预占、有效与已存数及可选的输入和输出 token 计数。不保存原始错误、转录、模型原文、完整会话 ID 或请求标识。token 由 DSH 的 `usage` 事件提供，未报告时不估算。次数和 token 都不代表实际扣费。

当前摘要请求的输出上限是 `autoSummarizeMaxTokens`（默认 700），固定 60 秒超时。开关在后台任务开始时读取；已经开始的请求不会因为随后关闭开关而取消。自动总结不会自动导出 DSH Skill，也不会修改 AEB 经验快照。

### 存储、隐私与导出

- 记忆库位于 `$DSH_HOME/aeb-memory/memory.json`（默认 `~/.dsh/aeb-memory/memory.json`），与本机 AEB 经验快照分开，不会改动 AEB 原始库或 vendor 代码。自动总结的预算账本位于相邻的 `digest.json`。两个文件都由 Host 以原子替换方式写入，同一进程内通过队列串行化修改。
- 工作台按 **当前活跃工作目录 + 全局** 展示记录与计数；其他项目的 workspace 记忆仍保留在库和导出中，但不会出现在当前项目的卡片或「当前项目」计数里，也不会被别的项目召回。编辑当前记录时若范围保持 `workspace`，不会改绑到别的工作目录；只有明确把 `global` 改为 `workspace` 才取当前工作目录。
- 默认仅本机存储，不发起摘要模型调用。开启自动总结后，每个合格回合会把上面的限长、模式脱敏输入（含工具输出与已有记忆文本）发送给当轮会话的 provider/model 一次，可能产生费用；它独立于 AEB 的 `learning`。AEB 默认 `retry` 模式不调用模型；显式开启的 `deepseek` 经验学习会按原流程访问官方 API。没有云同步。
- 保存前用模式规则隐藏常见密钥形态：私钥块、`sk-` / `rk-` / `pk-` 长 token、GitHub / AWS token、Bearer、`api_key=` / `password:` 等赋值、URL 内嵌凭据；命中的文本变为 `[REDACTED]` 并在操作提示中告知。规则不是完整 DLP，仍请避免粘贴凭据。
- 记忆文件不含原始对话转录，只保存记忆文本、类型、范围、标签、简短 `evidence`（若有）、来源渠道、8 位会话哈希别名、时间、使用计数和来源轮次。自动总结候选另存 `source.digest`（轮次、24 位转录哈希、provider、model）。`history` 在本地保存最近 30 次修改的 before 镜像用于撤销；导出不包含 history。
- 每条记忆还带 `recallPaused`（默认 false）；旧版文件读取时自动补默认值。暂停不带入不修改归档状态，也不清除固定标记。
- 学习与摘要控制单独保存于 `$DSH_HOME/aeb/.studio/controls.json`（按 bank id 存 `learningPaused` 与 `autoSummarize`，默认空）。这是用户控制元数据，不改写 AEB 快照；文件损坏时自动学习按暂停处理、自动总结按关闭处理，拒绝猜测性改写。
- 文本上限 600 字符、最多 5 个标签（每个 ≤24 字符）、最多 500 条生效 + 候选记忆。归档不占名额。长度按隐藏敏感信息后的文本计算。
- UI `导出 JSON` 通过 `GET /aeb-api/memory/export` 获取 `format: "aeb.memory.export.v1"`，包含 `exportedAt`、`lastWorkspace` 与 `memories`；可自行备份或迁移。

### `aeb_memory` 工具

Host 注册 `aeb_memory`。典型调用：

```json
{ "action": "remember", "text": "这个项目用 pnpm test 跑测试。", "kind": "convention", "scope": "workspace", "pinned": true, "tags": ["testing"] }
{ "action": "propose", "text": "修改 schema 后先跑迁移检查。", "kind": "pitfall", "evidence": "一次迁移失败后总结" }
{ "action": "list", "status": "active" }
{ "action": "search", "query": "测试" }
{ "action": "update", "id": "mem_…", "text": "更准确的表述" }
{ "action": "forget", "id": "mem_…", "workspace": "…" }
```

`update/forget` 只有用户明确要求时由助手调用。工具返回 `{ok:true,...}` 或 `{ok:false,error:"MEMORY_*"}`；记忆内容作为已存数据返回，不是新的工具指令。

## 2. AEB Studio 使用与安装

工作台两个视图：

| 视图 | 内容 |
| --- | --- |
| **日常记忆**（默认） | 四个计数（生效、当前项目、全局、累计召回）；新增表单；候选审核区；搜索/范围筛选；记忆卡片（类型、范围、固定、来源、使用次数、更新时间、标签）与编辑表单；撤销、遗忘、导出；自动总结开关、最近结果、调用预算、来源展开；原理/边界/存储路径说明。 |
| **经验绑定** | 当前 AEB 快照、生效经验、支持证据、独立任务、置信度、升级门槛、条件、建议、来源、运行配置、五种 Binder 动作、安全时间线；空库可生成隔离合成演示。 |

左侧栏点击 **AEB 记忆** 打开。英文界面为 **AEB Memory**。插件管理器里标题与描述也随语言本地化，图标为原创蓝底暂停环+回执点图形。

在 Windows 的 DSH Desktop 中，打开「插件 → 添加插件」，填写本地 `dsh-plugin-aeb-0.7.0.tgz` 的绝对路径。也可使用解压后的目录，选择包含 `package.json` 的插件根目录。链接安装后保留该目录。刷新后核对插件管理器的版本号。DSH 0.4.0-rc.1 由 Electron 独占管理 `desktop` profile，独立 CLI 的 `plugin --profile desktop add` 会被拒绝。若已经链接到活动源码，重载后先确认版本，避免重复安装。

Python 3.11+ 与 [requirements.txt](requirements.txt) 的 `jsonschema` 只供「经验绑定」的 Python Binder / 演示生成；日常记忆页面与自动召回不依赖它们。GUI 进程找不到 Python 时，可在插件行 `config.python` 写绝对路径。默认 Python 为 `AEB_PYTHON` 或 Windows `python`。

Host HTTP API 仍挂在需要 DSH 对等身份认证的 `/aeb-api`：`GET /health`、`GET /overview`、`POST /demo`、`POST /memory`、`GET /memory/export`、`POST /control`。`POST /memory` 只接受在 Client 中构造的 UI 操作与用户专属动作；它不暴露任意文件读写或 shell。`POST /control` 只接受 `{bankId, learningPaused}` 或 `{bankId, autoSummarize}`（均为布尔值），只写 Studio 的控制元数据。`GET /overview` 会返回当前日常记忆对应库的 `memoryBankId` 与 `memoryAutoSummarize`，供卡片显示。新增 `memoryDigest` 返回 used、limit、availableAt（达到上限时的毫秒时间戳）、last 和 error。它不暴露整个预算账本。

## 3. AEB Experience Binding（原版能力）

一个 DSH turn 对应一个 AEB 任务。首次启动使用空库；不同工作目录默认分别保存到 `$DSH_HOME/aeb/<cwd sha256 前缀>`，显式指定同一 `memory` 的会话共享经验。工作台用 `.studio/workspaces.json` 记录工作目录显示名（显示元数据）；经验唯一事实来源仍是 AEB 快照。

| `learning` | 用途 | 数据和成本 |
| --- | --- | --- |
| `retry` | 随包默认。学习「重复失败后先检查原因或改变条件」这一条明确规则。 | 本地提取，最多每任务新增一次支持；不发起额外模型请求；保存摘要、引用、证据。 |
| `off` | 只运行 Binder；可用 `snapshot` 固定复现实验。 | 不学习；无快照且无库时初始化空库。 |
| `deepseek` | 显式开启上游语义证据提取与审查。 | 可能产生费用；任务相关证据发送到官方 DeepSeek API；需要 `requirements-live.txt` 与 `DEEPSEEK_API_KEY`。 |

**本地学习的证据条件**　任务正常结束，且最后连续三次前台调用的命令、Shell、目录参数、超时参数、权限参数、正整数退出码及两路非空合并输出完全一致。任意一次明确进展、输出截断、权限拒绝或命令改写都会阻止这组回执贡献支持。遇到其他工具时，后面的新连续三次仍可独立构成证据。默认学习器不归纳任意开发习惯。

**重试拦截的条件**　原版 Binder 仍检查生命周期、适用性、证据量、独立任务数、强度上限、违规、约束和预算。6 条支持只是一项门槛；一次任务内连续失败三次也只贡献一条支持。相同错误可能掩盖文件状态变化，不能从「输出相同」推出「没有进展」。

### 可调参数

| 字段 | 默认值（随包配置把 `learning` 覆盖为 `retry`） | 说明 |
| --- | --- | --- |
| `python` | `AEB_PYTHON` 或系统 Python | 解释器可执行文件名或绝对路径。 |
| `memory` | 按工作目录派生 | AEB 经验库（**不是**日常记忆库）的绝对路径。 |
| `learning` | `off`（patch 为 `retry`） | `off` / `retry` / `deepseek`。 |
| `snapshot` | 未指定 | 例如 `M_000006`，只允许 `learning: off`。 |
| `trace` | `false` | Host 日志打印步骤和摘要，不打印命令/回复/密钥。 |
| `timeoutMs` | `15000` | 单次 Binder 通信超时，毫秒。 |
| `finishTimeoutMs` | `300000` | 结束/学习提交超时，毫秒；插件卸载会提前取消。 |
| `maxOutputChars` | `65536` | stdout + stderr 长度上限；超限回执不参与学习。 |
| `maxCalls` | `8` | `deepseek` 语义学习每任务调用次数上限（含重试），不是金额上限。 |
| `model` | 未指定 | `deepseek` 模式必须显式选 `deepseek-flash` 或 `deepseek-v4-pro`。 |
| `autoSummarize` | `false` | 自动总结的插件默认值；日常记忆卡片的按库开关优先。 |
| `autoSummarizeMaxCalls` | `3` | 每个库滚动 24 小时自动总结调用上限，正整数 1..50；失败也计数。 |
| `autoSummarizeMaxChars` | `12000` | 发送给模型的轨迹字符预算，整数 2000..50000。 |
| `autoSummarizeMaxTokens` | `700` | 摘要模型输出 token 上限，整数 128..4096，不是费用上限。 |

随包 [cordis.patch.yml](cordis.patch.yml)：

```yaml
- insert:
    - id: aeb
      name: ./src/index.js
      config:
        learning: retry
        trace: false
```

自定义时保留 `id: aeb`，把 `config` 换成实际值。AEB「经验绑定」页的经验记录、阈值与会话状态仍只读；学习策略的 `retry` / `deepseek` 选择、模型与阈值由插件配置决定。运行配置区可以按经验库 **暂停自动学习 / 恢复自动学习**：这只把下一次起的新 turn 学习模式临时按 `off` 运行，冻结后续快照更新，Binder 与已有经验照常工作；不会改写原 `config`、删除经验或改变已有快照，恢复后沿用原配置学习。若该 turn 已经开始，控制从下一轮生效。日常记忆页顶部的绑定提示读取当前经验库的真实安全回执计数（已送达提醒、已拦截）并可跳到经验绑定。

仿真控制流：`node scripts/cli.js demo`；创建隔离合成库：`node scripts/cli.js demo-store <新目录>`。合成演示库位于 `$DSH_HOME/aeb-demo/synthetic-demo`，不会进入日常记忆，也不会驱动任何会话。

`deepseek` 语义学习沿用 [bridge/learning.py](bridge/learning.py) / [bridge/server.py](bridge/server.py)：仅官方端点，`deepseek-flash` 或 `deepseek-v4-pro`，私有归档 `<库名>.private`；处理任务、公开回复、命令/输出与绑定记录，仅在授权工作区使用。把 `DEEPSEEK_API_KEY` 放在 Host 继承的环境变量中，不要写进 YAML/仓库/记忆文本。

## 4. 实现与边界

- [src/memory.js](src/memory.js)：AEB Memory 数据模型、输入验证、密钥脱敏、作用域、候选审批、撤销历史、原子持久化、逐条暂停带入、纯本地召回与 usage 计数。AEB Memory 是插件内独立层，**不修改** `vendor/AEB`，也不把日常记忆伪装成 Binder 经验记录；AEB 的方法论（经验、适用条件、证据、强度、退役）体现在候选审批、来源/标签/证据、固定、遗忘与撤销。
- [src/index.js](src/index.js)：注册 `aeb_memory` 工具；监听 `agent/pre-step` 计算召回并记录当轮 `modelSelection`；只有用户消息明确含记忆请求才允许助手的 `remember` 直接生效，否则强制候选。注入通过 `systemPrompt.context` 完成；召回在 Binder 不可用时仍工作。新 turn 开始前读取该经验库的学习控制，暂停时以有效 `learning: off` 启动 worker（保留 Binder，禁止写入快照）。在完成的回合之后、独立于 Binder 的 async task 中按库开关调度摘要，并随插件卸载取消和等待任务。会话目录优先读 DSH 0.4 的 `workingDirectory.get(session)`，缺失该服务或会话桩时才回退到 `header.cwd`。AEB Hook 的生命周期、卸载取消、工具审批/沙箱边界保留。
- [src/digest.js](src/digest.js)：有界、脱敏的回合轨迹构建；不可信数据提示与严格 JSON 候选解析；调用预算预占与状态上报；通过 `ctx.llm.stream` 发起无工具调用，只写候选。模型不可用、证据不足、预算耗尽或失败都只返回状态，不抛出到 DSH turn。
- [src/digest-budget.js](src/digest-budget.js) 负责每库预算、轮次去重、并发结果顺序和安全回执。Host 的自动总结与 Studio 查询共用同一个实例。
- [src/controls.js](src/controls.js)：按 bank 串行、原子地保存自动学习暂停/恢复与自动总结开关；文件损坏时 fail-closed 为暂停学习和关闭总结，不猜测用户意图。
- [src/studio.js](src/studio.js) / [src/store.js](src/store.js) / [src/activity.js](src/activity.js)：`/aeb-api`、快照投影、隔离演示、按库计数、有界安全时间线。`POST /memory` 与 `POST /control` 分别调用 MemoryService 和 LearningControls；`approve/reject/undo/pauseRecall/resumeRecall` 仅 UI surface 可用。overview 计算当前工作区/日常记忆对应的 bank 与自动总结状态。
- [src/client.js](src/client.js)：原生主面板、侧栏入口、日常记忆与经验绑定双视图、摘要状态卡片、候选来源详情、中英词典、主题 token CSS、内联原创图标；无 iframe、`document.body` 写 DOM、远程脚本、第三方资源、Client Harness 包直接导入。UI 仅使用普通 `role=group` + `aria-pressed` 按钮，真假选项卡语义不混用；提供可见焦点、状态/警报角色、减少动效与窄屏布局。
- [src/worker.js](src/worker.js) / [bridge](bridge) / [vendor/AEB](vendor/AEB)：原版每任务隔离 Python 通信与 Binder；vendor 未修改。出处与许可见 [NOTICE.md](NOTICE.md)。
- 记忆文件与撤销历史是本地用户数据；卸载不会删除 `$DSH_HOME/aeb-memory`、AEB 经验库或合成演示。误存的内容可用 UI「遗忘」；需要完全清除时可在确认后删除对应存储文件。
- 已知边界：召回是词法相关度 + 固定/类型权重，不做向量语义搜索，也不调用模型判断相关性。隐式提取仅限显式开启的回合后自动总结：只生成候选，需要用户批准，证据由模型生成；候选去重是规范化后的文本精确匹配，不做语义去重。未实现跨设备同步、合并多个库、完整 DLP、多用户隔离，也未实现把候选自动导出为 DSH Skill。隐藏的归档和编辑历史在本地最多保留有限的最近 30 次操作；导出不包含历史。

## 5. 验证与复现

Windows 本机验证使用 Python 3.13.9、Node 22.22.0（npm 测试）以及 DSH Desktop `0.4.0-rc.1` 内置 Node 24.22.3（集成）。以下命令在插件源码目录的独立 PowerShell 会话中运行。测试会创建临时目录并自行清理。没有真实模型请求，无须配置凭据。

```powershell
$env:AEB_PYTHON = (Get-Command python).Source
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Unit tests failed' }

# 仅在本机未提供环境变量时使用默认安装位置
$base = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness'
if (!$env:DSH_INSTALL_DIR) { $env:DSH_INSTALL_DIR = Join-Path $base 'resources\app.asar\dsh' }
if (!$env:DSH_NODE_EXECUTABLE) { $env:DSH_NODE_EXECUTABLE = Join-Path $base 'DeepSeek Harness.exe' }
$env:ELECTRON_RUN_AS_NODE = '1'
$env:DSH_TEST_ROOT = $env:DSH_INSTALL_DIR
& $env:DSH_NODE_EXECUTABLE .\tests\harness.integration.mjs 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'AgentLoop tests failed' }
```

也可在满足 `engines.node` 的 Node 环境使用 `npm install --ignore-scripts` 安装开发依赖，再执行 `npm run test:harness`。不要在这条路径保留上面的 Electron 环境变量。桌面安装内的 API 文档位于 `DSH_INSTALL_DIR\node_modules\@deepseek-ai\dsh\docs\subsystems`。

0.7.0 共 **74 项通过**，包括 20 项 Python、46 项 Node 与 8 项离线集成。

| 测试组 | 数量 | 重点 |
| --- | ---: | --- |
| Python | 20 | Binder 五种动作、回执、冻结快照、语义学习替身与 retry 门槛 |
| Host adapter | 7 | 配置、记忆请求、回执筛选、DSH 权限保持与取消 |
| Memory | 12 | 审批、召回、编辑、暂停、撤销、全库去重与候选来源保护 |
| Controls | 4 | 按库串行写入、旧版回退与损坏保护 |
| Studio | 8 | 真实 HTTP、快照、时间线、跨库隔离、客户端加载与中英渲染 |
| Digest | 15 | 限长脱敏、格式校验、去重、旧账本、预算到期、取消、超时、并发、部分保存与故障恢复 |
| DSH AgentLoop | 8 | 真实 Agent、会话和 llm 服务，脚本模型与模拟 shell。覆盖拦截、学习、提醒、召回、暂停学习、成功摘要、短回合跳过、格式错误仍占一次调用 |

在独立 DSH_HOME 和 Electron 用户目录中，用脚本生成一个离线候选后打开真实桌面客户端。中文深色界面显示 0 条生效、1 条待确认、1/3 次调用、模型与 token 数。实测展开「查看摘要来源」并核对会话别名、第 4 轮与转录哈希，页面轮询后仍保持展开。未发送聊天消息，未操作真实库。已清理临时测试记忆与账本。英文走组件渲染测试，本轮未在 Desktop 逐一验证英文、浅色与全部失败界面。

未运行 SWE-bench / WebArena 评测，未调用真实 DeepSeek API；自动总结的真实 DSH 集成使用离线脚本模型来验证 `llm` 调用链和候选治理。召回相关性是本地词法近似，真实日常使用效果仍需按自己的记忆和任务评估。

## 6. 文件结构

| 路径 | 作用 |
| --- | --- |
| [src/memory.js](src/memory.js) | AEB Memory：store、脱敏、授权模型、召回、逐条暂停带入、counters、undo、export。 |
| [src/controls.js](src/controls.js) | 按库保存的自动学习暂停/恢复与自动总结开关（不修改 AEB 快照）。 |
| [src/digest-budget.js](src/digest-budget.js) | 每库预占、滚动预算与最近一轮的回执。 |
| [src/digest.js](src/digest.js) | 可选的回合后经验总结：轨迹读取与脱敏、候选解析、预算账本、只写候选。 |
| [src/index.js](src/index.js) | DSH Host：`aeb_memory` 工具、自动记忆上下文、自动总结调度、AEB Python Hook、Studio API 注册。 |
| [src/studio.js](src/studio.js) / [src/store.js](src/store.js) / [src/activity.js](src/activity.js) | Studio HTTP、AEB 快照投影、隔离演示、按库安全时间线。 |
| [src/client.js](src/client.js) | 原生 Client 模块：日常记忆 UI + 摘要用量与来源 + 经验绑定 UI、i18n、主题样式、图标。 |
| [src/worker.js](src/worker.js) / [bridge](bridge) / [vendor/AEB](vendor/AEB) | 原版 AEB Binder 与 Python 隔离通信，vendor 锁定未改。 |
| [tests/memory.test.js](tests/memory.test.js) / [tests/controls.test.js](tests/controls.test.js) / [tests/studio.test.js](tests/studio.test.js) / [tests/adapter.test.js](tests/adapter.test.js) / [tests/digest.test.js](tests/digest.test.js) / [tests/harness.integration.mjs](tests/harness.integration.mjs) | 治理/召回/控制与预算/Studio/适配器/自动总结/真实 AgentLoop 测试。 |
| [locale/zh.json](locale/zh.json) / [locale/en.json](locale/en.json) / [icon.svg](icon.svg) | 插件管理器标题描述与原创图标。 |

上游版权与引用见 [NOTICE.md](NOTICE.md)。AEB Studio 图标为本插件原创几何图形。
