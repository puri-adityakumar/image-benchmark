import hashlib
import unittest
from collections import Counter

from PIL import Image

from pipeline.bench.protocol import read_json
from reports.v2.tools.build import DATA, REPORT


class PublicStudy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = read_json(DATA / "study.json")
        cls.rows = cls.data["slots"]

    def test_public_subset_and_gaps(self):
        self.assertEqual(hashlib.sha256((DATA / "study.json").read_bytes()).hexdigest(),
                         "3409d2470b3777b3fc7d8a416cc6dbd9263fb822b64de6a919ccec87c333a36f")
        editors = {"f3klein", "f2dev", "qedit", "kontext"}
        additional = {"fluxkrea", "zturbo", "schnell", "sana48", "qwen2512", "srpo", "sd35", "zbase", "sprint"}
        generators = additional | {"krea", "qwen", "flux", "sd3", "ideogram"}
        self.assertEqual(set(self.data["models"]), editors | generators)
        self.assertCountEqual(self.data["editors"], editors)
        self.assertCountEqual(self.data["generators"], generators)
        self.assertCountEqual(self.data["additional"], additional)
        cases = {pair["id"]: pair for pair in read_json(DATA / "v2.json")["pairs"]}
        pairs = set()
        for block in ("couriers.2", "tower.2", "tower.3", "piers.3"):
            for variant, prompt in zip("ab", cases[block.split(".")[0]]["prompts"], strict=True):
                slot = f"{block}.{variant}"
                self.assertEqual(self.data["prompts"][slot], prompt)
                pairs.add(slot)
        groups = [
            (editors, {"editAc", "editAt", "editBc", "editBt", "directA", "directB"}, 22),
            (generators, {"oracleA", "oracleB", "relayA", "relayB", "blind"}, 66),
            (additional, pairs, 66),
        ]
        expected = set()
        for models, suffixes, delivered in groups:
            keys = {f"{m}.{s}" for m in models for s in suffixes}
            expected.update(keys)
            ok = [self.rows[k] for k in keys if self.rows[k]["status"] == "ok"]
            self.assertEqual(len(ok), delivered)
            for row in ok:
                self.assertEqual(set(row), {"ms", "status"} if suffixes == pairs else {"ms", "status", "observed"})
        self.assertEqual(set(self.rows), expected)
        gaps = [r for r in self.rows.values() if r["status"] != "ok"]
        self.assertEqual(Counter(r["status"] for r in gaps), dict(
            refused=3, unretrieved=2, route_error=5, not_run=2))
        self.assertTrue(all(set(row) == {"status"} for row in gaps))

    def test_exploratory_findings(self):
        edits = []
        remakes = []
        for slot, row in self.rows.items():
            if "observed" not in row:
                continue
            suffix = slot.split(".")[1]
            o = row["observed"]
            if suffix.startswith("edit"):
                side, other = "LR" if suffix in ("editAc", "editBt") else "RL"
                edits.append((o["body_" + side], o["body_" + other]))
            if suffix.startswith("direct"):
                left, right = ("circle", "triangle") if suffix == "directA" else ("triangle", "circle")
                self.assertEqual(o, dict(
                    cabins=2, lower="left", badge_L=left, badge_R=right, panes_L=2, panes_R=3,
                    sun_side="left", trees=3, body_L="blue", body_R="blue", edges="yes", shadows="yes"))
                remakes.append(slot)
        self.assertEqual((len(edits), len(remakes)), (14, 8))
        self.assertEqual(edits.count(("yellow", "blue")), 4)
        self.assertEqual(edits.count(("yellow", "yellow")), 8)
        reader = self.data["reader"]
        self.assertEqual(sum(len(v) for k, v in reader.items() if k.startswith("look")), 12)
        self.assertEqual(sum(len(v) for k, v in reader.items() if k.startswith("rule")), 8)
        self.assertEqual({v for row in reader.values() for v in row.values()}, {"pass"})

    def test_only_approved_derivatives(self):
        slots = {key for key, row in self.rows.items() if row["status"] == "ok"}
        self.assertEqual(set(self.data["images"]), slots | {"A", "B"})
        media = {f"study/{key}.avif": (digest, (720, 720)) for key, digest in self.data["images"].items()}
        media.update({
            "author-avatar.avif": ("caec01a4bc315553f1229210b36f389a0e65db1a6898f0a8fb518a5a6b869858", (160, 160)),
            "cover-banner.avif": ("d2f78aea97510eeff4c5cbba2ebf5a2bbcdc6707d4cf57c8a12acd2b4efe48c9", (2000, 1126)),
            "footer-banner.avif": ("42be98f9433067afc81d913e4bb043880b79352123ad6552328bf1962f74b250", (2000, 613)),
        })
        self.assertEqual(set(REPORT.rglob("*.avif")), {REPORT / "assets" / name for name in media})
        for filename, (digest, size) in media.items():
            path = REPORT / "assets" / filename
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), digest)
            with Image.open(path) as image:
                self.assertEqual((image.format, image.size, image.n_frames), ("AVIF", size, 1))
                self.assertFalse(image.getexif() or image.info.keys() & {"comment", "icc_profile", "xmp"})
                image.load()
