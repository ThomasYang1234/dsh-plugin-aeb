# AEB Memory Studio 0.5.0 交付说明

0.5.0 是适配 DSH Desktop 0.4.0-rc.1 的维护与体验优化版。原 0.4.0 插件在本机 DSH 0.4 下被兼容性检查拒绝；本版恢复加载并增加日常记忆候选的「启用前编辑」。

## DSH 0.4 适配

| 项目 | 变更 |
| --- | --- |
| 兼容范围 | `engines.dsh`：`^0.3.0-rc.5` → `^0.4.0-rc.1`；`devDependencies` 的 `@deepseek-ai/dsh` 同步更新为 `0.4.0-rc.1`。 |
| 实际原因 | DSH 0.4.0-rc.1 的 bundle 状态把旧插件报为 `incompatible-version`，插件行没有载入。 |
| Agent API | 真实 DSH 集成测试改用 `ctx.agents.create({ sessionId, agentOptions, meta })`，通过 `handle.agent` 取得 Agent，并在清理阶段 `await handle.dispose()`。 |
| 工作目录 API | 插件优先使用 DSH 0.4 的 `ctx.get('workingDirectory').get(session)`；`session.header.cwd` 只作为旧宿主或测试桩的回退。Host 移动工作目录后，日常记忆的 workspace scope 跟随新目录。 |
| 集成测试依赖 | 加载 `dsh-working-directory` 的 `fs-local` 依赖，并断言 `workingDirectory.get(agent.session)` 等于测试目录。 |

相关升级依据是 DSH 安装内的 `v0.4.0-alpha.2/agent-loop-create` 与当前 `workingDirectory` 服务契约；其余 0.4 破坏性变更未涉及本插件使用的工具、事件或槽位。插件声明的 Node 引擎不变。

## 进一步优化：候选启用前编辑

此前候选只能「确认启用」或「忽略」，措辞不准只能忽略后重写。现在每张候选卡新增「编辑」：

- 可改文案、类型、范围、标签、提议依据，保存后仍保持 `candidate`，不会提前进入上下文；确认启用仍必须由用户完成。
- 沿用已有的受保护 MemoryService `update` 路径，所以仍有长度、标签、种类、作用域校验、密钥脱敏和撤销历史。
- 中英双语提示明确说明“保存后仍是候选”。
- 新增单元测试覆盖：编辑后状态与字段、active=0/candidate=1、不能召回、批准后内容生效。

## 保留的 GitHub 修改

对照 `ThomasYang1234/dsh-plugin-aeb` 最新 `main`（提交 `8d96ce2`），保留并合入用户给英文和中文 README 加的 AEB 上游代码链接。发布包继续包含中英文 README 与完整 `GUIDE.md`。

检查远端时发现，GitHub 当前版本缺少本地有的 `.gitignore`、`requirements.txt`、`vendor/AEB/README.md`；上传 0.5.0 时请确保一并更新。`requirements.txt` 是 `pip install -r requirements.txt` 的前置文件，`vendor/AEB/README.md` 是上游保留文件。

## 文件

| 文件/目录 | 内容 |
| --- | --- |
| `dsh-plugin-aeb-0.5.0.tgz` | npm 打包产物，155 个文件。 |
| `dsh-plugin-aeb-0.5.0.zip` | 同一份源码 ZIP，顶层 `dsh-plugin-aeb/`。 |
| `dsh-plugin-aeb-0.5.0/` | 未打包的 0.5.0 源码副本。 |
| `SHA256SUMS-aeb-memory-studio-0.5.0.txt` | 两个归档的 SHA-256。 |
| 0.4.0、0.3.0、0.2.0、0.1.0 | 旧版本保留。 |

SHA-256：

```text
4e83aa5148c9b0af344c180511709486554952b7f4f9d407f499b3e45e659945  dsh-plugin-aeb-0.5.0.tgz
ab9af4583a45a5c787d11f32ac6ef033a4e5a2cd7b0200641444140fdb4a6006  dsh-plugin-aeb-0.5.0.zip
```

活动源码是 `C:\Users\Drago\Documents\deepseek-harness\default-workspace\dsh-plugin-aeb`。当前本机 desktop profile 的 link 指向它；通过 `set_bundle` 应用后已加载，`aeb_memory` 工具重新出现。

## 验证

- **50 项自动测试通过**：20 项 Python AEB 回归；25 项 Node 本地测试（7 adapter、10 Memory、2 LearningControls、6 Studio）；5 项真实 DSH 0.4.0-rc.1 AgentLoop 离线集成。
- DSH 0.4 真实集成 5 项：AEB 第三次重复失败拦截；空库六轮 `pwsh` 学习后第七轮拦截；可信无进展元数据三步提醒；Memory 工具/候选隔离/自动上下文召回；暂停学习保持 `M_000000` 且不拦截。以上改用 `ctx.agents.create()` 并验证 `workingDirectory`。
- **DSH 0.4 桌面实测**：插件在 0.4.0-rc.1 重新载入，AEB Studio 正常渲染；通过真实 `aeb_memory propose` 创建临时候选，打开编辑表单，修改文案并保存；界面提示“记忆已更新”、仍显示「待确认候选」、生效记忆仍为 0、候选未带入上下文。随后删除临时记忆 store 并重载插件，界面回到干净空库。
- 清理：临时 memory 文件/候选已清除；当前记忆空库；用户语言和主题未改变。只更新本地 package 元数据并热重载 profile 已有的 link bundle，未做全局 npm 安装。

## 未验证 / 边界

- 未运行真实 DeepSeek API 或论文 benchmark；`deepseek` 语义学习仍为 opt-in。
- 未把改动推送到 GitHub：本地工作区不是 git 仓库，公开仓库仍停在旧版本。请把工作区源码或 `dsh-plugin-aeb-0.5.0/` 同步到 GitHub，并把 `.tgz` / `.zip` 上传到 Releases。
- 本版未做逐条停用 AEB 经验、快照回滚或新增学习规则。
