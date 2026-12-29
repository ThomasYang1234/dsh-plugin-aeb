# AEB Memory Studio

[English](README.md)

A local-first **DeepSeek Harness Desktop** plugin for user-governed daily memory and experience binding. It brings the **Adaptive Experience Binding (AEB)** idea from [ICLR 2027](https://arxiv.org/abs/2612.33228)（[原文代码仓库](https://github.com/ThomasYang1234/AEB)） into a native DSH app.

当前版本 **0.5.0**，已在 DSH Desktop `0.4.0-rc.1` 验证。DSH 仍处于快速迭代期，0.x 版本的插件接口可能变化。

## 它能做什么

- **日常记忆**：在原生工作台添加偏好、项目约定、决策、踩坑、事实或流程；支持搜索、编辑、固定、遗忘、撤销和导出。生效记忆按固定优先与相关度自动进入 DSH 动态上下文。
- **按需带入**：每条生效记忆都可单独「暂停带入」；记忆、固定状态和编辑历史都保留，只是不再注入上下文，可随时恢复或撤销。
- **可信的捕获**：你说「记住：这个仓库用 pnpm test」时，助手可保存一条生效记忆。助手自行推断或自行尝试写入的内容只会成为**待确认候选**，不进入上下文，直到你在 UI 中确认启用。批准、忽略和撤销仅限用户操作。
- **启用前可修改**：接近正确但措辞不准的候选，可以直接点「编辑」修正文案、类型、范围、标签和提议依据。保存后它仍然是待确认候选，只有你点确认启用时才会进入上下文。
- **AEB 经验绑定（原版能力）**：保留上游 Python Binder。在重复失败的前台 `bash` / `pwsh` 调用上支持 `NOOP` / `ADVISE` / `ENFORCE` / `DOWNGRADE` / `RELEASE`；默认 `retry` 学习只做本地提取，不调用额外模型。
- **可治理的自动学习**：经验绑定页可按经验库「暂停自动学习 / 恢复自动学习」。暂停只冻结后续快照更新，已有经验仍会参与绑定，更改从下一轮开始生效。
- **原生 App**：左侧栏「AEB 记忆」打开全页工作台，含「日常记忆」与「经验绑定」两个视图；支持中英双语、明暗主题。无 iframe、无远程前端资源、无额外应用。

## 安装

要求：**DeepSeek Harness Desktop `0.4.0-rc.1`**（Windows 上验证）。完整经验绑定还需要 Python 3.11+ 与 `jsonschema`；日常记忆不依赖 Python。

1. 从本仓库的 **Releases** 下载 `dsh-plugin-aeb-0.5.0.tgz`（或自行构建，见下）。
2. 在 DSH 的「插件」页面把该 `.tgz` 作为本地插件添加。也可以使用 CLI：

   ```powershell
   dsh plugin --profile desktop add .\dsh-plugin-aeb-0.5.0.tgz
   ```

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
git clone <your-repository-url>
cd dsh-plugin-aeb
npm install --ignore-scripts
npm pack
dsh plugin --profile desktop add .\dsh-plugin-aeb-0.5.0.tgz
```

只运行测试而不安装插件也可以：`npm test`。真实 DSH 集成测试需要本机安装的 DSH，说明见 [完整指南](GUIDE.md)。

## 使用

1. 在侧栏点 **AEB 记忆**，默认进入 **日常记忆**。
2. 在表单写一条记忆并点 **记住**；或在对话里说「记住：……」。右上角 **经验绑定** 查看原来的 AEB 快照、证据与安全时间线。
3. 在记忆卡片上 **固定 / 暂停带入 / 编辑 / 遗忘**；在工具栏 **搜索 / 撤销 / 导出 JSON**。候选在黄色区域可 **编辑 / 确认启用 / 忽略**；编辑保存后仍保持待确认，直到你确认启用。
4. 默认日常记忆页顶部会显示 AEB 经验绑定的真实回执计数；点 **查看经验绑定** 可进入经验库，并在运行配置里暂停或恢复自动学习。

记忆保存在 `$DSH_HOME/aeb-memory/memory.json`，与 AEB 经验库分开。保存前会用模式规则隐藏常见密钥；不联网，不调用模型。召回是本地词法相关度 + 固定/类型权重，每步最多 6 条、约 1600 字符，注入为 `<AEB_MEMORY_CONTEXT>` 数据块，不是授权或更高优先级指令。

## 配置（经验绑定）

随包 [cordis.patch.yml](cordis.patch.yml) 默认 `learning: retry`。要调整，在插件行保留 `id: aeb` 并改 `config`：

```yaml
- insert:
    - id: aeb
      name: ./src/index.js
      config:
        learning: retry   # off | retry | deepseek
        trace: false
        # python: 'C:/path/to/python.exe'
```

`deepseek` 语义学习需要 `requirements-live.txt`、`DEEPSEEK_API_KEY`、显式选择模型并可能产生 API 费用；默认不使用。AEB 的失败与限额规则、所有参数、存储格式和验证细节见 [GUIDE.md](GUIDE.md)。

## 测试与现状

```powershell
npm test             # Python AEB 回归 + Node 测试
npm run test:harness # 需要已安装的 DSH，使用内存模型替身
```

0.5.0 当前通过：20 项 Python 回归、25 项 Node 测试、5 项 DSH `0.4.0-rc.1` AgentLoop 离线集成。测试覆盖 0.4 的 `ctx.agents` API 与 `workingDirectory` 服务、AEB 绑定与学习、按工作目录隔离的记忆召回，以及候选启用前编辑。Desktop App 已实测中文/英文、深色/浅色、新增/固定/编辑/遗忘/撤销、自动上下文召回、暂停/恢复带入和暂停/恢复自动学习。真实 `deepseek` 语义学习调用与论文基准未作为本仓库 CI 的一部分。

## 边界

- AEB 是经验绑定层，不是权限或沙箱边界；DSH 继续负责权限、审批、沙箱、工具调度与日志。
- 记忆是上下文，不是权限。密钥隐藏不是完整 DLP；不要把凭据或其他人的私密信息写入记忆。
- 只使用本地记忆文件；无云同步、加密存储或多用户隔离。遗忘后的记录在本地历史中最多保留最近 30 次修改的撤销空间，导出不包含历史。
- 「暂停自动学习」不修改经验快照，也从下一轮生效；它按经验库分别保存在 `$DSH_HOME/aeb/.studio/controls.json`。要撤回已有经验，需在快照层面恢复，本版本尚未提供 UI 回滚。
- 召回不做 embedding 语义搜索，也不自动扫描整段对话提取记忆。

## 许可与致谢

本插件采用 [MIT License](LICENSE)。`vendor/AEB` 包含上游 [Adaptive Experience Binding](https://github.com/ThomasYang1234/AEB/tree/58230d0b32348fbc971c3f32f3b880bad8596540) 的未修改 MIT 代码；其中部分轨迹工具代码来自 ReasoningBank，采用 Apache-2.0。详见 [NOTICE.md](NOTICE.md) 和仓库中的许可证文件。DeepSeek Harness 独立安装，不随本仓库分发。

---

**English:** AEB Memory Studio is a local-first DeepSeek Harness Desktop plugin. It turns the paper's AEB idea into a native app for user-governed daily memory and evidence-backed experience binding. Active memories are recalled automatically into a bounded dynamic context; assistant-authored memories stay pending until you approve them, and you can edit candidates before enabling them or pause recall per memory. The binding view shows real delivery/enforcement receipts and lets you pause/resume automatic learning per bank without disabling existing experience. See [GUIDE.md](GUIDE.md) for the complete guide. Tested with DSH Desktop `0.4.0-rc.1`.
