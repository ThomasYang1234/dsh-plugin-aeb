"""Exercise the real AEB learner and store with a fake HTTP client."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory, gettempdir
from types import SimpleNamespace
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "bridge"), str(ROOT / "vendor" / "AEB")]

import learning
from aeb.release import LiveMethodRuntimeHook, runtime, step


class LearningTest(unittest.TestCase):
    def setUp(self):
        parent = gettempdir()
        if os.name == "nt" and not parent.startswith("\\\\"):
            parent = "\\\\?\\" + parent  # The immutable archive uses long atomic paths.
        self.temp = TemporaryDirectory(dir=parent)
        self.addCleanup(self.temp.cleanup)
        self.store = Path(self.temp.name) / "m"
        self.output = Path(self.temp.name) / "private"
        self.agent = runtime("swebench", "full", self.store, create=True)
        self.client = Mock()
        self.sdk = Mock(return_value=self.client)
        self.enterContext(patch.dict(sys.modules, {"openai": SimpleNamespace(OpenAI=self.sdk)}))
        self.enterContext(patch.dict(os.environ, {
            "DEEPSEEK_API_KEY": "fake-key",
            "DEEPSEEK_BASE_URL": "https://api.deepseek.com",
        }))
        self.respond("deepseek-flash")

    def respond(self, model):
        self.client.chat.completions.create.return_value = SimpleNamespace(
            model=model, usage=None, choices=[SimpleNamespace(
                finish_reason="stop", message=SimpleNamespace(content='{"s":"a"}'),
            )],
        )

    def task(self, agent=None, position=1):
        hook = LiveMethodRuntimeHook(agent or self.agent, task_id="private-task",
                                     stream_position=position)
        step(hook, {"goal": "Inspect the working tree"}, lambda _: "git status --short",
             lambda _: {"returncode": 0, "output": "private-output"})
        return hook, hook.finalize_task({})

    def test_offline_abstention_advances_snapshot_without_mutations(self):
        hook, result = self.task()
        original = learning.identity.AUTHORIZED_REQUESTED_API_MODEL
        status = learning.learn(hook, result, self.output, "deepseek-flash", goal="Inspect the working tree")
        self.assertEqual(status, {
            "output_snapshot_id": "M_000001", "accepted_mutations": 0, "committed": True,
            "semantic_calls": self.client.chat.completions.create.call_count,
            "provider_failures": 0,
        })
        self.assertGreater(status["semantic_calls"], 0)
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000001")
        self.assertEqual(self.client.chat.completions.create.call_args.kwargs["model"], "deepseek-flash")
        request = self.client.chat.completions.create.call_args.kwargs["messages"][-1]["content"]
        self.assertEqual(json.loads(request)["task_context"]["task_objective"], "Inspect the working tree")
        self.assertNotIn("goal", hook.history[0]["observation"])
        self.assertEqual(self.sdk.call_args.kwargs["base_url"], "https://api.deepseek.com")
        self.assertTrue((self.output / "aeb_semantic_learning.json").exists())
        self.assertEqual(learning.identity.AUTHORIZED_REQUESTED_API_MODEL, original)
        with self.assertRaisesRegex(RuntimeError, "previously committed"):
            learning.learn(hook, result, self.output, "deepseek-flash")

    def test_model_mismatch_aborts_and_restores_provider(self):
        hook, result = self.task()
        original = learning.transport.DEEPSEEK_API_MODELS
        with self.assertRaisesRegex(RuntimeError, "model identity mismatch"):
            learning.learn(hook, result, self.output, "deepseek/deepseek-v4-pro")
        self.assertEqual(self.client.chat.completions.create.call_args.kwargs["model"], "deepseek-v4-pro")
        self.assertIs(learning.transport.DEEPSEEK_API_MODELS, original)
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000000")
        self.assertEqual(hook.counters.post_task_learning_count, 0)

    def test_budget_exhaustion_stops_before_retry_or_commit(self):
        hook, result = self.task()
        self.client.chat.completions.create.return_value.choices[0].message.content = "invalid"
        with self.assertRaisesRegex(RuntimeError, "LEARNER_CALL_BUDGET_EXCEEDED"):
            learning.learn(hook, result, self.output, "deepseek-flash", max_calls=1)
        self.assertEqual(self.client.chat.completions.create.call_count, 1)
        self.assertEqual(self.agent.store.current_snapshot().snapshot_id, "M_000000")
        self.assertEqual(hook.counters.post_task_learning_count, 0)
        self.assertIs(learning.live_learning.SemanticBackendManager, learning.SemanticBackendManager)

    def test_frozen_rejected_before_provider_or_write(self):
        frozen = runtime("swebench", "full", self.store, snapshot="M_000000")
        hook, result = self.task(frozen)
        with self.assertRaisesRegex(RuntimeError, "frozen"):
            learning.learn(hook, result, self.output, "deepseek-flash")
        self.sdk.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_invalid_inputs_do_not_invoke_provider(self):
        hook, result = self.task()
        for cap in (False, 0, -1, 1.5, "8"):
            with self.assertRaises(ValueError):
                learning.learn(hook, result, self.output, "deepseek-flash", max_calls=cap)
        for model in ("", "deepseek-v4-flash", "openai/gpt", "unknown"):
            with self.assertRaises(ValueError):
                learning.learn(hook, result, self.output, model)
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}), self.assertRaises(RuntimeError):
            learning.learn(hook, result, self.output, "deepseek-flash")
        with patch.dict(os.environ, {"DEEPSEEK_BASE_URL": "https://example.org"}), self.assertRaises(ValueError):
            learning.learn(hook, result, self.output, "deepseek-flash")
        with self.assertRaises(ValueError):
            learning.learn(hook, {"official_reward": 1}, self.output, "deepseek-flash")
        with patch.object(hook, "learning_contract_defects", return_value=("aborted",)), self.assertRaises(RuntimeError):
            learning.learn(hook, result, self.output, "deepseek-flash")
        with patch.object(self.agent, "task_input_snapshot", "M_000100"), self.assertRaisesRegex(RuntimeError, "changed"):
            learning.learn(hook, result, self.output, "deepseek-flash")
        with patch.object(hook, "stream_position", 4), self.assertRaisesRegex(RuntimeError, "position"):
            learning.learn(hook, result, self.output, "deepseek-flash")
        self.sdk.assert_not_called()
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
