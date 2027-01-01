import json
import unittest
from decimal import Decimal
from pathlib import Path

from pipeline.bench.protocol import digest, read_json
from pipeline.bench.score import score
from pipeline.panel2 import (
    PILOT,
    SPEC,
    overlay,
    panel,
    pilot,
    probe_valid,
    replay,
    schedule,
)

DATA = Path(__file__).resolve().parents[2] / "reports/v2/data/p1"
ORIGINAL = pilot(DATA / "evidence.json")


class PanelTests(unittest.TestCase):
    def setUp(self):
        self.supplement = {
            "spec": digest(SPEC),
            "selection": ["qualified"],
            "reviews": {r["slot"]: ["unsure"] * 6 for r in schedule(ORIGINAL)},
        }

    def test_frozen_pilot_is_reproducible(self):
        result = score(PILOT, ORIGINAL)
        self.assertEqual(
            json.dumps(result, indent=2, sort_keys=True) + "\n", (DATA / "summary.json").read_text()
        )
        self.assertEqual(result["matched_blocks"], ["couriers.1"])
        self.assertEqual(len(result["images"]), 19)
        self.assertEqual(sum(r["unanimous"] for r in result["images"].values()), 34)
        observed = [r["reviews"] for r in ORIGINAL["attempts"] if r["status"] == "ok"]
        self.assertEqual(len(observed), 131)
        for judge, stats in read_json(DATA / "coverage.json")["judges"].items():
            self.assertEqual(stats["valid"], sum(judge in obs for obs in observed))
            self.assertEqual(stats["valid"] + stats["missing"], len(observed))

    def test_precommitted_order_and_rate_bounds(self):
        self.assertEqual(digest(SPEC), "b9220a45fa4234f9e30d1ad4680b677e36fcd50a361fb24f6a2270c38e50abe6")
        jobs = schedule(ORIGINAL)
        self.assertEqual(len({j["id"] for j in jobs}), 131)
        self.assertEqual(len({j["sha256"] for j in jobs}), 131)
        self.assertEqual(jobs[0]["slot"], "krea.piers.2.b")
        self.assertEqual(jobs, schedule({"attempts": list(reversed(ORIGINAL["attempts"]))}))
        for row in jobs:
            self.assertEqual(row["input"], PILOT.questions(row["slot"]))
        bounds = []
        for item in SPEC["candidates"]:
            tokens = item["context"] * Decimal(item["usd_per_million_input"]) + SPEC["parameters"][
                "max_tokens"
            ] * Decimal(item["usd_per_million_output"])
            bound = Decimal(item["bound_usd"])
            self.assertLessEqual(tokens / 1_000_000, bound)
            bounds.append(bound)
        total = sum(bounds) * len(SPEC["probes"]) + max(bounds) * (len(jobs) + SPEC["retry_limit"])
        self.assertEqual(total, Decimal("3.103"))

    def test_probes_check_syntax_not_accuracy(self):
        for probe in SPEC["probes"]:
            self.assertTrue(probe_valid(probe, {"answers": ["unsure"] * 6}))
            valid = [opts[-1] if opts else "unrelated transcription" for _, opts in probe["items"]]
            self.assertTrue(probe_valid(probe, {"answers": valid}))
            for bad in (
                None,
                {},
                {"answers": valid[:5]},
                {"answers": valid, "extra": 1},
                {"answers": valid[:-1] + ["not listed"]},
                {"answers": [None] * 6},
            ):
                self.assertFalse(probe_valid(probe, bad))
        for bad in ([], ["qualified", "qualified"], ["probe_failed"], ["rejected", "qualified"]):
            with self.assertRaises(ValueError):
                panel(bad)
        self.assertEqual(panel(["probe_failed", "qualified"])[1], "deepseek")

    def test_all_reka_observations_removed_and_missing_items_preserved(self):
        before = digest(ORIGINAL)
        slot = "flux.couriers.1.a"
        self.supplement["reviews"][slot] = None
        protocol, evidence = overlay(ORIGINAL, self.supplement)
        self.assertNotIn("reka", protocol.judges)
        self.assertNotEqual(protocol.digest, PILOT.digest)
        for old, new in zip(ORIGINAL["attempts"], evidence["attempts"]):
            if old["status"] == "ok":
                kept = {k: v for k, v in old["reviews"].items() if k != "reka"}
                if old["slot"] != slot:
                    kept["hy"] = ["unsure"] * 6
                self.assertEqual(dict(old, reviews=kept), new)
            else:
                self.assertEqual(old, new)
        self.assertEqual(digest(ORIGINAL), before)
        self.assertNotIn(slot, score(protocol, evidence)["images"])
        del self.supplement["reviews"][slot]
        with self.assertRaises(ValueError):
            overlay(ORIGINAL, self.supplement)

    def test_coverage_ceilings_and_strict_cohorts(self):
        result = replay(ORIGINAL, self.supplement)
        self.assertEqual(len(result["images"]), 128)
        self.assertEqual(result["all_routes"]["matched_blocks"], ["couriers.2", "tower.2", "tower.3"])
        self.assertEqual(len(result["complete_delivery"]["matched_blocks"]), 13)
        self.assertNotIn("ideogram", result["complete_delivery"]["models"])
        for slot in self.supplement["reviews"]:
            if slot.startswith("ideogram."):
                self.supplement["reviews"][slot] = None
        result = replay(ORIGINAL, self.supplement)
        self.assertEqual(result["all_routes"]["matched_blocks"], [])
        self.assertEqual(len(result["complete_delivery"]["matched_blocks"]), 13)
