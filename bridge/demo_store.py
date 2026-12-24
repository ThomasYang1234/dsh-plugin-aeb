"""Build demo stores or learn from an opted-in, observed retry policy.

Both paths use AEB's deterministic learner and never execute shell commands
or call an API. Live learning sees only the final three linked shell actions.
Its scope is a single fixed retry rule shared across tasks. Identical
output cannot prove that no hidden state changed.
The caller serializes writers and supplies a private archive directory.
"""
from pathlib import Path

from aeb.adapters.swebench import SWEBenchAdapter
from aeb.campaign.anti_leakage import validate_learning_payload
from aeb.core.evolving_store import EvolvingBindingExperienceStore
from aeb.core.schemas import stable_hash
from aeb.learner.binding_experience_learner import BindingExperienceLearner
from aeb.learner.capsule_archive import EvidenceCapsuleArchive
from aeb.learner.capsule_extractor import EvidenceCapsuleExtractor
from aeb.learner.capsule_semantic_backend import DeterministicCapsuleBackend
from aeb.release import CampaignPhase


_GUIDANCE = (
    "Before repeating a failed command under unchanged conditions, "
    "inspect the cause or change the relevant conditions."
)


class _RetryBackend(DeterministicCapsuleBackend):
    """Label the third identical failure under the explicit retry contract."""

    backend_id = "dsh-local-retry-v1"

    def extract(self, prepared_episode):
        result = super().extract(prepared_episode)
        observations = [
            event for event in prepared_episode["events"]
            if event["event_type"] == "OBSERVATION_RECEIVED"
            and event["failure_signal"] is True
        ]
        if (
            prepared_episode["episode"]["episode_type"] == "FAILURE_EPISODE"
            and prepared_episode["episode"]["recurrence_count"] == 3
            and len(observations) == 3
        ):
            result["observed_violations"] = [{
                "violation_claim": _GUIDANCE,
                "obligation_source": "ENVIRONMENT_OR_TASK_CONTRACT",
                "target_identity": None,
                "violating_action_event_id": observations[-1]["producing_action_event_id"],
                "supporting_observation_event_ids": [e["event_id"] for e in observations],
                "imminence_or_occurrence": "OCCURRED",
                "confidence": 1.0,
                "ambiguity_flags": [],
            }]
        return result


class _DemoBackend(_RetryBackend):
    backend_id = "synthetic-retry-demo-v1"


def _commit_retry(store, archive, backend, rows, *, task, position, snapshot,
                  campaign, run_id, reference, task_result, audit_hash):
    """Commit one reviewed capsule from a three-command evidence window."""
    view = SWEBenchAdapter().build_trajectory_evidence_view(
        rows, campaign_id=campaign, run_id=run_id,
        task_id=task, attempt_id=task, trajectory_id=task,
        store_snapshot_id=snapshot, immutable_ledger_reference=reference,
        task_context={"contract": _GUIDANCE}, learning_visible_only=True,
        task_result=task_result, task_result_reference=f"{reference}:end",
    )
    capsules, _ = EvidenceCapsuleExtractor(backend).extract(view)
    failures = [c for c in capsules if c.observed_violations]
    if len(failures) != 1:
        raise RuntimeError("Expected a single repeated failure")
    trajectory_hash = stable_hash([e.to_dict() for e in view.events])
    manifest = archive.publish_task(
        task_id=task, task_stream_position=position, trajectory_id=task,
        trajectory_hash=trajectory_hash, task_completed=True, capsules=failures,
        extraction_version=backend.backend_id, prompt_version="offline",
    )
    transaction = store.begin_post_task_transaction(
        task_id=task, task_stream_position=position, input_snapshot_id=snapshot,
        task_outcome_reference=view.task_result_reference,
        trajectory_hash=trajectory_hash, binding_audit_hash=audit_hash,
    )
    try:
        result = BindingExperienceLearner().learn_from_task(
            task_id=task, capsule_manifest_id=stable_hash(manifest),
            archive=archive, store=store, input_snapshot_id=snapshot,
            transaction=transaction,
        )
        if len(result.mutation_proposals) != 1:
            raise RuntimeError("AEB did not accept the retry evidence")
    except Exception:
        transaction.abort("retry_evidence_rejected")
        raise
    return transaction.commit()


def _failed_receipt(receipt):
    return (
        isinstance(receipt, dict) and set(receipt) == {"returncode", "output"}
        and type(receipt["returncode"]) is int and receipt["returncode"] > 0
        and isinstance(receipt["output"], str) and bool(receipt["output"].strip())
    )


