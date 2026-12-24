"""Exercise the DSH turn protocol without sending requests or launching commands."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))

from server import Turn, absolute, open_store, seed_demo, writer


FAIL = {"returncode": 1, "output": "failed"}
COMMAND = "pytest -q"
SCOPE = "bash-local"


def run_one(turn, observation=FAIL, command=COMMAND, scope=SCOPE, packet=None):
    verdict = turn.propose(command, scope, delivered=(packet or {}).get("advice", ""))
    assert not verdict.get("veto")
    return turn.prepare({"receipt": dict(observation)})


class TurnTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        cls.root = absolute(cls.temp.name) / "demo"
        cls.snapshot = seed_demo(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def fresh(self, **options):
        turn = Turn(self.root, goal="检查测试失败原因", **options)
        self.assertEqual(turn.prepare({})["pre"], "NOOP")
        return turn

    def test_five_modes_and_exact_redirect_receipt(self):
        turn = self.fresh()
        run_one(turn)
        packet = run_one(turn, {**FAIL, "material_progress": False})
        self.assertEqual(packet["pre"], "ADVISE")
        answer = turn.propose(COMMAND, SCOPE, delivered=packet["advice"])
        self.assertEqual(answer["trace"]["effective"], "ENFORCE")
        self.assertEqual(turn.hook.counters.advice_consumed_count, 1)
        self.assertEqual(answer["redirect"], "git status --short")
        self.assertTrue(turn.prepare({})["waiting"])
        self.assertEqual(len(turn.hook.history), 2)
        packet = run_one(turn, {**FAIL, "material_progress": False}, command=answer["redirect"])
        self.assertEqual(packet["pre"], "DOWNGRADE")
        packet = run_one(turn, {"returncode": 0, "output": "OK", "material_progress": True},
                         command="git diff", packet=packet)
        self.assertEqual(packet["pre"], "RELEASE")
        result = turn.finish({"delivered": packet["advice"]}, "completed")
        self.assertEqual(result["actions"], 4)
        self.assertEqual(turn.hook.learning_contract_defects(), ())
        self.assertEqual(turn.hook.history[2]["final_action"], answer["redirect"])

    def test_advice_must_be_present_verbatim(self):
        turn = self.fresh()
        packet = run_one(turn, {**FAIL, "material_progress": False})
        self.assertTrue(packet["advice"])
        with self.assertRaisesRegex(RuntimeError, "missing"):
            turn.propose(COMMAND, SCOPE, delivered="incorrectly packaged")
        self.assertEqual(turn.hook.counters.advice_consumed_count, 0)

    def test_changed_scope_cannot_borrow_retry_evidence(self):
        for scope2, scope3 in (("pwsh", SCOPE), (SCOPE, "different-directory")):
            turn = self.fresh()
            run_one(turn)
            run_one(turn, scope=scope2)
            answer = turn.propose(COMMAND, scope3)
            self.assertFalse(answer["veto"])

    def test_a_step_with_other_tools_breaks_the_retry_chain(self):
        turn = self.fresh()
        run_one(turn)
        run_one(turn)
        turn.prepare({"gap": True})
        self.assertFalse(turn.propose(COMMAND, SCOPE)["veto"])
        self.assertEqual(turn.finish({"receipt": FAIL}, "completed")["skipped"], "incomplete_trajectory")

    def test_redirect_requires_real_matching_dispatch(self):
        for action, scope in (("git diff", SCOPE), ("git status --short", "other-scope")):
            turn = self.fresh()
            run_one(turn)
            run_one(turn)
            self.assertTrue(turn.propose(COMMAND, SCOPE)["veto"])
            self.assertTrue(turn.prepare({})["waiting"])
            self.assertEqual(turn.propose(action, scope)["stopped"], "redirect_declined")
            self.assertEqual(turn.finish({}, "completed")["skipped"], "redirect_declined")
            self.assertEqual(len(turn.hook.history), 2)

    def test_missing_receipt_skips_learning(self):
        for receipt in (None, {}, {"returncode": True, "output": "bad"}):
            turn = self.fresh()
            turn.propose(COMMAND, SCOPE)
            status = turn.finish({"receipt": receipt}, "completed")
            self.assertEqual(status["skipped"], "unverified_dispatch")
            self.assertEqual(len(turn.hook.history), 0)

    def test_frozen_snapshot_excludes_later_evidence(self):
        turn = self.fresh(snapshot="M_000001")
        run_one(turn)
        run_one(turn)
        self.assertFalse(turn.propose(COMMAND, SCOPE)["veto"])
        self.assertEqual(turn.finish({"receipt": FAIL}, "completed")["snapshot"], "M_000001")
        with self.assertRaisesRegex(ValueError, "read-only"):
            Turn(self.root, learning="retry", snapshot=self.snapshot)

    def test_incomplete_termination_and_racing_writers(self):
        with TemporaryDirectory() as folder:
            root = absolute(folder) / "m"
            def task():
                turn = Turn(root, learning="retry")
                turn.prepare({})
                for _ in range(3):
                    run_one(turn)
                return turn

            for reason in ["aborted", "error", "max-tokens", "blocked"]:
                self.assertNotIn("learning", task().finish({}, reason))
            first, stale = task(), task()
            self.assertEqual(first.finish({}, "completed")["learning"]["output_snapshot_id"], "M_000001")
            self.assertEqual(stale.finish({}, "completed")["skipped"], "stale_snapshot")
            self.assertEqual(open_store(root).store.current_snapshot().snapshot_id, "M_000001")
            with writer(root), self.assertRaises(OSError):
                with writer(root):
                    self.fail("concurrent store writer must not enter")

    def test_local_evidence_may_follow_an_unrelated_tool(self):
        with TemporaryDirectory() as folder:
            root = absolute(folder) / "m"
            turn = Turn(root, learning="retry")
            turn.prepare({})
            turn.prepare({"gap": True})
            for _ in range(3):
                run_one(turn)
            self.assertTrue(turn.finish({}, "completed")["learning"]["committed"])


if __name__ == "__main__":
    unittest.main()
