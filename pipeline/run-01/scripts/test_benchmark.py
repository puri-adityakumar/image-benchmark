import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from judge import CONFIG, JUDGES, consensus, get_judgments, validate
from report import text_checks


class BenchmarkTests(unittest.TestCase):
    def test_fixed_roster_and_settings(self):
        self.assertEqual(len(CONFIG["models"]), 9)
        self.assertEqual(len({x["id"] for x in CONFIG["models"]}), 9)
        self.assertTrue(all(x["reference"] for x in CONFIG["models"]))
        self.assertEqual(len(CONFIG["tests"]) * len(CONFIG["models"]) * CONFIG["attempts"], 108)
        self.assertEqual(
            {x["model"]: x["effort"] for x in CONFIG["judges"]},
            {
                "gpt-6.2-astra": "high",
                "claude-fable-5.2": "high",
                "gemini-4-neon": "xhigh",
                "grok-4.7": "max",
                "kimi-k3.1-pro": "max",
            },
        )

    def test_consensus_does_not_turn_uncertainty_into_failure(self):
        self.assertEqual(consensus(["pass", "unsure", "pass"]), "pass")
        self.assertEqual(consensus(["fail", "pass", "fail"]), "fail")
        self.assertEqual(consensus(["fail", "pass", "unsure"]), "unsure")
        self.assertEqual(consensus(["pass", "pass", "pass", "fail", "unsure"]), "pass")
        self.assertEqual(consensus(["pass", "pass", "fail", "fail", "unsure"]), "unsure")
        self.assertEqual(consensus(["fail", "fail", "fail", "pass", "pass"]), "fail")

    def test_ocr_requires_corroboration_and_exact_punctuation(self):
        expected = ["9 PM–2 AM"]
        votes = [{"text": ["9 PM-2 AM"]}, {"text": ["9 PM-2 AM"]}, {"text": ["9 PM–2 AM"]}]
        self.assertEqual(text_checks(expected, votes, "9 PM-2 AM", {}), ["fail"])
        self.assertEqual(text_checks(expected, votes, "9 PM–2 AM", {}), ["unsure"])
        self.assertEqual(text_checks(expected, votes, "", {"1": "pass"}), ["pass"])

    def test_parser_reads_child_completion_and_ignores_dispatcher_claims(self):
        real = {"model": "gemini-4-neon", "items": [{"id": "actual"}]}
        cur = {"model": "gemini-4-neon", "items": [{"id": "invented"}]}
        events = [
            {"type": "message", "role": "user", "text": f"Background task completed.\noutput: {json.dumps(real)}"},
            {"type": "message", "role": "assistant", "text": json.dumps(cur)},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "events.jsonl"
            p.write_text("\n".join(json.dumps(e) for e in events))
            self.assertEqual(get_judgments(p), {"gemini-4-neon": real})

    def test_validation_prefers_retry_log_and_keeps_untouched_batches(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run = root / "runs" / "sample"
            original = run / "judge-logs"
            retry = run / "retry-logs"
            original.mkdir(parents=True)
            retry.mkdir()
            (run / "batches.json").write_text(json.dumps({
                "photo-1": {"test": "photo", "ids": ["one"]},
                "photo-2": {"test": "photo", "ids": ["two"]},
            }))

            def store(path, uid, vote):
                report = [{"model": model, "items": [{
                    "id": uid, "checks": [vote] * 6, "evidence": ["evidence"] * 6, "text": []
                }]} for model in JUDGES]
                path.write_text(json.dumps({"type": "tool_result", "value": report}) + "\n")

            store(original / "photo-1.jsonl", "one", "fail")
            store(original / "photo-2.jsonl", "two", "pass")
            store(retry / "photo-1.jsonl", "one", "pass")
            with patch("judge.ROOT", root):
                validate("sample", retry)

            expected_n = 2 * len(JUDGES)
            self.assertEqual(json.loads((run / "judgment-validation.json").read_text()),
                             {"valid": expected_n, "expected": expected_n, "missing": []})
            results = json.loads((run / "judgments.json").read_text())
            self.assertTrue(all(v["checks"] == ["pass"] * 6 for batch in results.values() for v in batch.values()))
            self.assertIn('"fail"', (original / "photo-1.jsonl").read_text())


if __name__ == "__main__":
    unittest.main()
