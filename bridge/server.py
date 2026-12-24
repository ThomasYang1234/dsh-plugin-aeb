"""One private JSON-lines worker per DSH turn. No shell execution lives here."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sys
import tempfile
from uuid import uuid4

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "vendor" / "AEB"), str(HERE)]

from aeb.release import LiveMethodRuntimeHook, runtime, step
from demo_store import seed_demo


def absolute(path):
    path = str(Path(path).expanduser().resolve())
    if os.name == "nt" and not path.startswith("\\\\?\\"):
        path = "\\\\?\\UNC\\" + path[2:] if path.startswith("\\\\") else "\\\\?\\" + path
    return Path(path)


@contextmanager
def writer(root):
    """Serialize plugin writers across processes. OS releases the lock on exit."""
    root.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with root.with_name(root.name + ".aeb.lock").open("a+b") as fp:
        if os.name == "nt":
            import msvcrt
            fp.seek(0)
            msvcrt.locking(fp.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fp, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def open_store(root, snapshot=None, learning="off"):
    if learning not in ("off", "retry", "deepseek"):
        raise ValueError("unknown learning mode")
    if snapshot and learning != "off":
        raise ValueError("pinned snapshots are read-only")
    metadata = root / "store_metadata.json"
    if not snapshot and not metadata.exists():
        with writer(root):
            if not metadata.exists():
                runtime("swebench", "full", root, create=True, campaign="dsh")
    if learning == "off":
        snapshot = snapshot or json.loads(metadata.read_bytes())["current_snapshot_id"]
    return runtime("swebench", "full", root, snapshot=snapshot, campaign="dsh")


class Turn:
    """Keep proposals and receipts paired until the corresponding tool really runs."""

    def __init__(self, memory, goal="", snapshot=None, learning="off", model=None,
                 maxCalls=8, repository=None):
        self.root = absolute(memory)
        self.learning, self.model, self.max_calls = learning, model, maxCalls
        if learning == "deepseek":
            from learning import check_model
            check_model(model)
        self.agent = open_store(self.root, snapshot, learning)
        position = self.agent.store.current_snapshot().manifest.task_stream_position + 1
        self.hook = LiveMethodRuntimeHook(
            self.agent, task_id="dsh-" + uuid4().hex, stream_position=position)
        self.hook.prepare_task()
        self.context = {"repository_identity": repository}
        self.goal = goal
        self.observation = {"goal": goal}
        self.cycle = self.pending = self.redirect = None
        self.scope = None
        self.scopes = []
        self.gap = False
        self.stopped = None

    def _delivery(self, delivered):
        if not self.cycle.advice_packet:
            return
        if not delivered:
            raise RuntimeError("missing advice receipt")
        self.hook.record_prompt_boundary(self.cycle, [{"role": "user", "content": delivered}])
        self.hook.record_model_call_consumed(
            self.cycle, model_call_identity=self.cycle.decision_cycle_id)

    def _settle(self, previous, ending=False):
        if previous.get("gap"):
            self.gap = True
        if self.pending:
            if self.redirect:
                # A veto is neither an executed action nor an observation.
                if ending or previous.get("gap"):
                    self.stopped = "redirect_not_executed"
                return
            receipt = previous.get("receipt")
            if not isinstance(receipt, dict) or type(receipt.get("returncode")) is not int:
                self.stopped = "unverified_dispatch"
                return
            if not isinstance(receipt.get("output"), str):
                raise ValueError("invalid output")
            self.hook.after_environment_observation(
                proposed_action=self.pending.proposed_action, final_action=self.pending.final_action,
                observation=receipt)
            self.observation = receipt
            self.scopes.append(self.scope)
            self.pending = None
            if previous.get("gap"):
                self.scopes.clear()
                self.observation = {"goal": self.goal}
        elif self.cycle:
            # A text reply or a different tool is not a MiniSWE action.
            if previous.get("delivered"):
                self._delivery(previous["delivered"])
            self.hook.abort_action_cycle(
                self.cycle, reason="no_single_shell_action", origin="parser_format")
            self.cycle = None
            if not ending or previous.get("gap"):
                self.gap = True
                self.observation = {"goal": self.goal}
                self.scopes.clear()

    def prepare(self, previous):
        self._settle(previous)
        if self.stopped or self.redirect:
            return {"stopped": self.stopped, "waiting": bool(self.redirect)}
        self.cycle = self.hook.prepare_action_cycle(
            current_observation=self.observation, task_context=self.context)
        return {
            "snapshot": self.agent.task_input_snapshot, "pre": self.cycle.pre_action_state,
            "advice": self.cycle.advice_packet.render() if self.cycle.advice_packet else "",
        }

    def propose(self, command, scope, delivered="", response=""):
        if not isinstance(command, str) or not command.strip():
            raise ValueError("invalid proposal")
        if self.redirect:
            # Only a separately approved, exact resubmission can complete this cycle.
            if command == self.redirect and scope == self.scope:
                self.redirect = None
                return {"resubmitted": True}
            self.stopped = "redirect_declined"
            return {"stopped": self.stopped}
        self._delivery(delivered)
        self.scope = scope
        observation = self.observation
        # The SWE heuristic can only compare adjacent calls in the same shell,
        # workdir, timeout and permission context. Never alter the actual receipts.
        if self.scopes and self.scopes[-1] != scope and "material_progress" in self.observation:
            self.stopped = "changed_progress_context"
            return {"stopped": self.stopped}
        if len(self.hook.history) >= 2 and self.scopes[-2:] != [scope, scope]:
            observation = {**observation, "execution_context_changed": True}
        self.pending = self.hook.process_proposed_action(
            command, current_observation=observation,
            task_context={**self.context, "agent_info": {"action": command, "response": response}},
            decision_cycle_id=self.cycle.decision_cycle_id)
        self.cycle = None
        trace = self.pending.metadata["binding_trace"]
        if self.pending.final_action != command:
            self.redirect = self.pending.final_action
        return {"veto": self.redirect is not None, "redirect": self.redirect, "trace": trace}

    def finish(self, previous, reason):
        if not self.stopped:
            self._settle(previous, ending=True)
        if self.stopped:
            return {"skipped": self.stopped}
        finalized = self.hook.finalize_task({"exit_status": reason})
        status = {"snapshot": self.agent.task_input_snapshot, "actions": len(self.hook.history)}
        # Local evidence is strictly a contiguous suffix. The semantic learner
        # requires complete coverage of the whole DSH turn.
        incomplete = self.gap and (self.learning != "retry" or len(self.scopes) < 3)
        if (self.learning == "off" or reason != "completed" or incomplete or
                not self.hook.history or self.hook.learning_contract_defects()):
            return {**status, "skipped": "incomplete_trajectory" if incomplete else "not_eligible"}
        if self.learning == "retry" and len(set(self.scopes[-3:])) > 1:
            return {**status, "skipped": "execution_context_changed"}
        directory = self.root.with_name(self.root.name + ".private") / self.hook.task_id
        with writer(self.root):
            if self.agent.store.current_snapshot().snapshot_id != self.agent.task_input_snapshot:
                return {**status, "skipped": "stale_snapshot"}
            if self.learning == "retry":
                from demo_store import learn_retry
                report = learn_retry(self.hook, finalized, directory)
            else:
                from learning import learn
                report = learn(self.hook, finalized, directory, self.model,
                               goal=self.goal, max_calls=self.max_calls)
            return {**status, "learning": report}


def serve():
    turn = None
    for line in sys.stdin.buffer:
        try:
            message = json.loads(line)
            op = message.pop("op")
            if op == "open" and turn is None:
                turn = Turn(**message)
                result = turn.prepare({})
            elif op == "pre":
                result = turn.prepare(**message)
            elif op == "propose":
                result = turn.propose(**message)
            elif op == "finish":
                result = turn.finish(**message)
            else:
                raise ValueError("unknown operation")
            print(json.dumps({"ok": result}, allow_nan=False), flush=True)
            if op == "finish":
                return
        except Exception as exc:
            # Do not send commands, task data, provider errors or credentials to DSH logs.
            print(json.dumps({"error": type(exc).__name__}), flush=True)
            return


def demo():
    """A frozen, fully synthetic run showing the five original decisions."""
    with tempfile.TemporaryDirectory(prefix="aeb-") as tmp:
        root = absolute(tmp) / "demo"
        snapshot = seed_demo(root)
        print("AEB for DeepSeek Harness  |  synthetic data  |  no shell or model calls")
        print("\n1. Same proposal after two identical failures, different memory snapshots")
        print("   snapshot   supports    third proposal     DSH decision")
        for n in (0, 1, 2, 5, 6):
            trial = Turn(root, snapshot=f"M_{n:06d}")
            trial.prepare({})
            failure = {"receipt": {"returncode": 1, "output": "not found"}}
            for _ in range(2):
                trial.propose("pytest -q", "bash")
                trial.prepare(failure)
            result = trial.propose("pytest -q", "bash")
            supports = sum(e.support_count for e in trial.agent.store.current_snapshot().experiences)
            print(f"   M_{n:06d}   {supports:>5}       pytest -q          "
                  f"{'DENY + replan' if result['veto'] else 'delegate to DSH'}")
            trial.finish({} if result["veto"] else failure, "completed")
        agent = open_store(root, snapshot)
        hook = LiveMethodRuntimeHook(agent, task_id="demo", stream_position=7)
        print("\n2. Original Binder with explicit progress signals and simulated redirect")
        print("   before        after       | proposal -> simulated action")
        obs = {}
        commands = ["pytest -q", "pytest -q", "pytest -q", "git diff", "pytest -q"]
        for i, command in enumerate(commands):
            sent = []

            def simulate(action):
                sent.append(action)
                if i == 3:
                    return {"returncode": 0, "output": "OK", "material_progress": True}
                receipt = {"returncode": 1, "output": "not found"}
                if i:
                    receipt["material_progress"] = False
                return receipt

            obs, trace = step(hook, obs, lambda packet: command, simulate)
            print(f"   {trace['pre']:10} -> {trace['effective']:10} | {command} -> {sent[0]}")
        hook.finalize_task({})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["serve", "demo", "demo-store", "init", "inspect"])
    parser.add_argument("path", nargs="?")
    args = parser.parse_args()
    if args.action == "serve":
        serve()
    elif args.action == "demo":
        demo()
    elif not args.path:
        parser.error("a store path is required")
    else:
        root = absolute(args.path)
        if args.action == "demo-store":
            print(seed_demo(root))
        elif args.action == "init":
            print(open_store(root).store.current_snapshot().snapshot_id)
        else:
            snap = json.loads((root / "store_metadata.json").read_bytes())["current_snapshot_id"]
            view = open_store(root, snap).store.current_snapshot()
            print(json.dumps({
                "snapshot": snap, "records": view.manifest.record_count_by_lifecycle,
                "experiences": [
                    {"lifecycle": record.lifecycle_status.value, "support": record.support_count,
                     "tasks": len(set(record.source_task_ids)), "confidence": record.confidence}
                    for record in view.experiences],
            }, indent=2))


if __name__ == "__main__":
    main()
