"""Offline integration tests for the opt-in, local retry learner."""

import os
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory, gettempdir

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "bridge"), str(ROOT / "vendor" / "AEB")]

from aeb.release import LiveMethodRuntimeHook, runtime, step
from demo_store import learn_retry, seed_demo


COMMAND = "pytest -q private_command_5678"
FAIL = {"returncode": 1, "output": "private_output_1234"}


class RetryTest(unittest.TestCase):
    def setUp(self):
        parent = gettempdir()
        if os.name == "nt" and not parent.startswith("\\\\"):
            parent = "\\\\?\\" + parent
        temp = TemporaryDirectory(dir=parent)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.store = self.root / "store"
        self.archive = self.root / "evidence"
        self.agent = runtime("swebench", "full", self.store, create=True)

    def task(self, position=1, *, name=None, agent=None, commands=None, receipts=None):
        hook = LiveMethodRuntimeHook(
            agent or self.agent, task_id=name or f"retry-{position}", stream_position=position
        )
        receipts = receipts or [FAIL] * 3
        commands = commands or [COMMAND] * len(receipts)
        observation = {}
        for command, receipt in zip(commands, receipts, strict=True):
            observation, _ = step(
                hook, observation, lambda _: command, lambda _: dict(receipt)
            )
        return hook, hook.finalize_task({})

    def test_six_tasks_enable_intervention_without_learning_from_redirect(self):
        for position in range(1, 7):
            hook, finalized = self.task(position)
            self.assertEqual(hook.history[-1]["final_action"], COMMAND)
            self.assertEqual(learn_retry(hook, finalized, self.archive), {
                "committed": True, "accepted_mutations": 1,
                "output_snapshot_id": f"M_{position:06}",
            })
            record, = self.agent.store.current_snapshot().experiences
            self.assertEqual(record.support_count, position)
            self.assertEqual(record.lifecycle_status.value, "candidate" if position == 1 else "active")
        hook, finalized = self.task(7)
        self.assertEqual(hook.history[-1]["final_action"], "git status --short")
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000006")
        self.assertTrue(self.agent.store.verify_integrity()["valid"])
        for path in self.root.rglob("*"):
            if path.is_file():
                data = path.read_bytes()
                self.assertNotIn(b"private_command_5678", data)
                self.assertNotIn(b"private_output_1234", data)

    def test_require_consecutive_matching_receipts_and_actions(self):
        for receipt in (
            {}, {"output": "failed"}, dict(FAIL, output=" "), dict(FAIL, output="changed"),
            dict(FAIL, returncode=0), dict(FAIL, returncode=-1), dict(FAIL, returncode=True),
            dict(FAIL, returncode=2), dict(FAIL, material_progress=True), dict(FAIL, extra=1),
        ):
            with self.subTest(receipt=receipt):
                hook, finalized = self.task(receipts=[FAIL, receipt, FAIL])
                self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        for commands in (
            [COMMAND] * 2, [COMMAND, "git diff", COMMAND], [COMMAND] * 3 + ["git diff"],
            ["apply_patch change"] * 3, ["submit"] * 3,
        ):
            with self.subTest(commands=commands):
                hook, finalized = self.task(commands=commands, receipts=[FAIL] * len(commands))
                self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertFalse(self.archive.exists())
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000000")

    def test_reject_unlinked_or_inconsistent_history(self):
        hook, finalized = self.task()
        hook.history[0]["metadata"]["binding_trace"]["linked"] = False
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        hook, finalized = self.task()
        for entry in hook.history:
            entry.update(proposed_action="cat changed.txt", final_action="cat changed.txt")
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        hook, finalized = self.task()
        for entry in hook.history:
            entry["observation"]["output"] = "changed after linkage"
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertFalse(self.archive.exists())

    def test_changed_or_stale_finalizations_cannot_advance_store(self):
        stale = runtime("swebench", "full", self.store)
        old_hook, old_result = self.task(name="older", agent=stale)
        hook, finalized = self.task()
        self.assertFalse(learn_retry(hook, {}, self.archive)["committed"])
        with self.assertRaises(ValueError):
            learn_retry(hook, {"official_success": True}, self.archive)
        self.assertFalse(self.archive.exists())
        self.assertTrue(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertEqual(learn_retry(old_hook, old_result, self.archive)["reason"], "stale_snapshot")
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000001")

    def test_abstain_on_unfinished_or_frozen_task_or_duplicate_id(self):
        hook = LiveMethodRuntimeHook(self.agent, task_id="ongoing", stream_position=1)
        self.assertFalse(learn_retry(hook, {}, self.archive)["committed"])
        frozen = runtime("swebench", "full", self.store, snapshot="M_000000")
        hook, finalized = self.task(agent=frozen)
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertFalse(self.archive.exists())
        hook, finalized = self.task(name="same-task", commands=["git diff"] + ["cat file"] * 3,
                                    receipts=[{"returncode": 0, "output": ""}] + [FAIL] * 3)
        self.assertTrue(learn_retry(hook, finalized, self.archive)["committed"])
        self.assertFalse(learn_retry(hook, finalized, self.archive)["committed"])
        duplicate, result = self.task(2, name="same-task")
        self.assertEqual(learn_retry(duplicate, result, self.archive)["reason"], "duplicate_task")
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000001")

    def test_demo_is_isolated_and_does_not_overwrite_existing_stores(self):
        with self.assertRaises(FileExistsError):
            seed_demo(self.store)
        demo = self.root / "demo"
        self.assertEqual(seed_demo(demo), "M_000006")
        frozen = runtime("swebench", "full", demo, snapshot="M_000006")
        hook, _ = self.task(7, agent=frozen)
        self.assertEqual(hook.history[-1]["final_action"], "git status --short")
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000000")


if __name__ == "__main__":
    unittest.main()
