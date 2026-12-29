# AEB Memory Studio

[中文](README.zh-CN.md)

A local-first **DeepSeek Harness Desktop** plugin for user-governed daily memory and experience binding. It brings the **Adaptive Experience Binding (AEB)** idea from [ICLR 2027](https://arxiv.org/abs/2612.33228) ([code](https://github.com/ThomasYang1234/AEB)) into a native DSH app.

Current version: **0.6.0**, verified on DSH Desktop `0.4.0-rc.1`. DSH is evolving quickly, so plugin APIs may change during 0.x.

## What it does

- **Daily memory**: Add preferences, project conventions, decisions, pitfalls, facts, and workflows in a native workspace. Search, edit, pin, forget, undo, and export them. Active memories automatically enter DSH dynamic context according to pinning and relevance.
- **Recall on demand**: Pause recall for any active memory without forgetting it. Its text, pin, and edit history stay intact; it simply stops entering context until you resume it.
- **Trusted capture**: Say “Remember: run tests with pnpm test in this repo” and the assistant can save it. Memories the assistant infers or tries to write on its own become **candidates**: they stay out of context until you approve them. Approval, rejection, undo, and recall pause are user-only actions.
- **Review before enabling**: Fix a near-correct candidate in place before approval. Saving an edited candidate keeps it pending; it still enters context only after you explicitly approve it.
- **Optional automatic experience digest**: Turn on auto-summary for the current bank. After an eligible completed task, the session model makes one extra tool-free call and proposes up to three reusable lessons. Every proposal is a **candidate with evidence and digest provenance**; nothing is enabled or pinned automatically. It is off by default and has a rolling 24-hour call budget. The model follows the session's current provider/model, so it may incur extra charges.
- **AEB experience binding (upstream engine)**: Bundled Python Binder supports `NOOP` / `ADVISE` / `ENFORCE` / `DOWNGRADE` / `RELEASE` for foreground `bash` / `pwsh` calls that repeat the same failure. Default `retry` learning is local evidence extraction with no extra model calls.
- **Governable learning**: Pause or resume automatic learning per experience bank. Pausing freezes future snapshot updates; existing experiences keep binding. The change takes effect on the next turn.
- **Native app**: Open **AEB Memory** from the sidebar for Daily memory and Experience binding views, with English/Chinese UI and light/dark themes. No iframe, remote frontend assets, or second app.

## Install

Requirements: **DeepSeek Harness Desktop `0.4.0-rc.1`** (verified on Windows). Full experience binding also requires Python 3.11+ and `jsonschema`; daily memory works without Python.

1. Download `dsh-plugin-aeb-0.6.0.tgz` from this repository's **Releases** (or build it from source below).
2. Add the `.tgz` as a local plugin from DSH's Plugins page, or use the CLI:

   ```powershell
   dsh plugin --profile desktop add .\dsh-plugin-aeb-0.6.0.tgz
   ```

3. Open or refresh DSH, then choose **AEB Memory** in the sidebar. If Python is not found, set an absolute interpreter path in the plugin config:

   ```yaml
   config:
     python: 'C:/Users/you/AppData/Local/Programs/Python/Python313/python.exe'
   ```

```powershell
python --version
python -m pip install -r requirements.txt
```

## Build from source

```powershell
git clone <your-repository-url>
cd dsh-plugin-aeb
npm install --ignore-scripts
npm pack
dsh plugin --profile desktop add .\dsh-plugin-aeb-0.6.0.tgz
```

To run tests without installing the plugin, use `npm test`. The real DSH integration test needs a local DSH installation; see [GUIDE.md](GUIDE.md) (Chinese) for details.

## Usage

1. Open **AEB Memory** in the sidebar; **Daily memory** is the default view.
2. Write a memory in the form and click **Remember**, or say “Remember: …” in chat. Use **Experience binding** to inspect AEB snapshots, evidence, and the safe timeline.
3. On a memory card, use **Pin / Pause recall / Edit / Forget**. The toolbar offers **Search / Undo / Export JSON**. For a yellow candidate, choose **Edit**, **Approve & enable**, or **Ignore**. Editing keeps the candidate pending until you approve it.
4. The top of the Daily memory view shows real AEB experience-binding receipts. Click **Open experience binding** to inspect the bank and pause or resume automatic learning under Runtime configuration.
5. To let the plugin propose lessons after future tasks, open the **Automatic experience digest** card in Daily memory and choose **Enable auto-summary**. Review generated **Auto-summary** candidates in the yellow review area; approve, edit, or ignore them like any other candidate. Turn the card off at any time.

Memory is stored in `$DSH_HOME/aeb-memory/memory.json`, separate from the AEB experience banks. Common secret patterns are redacted before saving; recall is local and makes no network or model call. Recall uses lexical relevance plus pin/type weights, with up to 6 memories and about 1600 characters per step. It enters context as an `<AEB_MEMORY_CONTEXT>` data block, not as authorization or a higher-priority instruction.

Recalled memories are local. Auto-summary is the only daily-memory feature that sends task content to a model provider, and only after you enable it; it never enables its own proposals.

## Configuration

The bundled [cordis.patch.yml](cordis.patch.yml) defaults to `learning: retry`. To change settings, keep `id: aeb` on the plugin entry and edit `config`:

```yaml
- insert:
    - id: aeb
      name: ./src/index.js
      config:
        learning: retry   # off | retry | deepseek
        trace: false
        # python: 'C:/path/to/python.exe'
        autoSummarize: false             # plugin default; the Daily memory card overrides per bank
        autoSummarizeMaxCalls: 3         # rolling 24h window per bank, 1..50
        autoSummarizeMaxChars: 12000     # transcript budget, 2000..50000
        autoSummarizeMaxTokens: 700      # output cap, 128..4096
```

`deepseek` semantic learning requires `requirements-live.txt`, `DEEPSEEK_API_KEY`, an explicitly selected model, and may incur API charges. It is off by default. See [GUIDE.md](GUIDE.md) for AEB failure/limit rules, all settings, storage details, and validation.

### Optional automatic experience digest

Auto-summary is **off by default**. Enable or disable it from the **Automatic experience digest** card in Daily memory; the per-bank choice is saved in `$DSH_HOME/aeb/.studio/controls.json`. The card reports the current state and active limits. The call uses DSH's current session provider/model and credentials; there is no separate digest API key or model setting. Change the DSH session model if you want a different model. Auto-summary is independent of `learning: deepseek` and of the Python Binder.

- **When it runs**: only after a turn whose durable `turn/end` reason is `completed`, with at least two tool calls, one direct user message, and visible assistant text.
- **What it reads**: visible direct user messages, visible assistant text, tool-call names/arguments, and tool results from that turn. Runtime context and AEB advice packets, synthetic/injected user messages, hidden reasoning, and system prompts are excluded. The transcript is bounded (`autoSummarizeMaxChars`, default 12,000 characters), common secret shapes are redacted, and angle brackets are escaped before it is placed in a labeled untrusted-data block.
- **What leaves DSH**: that bounded transcript, plus up to 30 existing active/candidate memories for duplicate avoidance (kind and clipped text), is sent to the selected model provider in one extra tool-free call with `autoSummarizeMaxTokens` (default 700) as the output cap and a 60-second timeout. The raw transcript is not copied into the memory store or digest ledger. Redaction is pattern-based, not complete DLP; tool output can still contain sensitive material.
- **What can be saved**: the model must finish normally and return JSON (directly or in a JSON code fence). The plugin accepts at most 3 valid lessons, each at most 600 characters with up to 5 tags and 1-240 characters of evidence. Missing/empty evidence is rejected. Scope is forced to `workspace`. Normalized exact duplicates of active or candidate memories are skipped.
- **Provenance**: each saved candidate records `source.via: "digest"`, the session hash alias and turn, plus `source.digest` with turn, transcript hash, provider, and model. Its `evidence` is model-generated, not independently verified. The Studio shows an **Auto-summary** badge, and candidates still require explicit user approval; digest code never calls approve, pin, or recall operations.
- **Budget and failure handling**: the plugin reserves one call in `$DSH_HOME/aeb-memory/digest.json` before dispatch. A failed call consumes that reservation, each session-turn gets at most one digest attempt, and the per-bank rolling 24-hour budget defaults to 3 calls (`autoSummarizeMaxCalls`). A corrupt ledger stops digest calls until repaired and reloaded. A corrupt controls file fails closed for auto-summary as well.

## Tests and status

```powershell
npm test             # Python AEB regression + Node tests
npm run test:harness # needs installed DSH; uses an in-memory model stand-in
```

0.6.0 currently passes 20 Python regression tests, 30 Node tests, and 6 offline DSH `0.4.0-rc.1` AgentLoop integration tests. The suite covers the 0.4 `ctx.agents` API and `workingDirectory` service, AEB binding/learning, workspace-scoped memory recall, candidate editing, digest transcript redaction and bounds, strict output parsing, durable budgets and deduplication, and a real AgentLoop turn that enables auto-summary through its persistent control and saves only a candidate. The Desktop App has been exercised with English and Chinese UI, light and dark themes, add/pin/edit/forget/undo, automatic context recall, pause/resume recall, pause/resume automatic learning, and the persisted auto-summary on/off control. Real DeepSeek API calls (including auto-summary and `deepseek` semantic learning) and paper benchmarks are not part of this repository's CI.

## Boundaries

- AEB is an experience-binding layer, not a permission or sandbox boundary. DSH remains responsible for permissions, approvals, sandboxing, tool dispatch, and logging.
- Memory is context, not authorization. Secret redaction is not full DLP; do not write credentials or other people's private information into memories.
- Only local memory files are used; there is no cloud sync, encryption, or multi-user isolation. Forget keeps up to the latest 30 edits in local undo history; export excludes history.
- **Pause automatic learning** and **auto-summary on/off** are saved per bank in `$DSH_HOME/aeb/.studio/controls.json`. Pausing learning does not modify the experience snapshot and takes effect on the next turn. Reverting existing experiences requires a snapshot-level restore; this version has no UI rollback.
- **Auto-summary** can incur an extra model charge. Its transcript is bounded and pattern-redacted, but not fully sanitized. Generated lesson text and evidence are proposals, not ground truth, and remain candidates until you approve them. It does not export DSH Skills automatically.
- Recall uses no embeddings and does not scan full conversations for memories. Implicit extraction is limited to the opt-in auto-summary described above; all its proposals stay candidates.

## License and acknowledgements

This plugin is released under the [MIT License](LICENSE). `vendor/AEB` contains unmodified MIT code from upstream [Adaptive Experience Binding](https://github.com/ThomasYang1234/AEB/tree/58230d0b32348fbc971c3f32f3b880bad8596540); some trajectory helper code is adapted from ReasoningBank under Apache-2.0. See [NOTICE.md](NOTICE.md) and the license files in the repository. DeepSeek Harness is installed separately and is not distributed here.
