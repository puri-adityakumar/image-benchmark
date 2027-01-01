import unittest
from collections import Counter
from decimal import ROUND_CEILING, Decimal
from pathlib import Path

from pipeline.bench.protocol import Protocol, read_json
from pipeline.bench.score import image_score, score

ROOT = Path(__file__).resolve().parents[1] / "benchmarks"
PROTOCOL = Protocol(read_json(ROOT / "v2.json"), read_json(ROOT / "v2-hf.json"))


class PilotTests(unittest.TestCase):
    def test_frozen_design(self):
        self.assertEqual(PROTOCOL.digest, "6c3591415e8ae3b86ab4b48a23a1bb1a1579036bd1cd45d403c9d927bc154664")
        self.assertEqual(len(PROTOCOL.slots), 150)
        self.assertEqual(len(PROTOCOL.blocks), 15)
        self.assertEqual(
            Counter(s["model"] for s in PROTOCOL.slots.values()), dict.fromkeys(PROTOCOL.models, 30)
        )
        self.assertEqual(len({x["prompt"] for x in PROTOCOL.slots.values()}), 10)
        for model in PROTOCOL.models.values():
            self.assertTrue(model["seeded"])
            self.assertIn(model["provider"], ("replicate", "fal-ai"))
        for pair in PROTOCOL.pairs.values():
            a, b = (p.split() for p in pair["prompts"])
            self.assertEqual(len(a), len(b))
            self.assertIn(sum(x != y for x, y in zip(a, b)), range(1, 5))

    def test_blind_input_and_wrong_variant(self):
        for block in PROTOCOL.blocks.values():
            views = {PROTOCOL.questions(slot) for slots in block.values() for slot in slots}
            self.assertEqual(len(views), 1)
            questions = views.pop()
            for value in ("PIER 26", "PIER 62", *PROTOCOL.models):
                self.assertNotIn(value, questions)
            a, b = block["flux"]
            pair = PROTOCOL.pairs[PROTOCOL.slots[a]["pair"]]
            answers = [c["expected"][0] for c in pair["checks"]]
            reviews = dict.fromkeys(PROTOCOL.judges, answers)
            self.assertEqual(image_score(PROTOCOL, a, reviews)["checks"], ["pass"] * 6)
            self.assertEqual(image_score(PROTOCOL, b, reviews)["checks"].count("fail"), 2)

    def test_public_rates_bound_the_full_grid(self):
        generation = sum(
            Decimal(m["price"]["usd"]) * m["price"]["max_units"] * 30 for m in PROTOCOL.models.values()
        )
        self.assertEqual(generation, Decimal("3.930"))
        panel = Decimal(0)
        for judge in PROTOCOL.judges.values():
            rate = judge["price"]
            cost = (
                rate["context"] * Decimal(rate["usd_per_million_input"])
                + judge["parameters"]["max_tokens"] * Decimal(rate["usd_per_million_output"])
            ) / 1_000_000
            panel += cost.quantize(Decimal("0.001"), rounding=ROUND_CEILING)
        self.assertEqual(panel, Decimal("0.126"))
        self.assertEqual(generation + panel * (150 + 2 + 5), Decimal("23.712"))

    def test_all_unavailable_is_coverage_only(self):
        evidence = {
            "protocol": PROTOCOL.digest,
            "attempts": [{"slot": s, "status": "not_run", "ms": None} for s in PROTOCOL.slots],
        }
        summary = score(PROTOCOL, evidence)
        self.assertFalse(summary["matched_blocks"])
        self.assertFalse(summary["images"])
        for model in summary["models"].values():
            self.assertIsNone(model["matched"])
            self.assertEqual(model["statuses"], {"not_run": 30})
