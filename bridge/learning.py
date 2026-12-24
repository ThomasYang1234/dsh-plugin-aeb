"""Opt-in post-turn learning for the private, single-process AEB bridge."""

from __future__ import annotations

import json
import os
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path
from threading import Lock

from aeb import release
from aeb.campaign import execution_provider as transport
from aeb.campaign import live_learning
from aeb.campaign import provider_model_identity as identity
from aeb.campaign.anti_leakage import validate_learning_payload
from aeb.semantic import SemanticBackendManager


MODELS = ("deepseek-flash", "deepseek-v4-pro")
_lock = Lock()


def check_model(model: str) -> str:
    """Validate the explicit opt-in without constructing a client or making a request."""
    selected = model.removeprefix("deepseek/") if isinstance(model, str) else ""
    if selected not in MODELS:
        raise ValueError("choose deepseek-flash or deepseek-v4-pro for AEB learning")
    if identity.configured_deepseek_base_url() not in identity.AUTHORIZED_DEEPSEEK_BASE_URLS:
        raise ValueError("AEB learning requires the official DeepSeek endpoint")
    if not os.environ.get("DEEPSEEK_API_KEY", "").strip():
        raise RuntimeError("AEB learning requires DEEPSEEK_API_KEY")
    return selected


@contextmanager
def _settings(module, **changes):
    previous = {key: getattr(module, key) for key in changes}
    try:
        vars(module).update(changes)
        yield
    finally:
        vars(module).update(previous)


@contextmanager
def _provider(selected: str, max_calls: int):
    def bounded_manager(config, backend):
        # The learner profile fixes the theoretical envelope. Apply the user's
        # smaller limit at AEB's own per-attempt accounting point, retries included.
        bounded = replace(config, max_calls=min(config.max_calls, max_calls))
        return SemanticBackendManager(bounded, backend)

    # The pinned release stores its historical campaign identity in module
    # constants. Limit this private worker to the selected model while the
    # learner runs. Preserve the endpoint, credential and returned-ID checks.
    with (
        _settings(live_learning, SemanticBackendManager=bounded_manager),
        _settings(
            transport,
            DEEPSEEK_API_MODELS=(selected,),
            DEEPSEEK_THINKING_MODE_BY_API_MODEL={selected: "disabled"},
        ),
        _settings(
            identity,
            AUTHORIZED_REQUESTED_API_MODEL=selected,
            AUTHORIZED_CANONICAL_RETURNED_MODEL=selected,
            HISTORICAL_ACCEPTED_RETURNED_MODELS=frozenset({selected, f"deepseek/{selected}"}),
            PROVIDER_ALIAS_RETURNED_MODEL=selected,
        ),
    ):
        yield


def learn(hook, finalized, directory: Path, model: str, *,
          goal: str = "", max_calls: int = 8) -> dict:
    """Send completed shell evidence to DeepSeek, retaining private artifacts locally.

    An abstention can advance the snapshot even when no experience changed.
    Only a small, content-free summary may cross the bridge.
    """
    with _lock:
        runtime = hook.runtime
        if runtime.read_only or runtime.phase is release.CampaignPhase.FROZEN_EVALUATION:
            raise RuntimeError("learning disabled for frozen memory")
        if runtime.benchmark != "swebench" or runtime.phase is not release.CampaignPhase.EVOLVE:
            raise RuntimeError("AEB learning requires an evolving SWE store")
        if not hook.finalized or runtime.current_task_id != hook.task_id:
            raise RuntimeError("finalize the same task before learning")
        if (not hook.history or hook.learning_contract_defects()
                or hook.counters.post_task_learning_count):
            raise RuntimeError("incomplete or previously committed task")
        head = runtime.store.current_snapshot()
        if head.snapshot_id != runtime.task_input_snapshot:
            raise RuntimeError("input snapshot has changed")
        if hook.stream_position != head.manifest.task_stream_position + 1:
            raise RuntimeError("unexpected task stream position")
        if type(max_calls) is not int or max_calls < 1:
            raise ValueError("max_calls must be a positive integer")
        validate_learning_payload(finalized, context="dsh.learn")
        history = list(hook.history)
        if goal:
            # The SWE compact trajectory omits the initial prompt. Supply the
            # objective to the learner without changing MiniSWE retry receipts.
            first = history[0]
            history[0] = {**first, "observation": {**first["observation"], "goal": goal}}
        validate_learning_payload(history, context="dsh.learn.history")
        selected = check_model(model)
        profile = Path(release.__file__).resolve().parents[1] / "configs" / release.PROFILES["swebench"]
        config = json.loads((profile / "learner.json").read_bytes())
        role = json.loads((profile / "deepseek_v4_flash_learning_model.json").read_bytes())
        role.update(
            requested_model=f"deepseek/{selected}", model=selected, api_model=selected,
            self_judgment_model=selected, memory_extraction_model=selected,
            thinking_mode="disabled",
        )
        directory = Path(directory)
        directory.mkdir(mode=0o700, parents=True, exist_ok=False)
        with _provider(selected, max_calls):
            report = live_learning.run_live_aeb_learning(
                task_id=hook.task_id, benchmark=runtime.benchmark,
                campaign_id=runtime.campaign_id, runtime=runtime,
                runtime_history=tuple(history), task_result=finalized,
                trajectory=hook.compact_trajectory(), stream_position=hook.stream_position,
                binding_events=hook.binding_event_evidence(),
                binding_cycles=hook.binding_cycle_evidence(),
                learning_model_config=role, learner_config=config, model=role["requested_model"],
                output_path=directory / "aeb_semantic_learning.json",
            )
        snapshot = report["output_snapshot_id"]
        committed = snapshot != runtime.task_input_snapshot
        hook.mark_post_task_learning(committed=committed)
        return {
            "committed": committed,
            "output_snapshot_id": snapshot,
            "accepted_mutations": report["accepted_mutations"],
            "semantic_calls": report["semantic_calls"],
            "provider_failures": (
                report["atomic_extraction_health"]["ATOMIC_OPPORTUNITY_REJECTED_PROVIDER_FAILURE"]
                + report["semantic_review_health"]["REVIEW_REJECTED_PROVIDER_FAILURE"]
            ),
        }
