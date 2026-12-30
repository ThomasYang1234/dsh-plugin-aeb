# AEB Memory Studio

[English](README.md)

一个增强用户日常使用体验的 agent 经验管理的 **DeepSeek Harness Desktop** 插件。这一插件基于我们的研究工作 **Adaptive Experience Binding (AEB)** [ICLR 2027](https://arxiv.org/abs/2612.33228)（[原文代码仓库](https://github.com/ThomasYang1234/AEB)）开发设计，但做了很多更实际的调整和优化。

当前版本 **0.7.0**，已在 DSH Desktop `0.4.0-rc.1` 验证。DSH 仍处于快速迭代期，0.x 版本的插件接口可能变化。

## 它能做什么

- **日常记忆**：在原生工作台添加偏好、项目约定、决策、踩坑、事实或流程；支持搜索、编辑、固定、遗忘、撤销和导出。生效记忆按固定优先与相关度自动进入 DSH 动态上下文。
- **按需带入**：每条生效记忆都可单独「暂停带入」；记忆、固定状态和编辑历史都保留，只是不再注入上下文，可随时恢复或撤销。
- **可信的捕获**：你说「记住：这个仓库用 pnpm test」时，助手可保存一条生效记忆。助手自行推断或自行尝试写入的内容只会成为**待确认候选**，不进入上下文，直到你在 UI 中确认启用。批准、忽略和撤销仅限用户操作。
- **启用前可修改**：接近正确但措辞不准的候选，可以直接点「编辑」修正文案、类型、范围、标签和提议依据。保存后它仍然是待确认候选，只有你点确认启用时才会进入上下文。
- **可选自动经验总结**：可为当前库开启「自动总结经验」。满足条件的任务正常完成后，由当轮会话模型额外做一次无工具调用，提炼最多 3 条可复用经验。所有结果都只是**带证据和来源记录的待确认候选**，不会自动启用或固定；默认关闭，并带滚动 24 小时调用上限。模型跟随当轮会话的 provider/model，可能产生额外费用。
- **核对摘要与依据**：按库查看最近一轮的结果、跳过或失败原因、有效提议与已存候选数、模型和滚动调用预算。在候选上展开「查看摘要来源」核对会话别名、轮次和转录哈希。
- **AEB 经验绑定（原版能力）**：保留上游 Python Binder。在重复失败的前台 `bash` / `pwsh` 调用上支持 `NOOP` / `ADVISE` / `ENFORCE` / `DOWNGRADE` / `RELEASE`；默认 `retry` 学习只做本地提取，不调用额外模型。
- **可治理的自动学习**：经验绑定页可按经验库「暂停自动学习 / 恢复自动学习」。暂停只冻结后续快照更新，已有经验仍会参与绑定，更改从下一轮开始生效。
- **原生 App**：左侧栏「AEB 记忆」打开全页工作台，含「日常记忆」与「经验绑定」两个视图；支持中英双语、明暗主题。无 iframe、无远程前端资源、无额外应用。

## 安装

要求：**DeepSeek Harness Desktop `0.4.0-rc.1`**（Windows 上验证）。完整经验绑定还需要 Python 3.11+ 与 `jsonschema`；日常记忆不依赖 Python。

1. 使用[最新release](https://github.com/ThomasYang1234/dsh-plugin-aeb/releases/tag/v0.7.0)里的 `dsh-plugin-aeb-0.7.0.tgz`，也可从源码打包。
2. 在 DSH Desktop 的「插件 → 添加插件」中填写本地 `.tgz` 的绝对路径，或选择解压后的插件目录。此版本 Desktop 由 Electron 管理，独立 CLI 不能修改 `desktop` profile。

3. 打开或刷新 DSH，在左侧栏进入 **AEB 记忆**。Python 找不到时，在插件配置里填写绝对路径：

   ```yaml
   config:
     python: 'C:/Users/you/AppData/Local/Programs/Python/Python313/python.exe'
   ```

```powershell
python --version
python -m pip install -r requirements.txt
```

## 从源码构建

```powershell
git clone https://github.com/ThomasYang1234/dsh-plugin-aeb.git
cd dsh-plugin-aeb
npm pack
```

只运行测试而不安装插件也可以：`npm test`。真实 DSH 集成测试需要本机安装的 DSH，说明见 [完整指南](GUIDE.md)。

## 使用

1. 在侧栏点 **AEB 记忆**，默认进入 **日常记忆**。
2. 在表单写一条记忆并点 **记住**；或在对话里说「记住：……」。右上角 **经验绑定** 查看原来的 AEB 快照、证据与安全时间线。
3. 在记忆卡片上 **固定 / 暂停带入 / 编辑 / 遗忘**；在工具栏 **搜索 / 撤销 / 导出 JSON**。候选在黄色区域可 **编辑 / 确认启用 / 忽略**；编辑保存后仍保持待确认，直到你确认启用。
4. 默认日常记忆页顶部会显示 AEB 经验绑定的真实回执计数；点 **查看经验绑定** 可进入经验库，并在运行配置里暂停或恢复自动学习。
5. 想让插件在后续任务结束后提议经验，在「日常记忆」右侧的 **自动总结经验** 卡片点 **开启自动总结**。生成的候选带 **自动总结** 标记，会出现在黄色审核区；仍然需要你确认启用、编辑或忽略。可随时在同一张卡片关闭。

记忆保存在 `$DSH_HOME/aeb-memory/memory.json`，与 AEB 经验库分开。保存前会用模式规则隐藏常见密钥；召回在本地完成，不调用模型。召回是本地词法相关度 + 固定/类型权重，每步最多 6 条、约 1600 字符，注入为 `<AEB_MEMORY_CONTEXT>` 数据块，不是授权或更高优先级指令。

召回始终本地完成。自动总结是日常记忆里唯一会把任务内容发送给模型提供方的功能，而且只有你开启后才会发生；它不会自行启用生成的候选。

## 配置

随包 [cordis.patch.yml](cordis.patch.yml) 默认 `learning: retry`。要调整，在插件行保留 `id: aeb` 并改 `config`：

```yaml
- insert:
    - id: aeb
      name: ./src/index.js
      config:
        learning: retry   # off | retry | deepseek
        trace: false
        # python: 'C:/path/to/python.exe'
        autoSummarize: false             # 插件默认值；日常记忆卡片按库覆盖
        autoSummarizeMaxCalls: 3         # 每个库滚动 24 小时上限，1..50
        autoSummarizeMaxChars: 12000     # 发送的轨迹字符预算，2000..50000
        autoSummarizeMaxTokens: 700      # 输出 token 上限，128..4096
```

`deepseek` 语义学习需要 `requirements-live.txt`、`DEEPSEEK_API_KEY`、显式选择模型并可能产生 API 费用；默认不使用。AEB 的失败与限额规则、所有参数、存储格式和验证细节见 [GUIDE.md](GUIDE.md)。

### 可选：回合后自动经验总结

自动总结**默认关闭**。在「日常记忆」右侧 **自动总结经验** 卡片中开启或关闭；按库保存的选择写入 `$DSH_HOME/aeb/.studio/controls.json`，卡片会显示当前状态和生效的限额。调用使用 DSH 当轮会话所选的 provider/model 与凭据，不另外设置 API Key 或摘要模型；想换模型，就切换 DSH 会话模型。它与 `learning: deepseek` 及 Python Binder 相互独立。

- **何时运行**：只在该轮持久化 `turn/end` 的原因为 `completed`，且至少有 2 次工具调用、1 条直接用户消息和可见的助手文本时。
- **读取什么**：该轮的直接用户可见消息、助手可见文本、工具调用名称/参数和工具结果。运行上下文与 AEB 提醒包、系统注入/合成的用户消息、隐藏推理和系统提示词均不纳入。轨迹先用模式规则隐藏常见密钥并转义尖括号，再按 `autoSummarizeMaxChars`（默认 12,000 字符）截短，然后放入明确标注为不可信数据的块中。
- **什么会离开 DSH**：经过上述处理的轨迹，以及最多 30 条已有生效/候选记忆（kind 与截短的文本，用于避免重复），会发送给当前模型提供方，进行额外一次无工具调用的请求，输出上限为 `autoSummarizeMaxTokens`（默认 700），固定 60 秒超时。原始转录不会复制进记忆文件或摘要预算账本。模式脱敏不是完整 DLP，工具输出仍可能含敏感内容。
- **能保存什么**：模型必须正常结束，并直接返回 JSON（或放在 JSON 代码块内）。插件最多接受 3 条有效经验，每条不超过 600 字符、最多 5 个标签、证据为 1–240 字符；缺失或空证据直接拒绝，范围强制为 `workspace`。与当前生效或候选记忆规范化后完全相同的文本会被跳过。
- **来源记录**：保存的候选带 `source.via: "digest"`、会话哈希别名与轮次，并在 `source.digest` 保存轮次、转录哈希、provider 与 model。`evidence` 是模型生成的理由，不是独立核验的事实。UI 会显示 **自动总结** 标记；候选仍必须由你明确确认启用，自动总结代码不调用批准、固定或召回操作。
- **怎么看结果**：开启时记录每库最近一次检查。已完成但没有候选时，区分模型返回空列表和全部重复；格式错误、证据均无效、超时、输出截断或写入失败会说明原因。卡片显示过去 24 小时已占次数与上限，用尽时显示下次可用时间。请求已预占时显示提供方与模型，有用量数据时显示输入和输出 token。没有费用估算。关闭后保留历史结果，不再记录新回合。
- **如何核对**：在候选或批准后的记忆上展开「查看摘要来源」，对照会话别名、轮次、模型和 24 位转录哈希。哈希仅指向脱敏、限长后的轨迹，不证明结论正确。编辑后仍保留初始来源。候选确认前不自动召回，开启摘要时可能作为去重参考发给模型。
- **预算与失败**：请求发出前先在 `$DSH_HOME/aeb-memory/digest.json` 预占一次调用。失败也会消耗这次预占；同一会话同一轮最多尝试一次；每个库滚动 24 小时默认最多 3 次（`autoSummarizeMaxCalls`）。账本损坏时会停止自动总结，需修复并重载。控制文件损坏时自动总结也按关闭处理。

## 测试与现状

```powershell
npm test             # Python AEB 回归 + Node 测试
npm run test:harness # 已安装 npm 开发依赖时可用，模型为离线替身
```

0.7.0 通过 **74 项**测试，含 20 项 Python、46 项 Node 和 8 项真实 DSH 0.4.0-rc.1 AgentLoop 离线集成。覆盖 Binder、作用域与审批、旧账本与损坏保护、并发去重、限额和超时、摘要状态、双语客户端与来源。独立 Desktop 测试环境实测中文深色界面中的预算、用量和来源展开。英文渲染通过组件测试。安装目录下执行集成的命令见 [GUIDE 第 5 节](GUIDE.md#5-验证与复现)。本轮没有调用真实付费模型或运行论文基准。

## 边界

- AEB 是经验绑定层，不是权限或沙箱边界；DSH 继续负责权限、审批、沙箱、工具调度与日志。
- 记忆是上下文，不是权限。密钥隐藏不是完整 DLP；不要把凭据或其他人的私密信息写入记忆。
- 只使用本地记忆文件；无云同步、加密存储或多用户隔离。遗忘后的记录在本地历史中最多保留最近 30 次修改的撤销空间，导出不包含历史。
- 「暂停自动学习」与「自动总结开关」都按库保存在 `$DSH_HOME/aeb/.studio/controls.json`。暂停学习不修改经验快照，并从下一轮生效；要撤回已有经验，需在快照层面恢复，本版本尚未提供 UI 回滚。
- **自动总结**可能产生额外模型费用。轨迹有长度预算和模式脱敏，但不是完整清洗。生成的经验和证据只是提议，不是已核验事实；在确认启用前始终是候选。它不会自动导出为 DSH Skill。
- 召回不做 embedding 语义搜索，也不自动扫描整段对话查找记忆。隐式提取仅限上面可选的自动总结，且结果全部停留在候选状态。

## 许可与致谢

本插件采用 [MIT License](LICENSE)。`vendor/AEB` 包含上游 [Adaptive Experience Binding](https://github.com/ThomasYang1234/AEB/tree/58230d0b32348fbc971c3f32f3b880bad8596540) 的未修改 MIT 代码；其中部分轨迹工具代码来自 ReasoningBank，采用 Apache-2.0。详见 [NOTICE.md](NOTICE.md) 和仓库中的许可证文件。DeepSeek Harness 独立安装，不随本仓库分发。

---

**English:** AEB Memory Studio is a local-first DeepSeek Harness Desktop plugin. It turns the paper's AEB idea into a native app for user-governed daily memory and evidence-backed experience binding. Active memories are recalled automatically into a bounded dynamic context; assistant-authored memories stay pending until you approve them, and you can edit candidates before enabling them or pause recall per memory. An opt-in post-turn digest can ask the session model for reusable lessons, but it only creates evidence-bearing candidates and is off by default. The latest digest result, rolling usage and candidate sources are visible in Daily memory. The binding view shows real delivery/enforcement receipts and lets you pause/resume automatic learning per bank without disabling existing experience. See [GUIDE.md](GUIDE.md) for the complete guide. Tested with DSH Desktop `0.4.0-rc.1`.