def _verified_rows(hook, events):
    """Require exact MiniSWE receipts and matching completed Binder cycles."""
    cycles = hook.binding_cycle_evidence()
    if len(hook.history) < 3 or len(cycles) != len(hook.history):
        return []
    command = hook.history[-1].get("proposed_action")
    if not isinstance(command, str) or not command.strip():
        return []
    if SWEBenchAdapter().normalize_action(command).action_type not in {"shell", "validation"}:
        return []
    linked = {
        event["decision_cycle_id"]: event["observation_reference"]
        for event in events if event["event_type"] == "POST_BINDING_OBSERVATION_LINKED"
    }
    rows = []
    for entry, cycle in zip(hook.history[-3:], cycles[-3:]):
        meta = entry.get("metadata", {})
        trace = meta.get("binding_trace", {})
        receipt = entry.get("observation")
        if not _failed_receipt(receipt) or receipt != hook.history[-1]["observation"]:
            return []
        # Match the immutable link generated by the pinned AEB runtime for
        # this bridge's default, reference-free observation callbacks.
        decision = cycle["decision_cycle_id"]
        expected = "runtime_observation_" + stable_hash({
            "decision": decision, "observation": str(receipt),
        })[:24]
        if (
            entry.get("task_id") != hook.task_id or cycle["task_id"] != hook.task_id
            or cycle["store_snapshot_id"] != hook.runtime.task_input_snapshot
            or decision != meta.get("decision_cycle_id") or linked.get(decision) != expected
            or cycle["status"] != "CONSEQUENCE_LINKED"
            or cycle["post_proposal_state"] == "ENFORCE"
            or cycle["original_proposal"] != command or cycle["executed_action"] != command
            or entry.get("proposed_action") != command or entry.get("final_action") != command
            or trace.get("linked") is not True or trace.get("failure") is not True
        ):
            return []
        rows.append({
            "decision_id": decision,
            "decision_index": cycle["sequence_index"],
            "proposed_action": entry["proposed_action"],
            "final_action": entry["final_action"],
            "observation": receipt,
        })
    return rows


def learn_retry(hook, finalized, directory: Path) -> dict:
    """Learn at most one support per completed task for the opted-in rule.

    Only an exact, three-failure suffix qualifies. Richer receipts, unknown
    status, redirects, edits and interrupted cycles are excluded. Persistent
    evidence contains task IDs, event links and hashes, without copying the
    command or its output into the capsule or the store.
    """
    runtime = hook.runtime
    head = runtime.store.current_snapshot()

    def skipped(reason):
        return dict(committed=False, output_snapshot_id=head.snapshot_id,
                    accepted_mutations=0, reason=reason)

    if runtime.read_only or runtime.phase is not CampaignPhase.EVOLVE:
        return skipped("read_only")
    if runtime.benchmark != "swebench":
        return skipped("unsupported_benchmark")
    if not hook.finalized or runtime.current_task_id != hook.task_id:
        return skipped("not_finalized")
    if hook.counters.post_task_learning_count:
        return skipped("already_processed")
    if hook.learning_contract_defects():
        return skipped("incomplete_task")
    if (runtime.task_input_snapshot != head.snapshot_id
            or hook.stream_position != head.manifest.task_stream_position + 1):
        return skipped("stale_snapshot")
    if any(snapshot.task_id == hook.task_id for snapshot in runtime.store.list_snapshots()):
        return skipped("duplicate_task")
    validate_learning_payload(finalized, context="dsh.retry")
    if (
        not hook.events or hook.events[-1]["event_type"] != "TASK_FINALIZED"
        or hook.events[-1]["payload"] != finalized
    ):
        return skipped("finalization_mismatch")
    events = hook.binding_event_evidence()
    rows = _verified_rows(hook, events)
    if not rows:
        return skipped("no_verified_retry")
    validate_learning_payload(rows, context="dsh.retry.receipts")
    directory = Path(directory)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    snapshot = _commit_retry(
        runtime.store, EvidenceCapsuleArchive(directory), _RetryBackend(), rows,
        task=hook.task_id, position=hook.stream_position, snapshot=head.snapshot_id,
        campaign=runtime.campaign_id, run_id=runtime.campaign_id,
        reference=f"dsh:{hook.task_id}", task_result=finalized,
        audit_hash=stable_hash(events),
    )
    hook.mark_post_task_learning(committed=True)
    return dict(committed=True, output_snapshot_id=snapshot.snapshot_id,
                accepted_mutations=len(snapshot.manifest.mutation_ids))


def seed_demo(root: Path) -> str:
    """Create a fresh store with six synthetic tasks. Return its snapshot ID.

    AEB rejects nonempty destinations. Each completed example supplies one
    evidence capsule. Only the original learner and transaction API determine
    the record lifecycle, support count, confidence and permitted actions.
    """
    root = Path(root)
    store = EvolvingBindingExperienceStore.initialize_empty(
        root, benchmark="swebench", campaign_id="synthetic-demo", run_id="offline"
    )
    archive = EvidenceCapsuleArchive(root / "synthetic")
    for position in range(1, 7):
        task = f"synthetic-retry-{position}"
        snapshot = store.current_snapshot().snapshot_id
        rows = [
            {
                "decision_id": f"{task}-{i}",
                "decision_index": i,
                "action": f"cat missing-{position}.txt",
                "observation": {"returncode": 1, "output": "No such file or directory"},
            }
            for i in range(3)
        ]
        _commit_retry(
            store, archive, _DemoBackend(), rows,
            task=task, position=position, snapshot=snapshot,
            campaign="synthetic-demo", run_id="offline", reference=f"demo:{task}",
            task_result={"exit_status": "step_limit"}, audit_hash=stable_hash([]),
        )
    return store.current_snapshot().snapshot_id
