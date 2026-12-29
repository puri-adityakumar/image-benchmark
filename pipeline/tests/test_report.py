import hashlib
import unittest
from html.parser import HTMLParser
from urllib.parse import urlsplit

from PIL import Image

from pipeline.bench.protocol import read_json
from pipeline.panel2 import PILOT, SPEC, overlay, pilot, replay
from reports.v2.tools.build import DATA, REPORT, build


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []
        self.ids = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ("src", "href"):
                self.urls.append(urlsplit(value))
            if key == "id":
                self.ids.append(value)


class ReportTests(unittest.TestCase):
    def test_exact_replay_and_links(self):
        rendered = build()
        self.assertEqual(rendered, (REPORT / "index.html").read_text())
        links = Links()
        links.feed(rendered)
        self.assertEqual(len(links.ids), len(set(links.ids)))
        for url in links.urls:
            if url.scheme:
                self.assertIn(url.scheme, ("https", "data"))
                continue
            if url.path:
                path = (REPORT / url.path).resolve()
                self.assertTrue(path.is_relative_to(REPORT) and path.is_file(), url.path)
            if url.fragment:
                self.assertIn(url.fragment, links.ids)
        self.assertNotIn("{{", rendered)

    def test_only_vetted_media_and_no_mismatched_views(self):
        original = pilot(DATA / "p1/evidence.json")
        allowed = {}
        for item in original["attempts"]:
            if item["status"] != "ok":
                continue
            for folder, side in (("full", 1024), ("thumb", 480)):
                path = REPORT / "assets" / folder / f"{item['slot']}.jpg"
                allowed[path] = side
                if folder == "full":
                    self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), item["sha256"])
        for probe in SPEC["probes"]:
            allowed[REPORT / "probes" / f"{probe['id']}.jpg"] = 640
        found = {
            p for p in REPORT.rglob("*") if p.suffix.lower() in (".jpeg", ".jpg", ".webp", ".png", ".gif")
        }
        self.assertSetEqual(found, set(allowed))
        for path, side in allowed.items():
            with Image.open(path) as im:
                self.assertEqual((im.format, im.width, im.height), ("JPEG", side, side))
                self.assertFalse(im.getexif() or im.info.keys() & {"comment", "icc_profile", "xmp"})
                im.verify()

    def test_panel_change_does_not_modify_delivery_or_other_observations(self):
        evidence = pilot(DATA / "p1/evidence.json")
        supplement = read_json(DATA / "p2/supplement.json")
        protocol, revised = overlay(evidence, supplement)
        remaining = PILOT.judges.keys() & protocol.judges.keys()
        self.assertEqual(remaining, {"gemma", "llama", "nemotron", "qwen-vl"})
        for row, new in zip(evidence["attempts"], revised["attempts"], strict=True):
            self.assertEqual(
                {k: v for k, v in row.items() if k != "reviews"},
                {k: v for k, v in new.items() if k != "reviews"},
            )
            self.assertNotIn("reka", new.get("reviews", {}))
            for judge in remaining:
                self.assertEqual(row.get("reviews", {}).get(judge), new.get("reviews", {}).get(judge))

    def test_reported_recheck_coverage_and_verdict_changes(self):
        source = DATA / "p2/supplement.json"
        self.assertEqual(
            hashlib.sha256(source.read_bytes()).hexdigest(),
            "f4f08041f7346f9bf113e6621483d58db999a587b8b94450828f453ce59b8c8d",
        )
        p1 = read_json(DATA / "p1/summary.json")
        p2 = replay(pilot(DATA / "p1/evidence.json"), read_json(source))
        self.assertEqual(sum(m["reviews"] for m in p2["coverage"].values()), 652)
        self.assertEqual(len(p2["images"]), 128)
        self.assertEqual(sum(i["unanimous"] for i in p2["images"].values()), 497)
        changes = []
        for slot, original in p1["images"].items():
            revised = p2["images"][slot]
            pair = PILOT.pairs[PILOT.slots[slot]["pair"]]
            for check, a, b in zip(pair["checks"], original["checks"], revised["checks"], strict=True):
                if a != b:
                    changes.append((slot, check["id"], a, b))
        self.assertCountEqual(changes, [(f"flux.piers.{i}.a", "gull", "fail", "pass") for i in (2, 3)])
        for group, blocks, switches, perfect in (
            ("all_routes", 3, [1, 2, 1, 3, 1], [1, 1, 1, 3, 1]),
            ("complete_delivery", 13, [3, 4, 7, 2], [3, 4, 6, 2]),
        ):
            self.assertEqual(len(p2[group]["matched_blocks"]), blocks)
            models = p2[group]["models"]
            self.assertEqual([v["switches"]["pass"] for v in models.values()], switches)
            self.assertEqual([v["perfect_pairs"]["pass"] for v in models.values()], perfect)
        secondary = p2["complete_delivery"]["models"]
        for model, controls in (("krea", 102), ("qwen", 96)):
            self.assertEqual(secondary[model]["checks"], {"pass": 137, "fail": 19, "unsure": 0})
            self.assertEqual(secondary[model]["controls"]["pass"], controls)

    def test_split_vote_example_and_secondary_denominator(self):
        evidence = pilot(DATA / "p1/evidence.json")
        supplement = read_json(DATA / "p2/supplement.json")
        protocol, revised = overlay(evidence, supplement)
        result = replay(evidence, supplement)
        subset = result["complete_delivery"]
        reviews = {r["slot"]: r["reviews"] for r in revised["attempts"] if r["status"] == "ok"}
        example = "krea.boats.1.b"
        self.assertEqual([reviews[example][j][1] for j in protocol.judges], ["5", "3", "4", "3", "4"])
        self.assertEqual(result["images"][example]["checks"][1], "fail")
        split = set()
        for block in subset["matched_blocks"]:
            for model in subset["models"]:
                for slot in protocol.blocks[block][model]:
                    spec = protocol.slots[slot]
                    for i, check in enumerate(protocol.pairs[spec["pair"]]["checks"]):
                        if check["expected"][0] == check["expected"][1]:
                            continue
                        key = check["expected"][spec["variant"]]
                        values = [row[i] for row in reviews[slot].values()]
                        if "unsure" not in values and values.count(key) in (2, 3):
                            split.add((model, block))
        self.assertEqual(len(subset["matched_blocks"]) * len(subset["models"]), 52)
        self.assertEqual(len(split), 29)
