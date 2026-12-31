import copy
import itertools
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, PngImagePlugin

from pipeline.bench.blind import blind, collect, make_view
from pipeline.bench.protocol import Protocol, digest, read_json
from pipeline.bench.score import consensus, observations, score


def route(name):
    return {"id": name, "model": f"test/{name}", "provider": "offline", "parameters": {}}


class BenchTests(unittest.TestCase):
    def setUp(self):
        self.pair = {
            "id": "fixture",
            "prompts": ["first prompt", "second prompt"],
            "checks": [
                {"id": "ink", "question": "Ink?", "options": ["red", "blue"], "expected": ["red", "blue"]},
                {"id": "mark", "question": "Mark?", "options": [], "expected": ["AB 12", "AB 21"]},
                *[
                    {
                        "id": f"dot{i}",
                        "question": f"Dot {i}?",
                        "options": ["yes", "no"],
                        "expected": ["yes", "yes"],
                    }
                    for i in range(4)
                ],
            ],
        }
        self.suite = {"version": "2.0", "seeds": [1, 2, 3], "pairs": [self.pair]}
        self.study = {
            "suite_sha256": digest(self.suite),
            "mode": "pilot",
            "models": [dict(route(m), seeded=True) for m in ("alpha", "beta")],
            "judges": [route(f"judge{i}") for i in range(5)],
        }
        self.protocol = Protocol(self.suite, self.study)
        self.grid = {}
        for index, (slot, spec) in enumerate(self.protocol.slots.items()):
            keys = [check["expected"][spec["variant"]] for check in self.pair["checks"]]
            self.grid[slot] = {
                "slot": slot,
                "status": "ok",
                "ms": index,
                "size": 1024,
                "sha256": f"{index:064x}",
                "reviews": {judge: keys.copy() for judge in self.protocol.judges},
            }
        self.evidence = {"protocol": self.protocol.digest, "attempts": list(self.grid.values())}
        self.slot = "alpha.fixture.1.a"

    def run_score(self):
        return score(self.protocol, self.evidence)

    def unavailable(self, slot, status="timeout"):
        row = self.grid[slot]
        row.clear()
        row.update(slot=slot, status=status, ms=None if status == "not_run" else 100)

    def test_schedule_pairs_seeds_and_blinds_keys(self):
        self.assertEqual(len(self.protocol.slots), 12)
        for n, block in enumerate(self.protocol.blocks.values(), 1):
            slots = block["alpha"] + block["beta"]
            self.assertEqual({self.protocol.slots[s]["seed"] for s in slots}, {n})
            self.assertEqual(len({self.protocol.questions(s) for s in slots}), 1)
        questions = self.protocol.questions(self.slot)
        for value in ("AB 21", "AB 12", "alpha", "beta", "second prompt", "first prompt", self.slot):
            self.assertNotIn(value, questions)

    def test_prompt_or_panel_change_breaks_lock(self):
        self.study["judges"][0]["model"] = "other-model"
        with self.assertRaisesRegex(ValueError, "wrong study"):
            score(Protocol(self.suite, self.study), self.evidence)
        self.pair["prompts"][1] += "!"
        with self.assertRaisesRegex(ValueError, "lock"):
            Protocol(self.suite, self.study)

    def test_invalid_designs(self):
        for mutate in (
            lambda s: s["judges"].pop(),
            lambda s: s["judges"][0].update(model=s["judges"][1]["model"]),
            lambda s: s["models"][0]["parameters"].update(num_outputs=2),
            lambda s: s["models"][0]["parameters"].update(prompt="rewrite"),
        ):
            study = copy.deepcopy(self.study)
            mutate(study)
            with self.assertRaises(ValueError):
                Protocol(self.suite, study)
        for mutate in (
            lambda s: s.update(seeds=[1, 2, 2]),
            lambda s: s["pairs"].append(s["pairs"][0]),
            lambda s: s["pairs"][0]["checks"][1].update(question="Is it AB 12?"),
            lambda s: s["pairs"][0]["checks"][0].update(expected=["red", "red"]),
            lambda s: s["pairs"][0]["checks"][0].update(expected=["red", "orange"]),
        ):
            suite = copy.deepcopy(self.suite)
            mutate(suite)
            with self.assertRaises(ValueError):
                Protocol(suite, dict(self.study, suite_sha256=digest(suite)))

    def test_all_243_panel_combinations(self):
        for votes in itertools.product(("pass", "fail", "unsure"), repeat=5):
            expected = next((v for v in ("pass", "fail") if votes.count(v) >= 3), "unsure")
            self.assertEqual(consensus(votes), expected)
        with self.assertRaises(ValueError):
            consensus(["pass"] * 4)

    def test_exact_text_is_case_sensitive_and_free_text_never_exported(self):
        answers = ["red", " AB  12 "] + ["yes"] * 4
        self.assertEqual(observations(self.pair, answers, raw=True)[1], "AB 12")
        for answers[1] in ("ab 12", "AB-12", "unexpected words"):
            self.assertEqual(observations(self.pair, answers, raw=True)[1], "other")
            with self.assertRaises(ValueError):
                observations(self.pair, answers)

    def test_stuck_output_fails_switch_even_with_all_controls_correct(self):
        for judge in self.protocol.judges:
            self.grid[self.slot]["reviews"][judge][0] = "blue"
        stats = self.run_score()["models"]["alpha"]["matched"]
        self.assertEqual(stats["checks"]["pass"], 35)
        self.assertEqual(stats["switches"], {"pass": 2, "fail": 1, "unsure": 0})
        self.assertEqual(stats["controls"]["pass"], 24)
        self.assertEqual(stats["perfect_pairs"]["fail"], 1)

    def test_unsure_is_neither_failure_nor_missing_panel(self):
        for answers, ink in zip(
            self.grid[self.slot]["reviews"].values(), ("red", "red", "blue", "other", "unsure")
        ):
            answers[0] = ink
            answers[2] = "no"
        stats = self.run_score()["models"]["alpha"]["matched"]
        self.assertEqual(stats["switches"], {"pass": 2, "unsure": 1, "fail": 0})
        self.assertEqual(stats["controls"]["fail"], 1)
        self.assertEqual(stats["perfect_pairs"]["fail"], 1)

    def test_route_and_incomplete_panel_remove_whole_blocks_for_every_model(self):
        self.unavailable(self.slot)
        self.grid["beta.fixture.2.b"]["reviews"].pop("judge1")
        result = self.run_score()
        self.assertEqual(result["matched_blocks"], ["fixture.3"])
        self.assertEqual(result["models"]["alpha"]["statuses"]["timeout"], 1)
        self.assertEqual(result["models"]["beta"]["reviews"], 29)
        for row in result["models"].values():
            self.assertEqual(row["scored_images"], 5)
            self.assertEqual(row["complete_pairs"], 2)
            self.assertEqual(row["matched"]["checks"], {"pass": 12, "unsure": 0, "fail": 0})

    def test_no_comparison_when_only_one_model_delivers(self):
        for slot in self.grid:
            if slot.startswith("alpha."):
                self.unavailable(slot, "not_run")
        result = self.run_score()
        self.assertEqual(result["matched_blocks"], [])
        self.assertIsNone(result["models"]["alpha"]["median_success_ms"])
        self.assertTrue(all(m["matched"] is None for m in result["models"].values()))

    def test_grid_fails_closed_on_foreign_incomplete_or_extra_evidence(self):
        for mutate in (
            lambda rows: rows.pop(),
            lambda rows: rows.append(rows[0]),
            lambda rows: rows[0].update(slot="foreign"),
            lambda rows: rows[0].update(status="blocked"),
            lambda rows: rows[0].update(status="timeout"),
            lambda rows: rows[0].update(ms=-1),
            lambda rows: rows[0].update(log="private"),
            lambda rows: rows[0]["reviews"].update(unexpected=[]),
            lambda rows: rows[0]["reviews"]["judge0"].pop(),
            lambda rows: rows[0]["reviews"]["judge0"].__setitem__(0, "maybe"),
        ):
            evidence = copy.deepcopy(self.evidence)
            mutate(evidence["attempts"])
            with self.assertRaises(ValueError):
                score(self.protocol, evidence)

    def test_private_round_trip_and_malformed_reviews(self):
        with tempfile.TemporaryDirectory() as tmp:
            run = Path(tmp)
            (run / "images").mkdir()
            for slot in self.grid:
                if slot != self.slot:
                    self.unavailable(slot)
            row = self.grid[self.slot]
            for field in ("reviews", "size", "sha256"):
                del row[field]
            info = PngImagePlugin.PngInfo()
            info.add_text("model", "private metadata")
            image = Image.new("RGB", (1200, 1200), "white")
            image.save(run / "images" / f"{self.slot}.image", "PNG", pnginfo=info)
            (run / "attempts.json").write_text(json.dumps(self.evidence))
            self.assertEqual(blind(self.protocol, run), 1)
            with self.assertRaises(ValueError):
                blind(self.protocol, run)
            request = read_json(run / "blind/requests.jsonl")
            self.assertNotIn("alpha", json.dumps(request))
            view = run / "blind" / request["image"]
            self.assertNotIn(b"private metadata", view.read_bytes())
            with Image.open(view) as decoded:
                self.assertEqual(decoded.size, (1024, 1024))
            reviews = run / "reviews.jsonl"
            review = {
                "id": request["id"],
                "judge": "judge0",
                "answers": ["red", "private text"] + ["yes"] * 4,
            }
            line = json.dumps(review) + "\n"
            reviews.write_text(line)
            public = collect(self.protocol, run)
            self.assertNotIn("private", json.dumps(public))
            self.assertNotIn(request["id"], json.dumps(public))
            self.assertEqual(score(self.protocol, public)["images"], {})
            for invalid in (
                line * 2,
                line.replace(request["id"], "wrong"),
                line.replace('"judge0"', '"judge0", "judge": "judge1"'),
            ):
                reviews.write_text(invalid)
                with self.assertRaises(ValueError):
                    collect(self.protocol, run)
            view.write_bytes(b"modified")
            with self.assertRaisesRegex(ValueError, "changed"):
                collect(self.protocol, run)

    def test_does_not_crop_malformed_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            image = Path(tmp) / "wide.png"
            Image.new("RGB", (4, 3)).save(image)
            with self.assertRaises(ValueError):
                make_view(image, Path(tmp) / "view.jpg")

    def test_cli_replays_offline(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = [Path(tmp) / f"{i}.json" for i in range(3)]
            for path, data in zip(paths, (self.suite, self.study, self.evidence)):
                path.write_text(json.dumps(data))
            command = [sys.executable, "-m", "pipeline.bench", "--suite", paths[0], "--study", paths[1]]
            plan = json.loads(subprocess.check_output(command + ["plan"]))
            self.assertEqual(plan["protocol"], self.protocol.digest)
            result = json.loads(subprocess.check_output(command + ["score", paths[2]]))
            self.assertEqual(result, self.run_score())
