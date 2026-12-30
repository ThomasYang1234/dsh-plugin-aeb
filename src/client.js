/* AEB Studio — local-first client page for the DSH Desktop / Web shell. */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-aeb',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useMemo, useRef, useState } = React
    const NS = 'aeb'
    const PANEL_ID = 'aeb'
    const API = '/aeb-api'
    const PAPER_URL = 'https://arxiv.org/abs/2612.33228'
    const MEMORY_KINDS = ['preference', 'convention', 'decision', 'pitfall', 'fact', 'workflow']
    const MEMORY_MAX_RECALL = 6
    const MEMORY_CHAR_BUDGET = 1600
    const MEMORY_ERROR_CODES = ['MEMORY_TEXT_REQUIRED', 'MEMORY_TEXT_TOO_LONG', 'MEMORY_TOO_MANY_TAGS', 'MEMORY_NOT_FOUND',
      'MEMORY_NOT_CANDIDATE', 'MEMORY_NOT_ACTIVE', 'MEMORY_NOTHING_TO_UNDO', 'MEMORY_STORE_UNREADABLE', 'MEMORY_LIMIT']
    const memoryErrorKey = code => MEMORY_ERROR_CODES.includes(code) ? 'memory.error.' + code : 'memory.errorGeneric'
    const memoryKind = kind => MEMORY_KINDS.includes(kind) ? kind : 'fact'
    const pathName = path => String(path || '').split(/[\\/]/).filter(Boolean).pop() || String(path || '')

    const EN = {
      locale: 'en',
      'nav.label': 'AEB Memory',
      'app.title': 'AEB Memory Studio',
      'app.subtitle': 'User-approved memory and experience, brought into context only when relevant.',
      'status.connecting': 'Connecting',
      'status.standby': 'Standby',
      'status.live.one': 'Watching · {count} session',
      'status.live.other': 'Watching · {count} sessions',
      'status.unreachable': 'Offline',
      'status.stale': 'Refresh failed',
      'common.refresh': 'Refresh',
      'common.refreshing': 'Refreshing…',
      'common.retry': 'Retry',
      'common.loading': 'Reading local experience banks…',
      'common.dismiss': 'Dismiss notification',
      'error.title': 'Could not load AEB Studio',
      'error.network': 'The local Studio service did not respond. Binding is unaffected; retry or reopen DeepSeek Harness.',
      'error.auth': 'The local session is no longer authorized. Reopen DeepSeek Harness and try again.',
      'error.unavailable': 'The Studio service is not ready in this profile. Check that the bundle is enabled, then retry.',
      'error.stale': 'Refresh failed. Showing the last successful read.',
      'error.demo': 'Could not build the synthetic demo. Check that the configured Python is available, then retry.',
      'error.bank': 'The selected bank could not be read. Its files may be incomplete or damaged.',
      'notice.demo': 'Synthetic demo ready.',
      'bank.label': 'Experience bank',
      'bank.demoLabel': 'Synthetic demo',
      'bank.demoTag': 'DEMO',
      'bank.demoNote': 'Isolated synthetic fixture: six generated tasks and one active experience. It never drives session binding or learning.',
      'bank.configured': 'Configured',
      'bank.updated': 'Updated {time}',
      'a11y.bankTabs': 'Choose an experience bank',
      'a11y.status': 'AEB runtime status',
      'a11y.refresh': 'Refresh AEB Studio',
      'a11y.language': 'Language',
      'a11y.meter': 'Support toward the escalation gate',
      'a11y.activity': 'Recent binding activity',
      'a11y.views': 'Switch AEB workspace',
      'a11y.memory': 'Daily memory manager',
      'a11y.memoryForm': 'Add a memory',
      'a11y.memoryText': 'Memory text',
      'a11y.kindSelect': 'Memory kind',
      'a11y.scopeSelect': 'Memory scope',
      'a11y.tagsInput': 'Memory tags',
      'a11y.pinCheckbox': 'Pin memory for priority recall',
      'a11y.memoryActions': 'Memory actions',
      'a11y.editCandidate': 'Edit candidate memory before approval',
      'a11y.approveMemory': 'Approve and enable memory',
      'a11y.rejectMemory': 'Ignore candidate memory',
      'a11y.editMemory': 'Edit memory',
      'a11y.undoMemory': 'Undo last memory change',
      'a11y.exportMemory': 'Export memories as JSON',
      'view.memory': 'Daily memory',
      'view.binding': 'Experience binding',
      'view.pending': '{count} pending',
      'memory.title': 'Memories',
      'memory.addTitle': 'Remember something',
      'memory.addHint': 'Short, self-contained statements work best. You can also say “Remember …” in chat. Common secrets are redacted before saving.',
      'memory.placeholder': 'e.g. Answer with the conclusion first. Use pnpm for tests in this project.',
      'memory.kindLabel': 'Kind',
      'memory.scopeLabel': 'Scope',
      'memory.tagsLabel': 'Tags',
      'memory.tagsPlaceholder': 'testing, style',
      'memory.pinLabel': 'Pin in context',
      'memory.save': 'Remember',
      'memory.saving': 'Saving…',
      'memory.kind.preference': 'Preference',
      'memory.kind.convention': 'Convention',
      'memory.kind.decision': 'Decision',
      'memory.kind.pitfall': 'Pitfall',
      'memory.kind.fact': 'Fact',
      'memory.kind.workflow': 'Workflow',
      'memory.scope.workspace': 'This project',
      'memory.scope.global': 'Global',
      'memory.scope.project': 'Project · {name}',
      'memory.pinned': 'Pinned',
      'memory.unpin': 'Unpin',
      'memory.pin': 'Pin',
      'memory.pauseRecall': 'Pause recall',
      'memory.resumeRecall': 'Resume recall',
      'memory.recallPausedBadge': 'Recall paused',
      'memory.pauseRecallTitle': 'Keep this memory saved, but exclude it from automatic recall',
      'memory.resumeRecallTitle': 'Include this memory in automatic recall again',
      'memory.edit': 'Edit',
      'memory.forget': 'Forget',
      'memory.saveEdit': 'Save',
      'memory.cancelEdit': 'Cancel',
      'memory.approve': 'Approve & enable',
      'memory.reject': 'Ignore',
      'memory.undo': 'Undo last change',
      'memory.export': 'Export JSON',
      'memory.searchPlaceholder': 'Search memories…',
      'memory.searchLabel': 'Search memories',
      'memory.filter.all': 'All',
      'memory.filter.workspace': 'Project',
      'memory.filter.global': 'Global',
      'memory.filterLabel': 'Filter memories by scope',
      'memory.status.active': 'Active',
      'memory.status.candidate': 'Awaiting your review',
      'memory.archivedCount': 'Hidden forgotten/ignored records: {count}',
      'memory.useCount': 'Recalled {count}×',
      'memory.neverUsed': 'Not recalled yet',
      'memory.updated': 'Updated {time}',
      'memory.sourceAgent': 'Proposed by the assistant',
      'memory.sourceManual': 'Added by you',
      'memory.sourceDigest': 'Auto-summary',
      'memory.evidence': 'Why it was proposed',
      'memory.reviewHint': 'Only approved memories can be recalled automatically.',
      'memory.emptyTitle': 'No memories yet',
      'memory.emptyBody': 'Add a preference, project convention or decision above. You can also ask in chat: “Remember …”.',
      'memory.noMatchTitle': 'No matching memories',
      'memory.noMatchBody': 'Try another keyword or scope filter.',
      'memory.candidatesTitle': 'Waiting for your approval',
      'memory.candidatesCount': '{count} pending',
      'memory.activeTitle': 'Active memories',
      'memory.activeCount': '{count} active',
      'memory.candidateNote': 'Candidate · not recalled yet',
      'memory.candidateEditHint': 'Saving keeps this memory as a candidate. You still decide whether to enable it.',
      'memory.stats.active': 'Active memories',
      'memory.stats.activeSub': 'Pinned first: {count}',
      'memory.stats.activeSubPaused': 'Pinned first: {pinned} · {paused} recall-paused',
      'memory.stats.workspace': 'Current project',
      'memory.stats.workspaceSub': 'Only in this workspace',
      'memory.stats.global': 'Global memories',
      'memory.stats.globalSub': 'Available in every workspace',
      'memory.stats.recalled': 'Recalled',
      'memory.stats.recalledSub': 'Times brought into context',
      'memory.stats.noWorkspace': 'No active workspace yet',
      'memory.howEyebrow': 'AEB / MEMORY',
      'memory.howTitle': 'How memory enters context',
      'memory.howPinned': 'Pinned memories are recalled first on every step in their scope.',
      'memory.howRelevant': 'Other memories are ranked by relevance to the current message; preferences and conventions act as standing guidance.',
      'memory.howCandidates': 'Candidates stay out of automatic recall until approved. Auto-summary can send them to the session model to avoid duplicates.',
      'memory.howForget': 'Forgetting removes a memory from future recall immediately. Pause recall keeps it saved but skips it until you resume.',
      'memory.boundaryTitle': 'Boundaries and storage',
      'memory.boundaryLocal': 'Memories are stored locally. Auto-summary is the only memory feature that calls a model, and only after you enable it.',
      'memory.boundaryData': 'Memory is context, not authorization. DSH permissions, approvals and sandboxing still apply.',
      'memory.boundaryTrust': 'Assistant and auto-summary proposals need review; generated evidence is not verified ground truth.',
      'memory.boundaryRedact': 'Common secrets are redacted before saving, but avoid pasting credentials.',
      'memory.storePath': 'Store file',
      'memory.rulesCount': 'Up to {count} memories per step · about {chars} characters budget',
      'memory.bindingEyebrow': 'AEB / BINDING',
      'memory.bindingWorked': 'Experience binding: {advised} reminders delivered · {enforced} blocked actions',
      'memory.bindingWaiting': 'Experience binding is connected. No intervention in this bank yet.',
      'memory.bindingLearningPaused': 'automatic learning is paused; existing experience still binds',
      'memory.bindingLearningOff': 'learning is off; existing experience still binds',
      'memory.bindingOpen': 'Open experience binding',
      'memory.digest.eyebrow': 'AEB / AUTO-SUMMARY',
      'memory.digest.title': 'Automatic experience digest',
      'memory.digest.body': 'After a completed task, ask the current model to propose reusable lessons. They remain candidates until you approve them.',
      'memory.digest.cost': 'One extra call may incur charges. Tool output and existing memories, including candidates, may be sent to the provider.',
      'memory.digest.eligibility': 'Only completed turns with at least two tool calls are considered.',
      'memory.digest.on': 'On',
      'memory.digest.off': 'Off',
      'memory.digest.usage': 'Calls in the last 24 hours',
      'memory.digest.cap': 'Up to {tokens} output tokens per call. Failed attempts count.',
      'memory.digest.available': 'Next slot at {time}',
      'memory.digest.latest': 'Latest turn',
      'memory.digest.none': 'No digest activity recorded for this bank yet.',
      'memory.digest.running': 'In progress',
      'memory.digest.completed': 'Completed',
      'memory.digest.failed': 'Failed',
      'memory.digest.skipped': 'Skipped',
      'memory.digest.counts': 'Valid proposals {proposed} · Saved {saved}',
      'memory.digest.reserved': '1 call reserved',
      'memory.digest.free': 'No call used',
      'memory.digest.tokens': 'Tokens in / out',
      'memory.digest.source': 'View digest source',
      'memory.digest.session': 'Session alias',
      'memory.digest.turn': 'Turn',
      'memory.digest.hash': 'Transcript hash',
      'memory.digest.provider': 'Provider',
      'memory.digest.model': 'Model',
      'memory.digest.unavailable': 'Unavailable',
      'memory.digest.trust': 'The model proposed this evidence. Check the original session before relying on it. The hash identifies the bounded, redacted input only.',
      'memory.digest.controls': 'Cannot read controls. Auto-summary is off. Repair controls.json and reload.',
      'memory.digest.unsaved': 'This result could not be saved. Check disk access before reloading.',
      'memory.digest.reason.not_completed': 'The turn did not complete normally.',
      'memory.digest.reason.cancelled': 'The request was cancelled.',
      'memory.digest.reason.model_unavailable': 'The session model or DSH model service was unavailable.',
      'memory.digest.reason.insufficient_evidence': 'Needs two tool calls, a direct user message and a visible reply.',
      'memory.digest.reason.duplicate': 'This turn already used a call.',
      'memory.digest.reason.budget': 'This bank reached its rolling call limit.',
      'memory.digest.reason.unreadable': 'Budget unavailable. Calls are blocked until you repair digest.json and reload.',
      'memory.digest.reason.ledger_write': 'Could not reserve a call. Check disk access.',
      'memory.digest.reason.turn_read': 'Could not read this turn’s events.',
      'memory.digest.reason.model_error': 'The model call failed or ended unexpectedly.',
      'memory.digest.reason.timeout': 'The call timed out after 60 seconds.',
      'memory.digest.reason.output_limit': 'The model reached its output limit. Partial output was discarded.',
      'memory.digest.reason.invalid_response': 'The response did not match the expected JSON format.',
      'memory.digest.reason.invalid_candidates': 'No proposal met the text, kind and evidence requirements.',
      'memory.digest.reason.empty': 'The model found no reusable lessons.',
      'memory.digest.reason.duplicates': 'All valid proposals already exist.',
      'memory.digest.reason.memory_full': 'Memory is full. Review existing records to free space.',
      'memory.digest.reason.memory_error': 'Could not read or write memory. Check the local store.',
      'memory.digest.reason.interrupted': 'The previous run ended without a final record. Its reservation still counts.',
      'memory.digest.enable': 'Enable auto-summary',
      'memory.digest.disable': 'Turn off auto-summary',
      'notice.memorySaved': 'Memory saved.',
      'notice.memorySavedRedacted': 'Memory saved after redacting secrets.',
      'notice.memoryUpdated': 'Memory updated.',
      'notice.memoryUpdatedRedacted': 'Memory updated after redacting secrets.',
      'notice.memoryForgot': 'Memory forgotten. You can undo this change.',
      'notice.memoryApproved': 'Candidate approved and enabled.',
      'notice.memoryRejected': 'Candidate ignored.',
      'notice.memoryUndone': 'Last change undone.',
      'notice.memoryRecallPaused': 'Recall paused. The memory is still saved and can be resumed.',
      'notice.memoryRecallResumed': 'Recall resumed.',
      'notice.learningPaused': 'Automatic learning paused for this bank. Existing experience still binds.',
      'notice.learningResumed': 'Automatic learning resumed for this bank.',
      'notice.digestEnabled': 'Auto-summary enabled for this bank. It only proposes candidates; nothing is enabled automatically.',
      'notice.digestDisabled': 'Auto-summary disabled for this bank.',
      'memory.error.MEMORY_TEXT_REQUIRED': 'Write something to remember first.',
      'memory.error.MEMORY_TEXT_TOO_LONG': 'Keep a memory under 600 characters.',
      'memory.error.MEMORY_TOO_MANY_TAGS': 'Use at most five tags.',
      'memory.error.MEMORY_NOT_FOUND': 'That memory no longer exists.',
      'memory.error.MEMORY_NOT_CANDIDATE': 'Only pending candidates can be confirmed or ignored.',
      'memory.error.MEMORY_NOT_ACTIVE': 'Only active memories can pause or resume recall.',
      'memory.error.MEMORY_NOTHING_TO_UNDO': 'Nothing left to undo.',
      'memory.error.MEMORY_STORE_UNREADABLE': 'The memory file could not be read. Check the store before adding more.',
      'memory.error.MEMORY_LIMIT': 'The memory store is full. Forget a few items first.',
      'memory.errorGeneric': 'Could not update memory. Please try again.',
      'error.control': 'Could not update the learning control. Please try again.',
      'error.digestControl': 'Could not update the auto-summary setting. Please try again.',
      'runtime.learningPausedValue': 'Paused by you',
      'runtime.learningPausedHint': 'Takes effect on the next turn; existing experience still binds.',
      'runtime.pauseLearning': 'Pause automatic learning',
      'runtime.resumeLearning': 'Resume automatic learning',
      'runtime.learningControlNote': 'Saved per bank. A change applies from the next turn; this snapshot keeps binding.',
      'stats.snapshot': 'Snapshot',
      'stats.snapshotSub': 'Commit {number}',
      'stats.snapshotNone': 'No committed snapshot yet',
      'stats.snapshotInitial': 'Initial empty snapshot',
      'stats.active': 'Active experiences',
      'stats.activeSub': 'Records in this bank: {total}',
      'stats.support': 'Supporting evidence',
      'stats.supportSub': 'Independent tasks: {tasks}',
      'stats.enforced': 'Enforced',
      'stats.enforcedSub': 'Across {decisions} non-NOOP decisions',
      'empty.bankTitle': 'No experience bank yet',
      'empty.bankBody': 'A bank appears here after AEB runs in a real task and receives eligible evidence.',
      'empty.demoCta': 'Build synthetic demo',
      'empty.creatingDemo': 'Building six synthetic tasks…',
      'empty.bankHint': 'Or inspect the demo to see how evidence becomes an experience.',
      'empty.noExpTitle': 'This bank is empty',
      'empty.noExpBody': 'No trail has qualified yet. AEB records an experience only after linked failures meet its evidence gates.',
      'empty.noExpPaused': 'Learning is off, so this snapshot will not receive new experiences. Binding can still use existing records.',
      'exp.title': 'Experiences',
      'exp.count': 'Records: {count}',
      'exp.search': 'Search experiences',
      'exp.searchPlaceholder': 'Search statement or guidance…',
      'exp.filterLabel': 'Filter by lifecycle',
      'exp.filter.all': 'All',
      'exp.filter.active': 'Active',
      'exp.filter.candidate': 'Candidate',
      'exp.filter.retired': 'Retired',
      'exp.filter.weakened': 'Weakened',
      'exp.emptySearchTitle': 'No matching experiences',
      'exp.emptySearchBody': 'Try another term or lifecycle filter.',
      'exp.lifecycle.active': 'Active',
      'exp.lifecycle.candidate': 'Candidate',
      'exp.lifecycle.retired': 'Retired',
      'exp.lifecycle.weakened': 'Weakened',
      'exp.lifecycle.unknown': 'Unknown',
      'exp.version': 'Version {version}',
      'exp.initialAction': 'Preferred first action: {action}',
      'exp.support': 'Support',
      'exp.supportRatio': '{count} / {threshold}',
      'exp.tasks': 'Independent tasks: {count}',
      'exp.confidence': '{value}% confidence',
      'exp.evidence': 'Evidence records: {count}',
      'exp.gate': 'Escalation gate',
      'exp.gateSupport': 'Supporting records: {count}',
      'exp.gateTasks': 'Independent tasks: {count}',
      'exp.gateViolation': 'Explicit violation required',
      'exp.gateHint': 'Stored gate only. The Binder still checks applicability, violation and constraints.',
      'exp.details': 'Inspect conditions and evidence',
      'exp.conditions': 'Executable conditions',
      'exp.recommendation': 'Guidance to the model',
      'exp.origin': 'Originated at {snapshot}',
      'exp.rationale': 'Rationale',
      'exp.trigger': 'Trigger',
      'exp.violation': 'Violation',
      'exp.release': 'Release',
      'exp.satisfaction': 'Satisfaction',
      'exp.downgrade': 'Downgrade',
      'exp.none': 'Not recorded',
      'exp.all': 'All of',
      'exp.any': 'Any of',
      'exp.not': 'Not',
      'condition.feature.task_phase': 'task phase',
      'condition.feature.failure_signal': 'failure signal',
      'condition.feature.progress_signal': 'progress signal',
      'condition.true': '{feature} is true',
      'condition.false': '{feature} is false',
      'condition.exists': '{feature} exists',
      'condition.notExists': '{feature} does not exist',
      'condition.changed': '{feature} changed',
      'condition.unchanged': '{feature} unchanged',
      'condition.occurred': '{feature} occurred',
      'flow.eyebrow': 'THE BINDING LOOP',
      'flow.title': 'Five binder actions',
      'flow.NOOP': 'Evidence is insufficient; stay out of the way.',
      'flow.ADVISE': 'Add verified guidance to the next runtime context.',
      'flow.ENFORCE': 'Block the single foreground call and point to an inspection step.',
      'flow.DOWNGRADE': 'Advice brought no progress; lower the intervention strength.',
      'flow.RELEASE': 'Release after a clear progress signal.',
      'flow.note': 'The model keeps normal permissions; AEB never runs a replacement command.',
      'runtime.eyebrow': 'AEB / RUNTIME',
      'runtime.title': 'Runtime configuration',
      'runtime.learning': 'Learning',
      'runtime.learning.retry': 'Local retry',
      'runtime.learning.off': 'Binding only',
      'runtime.learning.deepseek': 'DeepSeek semantic',
      'runtime.learning.retryHint': 'No extra model requests',
      'runtime.learning.offHint': 'Uses the current snapshot without learning',
      'runtime.learning.deepseekHint': 'May send task evidence to the official API',
      'runtime.binding': 'Observed sessions',
      'runtime.bindingLive': 'Open session states: {count}',
      'runtime.bindingIdle': 'Standby for the next foreground shell call',
      'runtime.scope': 'Scope',
      'runtime.scopeValue': 'One foreground bash or pwsh call',
      'runtime.snapshot': 'Pinned snapshot',
      'runtime.model': 'Learner model',
      'runtime.paper': 'Paper',
      'runtime.limits': 'Background jobs, parallel batches, remote calls and truncated receipts are excluded. Raw commands, output and replies never enter the timeline.',
      'activity.title': 'Recent activity',
      'activity.subtitle': 'Outcomes only — no raw commands or output are stored.',
      'activity.empty': 'No binding activity yet',
      'activity.emptyBody': 'Advice deliveries, blocked calls and learned updates appear here as AEB acts in local sessions.',
      'activity.demoEmpty': 'No activity in the synthetic demo',
      'activity.demoEmptyBody': 'The demo is isolated and never participates in session binding. Switch to a workspace bank to see real advice, enforcements and learning updates.',
      'activity.adviceTitle': 'Guidance delivered',
      'activity.learnedTitle': 'Experience bank updated',
      'activity.warningTitle': 'Binding paused',
      'activity.learningNoticeTitle': 'Learning update not saved',
      'activity.enforcedTitle': 'Repeated failure blocked',
      'activity.decisionTitle': 'Binding decision · {action}',
      'activity.turn': 'Turn {turn} · Step {step}',
      'activity.session': 'Session {session}',
      'activity.beforeAfter': '{before} → {after}',
      'activity.mutations': 'Accepted changes: {count}',
      'activity.providerFailures': 'Provider failures: {count}',
      'activity.unknown': 'AEB event',
      'activity.badge.enforcedLabel': 'ENFORCE',
      'activity.badge.learnedLabel': 'LEARNED',
      'activity.badge.warningLabel': 'PAUSED',
      'activity.badge.learningLabel': 'LEARNING',
      'warning.pythonUnavailable': 'Python could not start. Check the configured interpreter and installed requirements.',
      'warning.bridgeExited': 'The AEB bridge exited. Check Python, the experience store and learner settings.',
      'warning.timeout': 'The AEB step timed out. Binding paused for this turn.',
      'warning.cancelled': 'The AEB step was cancelled. Binding paused for this turn.',
      'warning.protocol': 'The AEB bridge returned an invalid response. Binding paused for this turn.',
      'warning.pythonError': 'AEB raised a Python error. Binding paused for this turn.',
      'warning.bridgeError': 'AEB paused binding for this turn. Check the runtime settings.',
      'warning.providerFailures': 'The learning provider reported failures. Binding continues; check the learner configuration.',
      'warning.staleSnapshot': 'Another turn advanced the experience store. This learning update was skipped.',
      'warning.unknown': 'AEB paused binding for this turn. Check the runtime settings.',
      'footer.local': 'Local-first · experiences stay on this device',
      'footer.deepseek': 'DeepSeek semantic learning on · task evidence may be sent to the official API',
      'footer.boundary': 'AEB does not replace DSH permissions, approvals or sandboxing.',
      'time.justNow': 'just now',
      'time.minutesAgo': '{count}m ago',
      'time.hoursAgo': '{count}h ago',
      'time.daysAgo': '{count}d ago',
      'time.unknown': 'Unknown time',
    }

    const ZH = {
      locale: 'zh-CN',
      'nav.label': 'AEB 记忆',
      'app.title': 'AEB 记忆工作台',
      'app.subtitle': '把用户确认过的经验与偏好，在需要时带进下一次对话。',
      'status.connecting': '连接中',
      'status.standby': '待命',
      'status.live.one': '监测中 · {count} 个会话',
      'status.live.other': '监测中 · {count} 个会话',
      'status.unreachable': '未连接',
      'status.stale': '刷新失败',
      'common.refresh': '刷新',
      'common.refreshing': '刷新中…',
      'common.retry': '重试',
      'common.loading': '正在读取本地经验库…',
      'common.dismiss': '关闭通知',
      'error.title': '无法读取 AEB 工作台',
      'error.network': '本地工作台服务暂时没有响应。AEB 的绑定进程不受影响；请重试或重新打开 DeepSeek Harness。',
      'error.auth': '当前本地会话的授权已失效。请重新打开 DeepSeek Harness 后再试。',
      'error.unavailable': '此配置中尚无工作台服务。请确认插件已启用，然后重试。',
      'error.stale': '刷新失败。当前显示的是上一次成功读取的结果。',
      'error.demo': '无法生成合成演示库。请确认插件配置的 Python 可用，然后重试。',
      'error.bank': '无法读取所选经验库，它的文件可能不完整或已损坏。',
      'notice.demo': '合成演示库已就绪。',
      'bank.label': '经验库',
      'bank.demoLabel': '合成演示库',
      'bank.demoTag': '演示',
      'bank.demoNote': '隔离的合成演示：6 个合成任务与 1 条生效经验。它不会参与任何会话的绑定或学习。',
      'bank.configured': '已配置',
      'bank.updated': '更新于 {time}',
      'a11y.bankTabs': '选择经验库',
      'a11y.status': 'AEB 运行状态',
      'a11y.refresh': '刷新 AEB 工作台',
      'a11y.language': '语言',
      'a11y.meter': '距离升级门槛的支持数',
      'a11y.activity': '最近绑定活动',
      'a11y.views': '切换 AEB 工作区',
      'a11y.memory': '日常记忆管理',
      'a11y.memoryForm': '添加记忆',
      'a11y.memoryText': '记忆内容',
      'a11y.kindSelect': '记忆类型',
      'a11y.scopeSelect': '记忆范围',
      'a11y.tagsInput': '记忆标签',
      'a11y.pinCheckbox': '固定记忆并优先召回',
      'a11y.memoryActions': '记忆操作',
      'a11y.editCandidate': '在启用前编辑候选记忆',
      'a11y.approveMemory': '确认启用此记忆',
      'a11y.rejectMemory': '忽略候选记忆',
      'a11y.editMemory': '编辑记忆',
      'a11y.undoMemory': '撤销上次记忆更改',
      'a11y.exportMemory': '导出记忆 JSON',
      'view.memory': '日常记忆',
      'view.binding': '经验绑定',
      'view.pending': '待确认 {count}',
      'memory.title': '我的记忆',
      'memory.addTitle': '记住一件事',
      'memory.addHint': '尽量写一条简短、自洽的陈述；也可以直接在对话里说“记住……”。保存前会自动隐藏常见密钥。',
      'memory.placeholder': '例如：回答先给结论；这个项目的测试用 pnpm test。',
      'memory.kindLabel': '类型',
      'memory.scopeLabel': '范围',
      'memory.tagsLabel': '标签',
      'memory.tagsPlaceholder': '测试, 风格',
      'memory.pinLabel': '固定并优先带入',
      'memory.save': '记住',
      'memory.saving': '保存中…',
      'memory.kind.preference': '偏好',
      'memory.kind.convention': '约定',
      'memory.kind.decision': '决策',
      'memory.kind.pitfall': '踩坑',
      'memory.kind.fact': '事实',
      'memory.kind.workflow': '流程',
      'memory.scope.workspace': '当前项目',
      'memory.scope.global': '全局',
      'memory.scope.project': '项目 · {name}',
      'memory.pinned': '已固定',
      'memory.unpin': '取消固定',
      'memory.pin': '固定',
      'memory.pauseRecall': '暂停带入',
      'memory.resumeRecall': '恢复带入',
      'memory.recallPausedBadge': '已暂停带入',
      'memory.pauseRecallTitle': '保留这条记忆，但暂不自动带入上下文',
      'memory.resumeRecallTitle': '恢复这条记忆的自动带入',
      'memory.edit': '编辑',
      'memory.forget': '遗忘',
      'memory.saveEdit': '保存',
      'memory.cancelEdit': '取消',
      'memory.approve': '确认启用',
      'memory.reject': '忽略',
      'memory.undo': '撤销上次更改',
      'memory.export': '导出 JSON',
      'memory.searchPlaceholder': '搜索记忆…',
      'memory.searchLabel': '搜索记忆',
      'memory.filter.all': '全部',
      'memory.filter.workspace': '本项目',
      'memory.filter.global': '全局',
      'memory.filterLabel': '按范围筛选记忆',
      'memory.status.active': '生效中',
      'memory.status.candidate': '待你确认',
      'memory.archivedCount': '已隐藏 {count} 条遗忘或忽略的记忆',
      'memory.useCount': '已带入 {count} 次',
      'memory.neverUsed': '尚未带入上下文',
      'memory.updated': '更新于 {time}',
      'memory.sourceAgent': '由助手提议',
      'memory.sourceManual': '由你添加',
      'memory.sourceDigest': '自动总结',
      'memory.evidence': '提议依据',
      'memory.reviewHint': '只有确认启用后，候选才会参与自动召回。',
      'memory.emptyTitle': '还没有日常记忆',
      'memory.emptyBody': '可以在上方添加偏好、项目约定或决策，也可以直接在对话里说“记住……”。',
      'memory.noMatchTitle': '没有匹配的记忆',
      'memory.noMatchBody': '试试其他关键词或范围筛选。',
      'memory.candidatesTitle': '等你确认的候选记忆',
      'memory.candidatesCount': '{count} 条待确认',
      'memory.activeTitle': '生效中的记忆',
      'memory.activeCount': '{count} 条生效',
      'memory.candidateNote': '候选 · 尚未带入上下文',
      'memory.candidateEditHint': '保存后仍是待确认候选；是否启用仍由你决定。',
      'memory.stats.active': '生效记忆',
      'memory.stats.activeSub': '固定优先：{count} 条',
      'memory.stats.activeSubPaused': '固定优先：{pinned} 条 · {paused} 条暂停带入',
      'memory.stats.workspace': '当前项目',
      'memory.stats.workspaceSub': '只在当前工作区生效',
      'memory.stats.global': '全局记忆',
      'memory.stats.globalSub': '所有工作区共享',
      'memory.stats.recalled': '已召回',
      'memory.stats.recalledSub': '累计带入上下文的次数',
      'memory.stats.noWorkspace': '尚未识别当前工作区',
      'memory.howEyebrow': 'AEB / 记忆',
      'memory.howTitle': '记忆如何进入上下文',
      'memory.howPinned': '固定记忆会在其范围内优先进入每一步上下文。',
      'memory.howRelevant': '其余记忆按与当前消息的相关度排序；偏好与约定作为常用指引。',
      'memory.howCandidates': '候选确认前不自动召回。开启自动总结后，可能将候选发给会话模型用于去重。',
      'memory.howForget': '遗忘后，该记忆立即从后续召回中移除。暂停带入则仍保留记忆，只是在你恢复前不再自动带入。',
      'memory.boundaryTitle': '边界与存储',
      'memory.boundaryLocal': '记忆保存在本机；只有显式开启的自动总结会调用模型。',
      'memory.boundaryData': '记忆只是上下文，不是授权。DSH 的权限、审批和沙箱仍然生效。',
      'memory.boundaryTrust': '助手与自动总结的提议都需要你确认；生成的证据不是已核验事实。',
      'memory.boundaryRedact': '保存前会隐藏常见密钥格式，但仍请避免粘贴凭据。',
      'memory.storePath': '存储文件',
      'memory.rulesCount': '每步最多 {count} 条 · 约 {chars} 字符预算',
      'memory.bindingEyebrow': 'AEB / 绑定',
      'memory.bindingWorked': '经验绑定：已送达 {advised} 次提醒 · 已拦截 {enforced} 次操作',
      'memory.bindingWaiting': '经验绑定已接入；当前经验库还没有需要介入的时机。',
      'memory.bindingLearningPaused': '自动学习已暂停，已有经验仍会绑定',
      'memory.bindingLearningOff': '学习未启用，已有经验仍会绑定',
      'memory.bindingOpen': '查看经验绑定',
      'memory.digest.eyebrow': 'AEB / 自动总结',
      'memory.digest.title': '自动总结经验',
      'memory.digest.body': '完成一项任务后，用当轮模型提炼可复用的经验；只会生成待你确认的候选，不会自动启用。',
      'memory.digest.cost': '额外调用一次，可能计费。工具输出和已有记忆（含候选）可能发往提供方。',
      'memory.digest.eligibility': '只有正常完成且至少调用两次工具的任务会被总结。',
      'memory.digest.on': '已开启',
      'memory.digest.off': '未开启',
      'memory.digest.usage': '过去 24 小时调用',
      'memory.digest.cap': '每次最多输出 {tokens} token，失败也占用次数。',
      'memory.digest.available': '下次可用时间为 {time}',
      'memory.digest.latest': '最近一轮',
      'memory.digest.none': '这个库还没有摘要记录。',
      'memory.digest.running': '总结中',
      'memory.digest.completed': '已完成',
      'memory.digest.failed': '失败',
      'memory.digest.skipped': '已跳过',
      'memory.digest.counts': '有效提议 {proposed} 条 · 已存候选 {saved} 条',
      'memory.digest.reserved': '已占 1 次',
      'memory.digest.free': '未占次数',
      'memory.digest.tokens': '输入 / 输出 token',
      'memory.digest.source': '查看摘要来源',
      'memory.digest.session': '会话别名',
      'memory.digest.turn': '轮次',
      'memory.digest.hash': '转录哈希',
      'memory.digest.provider': '提供方',
      'memory.digest.model': '模型',
      'memory.digest.unavailable': '无记录',
      'memory.digest.trust': '依据由模型提出，可经编辑。请回到原会话核对，哈希仅标识脱敏、截短后的转录。',
      'memory.digest.controls': '无法读取控制文件，自动总结已关闭。请修复 controls.json 后重载。',
      'memory.digest.unsaved': '本次状态未能保存。重载前请检查磁盘写入权限。',
      'memory.digest.reason.not_completed': '本轮没有正常完成。',
      'memory.digest.reason.cancelled': '请求已取消。',
      'memory.digest.reason.model_unavailable': '会话模型或 DSH 模型服务不可用。',
      'memory.digest.reason.insufficient_evidence': '需要两次工具调用、直接用户消息和可见的助手回复。',
      'memory.digest.reason.duplicate': '本轮已占用过一次调用。',
      'memory.digest.reason.budget': '本库已达滚动调用上限。',
      'memory.digest.reason.unreadable': '预算账本不可读，已停止调用。请修复 digest.json 后重载。',
      'memory.digest.reason.ledger_write': '无法写入预算预占，请检查磁盘写入权限。',
      'memory.digest.reason.turn_read': '无法读取本轮事件。',
      'memory.digest.reason.model_error': '模型调用失败或异常结束。',
      'memory.digest.reason.timeout': '模型调用超过 60 秒，已超时。',
      'memory.digest.reason.output_limit': '模型达到输出上限，已丢弃不完整结果。',
      'memory.digest.reason.invalid_response': '返回内容不符合约定的 JSON 格式。',
      'memory.digest.reason.invalid_candidates': '没有提议同时满足正文、类型和依据要求。',
      'memory.digest.reason.empty': '模型未提出可复用经验。',
      'memory.digest.reason.duplicates': '所有有效提议均与已有记忆或候选重复。',
      'memory.digest.reason.memory_full': '记忆库已满，请先整理已有记录。',
      'memory.digest.reason.memory_error': '记忆读写失败，请检查本地记忆库。',
      'memory.digest.reason.interrupted': '上次运行未留下最终结果，预占次数仍计入预算。',
      'memory.digest.enable': '开启自动总结',
      'memory.digest.disable': '关闭自动总结',
      'notice.memorySaved': '记忆已保存。',
      'notice.memorySavedRedacted': '已隐藏敏感信息并保存记忆。',
      'notice.memoryUpdated': '记忆已更新。',
      'notice.memoryUpdatedRedacted': '已隐藏敏感信息并更新记忆。',
      'notice.memoryForgot': '已遗忘该记忆，可撤销这次更改。',
      'notice.memoryApproved': '候选记忆已确认启用。',
      'notice.memoryRejected': '已忽略候选记忆。',
      'notice.memoryUndone': '已撤销上次更改。',
      'notice.memoryRecallPaused': '已暂停带入；记忆仍保存在库中，可随时恢复。',
      'notice.memoryRecallResumed': '已恢复自动带入。',
      'notice.learningPaused': '已暂停这个经验库的自动学习；已有经验仍会绑定。',
      'notice.learningResumed': '已恢复这个经验库的自动学习。',
      'notice.digestEnabled': '已为当前经验库开启自动总结；只会生成候选，不会自动启用。',
      'notice.digestDisabled': '已关闭当前经验库的自动总结。',
      'memory.error.MEMORY_TEXT_REQUIRED': '先写下要记住的内容。',
      'memory.error.MEMORY_TEXT_TOO_LONG': '单条记忆请控制在 600 字以内。',
      'memory.error.MEMORY_TOO_MANY_TAGS': '标签最多 5 个。',
      'memory.error.MEMORY_NOT_FOUND': '这条记忆已不存在。',
      'memory.error.MEMORY_NOT_CANDIDATE': '只有待确认的候选记忆可以启用或忽略。',
      'memory.error.MEMORY_NOT_ACTIVE': '只有生效中的记忆可以暂停或恢复带入。',
      'memory.error.MEMORY_NOTHING_TO_UNDO': '没有可撤销的更改。',
      'memory.error.MEMORY_STORE_UNREADABLE': '无法读取记忆文件，请检查存储后再试。',
      'memory.error.MEMORY_LIMIT': '记忆库已满，请先遗忘一些条目。',
      'memory.errorGeneric': '记忆更新失败，请重试。',
      'error.control': '学习控制更新失败，请重试。',
      'error.digestControl': '自动总结开关更新失败，请重试。',
      'runtime.learningPausedValue': '已由你暂停',
      'runtime.learningPausedHint': '下一轮起生效；已有经验仍会绑定。',
      'runtime.pauseLearning': '暂停自动学习',
      'runtime.resumeLearning': '恢复自动学习',
      'runtime.learningControlNote': '按经验库分别保存；更改从下一轮开始生效，当前快照仍会继续参与绑定。',
      'stats.snapshot': '当前快照',
      'stats.snapshotSub': '第 {number} 次提交',
      'stats.snapshotNone': '尚未提交任何快照',
      'stats.snapshotInitial': '初始空快照',
      'stats.active': '生效经验',
      'stats.activeSub': '本经验库共 {total} 条记录',
      'stats.support': '支持证据',
      'stats.supportSub': '来自 {tasks} 个独立任务',
      'stats.enforced': '已拦截',
      'stats.enforcedSub': '在 {decisions} 次非 NOOP 决策中',
      'empty.bankTitle': '还没有经验库',
      'empty.bankBody': '当 AEB 在真实任务中运行并收到资格完整的证据时，经验库会出现在这里。',
      'empty.demoCta': '生成合成演示库',
      'empty.creatingDemo': '正在构建 6 个合成任务…',
      'empty.bankHint': '也可以先看演示，了解一条经验如何从失败证据中形成。',
      'empty.noExpTitle': '这个经验库还是空的',
      'empty.noExpBody': '还没有符合条件的轨迹。AEB 只有在链接后的失败证据跨过证据门槛时，才会写入经验。',
      'empty.noExpPaused': '当前学习已关闭，这个快照不会写入新经验；绑定仍可使用已有记录。',
      'exp.title': '经验记录',
      'exp.count': '{count} 条记录',
      'exp.search': '搜索经验',
      'exp.searchPlaceholder': '搜索经验陈述或建议…',
      'exp.filterLabel': '按生命周期筛选',
      'exp.filter.all': '全部',
      'exp.filter.active': '生效',
      'exp.filter.candidate': '观察中',
      'exp.filter.retired': '已退役',
      'exp.filter.weakened': '已弱化',
      'exp.emptySearchTitle': '没有匹配的经验',
      'exp.emptySearchBody': '试试其他关键词或生命周期筛选。',
      'exp.lifecycle.active': '生效中',
      'exp.lifecycle.candidate': '观察中',
      'exp.lifecycle.retired': '已退役',
      'exp.lifecycle.weakened': '已弱化',
      'exp.lifecycle.unknown': '未知状态',
      'exp.version': '第 {version} 版',
      'exp.initialAction': '首选首次动作：{action}',
      'exp.support': '支持',
      'exp.supportRatio': '{count} / {threshold}',
      'exp.tasks': '{count} 个独立任务',
      'exp.confidence': '{value}% 置信度',
      'exp.evidence': '{count} 条证据记录',
      'exp.gate': '升级门槛',
      'exp.gateSupport': '{count} 条支持记录',
      'exp.gateTasks': '{count} 个独立任务',
      'exp.gateViolation': '需要明确违规',
      'exp.gateHint': '这里只展示记录中的门槛。实际执行仍受 Binder 的适用性、违规和约束检查限制。',
      'exp.details': '查看条件与证据',
      'exp.conditions': '可执行条件',
      'exp.recommendation': '给模型的建议',
      'exp.origin': '起始快照：{snapshot}',
      'exp.rationale': '归纳理由',
      'exp.trigger': '触发',
      'exp.violation': '违规',
      'exp.release': '释放',
      'exp.satisfaction': '满足',
      'exp.downgrade': '降级',
      'exp.none': '未记录',
      'exp.all': '全部满足',
      'exp.any': '任一满足',
      'exp.not': '不满足',
      'condition.feature.task_phase': '任务阶段',
      'condition.feature.failure_signal': '失败信号',
      'condition.feature.progress_signal': '进展信号',
      'condition.true': '{feature}为真',
      'condition.false': '{feature}为假',
      'condition.exists': '存在{feature}',
      'condition.notExists': '不存在{feature}',
      'condition.changed': '{feature}发生变化',
      'condition.unchanged': '{feature}未变化',
      'condition.occurred': '{feature}已发生',
      'flow.eyebrow': '绑定循环',
      'flow.title': 'Binder 的五种动作',
      'flow.NOOP': '证据不足，不介入。',
      'flow.ADVISE': '把经过验证的建议写入下一步动态上下文。',
      'flow.ENFORCE': '阻止这一条前台调用，并引导模型先检查原因。',
      'flow.DOWNGRADE': '提醒后仍无进展，降低干预强度。',
      'flow.RELEASE': '看到明确的进展信号后解除。',
      'flow.note': '模型仍须经过正常权限检查；AEB 不会执行任何替代命令。',
      'runtime.eyebrow': 'AEB / 运行时',
      'runtime.title': '运行配置',
      'runtime.learning': '学习策略',
      'runtime.learning.retry': '本地重试学习',
      'runtime.learning.off': '仅绑定，不学习',
      'runtime.learning.deepseek': 'DeepSeek 语义学习',
      'runtime.learning.retryHint': '不发起额外模型请求',
      'runtime.learning.offHint': '使用当前快照，不写入新经验',
      'runtime.learning.deepseekHint': '可能将任务证据发送到官方 API',
      'runtime.binding': '已观察会话',
      'runtime.bindingLive': '{count} 个会话处于观察中',
      'runtime.bindingIdle': '待命，等待下一次前台 shell 调用',
      'runtime.scope': '适用范围',
      'runtime.scopeValue': '单条前台 bash / pwsh 调用',
      'runtime.snapshot': '固定快照',
      'runtime.model': '学习模型',
      'runtime.paper': '论文',
      'runtime.limits': '后台任务、并行批次、远端调用与截断回执不参与判定；原始命令、输出和回复不会写入时间线。',
      'activity.title': '最近决策',
      'activity.subtitle': '只记录动作和结果，不保存原始命令或输出。',
      'activity.empty': '还没有绑定记录',
      'activity.emptyBody': 'AEB 在本地会话中送达提醒、拦截调用或写入经验时，会显示在这里。',
      'activity.demoEmpty': '合成演示没有决策活动',
      'activity.demoEmptyBody': '演示库完全隔离，不会参与任何会话的绑定。切换到真实工作区经验库，才能看到实际的提醒、拦截与学习更新。',
      'activity.adviceTitle': '经验提醒已送达',
      'activity.learnedTitle': '经验库已更新',
      'activity.warningTitle': '绑定已暂停',
      'activity.learningNoticeTitle': '学习更新未保存',
      'activity.enforcedTitle': '已阻止重复失败',
      'activity.decisionTitle': '绑定决策 · {action}',
      'activity.turn': '第 {turn} 轮 · 第 {step} 步',
      'activity.session': '会话 {session}',
      'activity.beforeAfter': '{before} → {after}',
      'activity.mutations': '{count} 条经验变更',
      'activity.providerFailures': '{count} 次提供方失败',
      'activity.unknown': 'AEB 事件',
      'activity.badge.enforcedLabel': 'ENFORCE',
      'activity.badge.learnedLabel': 'LEARNED',
      'activity.badge.warningLabel': 'PAUSED',
      'activity.badge.learningLabel': 'LEARNING',
      'warning.pythonUnavailable': '无法启动 Python。请检查配置的解释器及已安装的依赖。',
      'warning.bridgeExited': 'AEB bridge 已退出。请检查 Python、经验库与学习配置。',
      'warning.timeout': 'AEB 单步请求超时，本轮绑定已暂停。',
      'warning.cancelled': 'AEB 请求已取消，本轮绑定已暂停。',
      'warning.protocol': 'AEB bridge 返回了无效响应，本轮绑定已暂停。',
      'warning.pythonError': 'AEB 发生 Python 错误，本轮绑定已暂停。',
      'warning.bridgeError': '本轮 AEB 绑定已暂停。请检查运行配置。',
      'warning.providerFailures': '学习提供方报告了失败。绑定继续；请检查学习器配置。',
      'warning.staleSnapshot': '另一个任务先更新了经验库，本次学习更新已跳过。',
      'warning.unknown': '本轮 AEB 绑定已暂停。请检查运行配置。',
      'footer.local': '本地优先 · 经验仅保存在此设备',
      'footer.deepseek': 'DeepSeek 语义学习已开启 · 任务证据可能发送到官方 API',
      'footer.boundary': 'AEB 不替代 DSH 的权限、审批或沙箱。',
      'time.justNow': '刚刚',
      'time.minutesAgo': '{count} 分钟前',
      'time.hoursAgo': '{count} 小时前',
      'time.daysAgo': '{count} 天前',
      'time.unknown': '未知时间',
    }

    // Both views share the DSH theme tokens; semantic foregrounds mix the host state colors
    // toward label-primary so small text stays legible on light and dark surfaces.
    const CSS = `
.aebx-page { --aebx-success-fg: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, var(--dsw-alias-label-primary)); --aebx-warn-fg: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 50%, var(--dsw-alias-label-primary)); --aebx-error-fg: color-mix(in srgb, var(--dsw-alias-state-error-primary) 70%, var(--dsw-alias-label-primary)); --aebx-business-fg: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 80%, var(--dsw-alias-label-primary)); position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-family: var(--dsw-font-family, var(--dsh-font-family-text-default, sans-serif)); font-size: 14px; line-height: 1.55; }
.aebx-page, .aebx-page * { box-sizing: border-box; }
.aebx-scroll { width: 100%; height: 100%; overflow: auto; scrollbar-gutter: stable; }
.aebx-container { width: 100%; max-width: 1140px; min-height: 100%; margin: 0 auto; padding: 28px clamp(22px, 4vw, 48px) 30px; display: flex; flex-direction: column; gap: 18px; }
.aebx-eyebrow { color: var(--dsw-alias-label-secondary); font-size: 10px; font-weight: 600; line-height: 16px; letter-spacing: .14em; text-transform: uppercase; }
.aebx-mono { font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace); font-variant-numeric: tabular-nums; }
.aebx-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px 24px; }
.aebx-heading { display: flex; align-items: flex-start; gap: 14px; min-width: 0; flex: 1 1 440px; }
.aebx-brand-mark { flex: none; display: block; margin-top: 2px; filter: drop-shadow(0 4px 10px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 18%, transparent)); }
.aebx-heading-copy { min-width: 0; }
.aebx-heading h1 { margin: 2px 0 4px; font-size: 22px; line-height: 30px; font-weight: 600; letter-spacing: -.015em; }
.aebx-heading p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 21px; max-width: 620px; }
.aebx-header-tools { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; flex: none; padding-top: 1px; }
.aebx-status { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px; border-radius: 999px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border: .5px solid var(--dsw-alias-border-l1); font-size: 12px; white-space: nowrap; }
.aebx-dot { display: inline-block; width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.aebx-dot.is-live { background: var(--dsw-alias-state-success-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 15%, transparent); }
.aebx-dot.is-brand { background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.aebx-dot.is-warn { background: var(--dsw-alias-state-warn-primary); }
.aebx-dot.is-error { background: var(--dsw-alias-state-error-primary); }
.aebx-button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: var(--dsw-radius-sm); border: .5px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); background: transparent; font: inherit; font-size: 12px; text-decoration: none; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s, opacity .15s; }
.aebx-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l3); }
.aebx-button:focus-visible, .aebx-tab:focus-visible, .aebx-chip:focus-visible, .aebx-details summary:focus-visible, .aebx-notice button:focus-visible, .aebx-search input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); outline-offset: 2px; }
.aebx-button:disabled { opacity: .55; cursor: default; }
.aebx-button-primary { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); color: var(--dsw-alias-label-primary-foreground); border-color: transparent; font-weight: 500; height: 34px; padding: 0 14px; border-radius: var(--dsw-radius-md); font-size: 13px; }
.aebx-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); border-color: transparent; opacity: .86; }
.aebx-spin { animation: aebx-spin 1s linear infinite; }
@keyframes aebx-spin { to { transform: rotate(360deg); } }
.aebx-notice { display: flex; align-items: center; gap: 9px; min-height: 38px; padding: 8px 10px 8px 12px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 18px; }
.aebx-notice.is-success { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 36%, var(--dsw-alias-border-l2)); }
.aebx-notice.is-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l2)); }
.aebx-notice-text { min-width: 0; flex: 1; }
.aebx-notice button { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; font-size: 18px; line-height: 1; }
.aebx-notice button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.aebx-error-card { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 42px 24px; text-align: center; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); }
.aebx-error-icon { width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--aebx-error-fg); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.aebx-error-card h2 { font-size: 16px; font-weight: 500; margin: 0; }
.aebx-error-card p { max-width: 500px; margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.aebx-loading { flex: 1; min-height: 320px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.aebx-loader { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); animation: aebx-spin .85s linear infinite; }
.aebx-bankbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.aebx-bank-label { margin-right: 3px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.aebx-tabs { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.aebx-tab { display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); color: var(--dsw-alias-label-secondary); background: transparent; font: inherit; font-size: 12.5px; cursor: pointer; transition: background .15s, border-color .15s, color .15s; }
.aebx-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.aebx-tab[aria-pressed="true"] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l3); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 24%, transparent); }
.aebx-tab-meta { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.aebx-bank-note { display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border-radius: var(--dsw-radius-md); border: .5px dashed color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 32%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 5%, transparent); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; }
.aebx-bank-note svg { flex: none; margin-top: 2px; color: var(--aebx-business-fg); }
.aebx-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.aebx-metric { min-width: 0; padding: 15px 16px 14px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); }
.aebx-metric-label { display: flex; align-items: center; gap: 7px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; white-space: nowrap; }
.aebx-metric-value { margin-top: 7px; color: var(--dsw-alias-label-primary); font-size: 27px; line-height: 32px; font-weight: 500; letter-spacing: -.02em; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aebx-metric-value.is-snapshot { font-size: 21px; letter-spacing: -.03em; padding-top: 5px; line-height: 32px; }
.aebx-metric-sub { margin-top: 3px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; min-height: 17px; overflow-wrap: anywhere; }
.aebx-main { display: grid; grid-template-columns: minmax(0, 1.62fr) minmax(265px, .88fr); align-items: start; gap: 18px; }
.aebx-column { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.aebx-side { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
.aebx-card { min-width: 0; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); }
.aebx-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px; margin-bottom: 11px; }
.aebx-section-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-section-count { color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 400; }
.aebx-search { position: relative; display: flex; align-items: center; flex: 0 1 220px; min-width: 150px; height: 30px; padding: 0 9px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); color: var(--dsw-alias-label-secondary); transition: border-color .15s; }
.aebx-search:focus-within { border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.aebx-search svg { flex: none; margin-right: 6px; }
.aebx-search input { appearance: none; width: 100%; min-width: 0; height: 100%; padding: 0; border: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; }
.aebx-search input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .9; }
.aebx-filter-row { display: flex; flex-wrap: wrap; gap: 6px; margin: -3px 0 11px; }
.aebx-chip { height: 25px; padding: 0 9px; border-radius: 999px; border: .5px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; cursor: pointer; }
.aebx-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.aebx-chip[aria-pressed="true"] { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); }
.aebx-chip-count { margin-left: 4px; font-variant-numeric: tabular-nums; opacity: .68; }
.aebx-experiences { display: flex; flex-direction: column; gap: 10px; }
.aebx-exp { padding: 16px 17px 13px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); transition: border-color .15s; }
.aebx-exp:hover { border-color: var(--dsw-alias-border-l3); }
.aebx-exp-top { display: flex; flex-wrap: wrap; align-items: center; gap: 7px 9px; }
.aebx-life { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; line-height: 20px; font-weight: 500; }
.aebx-life.active { color: var(--aebx-success-fg); }
.aebx-life.candidate { color: var(--aebx-warn-fg); }
.aebx-life.retired, .aebx-life.weakened, .aebx-life.unknown { color: var(--dsw-alias-label-secondary); }
.aebx-exp-version { color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.aebx-exp-pref { margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.aebx-exp-statement { margin: 9px 0 0; font-size: 14.5px; line-height: 23px; font-weight: 500; letter-spacing: -.005em; overflow-wrap: anywhere; }
.aebx-exp-advice { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 20px; overflow-wrap: anywhere; }
.aebx-meter-wrap { margin-top: 13px; }
.aebx-meter-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 9px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-meter-value { color: var(--dsw-alias-label-secondary); font-weight: 500; font-variant-numeric: tabular-nums; }
.aebx-meter-tasks { margin-left: auto; }
.aebx-meter { height: 5px; margin-top: 6px; overflow: hidden; border-radius: 999px; background: var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-overlay)); }
.aebx-meter-fill { display: block; height: 100%; min-width: 0; border-radius: inherit; background: var(--dsw-alias-state-success-primary); }
.aebx-meter-fill.is-dim { background: var(--dsw-alias-state-warn-primary); }
.aebx-exp-facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 10px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-fact-sep { opacity: .55; }
.aebx-details { margin-top: 12px; padding-top: 10px; border-top: .5px solid var(--dsw-alias-border-l1); }
.aebx-details summary { display: inline-flex; align-items: center; gap: 5px; min-height: 28px; padding: 4px 2px; list-style: none; cursor: pointer; border-radius: var(--dsw-radius-xs); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 20px; user-select: none; }
.aebx-details summary::-webkit-details-marker { display: none; }
.aebx-details summary:hover { color: var(--dsw-alias-label-primary); }
.aebx-details summary svg { transition: transform .15s ease; }
.aebx-details[open] summary svg { transform: rotate(180deg); }
.aebx-details-body { display: flex; flex-direction: column; gap: 13px; padding-top: 13px; }
.aebx-detail-label { margin-bottom: 5px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; letter-spacing: .03em; text-transform: uppercase; }
.aebx-detail-text { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 20px; overflow-wrap: anywhere; }
.aebx-gate-box { padding: 11px 12px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.aebx-gate-values { display: flex; flex-wrap: wrap; gap: 5px 8px; }
.aebx-gate-pill { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: var(--dsw-radius-xs); color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-base); border: .5px solid var(--dsw-alias-border-l1); font-size: 11.5px; line-height: 18px; }
.aebx-gate-hint { margin: 7px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-conditions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; }
.aebx-condition-block { min-width: 0; }
.aebx-condition-list { display: flex; flex-direction: column; gap: 3px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; }
.aebx-cond-group { display: flex; flex-direction: column; gap: 2px; }
.aebx-cond-op { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.aebx-cond-children { display: flex; flex-direction: column; gap: 2px; padding-left: 10px; border-left: 1px solid var(--dsw-alias-border-l2); }
.aebx-condition { overflow-wrap: anywhere; }
.aebx-source-line { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-side-card { padding: 16px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); }
.aebx-side-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-side-sub { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-mode-list { display: flex; flex-direction: column; gap: 11px; margin: 14px 0 0; padding: 0; list-style: none; }
.aebx-mode { display: grid; grid-template-columns: 74px minmax(0, 1fr); align-items: baseline; gap: 8px; }
.aebx-mode-code { justify-self: start; display: inline-block; padding: 2px 5px; border-radius: var(--dsw-radius-xs); font-size: 9.5px; line-height: 16px; letter-spacing: .035em; font-weight: 600; border: .5px solid transparent; white-space: nowrap; }
.aebx-mode-desc { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; }
.aebx-tone-neutral { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.aebx-tone-advice, .aebx-tone-warning { color: var(--aebx-warn-fg); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 24%, transparent); }
.aebx-tone-enforce { color: var(--aebx-error-fg); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent); }
.aebx-tone-success { color: var(--aebx-success-fg); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent); }
.aebx-tone-learn { color: var(--aebx-business-fg); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 24%, transparent); }
.aebx-side-note { margin: 14px 0 0; padding-top: 12px; border-top: .5px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 19px; }
.aebx-runtime-list { display: flex; flex-direction: column; gap: 11px; margin-top: 13px; }
.aebx-runtime-row { display: flex; align-items: flex-start; gap: 10px; }
.aebx-runtime-icon { flex: none; width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.aebx-runtime-body { min-width: 0; flex: 1; }
.aebx-runtime-key { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 15px; }
.aebx-runtime-value { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 7px; margin-top: 1px; color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 18px; }
.aebx-runtime-hint { display: block; margin-top: 1px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; }
.aebx-runtime-divider { height: .5px; margin: 0; border: 0; background: var(--dsw-alias-border-l1); }
.aebx-link { display: inline-flex; align-items: center; gap: 4px; min-height: 24px; color: var(--aebx-business-fg); text-decoration: none; font-size: 11.5px; }
.aebx-link:hover { text-decoration: underline; }
.aebx-activity { padding: 16px 17px 8px; }
.aebx-activity-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px 16px; margin-bottom: 6px; }
.aebx-activity-titleline { min-width: 0; }
.aebx-activity-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-activity-sub { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-activity-bank { color: var(--dsw-alias-label-secondary); font-size: 11.5px; white-space: nowrap; padding-top: 3px; }
.aebx-events { display: flex; flex-direction: column; margin: 2px 0 0; padding: 0; list-style: none; }
.aebx-event { display: flex; align-items: flex-start; gap: 11px; padding: 11px 0; border-top: .5px solid var(--dsw-alias-border-l1); }
.aebx-event:first-child { border-top: 0; }
.aebx-event-glyph { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 25px; height: 25px; margin-top: 1px; border-radius: 50%; }
.aebx-event-glyph.is-advice { color: var(--aebx-warn-fg); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.aebx-event-glyph.is-enforce { color: var(--aebx-error-fg); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.aebx-event-glyph.is-learned { color: var(--aebx-success-fg); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.aebx-event-glyph.is-warning { color: var(--aebx-warn-fg); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.aebx-event-glyph.is-neutral { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.aebx-event-main { min-width: 0; flex: 1; }
.aebx-event-topline { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.aebx-event-title { font-size: 12.5px; line-height: 19px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.aebx-event-meta { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; overflow-wrap: anywhere; }
.aebx-event-time { flex: none; padding-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.aebx-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 34px 18px 36px; }
.aebx-empty-art { display: flex; align-items: center; justify-content: center; width: 56px; height: 56px; margin-bottom: 12px; border-radius: 18px; color: var(--aebx-business-fg); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 9%, transparent); }
.aebx-empty h3 { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-empty p { max-width: 430px; margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 20px; }
.aebx-empty .aebx-button { margin-top: 15px; }
.aebx-empty-hint { color: var(--dsw-alias-label-secondary) !important; font-size: 11.5px !important; }
.aebx-events-empty { display: flex; align-items: center; gap: 11px; padding: 13px 0 17px; border-top: .5px solid var(--dsw-alias-border-l1); }
.aebx-events-empty-art { flex: none; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.aebx-events-empty strong { display: block; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; font-weight: 500; }
.aebx-events-empty span { display: block; margin-top: 1px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; padding-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; }
.aebx-footer-left { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.aebx-footer-sep { opacity: .5; }
.aebx-viewnav { display: inline-flex; align-self: flex-start; gap: 3px; max-width: 100%; padding: 3px; border: .5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.aebx-viewtab { display: inline-flex; align-items: center; gap: 7px; min-height: 32px; padding: 0 12px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
.aebx-viewtab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.aebx-viewtab[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 500; box-shadow: inset 0 0 0 .5px var(--dsw-alias-border-l2); }
.aebx-viewtab:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); outline-offset: 2px; }
.aebx-viewcount { min-width: 19px; padding: 0 5px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 18px; text-align: center; font-variant-numeric: tabular-nums; }
.aebx-viewcount.is-warn { color: var(--aebx-warn-fg); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent); }
.aebx-binding-spotlight { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; margin: 0 0 12px; padding: 9px 12px; border: .5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 4%, var(--dsw-alias-bg-layer-1)); }
.aebx-binding-copy { display: flex; flex: 1 1 360px; flex-wrap: wrap; align-items: baseline; gap: 3px 10px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; }
.aebx-binding-eyebrow { flex: none; color: var(--aebx-business-fg); font-size: 10px; line-height: 17px; letter-spacing: .11em; font-weight: 600; }
.aebx-runtime-control { display: flex; flex-wrap: wrap; align-items: center; gap: 7px 10px; margin-top: 13px; padding-top: 12px; border-top: .5px solid var(--dsw-alias-border-l1); }
.aebx-runtime-control-note { flex: 1 1 170px; margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; }
.aebx-digest-card, .aebx-source { min-width: 0; overflow-wrap: anywhere; }
.aebx-digest-line { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
.aebx-digest-line strong { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.aebx-digest-line .is-completed { color: var(--aebx-success-fg); }
.aebx-digest-line .is-running { color: var(--aebx-business-fg); }
.aebx-digest-line .is-failed, .aebx-digest-error { color: var(--aebx-error-fg); }
.aebx-digest-copy { margin: 6px 0 0; font-size: 12px; line-height: 19px; color: var(--dsw-alias-label-secondary); }
.aebx-digest-receipt { margin-top: 12px; padding-top: 10px; border-top: .5px solid var(--dsw-alias-border-l1); font-size: 12px; color: var(--dsw-alias-label-secondary); }
.aebx-digest-receipt p { margin: 4px 0 0; line-height: 18px; }
.aebx-digest-fields { display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr); gap: 3px 12px; margin: 7px 0 0; font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.aebx-digest-fields dd { margin: 0; text-align: right; overflow-wrap: anywhere; user-select: text; color: var(--dsw-alias-label-primary); }
.aebx-source.aebx-details { margin-top: 6px; padding-top: 0; border: none; }
.aebx-source summary { color: var(--aebx-business-fg); }
.aebx-source .aebx-digest-fields { margin-top: 0; background: var(--dsw-alias-bg-layer-2); border-radius: var(--dsw-radius-sm); padding: 9px 11px; }
.aebx-digest-control { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 11px; }
.aebx-digest-control .aebx-button { height: 30px; }
.aebx-mem-add { padding: 16px 17px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); }
.aebx-mem-add-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-mem-add-hint { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-mem-form { display: flex; flex-direction: column; gap: 10px; margin-top: 13px; }
.aebx-mem-textarea { box-sizing: border-box; width: 100%; min-height: 68px; resize: vertical; padding: 9px 11px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; outline: none; }
.aebx-mem-textarea::placeholder, .aebx-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .85; }
.aebx-mem-textarea:focus, .aebx-input:focus, .aebx-select:focus { border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 14%, transparent); }
.aebx-mem-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: end; }
.aebx-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.aebx-field-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.aebx-input, .aebx-select { width: 100%; min-width: 0; height: 34px; padding: 0 9px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; }
.aebx-mem-form-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.aebx-check { display: inline-flex; align-items: center; gap: 7px; min-height: 30px; color: var(--dsw-alias-label-secondary); font-size: 12px; cursor: pointer; }
.aebx-check input { width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.aebx-mem-section { padding: 16px 17px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
.aebx-mem-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px 12px; }
.aebx-mem-section-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.aebx-mem-count { color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-weight: 400; }
.aebx-mem-head-tools { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
.aebx-mem-filter { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 11px; }
.aebx-mem-candidates { margin: 12px 0 14px; padding: 12px 13px; border: .5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, var(--dsw-alias-border-l2)); border-radius: var(--dsw-radius-md); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 5%, transparent); }
.aebx-mem-cand-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 7px; margin-bottom: 9px; color: var(--aebx-warn-fg); font-size: 12px; line-height: 19px; font-weight: 500; }
.aebx-mem-cand-head small { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 400; }
.aebx-candidate-list { display: flex; flex-direction: column; gap: 8px; }
.aebx-candidate { padding: 10px 11px; border: .5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); }
.aebx-candidate-text { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 21px; overflow-wrap: anywhere; }
.aebx-candidate-evidence { margin: 5px 0 0; padding: 7px 9px; border-left: 2px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 50%, transparent); border-radius: 0 var(--dsw-radius-xs) var(--dsw-radius-xs) 0; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; overflow-wrap: anywhere; }
.aebx-candidate-evidence strong { font-weight: 500; }
.aebx-mem-list { display: flex; flex-direction: column; gap: 9px; }
.aebx-mem-card { padding: 13px 14px 11px; border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); transition: border-color .15s; }
.aebx-mem-card:hover { border-color: var(--dsw-alias-border-l3); }
.aebx-mem-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.aebx-mem-text { flex: 1; min-width: 0; margin: 0; color: var(--dsw-alias-label-primary); font-size: 13.5px; line-height: 22px; font-weight: 500; overflow-wrap: anywhere; }
.aebx-mem-actions { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 2px; }
.aebx-mini { display: inline-flex; align-items: center; justify-content: center; min-height: 26px; padding: 0 7px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; line-height: 18px; cursor: pointer; white-space: nowrap; }
.aebx-mini:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.aebx-mini:disabled { opacity: .5; cursor: default; }
.aebx-mini.is-danger:hover:not(:disabled) { color: var(--aebx-error-fg); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }
.aebx-mini.is-pin-on { color: var(--aebx-warn-fg); }
.aebx-mini:focus-visible, .aebx-input:focus-visible, .aebx-select:focus-visible, .aebx-mem-textarea:focus-visible, .aebx-link:focus-visible, .aebx-check input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); outline-offset: 2px; }
.aebx-mem-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; margin-top: 8px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-mem-badge { display: inline-flex; align-items: center; padding: 1px 7px; border: .5px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 17px; white-space: nowrap; }
.aebx-mem-badge.is-kind { color: var(--aebx-business-fg); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 8%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 20%, transparent); }
.aebx-mem-badge.is-pinned { color: var(--aebx-warn-fg); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 24%, transparent); }
.aebx-mem-badge.is-paused { color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); border-style: dashed; }
.aebx-mem-badge.is-digest { color: var(--aebx-business-fg); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 9%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 22%, transparent); }
.aebx-tag { color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 17px; }
.aebx-mem-edit { display: flex; flex-direction: column; gap: 9px; margin-top: 10px; }
.aebx-mem-edit .aebx-mem-textarea { min-height: 60px; }
.aebx-mem-footerline { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin-top: 11px; }
.aebx-mem-note { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; }
.aebx-mem-how { display: flex; flex-direction: column; gap: 10px; margin: 13px 0 0; padding: 0; list-style: none; counter-reset: aebx-mem-step; }
.aebx-mem-how li { position: relative; padding-left: 22px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; counter-increment: aebx-mem-step; }
.aebx-mem-how li::before { content: counter(aebx-mem-step); position: absolute; left: 0; top: 1px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 9.5px; line-height: 16px; text-align: center; font-weight: 600; }
.aebx-mem-boundary { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.aebx-mem-boundary p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.aebx-mem-path { margin-top: 12px; padding-top: 11px; border-top: .5px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; overflow-wrap: anywhere; }
.aebx-mem-path strong { display: block; margin-bottom: 2px; font-weight: 500; }
.aebx-mem-banner { margin-bottom: 12px; }
.aebx-mem-busy { pointer-events: none; opacity: .68; }
@media (max-width: 1060px) { .aebx-main { grid-template-columns: minmax(0, 1fr); } .aebx-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; } }
@media (max-width: 820px) { .aebx-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } .aebx-side { grid-template-columns: minmax(0, 1fr); } .aebx-conditions { grid-template-columns: minmax(0, 1fr); } .aebx-mem-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .aebx-container { padding: 22px 16px 24px; gap: 15px; } .aebx-heading h1 { font-size: 20px; line-height: 28px; } .aebx-heading p { font-size: 12.5px; } .aebx-brand-mark { width: 38px; height: 38px; } .aebx-header-tools { width: 100%; justify-content: flex-start; } .aebx-metrics { gap: 9px; } .aebx-metric { padding: 12px 12px 11px; } .aebx-metric-value { font-size: 24px; } .aebx-metric-value.is-snapshot { font-size: 18px; } .aebx-metric-label { font-size: 11.5px; white-space: normal; } .aebx-mode { grid-template-columns: 68px minmax(0, 1fr); } .aebx-activity { padding-inline: 13px; } .aebx-exp { padding-inline: 13px; } .aebx-exp-pref { margin-left: 0; flex-basis: 100%; } .aebx-mem-fields { grid-template-columns: minmax(0, 1fr); } .aebx-mem-card-top { flex-direction: column; gap: 7px; } .aebx-mem-actions { justify-content: flex-start; } .aebx-mem-section { padding-inline: 13px; } .aebx-mem-add { padding-inline: 13px; } }
@media (prefers-reduced-motion: reduce) { .aebx-spin, .aebx-loader { animation: none; } .aebx-button, .aebx-tab, .aebx-exp, .aebx-details summary svg { transition: none; } }
`

    function Glyph({ children, size = 16, viewBox = '0 0 24 24', ...rest }) {
      return h('svg', { width: size, height: size, viewBox, fill: 'none', 'aria-hidden': true, focusable: 'false', ...rest }, children)
    }

    function RefreshGlyph({ size = 14, spinning = false }) {
      return h(Glyph, { size, className: spinning ? 'aebx-spin' : undefined }, h('path', {
        d: 'M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function SearchGlyph({ size = 14 }) {
      return h(Glyph, { size }, h('circle', { cx: 10.8, cy: 10.8, r: 6.2, stroke: 'currentColor', strokeWidth: 1.6 }), h('path', { d: 'm15.5 15.5 4 4', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }))
    }

    function ChevronGlyph({ size = 12 }) {
      return h(Glyph, { size }, h('path', { d: 'm6 9 6 6 6-6', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function ExternalGlyph({ size = 11 }) {
      return h(Glyph, { size }, h('path', { d: 'M13 5h6v6M19 5l-8.5 8.5M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V14', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function BrandMark({ size = 42 }) {
      const id = 'aebx-mark' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
      return h('svg', { className: 'aebx-brand-mark', width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('defs', null, h('linearGradient', { id, x1: 10, y1: 4, x2: 27, y2: 33, gradientUnits: 'userSpaceOnUse' },
          h('stop', { stopColor: '#65BBFF' }), h('stop', { offset: 1, stopColor: '#3154E0' }))),
        h('rect', { x: 2.5, y: 2.5, width: 31, height: 31, rx: 9, fill: 'url(#' + id + ')' }),
        h('path', { d: 'M24.72 11.28A9.5 9.5 0 1 0 27.5 18', stroke: '#FFFFFF', strokeWidth: 2.45, strokeLinecap: 'round' }),
        h('path', { d: 'M15.35 14.3v7.4M20.65 14.3v7.4', stroke: '#FFFFFF', strokeWidth: 2.6, strokeLinecap: 'round' }),
        h('circle', { cx: 26.35, cy: 14.1, r: 2, fill: '#FFD166' }))
    }

    function NavGlyph({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: 'false', style: { display: 'block' } },
        h('path', { d: 'M16.3 7.2A6.6 6.6 0 1 0 18.5 12', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
        h('path', { d: 'M10 9.25v5.5M14 9.25v5.5', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }),
        h('circle', { cx: 17.7, cy: 9.4, r: 1.45, fill: 'var(--dsw-alias-state-warn-primary)' }))
    }

    function NavIcon({ size }) {
      return h(NavGlyph, { size })
    }

    function SmallGlyph({ kind }) {
      if (kind === 'learn') return h(Glyph, { size: 15 }, h('path', { d: 'M12 4v16M4 12h16', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))
      if (kind === 'brain') return h(Glyph, { size: 15 }, h('path', { d: 'M9 5.5a3 3 0 0 0-3 3 2.8 2.8 0 0 0-1 5.2A3.2 3.2 0 0 0 8.3 19H11V6.8A1.8 1.8 0 0 0 9 5.5ZM15 5.5a3 3 0 0 1 3 3 2.8 2.8 0 0 1 1 5.2A3.2 3.2 0 0 1 15.7 19H13V6.8a1.8 1.8 0 0 1 2-1.3Z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      if (kind === 'scope') return h(Glyph, { size: 15 }, h('path', { d: 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      if (kind === 'paper') return h(Glyph, { size: 15 }, h('path', { d: 'M7 4.5h7l3 3V19.5H7zM14 4.5v3h3M9.5 11h5M9.5 14h5M9.5 17h3', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      return h(Glyph, { size: 15 }, h('circle', { cx: 12, cy: 12, r: 8, stroke: 'currentColor', strokeWidth: 1.5 }))
    }

    function EventGlyph({ kind, effective }) {
      if (kind === 'learned') return h(Glyph, { size: 14 }, h('path', { d: 'M12 5v14M5 12h14', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))
      if (kind === 'warning') return h(Glyph, { size: 14 }, h('path', { d: 'M12 6v7M12 17.3v.2', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }))
      if (kind === 'advice') return h(Glyph, { size: 14 }, h('path', { d: 'M5.5 6.5h13v9h-7l-4 3v-3h-2z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }), h('path', { d: 'M9 10h6M9 12.7h3.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
      if (kind === 'enforce' || effective === 'ENFORCE') return h(Glyph, { size: 14 }, h('path', { d: 'M8.5 6v12M15.5 6v12', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }))
      return h(Glyph, { size: 14 }, h('path', { d: 'M6 12h12M13 7l5 5-5 5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function relativeTime(t, iso, now) {
      const value = Date.parse(iso)
      if (!Number.isFinite(value)) return t('time.unknown')
      const seconds = Math.max(0, Math.round((now - value) / 1000))
      if (seconds < 45) return t('time.justNow')
      const minutes = Math.round(seconds / 60)
      if (minutes < 60) return t('time.minutesAgo', { count: minutes })
      const hours = Math.round(minutes / 60)
      if (hours < 24) return t('time.hoursAgo', { count: hours })
      return t('time.daysAgo', { count: Math.round(hours / 24) })
    }

    function absoluteTime(t, iso) {
      const value = Date.parse(iso)
      if (!Number.isFinite(value)) return t('time.unknown')
      return new Date(value).toLocaleString(t('locale'), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    function fetchErrorKey(error) {
      const message = error && typeof error.message === 'string' ? error.message : ''
      if (message === 'HTTP_401' || message === 'HTTP_403') return 'error.auth'
      if (message === 'HTTP_404' || message === 'HTTP_405' || message === 'HTTP_503') return 'error.unavailable'
      return 'error.network'
    }

    function lifeKey(lifecycle) {
      return ['active', 'candidate', 'retired', 'weakened'].includes(lifecycle) ? lifecycle : 'unknown'
    }

    function humanFeature(t, feature) {
      const key = 'condition.feature.' + feature
      const translated = t(key)
      return translated === key ? String(feature).replaceAll('_', ' ') : translated
    }

    function formatPredicate(t, node) {
      const feature = humanFeature(t, node.feature)
      switch (node.operator) {
        case 'TRUE': return t('condition.true', { feature })
        case 'FALSE': return t('condition.false', { feature })
        case 'EXISTS': return t('condition.exists', { feature })
        case 'NOT_EXISTS': return t('condition.notExists', { feature })
        case 'CHANGED': return t('condition.changed', { feature })
        case 'UNCHANGED': return t('condition.unchanged', { feature })
        case 'OCCURRED': return t('condition.occurred', { feature })
        default: {
          const raw = node.value
          const value = raw === null || raw === undefined ? '' : typeof raw === 'string' ? raw : JSON.stringify(raw)
          return feature + ' ' + node.operator + (value ? ' ' + value : '')
        }
      }
    }

    function ConditionTree({ node, t }) {
      if (!node) return null
      if (node.op === 'PREDICATE') return h('div', { className: 'aebx-condition' }, formatPredicate(t, node))
      const label = node.op === 'ALL' ? t('exp.all') : node.op === 'ANY' ? t('exp.any') : t('exp.not')
      return h('div', { className: 'aebx-cond-group' },
        h('span', { className: 'aebx-cond-op' }, label),
        h('div', { className: 'aebx-cond-children' }, (node.children || []).map((child, index) => h(ConditionTree, { key: index, node: child, t }))))
    }

    function StatusPill({ t, data, error, stale }) {
      let state = 'standby'
      let text = t('status.standby')
      if (!data) {
        state = error ? 'error' : 'loading'
        text = error ? t('status.unreachable') : t('status.connecting')
      } else if (stale) {
        state = 'warn'
        text = t('status.stale')
      } else if ((data.live || []).length > 0) {
        state = 'live'
        text = t('status.live.' + (data.live.length === 1 ? 'one' : 'other'), { count: data.live.length })
      }
      return h('span', { className: 'aebx-status', role: 'status', 'aria-label': t('a11y.status') },
        h('span', { className: 'aebx-dot ' + (state === 'live' ? 'is-live' : state === 'warn' || state === 'loading' ? 'is-warn' : state === 'error' ? 'is-error' : ''), 'aria-hidden': true }),
        text)
    }

    function Metric({ label, value, sub, tone, mono, snapshot }) {
      return h('div', { className: 'aebx-metric' },
        h('div', { className: 'aebx-metric-label' }, h('span', { className: 'aebx-dot ' + (tone || ''), 'aria-hidden': true }), label),
        h('div', { className: 'aebx-metric-value' + (snapshot ? ' is-snapshot aebx-mono' : '') }, value),
        h('div', { className: 'aebx-metric-sub' }, sub))
    }

    function GateNote({ t, item }) {
      const gate = item.escalation || {}
      const pills = []
      if (Number.isFinite(gate.support)) pills.push(h('span', { key: 'support', className: 'aebx-gate-pill' }, t('exp.gateSupport', { count: gate.support })))
      if (Number.isFinite(gate.tasks)) pills.push(h('span', { key: 'tasks', className: 'aebx-gate-pill' }, t('exp.gateTasks', { count: gate.tasks })))
      if (gate.explicitViolation) pills.push(h('span', { key: 'violation', className: 'aebx-gate-pill' }, t('exp.gateViolation')))
      return h('div', { className: 'aebx-gate-box' },
        h('div', { className: 'aebx-detail-label' }, t('exp.gate')),
        pills.length > 0 ? h('div', { className: 'aebx-gate-values' }, pills) : h('div', { className: 'aebx-detail-text' }, t('exp.none')),
        h('p', { className: 'aebx-gate-hint' }, t('exp.gateHint')))
    }

    function ExperienceCard({ item, t, now }) {
      const life = lifeKey(item.lifecycle)
      const gate = item.escalation || {}
      const threshold = Number.isFinite(gate.support) && gate.support > 0 ? gate.support : null
      const meterMax = threshold ?? Math.max(item.supportCount, 1)
      const meterValue = Math.min(item.supportCount, meterMax)
      const complete = threshold !== null && item.supportCount >= threshold
      const conditions = [
        ['trigger', 'exp.trigger'], ['violation', 'exp.violation'], ['release', 'exp.release'],
        ['satisfaction', 'exp.satisfaction'], ['downgrade', 'exp.downgrade'],
      ].filter(([key]) => item.conditions && item.conditions[key])
      const facts = []
      if (item.confidence !== null) facts.push(t('exp.confidence', { value: Math.round(item.confidence * 100) }))
      facts.push(t('exp.evidence', { count: item.evidenceCount }))
      return h('article', { className: 'aebx-exp' },
        h('div', { className: 'aebx-exp-top' },
          h('span', { className: 'aebx-life ' + life }, h('span', { className: 'aebx-dot ' + (life === 'active' ? 'is-live' : life === 'candidate' ? 'is-warn' : ''), 'aria-hidden': true }), t('exp.lifecycle.' + life)),
          h('span', { className: 'aebx-exp-version' }, t('exp.version', { version: item.version })),
          item.preferredAction ? h('span', { className: 'aebx-exp-pref' }, t('exp.initialAction', { action: item.preferredAction })) : null),
        h('h3', { className: 'aebx-exp-statement' }, item.statement || t('exp.none')),
        item.advice && item.advice !== item.statement ? h('p', { className: 'aebx-exp-advice' }, item.advice) : null,
        threshold !== null || item.independentTaskCount > 0 ? h('div', { className: 'aebx-meter-wrap' },
          h('div', { className: 'aebx-meter-head' },
            h('span', null, t('exp.support')),
            h('span', { className: 'aebx-meter-value' }, threshold !== null ? t('exp.supportRatio', { count: item.supportCount, threshold }) : String(item.supportCount)),
            h('span', { className: 'aebx-meter-tasks' }, t('exp.tasks', { count: item.independentTaskCount }))),
          h('div', { className: 'aebx-meter', role: 'progressbar', 'aria-label': t('a11y.meter'), 'aria-valuemin': 0, 'aria-valuemax': meterMax, 'aria-valuenow': meterValue },
            h('span', { className: 'aebx-meter-fill' + (complete ? '' : ' is-dim'), style: { width: Math.round((meterValue / meterMax) * 100) + '%' } }))) : null,
        h('div', { className: 'aebx-exp-facts' }, facts.map((fact, index) => h(React.Fragment, { key: fact + index }, index > 0 ? h('span', { className: 'aebx-fact-sep', 'aria-hidden': true }, '·') : null, h('span', null, fact)))),
        h('details', { className: 'aebx-details' },
          h('summary', null, t('exp.details'), h(ChevronGlyph, { size: 12 })),
          h('div', { className: 'aebx-details-body' },
            h(GateNote, { t, item }),
            conditions.length > 0 ? h('div', null,
              h('div', { className: 'aebx-detail-label' }, t('exp.conditions')),
              h('div', { className: 'aebx-conditions' }, conditions.map(([key, label]) => h('div', { key, className: 'aebx-condition-block' },
                h('div', { className: 'aebx-runtime-key' }, t(label)),
                h('div', { className: 'aebx-condition-list' }, h(ConditionTree, { node: item.conditions[key], t })))))) : null,
            h('div', null,
              h('div', { className: 'aebx-detail-label' }, t('exp.recommendation')),
              h('p', { className: 'aebx-detail-text' }, item.guidance || item.statement || t('exp.none'))),
            h('div', null,
              h('div', { className: 'aebx-detail-label' }, t('exp.rationale')),
              h('p', { className: 'aebx-detail-text' }, item.rationale || t('exp.none'))),
            h('div', { className: 'aebx-source-line' }, t('exp.origin', { snapshot: item.originatingSnapshotId || t('exp.none') }) + ' · ' + t('exp.version', { version: item.version }) + ' · ' + relativeTime(t, item.updatedAt, now)))))
    }

    function FlowCard({ t }) {
      const modes = [
        ['NOOP', 'aebx-tone-neutral', 'flow.NOOP'], ['ADVISE', 'aebx-tone-advice', 'flow.ADVISE'],
        ['ENFORCE', 'aebx-tone-enforce', 'flow.ENFORCE'], ['DOWNGRADE', 'aebx-tone-advice', 'flow.DOWNGRADE'],
        ['RELEASE', 'aebx-tone-success', 'flow.RELEASE'],
      ]
      return h('section', { className: 'aebx-side-card' },
        h('div', { className: 'aebx-eyebrow' }, t('flow.eyebrow')),
        h('h2', { className: 'aebx-side-title' }, t('flow.title')),
        h('ol', { className: 'aebx-mode-list' }, modes.map(([code, tone, key]) => h('li', { key: code, className: 'aebx-mode' },
          h('span', { className: 'aebx-mode-code aebx-mono ' + tone }, code),
          h('span', { className: 'aebx-mode-desc' }, t(key))))),
        h('p', { className: 'aebx-side-note' }, t('flow.note')))
    }

    function RuntimeCard({ t, data, busy, onToggleLearning }) {
      const config = data.config || {}
      const learning = ['retry', 'off', 'deepseek'].includes(config.learning) ? config.learning : 'off'
      const paused = data.controls?.learningPaused === true && config.learning !== 'off'
      const liveCount = (data.live || []).length
      const rows = []
      rows.push({
        key: 'learning', glyph: 'brain', label: t('runtime.learning'),
        value: paused ? t('runtime.learningPausedValue') : t('runtime.learning.' + learning),
        hint: paused ? t('runtime.learningPausedHint') : t('runtime.learning.' + learning + 'Hint'),
      })
      rows.push({
        key: 'binding', glyph: 'scope', label: t('runtime.binding'),
        value: liveCount > 0 ? t('runtime.bindingLive', { count: liveCount }) : t('runtime.bindingIdle'),
        hint: t('runtime.scopeValue'),
      })
      if (config.model) rows.push({ key: 'model', glyph: 'brain', label: t('runtime.model'), value: h('span', { className: 'aebx-mono' }, config.model), hint: null })
      if (config.snapshot) rows.push({ key: 'snapshot', glyph: 'paper', label: t('runtime.snapshot'), value: h('span', { className: 'aebx-mono' }, config.snapshot), hint: null })
      const canControl = config.learning !== 'off' && data.selected && !data.selected.error
      return h('section', { className: 'aebx-side-card' },
        h('div', { className: 'aebx-eyebrow' }, t('runtime.eyebrow')),
        h('h2', { className: 'aebx-side-title' }, t('runtime.title')),
        h('div', { className: 'aebx-runtime-list' }, rows.map((row, index) => h(React.Fragment, { key: row.key },
          index > 0 ? h('hr', { className: 'aebx-runtime-divider' }) : null,
          h('div', { className: 'aebx-runtime-row' },
            h('span', { className: 'aebx-runtime-icon', 'aria-hidden': true }, h(SmallGlyph, { kind: row.glyph })),
            h('div', { className: 'aebx-runtime-body' },
              h('div', { className: 'aebx-runtime-key' }, row.label),
              h('div', { className: 'aebx-runtime-value' }, row.value),
              row.hint ? h('span', { className: 'aebx-runtime-hint' }, row.hint) : null))))),
        canControl ? h('div', { className: 'aebx-runtime-control' },
          h('button', { type: 'button', className: 'aebx-button', disabled: busy, 'aria-pressed': paused ? 'true' : 'false', onClick: onToggleLearning },
            paused ? t('runtime.resumeLearning') : t('runtime.pauseLearning')),
          h('p', { className: 'aebx-runtime-control-note' }, t('runtime.learningControlNote'))) : null,
        h('p', { className: 'aebx-side-note' }, t('runtime.limits')),
        h('div', { style: { marginTop: '10px' } }, h('a', { className: 'aebx-link', href: PAPER_URL, target: '_blank', rel: 'noreferrer noopener' }, t('runtime.paper') + ' · How Should Experience Act?', h(ExternalGlyph, { size: 11 }))))
    }

    function warningKey(event) {
      let code = typeof event.code === 'string' ? event.code : ''
      if (!code && typeof event.message === 'string') {
        if (/bridge exited/i.test(event.message)) code = 'bridge_exited'
        else if (/cannot start configured Python/i.test(event.message)) code = 'python_unavailable'
        else if (/timeout/i.test(event.message)) code = 'timeout'
        else if (/cancel/i.test(event.message)) code = 'cancelled'
        else if (/learning provider failures/i.test(event.message)) code = 'provider_failures'
        else if (/another turn advanced the store/i.test(event.message)) code = 'stale_snapshot'
      }
      const names = {
        python_unavailable: 'pythonUnavailable', bridge_exited: 'bridgeExited', timeout: 'timeout',
        cancelled: 'cancelled', protocol: 'protocol', python_error: 'pythonError', bridge_error: 'bridgeError',
        provider_failures: 'providerFailures', stale_snapshot: 'staleSnapshot',
      }
      return 'warning.' + (names[code] || 'unknown')
    }

    function activityView(event, t) {
      let tone = 'neutral'
      let glyph = 'neutral'
      let title = t('activity.unknown')
      let badge = null
      if (event.kind === 'advice') {
        tone = 'advice'; glyph = 'advice'; title = t('activity.adviceTitle'); badge = 'ADVISE'
      } else if (event.kind === 'learned') {
        tone = 'learned'; glyph = 'learned'; title = t('activity.learnedTitle'); badge = t('activity.badge.learnedLabel')
      } else if (event.kind === 'warning') {
        const key = warningKey(event)
        const learningNotice = key === 'warning.providerFailures' || key === 'warning.staleSnapshot'
        tone = 'warning'; glyph = 'warning'
        title = t(learningNotice ? 'activity.learningNoticeTitle' : 'activity.warningTitle')
        badge = t(learningNotice ? 'activity.badge.learningLabel' : 'activity.badge.warningLabel')
      } else if (event.kind === 'decision') {
        if (event.vetoed) { tone = 'enforce'; glyph = 'enforce'; title = t('activity.enforcedTitle'); badge = t('activity.badge.enforcedLabel') }
        else { tone = 'advice'; glyph = 'advice'; title = t('activity.decisionTitle', { action: event.effective || 'UNKNOWN' }); badge = String(event.effective || 'UNKNOWN') }
      }
      const meta = []
      if (event.kind === 'warning') {
        meta.push(t(warningKey(event)))
      } else if (event.kind === 'learned') {
        if (event.snapshotBefore || event.snapshotAfter) meta.push(t('activity.beforeAfter', { before: event.snapshotBefore || '—', after: event.snapshotAfter || '—' }))
        if (Number.isFinite(event.acceptedMutations)) meta.push(t('activity.mutations', { count: event.acceptedMutations }))
        if (event.providerFailures > 0) meta.push(t('activity.providerFailures', { count: event.providerFailures }))
        if (event.session) meta.push(t('activity.session', { session: event.session }))
      } else {
        if (event.session) meta.push(t('activity.session', { session: event.session }))
        if (Number.isFinite(event.turn)) meta.push(t('activity.turn', { turn: event.turn, step: event.step ?? 0 }))
        if (event.snapshot) meta.push(event.snapshot)
        if (event.tool) meta.push(event.tool)
      }
      return { tone, glyph, title, badge, meta }
    }

    function ActivityRow({ event, t, now }) {
      const view = activityView(event, t)
      const textTime = relativeTime(t, event.time, now)
      const rawDetail = event.kind === 'warning' ? event.message : event.kind === 'decision' ? event.reason : undefined
      return h('li', { className: 'aebx-event', title: rawDetail || undefined },
        h('span', { className: 'aebx-event-glyph is-' + view.glyph, 'aria-hidden': true }, h(EventGlyph, { kind: event.kind, effective: event.effective })),
        h('div', { className: 'aebx-event-main' },
          h('div', { className: 'aebx-event-topline' },
            h('span', { className: 'aebx-event-title' }, view.title),
            view.badge ? h('span', { className: 'aebx-mode-code aebx-mono aebx-tone-' + view.tone }, view.badge) : null),
          view.meta.length > 0 ? h('div', { className: 'aebx-event-meta' }, view.meta.join(' · ')) : null),
        h('time', { className: 'aebx-event-time', dateTime: event.time, title: absoluteTime(t, event.time) }, textTime))
    }

    function Notice({ notice, t, onDismiss }) {
      if (!notice) return null
      const success = notice.kind === 'success'
      return h('div', { className: 'aebx-notice ' + (success ? 'is-success' : 'is-error'), role: success ? 'status' : 'alert' },
        h('span', { className: 'aebx-dot ' + (success ? 'is-live' : 'is-error'), 'aria-hidden': true }),
        h('span', { className: 'aebx-notice-text' }, t(notice.key)),
        h('button', { type: 'button', onClick: onDismiss, 'aria-label': t('common.dismiss'), title: t('common.dismiss') }, '×'))
    }

    function LoadingState({ t }) {
      return h('div', { className: 'aebx-loading', role: 'status', 'aria-live': 'polite' },
        h('span', { className: 'aebx-loader', 'aria-hidden': true }), h('span', null, t('common.loading')))
    }

    function ErrorCard({ t, errorKey, onRetry, busy }) {
      return h('div', { className: 'aebx-error-card', role: 'alert' },
        h('span', { className: 'aebx-error-icon', 'aria-hidden': true }, h(Glyph, { size: 21 }, h('path', { d: 'M12 7v6M12 16.7v.2', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }))),
        h('h2', null, t('error.title')),
        h('p', null, t(errorKey)),
        h('button', { type: 'button', className: 'aebx-button', onClick: onRetry, disabled: busy },
          h(RefreshGlyph, { size: 13, spinning: busy }), busy ? t('common.refreshing') : t('common.retry')))
    }

    function EmptyBank({ t, paused, creating, onCreateDemo }) {
      return h('div', { className: 'aebx-empty' },
        h('div', { className: 'aebx-empty-art', 'aria-hidden': true }, h(NavGlyph, { size: 30 })),
        h('h3', null, t('empty.bankTitle')),
        h('p', null, t('empty.bankBody')),
        paused ? h('p', { className: 'aebx-empty-hint' }, t('empty.noExpPaused')) : null,
        h('button', { type: 'button', className: 'aebx-button aebx-button-primary', onClick: onCreateDemo, disabled: creating, 'aria-busy': creating ? 'true' : undefined },
          h(RefreshGlyph, { size: 13, spinning: creating }), creating ? t('empty.creatingDemo') : t('empty.demoCta')),
        h('p', { className: 'aebx-empty-hint' }, t('empty.bankHint')))
    }

    function EmptyExperiences({ t, paused, creating, onCreateDemo }) {
      return h('div', { className: 'aebx-empty' },
        h('div', { className: 'aebx-empty-art', 'aria-hidden': true }, h(NavGlyph, { size: 30 })),
        h('h3', null, t('empty.noExpTitle')),
        h('p', null, t('empty.noExpBody')),
        paused ? h('p', { className: 'aebx-empty-hint' }, t('empty.noExpPaused')) : null,
        h('button', { type: 'button', className: 'aebx-button aebx-button-primary', onClick: onCreateDemo, disabled: creating, 'aria-busy': creating ? 'true' : undefined },
          h(RefreshGlyph, { size: 13, spinning: creating }), creating ? t('empty.creatingDemo') : t('empty.demoCta')),
        h('p', { className: 'aebx-empty-hint' }, t('empty.bankHint')))
    }

    function ActivityPanel({ t, data, selected, now }) {
      const events = (data.activity || []).filter(event => !selected || !event.bankId || event.bankId === selected.id).slice(0, 12)
      const bankLabel = selected ? (selected.kind === 'demo' ? t('bank.demoLabel') : (selected.label || t('bank.label'))) : null
      const demoEmpty = selected?.kind === 'demo'
      return h('section', { className: 'aebx-card aebx-activity', 'aria-label': t('a11y.activity') },
        h('div', { className: 'aebx-activity-head' },
          h('div', { className: 'aebx-activity-titleline' },
            h('h2', { className: 'aebx-activity-title' }, t('activity.title')),
            h('p', { className: 'aebx-activity-sub' }, t('activity.subtitle'))),
          selected ? h('span', { className: 'aebx-activity-bank' }, bankLabel) : null),
        events.length === 0 ? h('div', { className: 'aebx-events-empty' },
          h('span', { className: 'aebx-events-empty-art', 'aria-hidden': true }, h(EventGlyph, { kind: 'advice' })),
          h('div', null, h('strong', null, t(demoEmpty ? 'activity.demoEmpty' : 'activity.empty')), h('span', null, t(demoEmpty ? 'activity.demoEmptyBody' : 'activity.emptyBody'))))
          : h('ol', { className: 'aebx-events' }, events.map(event => h(ActivityRow, { key: event.id, event, t, now }))),
        data.writeFailed ? h('p', { className: 'aebx-event-meta', style: { paddingBottom: '8px' } }, t('activity.subtitle')) : null)
    }

    function memoryScopeText(t, item, memory) {
      if (item.scope === 'global') return t('memory.scope.global')
      if (memory.workspace && item.workspace === memory.workspace.path) return t('memory.scope.workspace')
      return t('memory.scope.project', { name: pathName(item.workspace) || '—' })
    }

    function MemoryComposer({ t, memory, busy, onSubmit }) {
      const [text, setText] = useState('')
      const [kind, setKind] = useState('preference')
      const [scope, setScope] = useState('workspace')
      const [tags, setTags] = useState('')
      const [pinned, setPinned] = useState(false)
      const canWorkspace = Boolean(memory.workspace?.path)
      const effectiveScope = canWorkspace ? scope : 'global'
      const submit = async event => {
        event.preventDefault()
        if (!text.trim() || busy) return
        const saved = await onSubmit({ text, kind, scope: effectiveScope, tags, pinned })
        if (saved) { setText(''); setTags(''); setPinned(false) }
      }
      return h('form', { className: 'aebx-mem-add', 'aria-label': t('a11y.memoryForm'), onSubmit: submit, 'aria-busy': busy ? 'true' : undefined },
        h('h2', { className: 'aebx-mem-add-title' }, t('memory.addTitle')),
        h('p', { className: 'aebx-mem-add-hint' }, t('memory.addHint')),
        h('div', { className: 'aebx-mem-form' },
          h('textarea', {
            className: 'aebx-mem-textarea', rows: 2, maxLength: 600, required: true, value: text,
            placeholder: t('memory.placeholder'), 'aria-label': t('a11y.memoryText'),
            onChange: event => setText(event.target.value),
          }),
          h('div', { className: 'aebx-mem-fields' },
            h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.kindLabel')),
              h('select', { className: 'aebx-select', value: kind, 'aria-label': t('a11y.kindSelect'), onChange: event => setKind(event.target.value) },
                MEMORY_KINDS.map(value => h('option', { key: value, value }, t('memory.kind.' + value))))),
            h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.scopeLabel')),
              h('select', { className: 'aebx-select', value: effectiveScope, 'aria-label': t('a11y.scopeSelect'), onChange: event => setScope(event.target.value) },
                canWorkspace ? h('option', { value: 'workspace' }, t('memory.scope.workspace')) : null,
                h('option', { value: 'global' }, t('memory.scope.global')))),
            h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.tagsLabel')),
              h('input', { className: 'aebx-input', type: 'text', value: tags, placeholder: t('memory.tagsPlaceholder'), maxLength: 160, 'aria-label': t('a11y.tagsInput'), onChange: event => setTags(event.target.value) }))),
          h('div', { className: 'aebx-mem-form-foot' },
            h('label', { className: 'aebx-check' },
              h('input', { type: 'checkbox', checked: pinned, 'aria-label': t('a11y.pinCheckbox'), onChange: event => setPinned(event.target.checked) }),
              t('memory.pinLabel')),
            h('button', { type: 'submit', className: 'aebx-button aebx-button-primary', disabled: busy || !text.trim() },
              h(SmallGlyph, { kind: 'learn' }), busy ? t('memory.saving') : t('memory.save')))))
    }

    function MemoryRow({ t, item, memory, now, busy, onUpdate, onForget, onRecall }) {
      const [editing, setEditing] = useState(false)
      const [draftText, setDraftText] = useState(item.text)
      const [draftKind, setDraftKind] = useState(memoryKind(item.kind))
      const [draftScope, setDraftScope] = useState(item.scope === 'global' ? 'global' : 'workspace')
      const [draftTags, setDraftTags] = useState((item.tags || []).join(', '))
      const beginEdit = () => {
        setDraftText(item.text); setDraftKind(memoryKind(item.kind))
        setDraftScope(item.scope === 'global' ? 'global' : 'workspace'); setDraftTags((item.tags || []).join(', '))
        setEditing(true)
      }
      const save = async event => {
        event.preventDefault()
        if (busy || !draftText.trim()) return
        const updated = await onUpdate({ id: item.id, text: draftText, kind: draftKind, scope: draftScope, tags: draftTags })
        if (updated) setEditing(false)
      }
      if (editing) {
        return h('article', { className: 'aebx-mem-card' },
          h('form', { className: 'aebx-mem-edit', onSubmit: save, 'aria-label': t('a11y.editMemory') },
            h('textarea', { className: 'aebx-mem-textarea', rows: 2, maxLength: 600, required: true, value: draftText, 'aria-label': t('a11y.memoryText'), onChange: event => setDraftText(event.target.value) }),
            h('div', { className: 'aebx-mem-fields' },
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.kindLabel')),
                h('select', { className: 'aebx-select', value: draftKind, 'aria-label': t('a11y.kindSelect'), onChange: event => setDraftKind(event.target.value) },
                  MEMORY_KINDS.map(value => h('option', { key: value, value }, t('memory.kind.' + value))))),
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.scopeLabel')),
                h('select', { className: 'aebx-select', value: draftScope, 'aria-label': t('a11y.scopeSelect'), onChange: event => setDraftScope(event.target.value) },
                  h('option', { value: 'workspace' }, t('memory.scope.workspace')),
                  h('option', { value: 'global' }, t('memory.scope.global')))),
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.tagsLabel')),
                h('input', { className: 'aebx-input', type: 'text', value: draftTags, maxLength: 160, 'aria-label': t('a11y.tagsInput'), onChange: event => setDraftTags(event.target.value) }))),
            h('div', { className: 'aebx-mem-actions' },
              h('button', { type: 'submit', className: 'aebx-button', disabled: busy || !draftText.trim() }, t('memory.saveEdit')),
              h('button', { type: 'button', className: 'aebx-button', disabled: busy, onClick: () => setEditing(false) }, t('memory.cancelEdit')))))
      }
      const useText = item.useCount > 0 ? t('memory.useCount', { count: item.useCount }) : t('memory.neverUsed')
      const sourceText = item.source?.via === 'digest' ? t('memory.sourceDigest')
        : item.source?.kind === 'agent' ? t('memory.sourceAgent') : t('memory.sourceManual')
      return h('article', { className: 'aebx-mem-card' },
        h('div', { className: 'aebx-mem-card-top' },
          h('p', { className: 'aebx-mem-text' }, item.text),
          h('div', { className: 'aebx-mem-actions', role: 'group', 'aria-label': t('a11y.memoryActions') },
            h('button', { type: 'button', className: 'aebx-mini' + (item.pinned ? ' is-pin-on' : ''), 'aria-pressed': item.pinned ? 'true' : 'false', title: t('a11y.pinCheckbox'), disabled: busy, onClick: () => onUpdate({ id: item.id, pinned: !item.pinned }) },
              (item.pinned ? '★ ' : '☆ ') + (item.pinned ? t('memory.unpin') : t('memory.pin'))),
            h('button', { type: 'button', className: 'aebx-mini', disabled: busy, title: t(item.recallPaused ? 'memory.resumeRecallTitle' : 'memory.pauseRecallTitle'), 'aria-pressed': item.recallPaused ? 'true' : 'false', onClick: () => onRecall(item.id, !item.recallPaused) },
              t(item.recallPaused ? 'memory.resumeRecall' : 'memory.pauseRecall')),
            h('button', { type: 'button', className: 'aebx-mini', disabled: busy, onClick: beginEdit }, t('memory.edit')),
            h('button', { type: 'button', className: 'aebx-mini is-danger', disabled: busy, onClick: () => onForget(item.id) }, t('memory.forget')))),
        h('div', { className: 'aebx-mem-meta' },
          h('span', { className: 'aebx-mem-badge is-kind' }, t('memory.kind.' + memoryKind(item.kind))),
          item.pinned ? h('span', { className: 'aebx-mem-badge is-pinned' }, t('memory.pinned')) : null,
          item.recallPaused ? h('span', { className: 'aebx-mem-badge is-paused' }, t('memory.recallPausedBadge')) : null,
          h('span', null, memoryScopeText(t, item, memory)),
          h('span', { className: 'aebx-mono' }, useText),
          h('span', null, sourceText),
          (item.tags || []).map(tag => h('span', { key: tag, className: 'aebx-tag' }, '#' + tag)),
          h('span', { className: 'aebx-mem-note' }, t('memory.updated', { time: relativeTime(t, item.updatedAt, now) }))),
        h(DigestSource, { t, item }))
    }

    function DigestFields({ t, rows }) {
      return h('dl', { className: 'aebx-digest-fields' }, rows.map(([key, value]) =>
        h(React.Fragment, { key },
          h('dt', null, t('memory.digest.' + key)),
          h('dd', { className: 'aebx-mono', dir: 'auto' },
            (typeof value === 'string' && value) || Number.isSafeInteger(value) ? value : t('memory.digest.unavailable')))))
    }

    function DigestSource({ t, item }) {
      const source = item.source
      if (source?.via !== 'digest') return null
      const meta = source.digest || {}
      return h('details', { className: 'aebx-details aebx-source' },
        h('summary', null, t('memory.digest.source'), h(ChevronGlyph, { size: 12 })),
        h(DigestFields, { t, rows: [
          ['session', source.session], ['turn', meta.turn ?? source.turn],
          ['provider', meta.provider], ['model', meta.model], ['hash', meta.transcriptHash],
        ] }),
        item.status === 'active' && item.evidence ? h('p', { className: 'aebx-candidate-evidence' }, item.evidence) : null,
        h('p', { className: 'aebx-digest-copy' }, t('memory.digest.trust')))
    }

    function CandidateCard({ t, item, memory, now, busy, onApprove, onReject, onUpdate }) {
      const [editing, setEditing] = useState(false)
      const [draftText, setDraftText] = useState(item.text)
      const [draftKind, setDraftKind] = useState(memoryKind(item.kind))
      const [draftScope, setDraftScope] = useState(item.scope === 'global' ? 'global' : 'workspace')
      const [draftTags, setDraftTags] = useState((item.tags || []).join(', '))
      const [draftEvidence, setDraftEvidence] = useState(item.evidence || '')
      const beginEdit = () => {
        setDraftText(item.text); setDraftKind(memoryKind(item.kind))
        setDraftScope(item.scope === 'global' ? 'global' : 'workspace'); setDraftTags((item.tags || []).join(', '))
        setDraftEvidence(item.evidence || ''); setEditing(true)
      }
      const save = async event => {
        event.preventDefault()
        if (busy || !draftText.trim()) return
        const updated = await onUpdate({ id: item.id, text: draftText, kind: draftKind, scope: draftScope, tags: draftTags, evidence: draftEvidence })
        if (updated) setEditing(false)
      }
      if (editing) {
        return h('article', { className: 'aebx-candidate' },
          h('form', { className: 'aebx-mem-edit', onSubmit: save, 'aria-label': t('a11y.editCandidate') },
            h('textarea', { className: 'aebx-mem-textarea', rows: 2, maxLength: 600, required: true, value: draftText, 'aria-label': t('a11y.memoryText'), onChange: event => setDraftText(event.target.value) }),
            h('div', { className: 'aebx-mem-fields' },
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.kindLabel')),
                h('select', { className: 'aebx-select', value: draftKind, 'aria-label': t('a11y.kindSelect'), onChange: event => setDraftKind(event.target.value) },
                  MEMORY_KINDS.map(value => h('option', { key: value, value }, t('memory.kind.' + value))))),
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.scopeLabel')),
                h('select', { className: 'aebx-select', value: draftScope, 'aria-label': t('a11y.scopeSelect'), onChange: event => setDraftScope(event.target.value) },
                  h('option', { value: 'workspace' }, t('memory.scope.workspace')),
                  h('option', { value: 'global' }, t('memory.scope.global')))),
              h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.tagsLabel')),
                h('input', { className: 'aebx-input', type: 'text', value: draftTags, maxLength: 160, 'aria-label': t('a11y.tagsInput'), onChange: event => setDraftTags(event.target.value) }))),
            h('label', { className: 'aebx-field' }, h('span', { className: 'aebx-field-label' }, t('memory.evidence')),
              h('input', { className: 'aebx-input', type: 'text', value: draftEvidence, maxLength: 240, onChange: event => setDraftEvidence(event.target.value) })),
            h('p', { className: 'aebx-mem-note' }, t('memory.candidateEditHint')),
            h('div', { className: 'aebx-mem-actions', role: 'group', 'aria-label': t('a11y.memoryActions'), style: { marginTop: '9px', justifyContent: 'flex-start' } },
              h('button', { type: 'submit', className: 'aebx-button aebx-button-primary', disabled: busy || !draftText.trim() }, t('memory.saveEdit')),
              h('button', { type: 'button', className: 'aebx-button', disabled: busy, onClick: () => setEditing(false) }, t('memory.cancelEdit')))))
      }
      return h('article', { className: 'aebx-candidate' },
        h('p', { className: 'aebx-candidate-text' }, item.text),
        item.evidence ? h('p', { className: 'aebx-candidate-evidence' }, h('strong', null, t('memory.evidence') + ': '), item.evidence) : null,
        h('div', { className: 'aebx-mem-meta' },
          h('span', { className: 'aebx-mem-badge is-kind' }, t('memory.kind.' + memoryKind(item.kind))),
          h('span', null, memoryScopeText(t, item, memory)),
          item.source?.via === 'digest' ? h('span', { className: 'aebx-mem-badge is-digest' }, t('memory.sourceDigest')) : null,
          h('span', null, t('memory.candidateNote')),
          item.source?.session ? h('span', null, t('activity.session', { session: item.source.session })) : null,
          h('span', { className: 'aebx-mem-note' }, relativeTime(t, item.createdAt, now))),
        h(DigestSource, { t, item }),
        h('div', { className: 'aebx-mem-actions', role: 'group', 'aria-label': t('a11y.memoryActions'), style: { marginTop: '9px', justifyContent: 'flex-start' } },
          h('button', { type: 'button', className: 'aebx-button aebx-button-primary', disabled: busy, onClick: () => onApprove(item.id) }, t('memory.approve')),
          h('button', { type: 'button', className: 'aebx-button', disabled: busy, onClick: beginEdit }, t('memory.edit')),
          h('button', { type: 'button', className: 'aebx-button', disabled: busy, onClick: () => onReject(item.id) }, t('memory.reject'))))
    }

    function MemoryWorkspace({ t, data, onRefresh, onNotice, onToggleDigest }) {
      const memory = data.memory || { records: [], counts: {}, totalUseCount: 0, canUndo: false, path: '', workspace: null }
      const counts = memory.counts || {}
      const records = Array.isArray(memory.records) ? memory.records : []
      const active = records.filter(item => item.status === 'active')
      const candidates = records.filter(item => item.status === 'candidate')
      const pausedCount = active.filter(item => item.recallPaused).length
      const activePinned = active.filter(item => item.pinned && !item.recallPaused).length
      const [busy, setBusy] = useState(false)
      const [query, setQuery] = useState('')
      const [scopeFilter, setScopeFilter] = useState('all')
      const now = Date.now()
      const locale = t('locale')
      const activeScopes = ['workspace', 'global'].filter(scope => active.some(item => item.scope === scope))
      useEffect(() => {
        if (scopeFilter !== 'all' && !activeScopes.includes(scopeFilter)) setScopeFilter('all')
      }, [scopeFilter, activeScopes.join(',')])
      const needle = query.trim().toLocaleLowerCase(locale)
      const visible = active.filter(item => {
        if (scopeFilter !== 'all' && item.scope !== scopeFilter) return false
        if (!needle) return true
        return [item.text, (item.tags || []).join(' '), t('memory.kind.' + memoryKind(item.kind))]
          .join(' ').toLocaleLowerCase(locale).includes(needle)
      })
      const request = async (action, payload, successKey, redactedKey) => {
        if (busy) return null
        setBusy(true)
        try {
          const response = await fetch(API + '/memory', {
            method: 'POST', cache: 'no-store', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action, ...payload, workspace: memory.workspace?.path }),
          })
          const result = await response.json().catch(() => ({}))
          if (!response.ok || !result.ok) {
            onNotice({ kind: 'error', key: memoryErrorKey(result.error) })
            return null
          }
          await onRefresh()
          onNotice({ kind: 'success', key: result.redacted === true && redactedKey ? redactedKey : successKey })
          return result
        } catch {
          onNotice({ kind: 'error', key: 'memory.errorGeneric' })
          return null
        } finally {
          setBusy(false)
        }
      }
      const remember = async fields => Boolean(await request('remember', fields, 'notice.memorySaved', 'notice.memorySavedRedacted'))
      const update = async fields => Boolean(await request('update', fields, 'notice.memoryUpdated', 'notice.memoryUpdatedRedacted'))
      const forget = async id => request('forget', { id }, 'notice.memoryForgot')
      const approve = async id => request('approve', { id }, 'notice.memoryApproved')
      const reject = async id => request('reject', { id }, 'notice.memoryRejected')
      const recall = async (id, paused) => request(paused ? 'pauseRecall' : 'resumeRecall', { id }, paused ? 'notice.memoryRecallPaused' : 'notice.memoryRecallResumed')
      const undo = async () => request('undo', {}, 'notice.memoryUndone')
      return h(React.Fragment, null,
        memory.error ? h('div', { className: 'aebx-notice is-error aebx-mem-banner', role: 'alert' },
          h('span', { className: 'aebx-dot is-error', 'aria-hidden': true }),
          h('span', { className: 'aebx-notice-text' }, t(memoryErrorKey(memory.error)))) : null,
        h('div', { className: 'aebx-metrics' },
          h(Metric, { label: t('memory.stats.active'), value: String(counts.active || 0), sub: pausedCount > 0 ? t('memory.stats.activeSubPaused', { pinned: activePinned, paused: pausedCount }) : t('memory.stats.activeSub', { count: activePinned }), tone: 'is-live' }),
          h(Metric, { label: t('memory.stats.workspace'), value: String(counts.workspaceActive || 0), sub: memory.workspace?.label || t('memory.stats.noWorkspace'), tone: 'is-brand' }),
          h(Metric, { label: t('memory.stats.global'), value: String(counts.globalActive || 0), sub: t('memory.stats.globalSub'), tone: '' }),
          h(Metric, { label: t('memory.stats.recalled'), value: String(memory.totalUseCount || 0), sub: t('memory.stats.recalledSub'), tone: 'is-brand' })),
        h('div', { className: 'aebx-main' },
          h('div', { className: 'aebx-column' },
            h(MemoryComposer, { t, memory, busy, onSubmit: remember }),
            h('section', { className: 'aebx-mem-section', 'aria-label': t('a11y.memory') },
              h('div', { className: 'aebx-mem-section-head' },
                h('h2', { className: 'aebx-mem-section-title' }, t('memory.title'), h('span', { className: 'aebx-mem-count' }, t('memory.activeCount', { count: active.length }))),
                h('div', { className: 'aebx-mem-head-tools' },
                  active.length > 0 ? h('label', { className: 'aebx-search' }, h(SearchGlyph, { size: 13 }),
                    h('input', { type: 'search', value: query, placeholder: t('memory.searchPlaceholder'), 'aria-label': t('memory.searchLabel'), onChange: event => setQuery(event.target.value) })) : null,
                  memory.canUndo ? h('button', { type: 'button', className: 'aebx-button', disabled: busy, onClick: undo, title: t('a11y.undoMemory') }, '↶ ' + t('memory.undo')) : null,
                  h('a', { className: 'aebx-button', href: API + '/memory/export', download: 'aeb-memory.json', title: t('a11y.exportMemory') }, t('memory.export')))),
              candidates.length > 0 ? h('div', { className: 'aebx-mem-candidates' },
                h('div', { className: 'aebx-mem-cand-head' }, t('memory.candidatesTitle'), h('small', null, t('memory.candidatesCount', { count: candidates.length })), h('small', null, '· ' + t('memory.reviewHint'))),
                h('div', { className: 'aebx-candidate-list' }, candidates.map(item => h(CandidateCard, { key: item.id, t, item, memory, now, busy, onApprove: approve, onReject: reject, onUpdate: update })))) : null,
              active.length > 0 && activeScopes.length > 1 ? h('div', { className: 'aebx-mem-filter', role: 'group', 'aria-label': t('memory.filterLabel') },
                ['all', ...activeScopes].map(scope => h('button', { key: scope, type: 'button', className: 'aebx-chip', 'aria-pressed': scopeFilter === scope ? 'true' : 'false', onClick: () => setScopeFilter(scope) },
                  t('memory.filter.' + scope)))) : null,
              active.length === 0 ? (candidates.length === 0 ? h('div', { className: 'aebx-empty' },
                h('div', { className: 'aebx-empty-art', 'aria-hidden': true }, h(SmallGlyph, { kind: 'brain' })),
                h('h3', null, t('memory.emptyTitle')), h('p', null, t('memory.emptyBody'))) : null)
                : visible.length === 0 ? h('div', { className: 'aebx-empty' }, h('h3', null, t('memory.noMatchTitle')), h('p', null, t('memory.noMatchBody')))
                  : h('div', { className: 'aebx-mem-list' }, visible.map(item => h(MemoryRow, { key: item.id, t, item, memory, now, busy, onUpdate: update, onForget: forget, onRecall: recall }))),
              counts.archived > 0 ? h('p', { className: 'aebx-mem-note', style: { marginTop: '11px' } }, t('memory.archivedCount', { count: counts.archived })) : null)),
          h('div', { className: 'aebx-side' },
            h(AutoDigestCard, { t, data, busy, onToggle: onToggleDigest }),
            h('section', { className: 'aebx-side-card' },
              h('div', { className: 'aebx-eyebrow' }, t('memory.howEyebrow')),
              h('h2', { className: 'aebx-side-title' }, t('memory.howTitle')),
              h('ol', { className: 'aebx-mem-how' }, ['memory.howPinned', 'memory.howRelevant', 'memory.howCandidates', 'memory.howForget'].map(key => h('li', { key }, t(key)))),
              h('p', { className: 'aebx-side-note' }, t('memory.rulesCount', { count: MEMORY_MAX_RECALL, chars: MEMORY_CHAR_BUDGET }))),
            h('section', { className: 'aebx-side-card' },
              h('h2', { className: 'aebx-side-title' }, t('memory.boundaryTitle')),
              h('div', { className: 'aebx-mem-boundary' }, ['memory.boundaryLocal', 'memory.boundaryData', 'memory.boundaryTrust', 'memory.boundaryRedact'].map(key => h('p', { key }, t(key)))),
              h('div', { className: 'aebx-mem-path' }, h('strong', null, t('memory.storePath')), h('span', { className: 'aebx-mono' }, memory.path || '—'))))))
    }

    function BindingSpotlight({ t, data, onOpen }) {
      const counters = data?.counters || {}
      const advised = Number(counters.advised) || 0
      const enforced = Number(counters.enforced) || 0
      const pieces = [advised || enforced
        ? t('memory.bindingWorked', { advised, enforced })
        : t('memory.bindingWaiting')]
      if (data?.controls?.learningPaused) pieces.push(t('memory.bindingLearningPaused'))
      else if (data?.config?.learning === 'off') pieces.push(t('memory.bindingLearningOff'))
      return h('div', { className: 'aebx-binding-spotlight' },
        h('div', { className: 'aebx-binding-copy' },
          h('span', { className: 'aebx-binding-eyebrow' }, t('memory.bindingEyebrow')),
          h('span', null, pieces.join(' · '))),
        h('button', { type: 'button', className: 'aebx-button', onClick: onOpen }, t('memory.bindingOpen')))
    }

    function DigestReceipt({ t, digest }) {
      const last = digest?.last
      const d = (key, args) => t('memory.digest.' + key, args)
      if (digest?.error === 'unreadable') return h('p', { className: 'aebx-digest-error', role: 'alert' }, d('reason.unreadable'))
      if (!last) return h('p', { className: 'aebx-digest-copy' }, d('none'))
      const at = new Date(last.at)
      const rows = [['session', last.session], ['turn', last.turn]]
      if (last.reserved) rows.push(['provider', last.provider], ['model', last.model])
      if (last.inputTokens != null || last.outputTokens != null) {
        rows.push(['tokens', (last.inputTokens ?? '—') + ' / ' + (last.outputTokens ?? '—')])
      }
      return h('div', { className: 'aebx-digest-receipt', role: 'status' },
        h('div', { className: 'aebx-digest-line' },
          h('span', null, d('latest')), h('strong', { className: 'is-' + last.status }, d(last.status))),
        h('p', null, h('time', { dateTime: at.toISOString(), title: at.toLocaleString(t('locale')) },
          absoluteTime(t, at.toISOString())), ' · ', d(last.reserved ? 'reserved' : 'free')),
        last.reason ? h('p', null, d('reason.' + last.reason)) : null,
        last.reserved && last.status !== 'running' && last.reason !== 'interrupted'
          ? h('p', null, d('counts', { proposed: last.proposed, saved: last.saved })) : null,
        h(DigestFields, { t, rows }),
        digest.error === 'ledger_write' ? h('p', { className: 'aebx-digest-error', role: 'alert' }, d('unsaved')) : null)
    }

    function AutoDigestCard({ t, data, busy, onToggle }) {
      const on = data?.memoryAutoSummarize === true
      const digest = data?.memoryDigest
      const tokens = data?.config?.autoSummarizeMaxTokens ?? 700
      const d = (key, args) => t('memory.digest.' + key, args)
      return h('section', { className: 'aebx-side-card aebx-digest-card', 'aria-label': d('title') },
        h('div', { className: 'aebx-eyebrow' }, d('eyebrow')),
        h('div', { className: 'aebx-digest-line' },
          h('h2', { className: 'aebx-side-title' }, d('title')),
          h('span', { className: 'aebx-mem-badge' + (on ? ' is-digest' : '') }, d(on ? 'on' : 'off'))),
        h('p', { className: 'aebx-digest-copy' }, d('body'), ' ', d('eligibility')),
        h('p', { className: 'aebx-digest-copy' }, d('cost')),
        h('div', { className: 'aebx-digest-control' },
          h('button', { type: 'button', className: 'aebx-button',
            disabled: busy || !data?.memoryBankId || Boolean(data?.controls?.error),
            'aria-pressed': on ? 'true' : 'false', onClick: onToggle }, d(on ? 'disable' : 'enable'))),
        data?.controls?.error ? h('p', { className: 'aebx-digest-error', role: 'alert' }, d('controls')) : null,
        h('div', { className: 'aebx-digest-receipt' },
          h('div', { className: 'aebx-digest-line' }, h('span', null, d('usage')),
            h('strong', null, (digest?.used ?? '—') + ' / ' + (digest?.limit ?? data?.config?.autoSummarizeMaxCalls ?? 3))),
          h('p', null, d('cap', { tokens })),
          digest?.availableAt ? h('p', null, d('available', { time: new Date(digest.availableAt).toLocaleString(t('locale')) })) : null),
        h(DigestReceipt, { t, digest }))
    }

    function AebStudio(props) {
      const t = props.t
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [stale, setStale] = useState(false)
      const [busy, setBusy] = useState(false)
      const [creating, setCreating] = useState(false)
      const [notice, setNotice] = useState(null)
      const [view, setView] = useState('memory')
      const [selectedId, setSelectedId] = useState(null)
      const [query, setQuery] = useState('')
      const [lifecycle, setLifecycle] = useState('all')
      const selectedRef = useRef(null)
      const requestRef = useRef(0)
      const mountedRef = useRef(true)

      const load = useCallback(async (requested = null, options = {}) => {
        const seq = ++requestRef.current
        if (!options.silent) setBusy(true)
        try {
          const url = API + '/overview' + (requested ? '?bank=' + encodeURIComponent(requested) : '')
          const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } })
          if (!response.ok) throw new Error('HTTP_' + response.status)
          const payload = await response.json()
          if (!mountedRef.current || seq !== requestRef.current) return null
          setData(payload)
          setError(null)
          setStale(false)
          if (selectedRef.current === null) {
            selectedRef.current = payload.selected?.id ?? null
            setSelectedId(payload.selected?.id ?? null)
          }
          return payload
        } catch (caught) {
          if (!mountedRef.current || seq !== requestRef.current) return null
          setError(fetchErrorKey(caught))
          setStale(true)
          return null
        } finally {
          if (mountedRef.current && !options.silent) setBusy(false)
        }
      }, [])

      useEffect(() => {
        mountedRef.current = true
        void load(null)
        const timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') void load(selectedRef.current, { silent: true })
        }, 5000)
        return () => {
          mountedRef.current = false
          window.clearInterval(timer)
        }
      }, [load])

      useEffect(() => {
        if (!notice) return undefined
        if (notice.kind !== 'success') return undefined
        const timer = window.setTimeout(() => { setNotice(null) }, 8000)
        return () => { window.clearTimeout(timer) }
      }, [notice])

      const chooseBank = useCallback(async (id) => {
        const previous = selectedRef.current
        if (previous === id) return
        selectedRef.current = id
        setSelectedId(id)
        setLifecycle('all')
        setQuery('')
        setNotice(null)
        const loaded = await load(id)
        if (!loaded && selectedRef.current === id) {
          selectedRef.current = previous
          setSelectedId(previous)
        }
      }, [load])

      const retry = useCallback(() => { void load(selectedRef.current) }, [load])

      const createDemo = useCallback(async () => {
        if (creating) return
        setCreating(true)
        setNotice(null)
        try {
          const response = await fetch(API + '/demo', { method: 'POST', cache: 'no-store', credentials: 'same-origin' })
          if (!response.ok) throw new Error('HTTP_' + response.status)
          const result = await response.json()
          const previous = selectedRef.current
          selectedRef.current = result.bankId
          setSelectedId(result.bankId)
          setQuery('')
          setLifecycle('all')
          const loaded = await load(result.bankId)
          if (loaded) setNotice({ kind: 'success', key: 'notice.demo' })
          else {
            selectedRef.current = previous
            setSelectedId(previous)
          }
        } catch {
          setNotice({ kind: 'error', key: 'error.demo' })
        } finally {
          if (mountedRef.current) setCreating(false)
        }
      }, [creating, load])

      const toggleLearning = useCallback(async () => {
        if (busy || !selectedRef.current) return
        setBusy(true)
        setNotice(null)
        const nextPaused = !Boolean(data?.controls?.learningPaused)
        try {
          const response = await fetch(API + '/control', {
            method: 'POST', cache: 'no-store', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ bankId: selectedRef.current, learningPaused: nextPaused }),
          })
          if (!response.ok) throw new Error('HTTP_' + response.status)
          const loaded = await load(selectedRef.current, { silent: true })
          if (loaded) setNotice({ kind: 'success', key: nextPaused ? 'notice.learningPaused' : 'notice.learningResumed' })
        } catch {
          setNotice({ kind: 'error', key: 'error.control' })
        } finally {
          if (mountedRef.current) setBusy(false)
        }
      }, [busy, data?.controls?.learningPaused, load])

      const toggleDigest = useCallback(async () => {
        if (busy || !data?.memoryBankId) return
        setBusy(true)
        setNotice(null)
        const next = !Boolean(data?.memoryAutoSummarize)
        try {
          const response = await fetch(API + '/control', {
            method: 'POST', cache: 'no-store', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ bankId: data.memoryBankId, autoSummarize: next }),
          })
          if (!response.ok) throw new Error('HTTP_' + response.status)
          const loaded = await load(selectedRef.current, { silent: true })
          if (loaded) setNotice({ kind: 'success', key: next ? 'notice.digestEnabled' : 'notice.digestDisabled' })
        } catch {
          setNotice({ kind: 'error', key: 'error.digestControl' })
        } finally {
          if (mountedRef.current) setBusy(false)
        }
      }, [busy, data?.memoryBankId, data?.memoryAutoSummarize, load])

      const selected = data?.selected ?? null
      const config = data?.config || {}
      const now = Date.now()
      const experiences = selected && !selected.error && Array.isArray(selected.experiences) ? selected.experiences : []
      const counts = selected?.counts || {}
      const stats = selected?.stats || { support: 0, independentTasks: 0, evidence: 0, confidence: null }
      const total = selected?.totalExperiences ?? 0
      const counters = data?.counters || { decisions: 0, advised: 0, enforced: 0, learned: 0, warnings: 0 }
      const countsByLife = useMemo(() => {
        const result = { active: 0, candidate: 0, retired: 0, weakened: 0 }
        for (const item of experiences) {
          const key = lifeKey(item.lifecycle)
          if (key in result) result[key] += 1
        }
        return result
      }, [experiences])
      const filterKeys = useMemo(() => ['all', 'active', 'candidate', 'retired', 'weakened'].filter(key => key === 'all' || (countsByLife[key] || 0) > 0), [countsByLife])
      const visible = useMemo(() => {
        const needle = query.trim().toLocaleLowerCase(t('locale'))
        return experiences.filter(item => {
          if (lifecycle !== 'all' && lifeKey(item.lifecycle) !== lifecycle) return false
          if (!needle) return true
          return [item.statement, item.guidance, item.advice, item.id].filter(value => typeof value === 'string').join(' ').toLocaleLowerCase(t('locale')).includes(needle)
        })
      }, [experiences, lifecycle, query, t])
      useEffect(() => {
        if (lifecycle !== 'all' && !filterKeys.includes(lifecycle)) setLifecycle('all')
      }, [filterKeys, lifecycle])
      const paused = config.learning === 'off' || Boolean(data?.controls?.learningPaused)
      const hasBanks = (data?.banks || []).length > 0

      let content
      if (!data && !error) content = h(LoadingState, { t })
      else if (!data && error) content = h(ErrorCard, { t, errorKey: error, onRetry: retry, busy })
      else {
        const statusBanks = data.banks || []
        const renderBankTab = bank => {
          const active = bank.id === selected?.id
          const meta = bank.kind === 'demo' ? t('bank.demoTag')
            : bank.kind === 'configured' ? t('bank.configured') : (bank.snapshotId || '')
          const label = bank.kind === 'demo' ? t('bank.demoLabel') : (bank.label || t('bank.label'))
          return h('button', {
            key: bank.id, type: 'button', className: 'aebx-tab', 'aria-pressed': active ? 'true' : 'false',
            title: bank.kind === 'demo' ? t('bank.demoNote') : bank.location,
            onClick: () => chooseBank(bank.id),
          },
          h('span', null, label),
          h('span', { className: 'aebx-tab-meta aebx-mono' }, meta))
        }
        const bindingContent = [
          selected?.error ? h('div', { key: 'bank-error', className: 'aebx-notice is-error', role: 'alert' },
            h('span', { className: 'aebx-dot is-error', 'aria-hidden': true }),
            h('span', { className: 'aebx-notice-text' }, t('error.bank') + ' ' + selected.error)) : null,
          hasBanks ? h('div', { key: 'bankbar', className: 'aebx-bankbar' },
            h('span', { className: 'aebx-bank-label' }, t('bank.label')),
            h('div', { className: 'aebx-tabs', role: 'group', 'aria-label': t('a11y.bankTabs') }, statusBanks.map(renderBankTab))) : null,
          selected?.kind === 'demo' ? h('div', { key: 'demo-note', className: 'aebx-bank-note' },
            h(NavGlyph, { size: 14 }), h('span', null, t('bank.demoNote'))) : null,
          h('div', { key: 'metrics', className: 'aebx-metrics' },
            h(Metric, { label: t('stats.snapshot'), value: selected?.snapshotId || '—', sub: !selected ? t('stats.snapshotNone') : selected.snapshotSequence === 0 ? t('stats.snapshotInitial') : Number.isSafeInteger(selected.snapshotSequence) ? t('stats.snapshotSub', { number: selected.snapshotSequence }) : t('stats.snapshotNone'), tone: 'is-brand', snapshot: true }),
            h(Metric, { label: t('stats.active'), value: String(counts.active ?? 0), sub: t('stats.activeSub', { total }), tone: 'is-live' }),
            h(Metric, { label: t('stats.support'), value: String(stats.support || 0), sub: t('stats.supportSub', { tasks: stats.independentTasks || 0 }), tone: 'is-brand' }),
            h(Metric, { label: t('stats.enforced'), value: String(counters.enforced || 0), sub: t('stats.enforcedSub', { decisions: counters.decisions || 0 }), tone: counters.enforced > 0 ? 'is-error' : '' })),
          h('div', { key: 'panel', className: 'aebx-main' },
            h('div', { className: 'aebx-column' },
              !selected ? h('section', { className: 'aebx-card' }, h(EmptyBank, { t, paused, creating, onCreateDemo: createDemo })) :
                selected.error ? h('section', { className: 'aebx-card' }, h('div', { className: 'aebx-empty' },
                  h('div', { className: 'aebx-empty-art', 'aria-hidden': true }, h(EventGlyph, { kind: 'warning' })),
                  h('h3', null, t('error.title')), h('p', null, selected.error))) :
                h(React.Fragment, null,
                  h('div', { className: 'aebx-section-head' },
                    h('h2', { className: 'aebx-section-title' }, t('exp.title'), h('span', { className: 'aebx-section-count' }, t('exp.count', { count: total }))),
                    experiences.length > 2 ? h('label', { className: 'aebx-search' }, h(SearchGlyph, { size: 13 }), h('input', { type: 'search', value: query, placeholder: t('exp.searchPlaceholder'), 'aria-label': t('exp.search'), onChange: event => setQuery(event.target.value) })) : null),
                  filterKeys.length > 2 ? h('div', { className: 'aebx-filter-row', role: 'group', 'aria-label': t('exp.filterLabel') }, filterKeys.map(key => h('button', {
                    key, type: 'button', className: 'aebx-chip', 'aria-pressed': lifecycle === key ? 'true' : 'false', onClick: () => setLifecycle(key),
                  }, t('exp.filter.' + key), key !== 'all' ? h('span', { className: 'aebx-chip-count' }, String(countsByLife[key] || 0)) : null))) : null,
                  total === 0 ? h('section', { className: 'aebx-card' }, h(EmptyExperiences, { t, paused, creating, onCreateDemo: createDemo })) :
                    visible.length === 0 ? h('div', { className: 'aebx-empty' }, h('h3', null, t('exp.emptySearchTitle')), h('p', null, t('exp.emptySearchBody'))) :
                      h('div', { className: 'aebx-experiences' }, visible.map(item => h(ExperienceCard, { key: item.id, item, t, now })))),
              h(ActivityPanel, { t, data, selected, now })),
            h('div', { className: 'aebx-side' }, h(RuntimeCard, { t, data, busy, onToggleLearning: toggleLearning }), h(FlowCard, { t }))),
          h('footer', { key: 'footer', className: 'aebx-footer' },
            h('div', { className: 'aebx-footer-left' },
              h('span', null, config.learning === 'deepseek' ? t('footer.deepseek') : t('footer.local')),
              h('span', { className: 'aebx-footer-sep', 'aria-hidden': true }, '·'),
              h('span', null, t('footer.boundary'))))
        ]
        content = view === 'memory'
          ? h(MemoryWorkspace, { t, data, onRefresh: () => load(selectedRef.current, { silent: true }), onNotice: setNotice, onToggleDigest: toggleDigest })
          : bindingContent
      }

      return h('section', { className: 'aebx-page', 'aria-label': t('app.title') },
        h('style', null, CSS),
        h('div', { className: 'aebx-scroll' },
          h('div', { className: 'aebx-container' },
            h('header', { className: 'aebx-header' },
              h('div', { className: 'aebx-heading' },
                h(BrandMark, { size: 42 }),
                h('div', { className: 'aebx-heading-copy' },
                  h('div', { className: 'aebx-eyebrow' }, 'AEB STUDIO'),
                  h('h1', null, t('app.title')),
                  h('p', null, t('app.subtitle')))),
              h('div', { className: 'aebx-header-tools' },
                h(StatusPill, { t, data, error, stale }),
                h('button', { type: 'button', className: 'aebx-button', 'aria-label': t('a11y.refresh'), onClick: retry, disabled: busy },
                  h(RefreshGlyph, { size: 13, spinning: busy }), busy ? t('common.refreshing') : t('common.refresh')))),
            data ? h('div', { className: 'aebx-viewnav', role: 'group', 'aria-label': t('a11y.views') },
              h('button', { type: 'button', className: 'aebx-viewtab', 'aria-pressed': view === 'memory' ? 'true' : 'false', onClick: () => { setView('memory'); setNotice(null) } },
                t('view.memory'),
                h('span', { className: 'aebx-viewcount' }, String(data.memory?.counts?.active || 0)),
                (data.memory?.counts?.candidate || 0) > 0 ? h('span', { className: 'aebx-viewcount is-warn' }, t('view.pending', { count: data.memory.counts.candidate })) : null),
              h('button', { type: 'button', className: 'aebx-viewtab', 'aria-pressed': view === 'binding' ? 'true' : 'false', onClick: () => { setView('binding'); setNotice(null) } },
                t('view.binding'),
                h('span', { className: 'aebx-viewcount' }, String(selected?.counts?.active || 0)))) : null,
            h(Notice, { notice, t, onDismiss: () => setNotice(null) }),
            stale && data ? h('div', { className: 'aebx-notice is-error', role: 'alert' },
              h('span', { className: 'aebx-dot is-error', 'aria-hidden': true }),
              h('span', { className: 'aebx-notice-text' }, t(error || 'error.stale')),
              h('button', { type: 'button', className: 'aebx-button', onClick: retry, disabled: busy }, t('common.retry'))) : null,
            view === 'memory' && data ? h(BindingSpotlight, { t, data, onOpen: () => { setView('binding'); setNotice(null) } }) : null,
            content))
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', EN)
          const disposeZh = ctx.locale.register(NS, 'zh', ZH)
          const disposeZhCn = ctx.locale.register(NS, 'zh-CN', ZH)
          return () => { disposeZhCn(); disposeZh(); disposeEn() }
        }, 'aeb: studio locale dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, AebStudio))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 20, locale: NS,
          label: () => t('nav.label'),
        }, NavIcon))
      },
    }
  },
})
