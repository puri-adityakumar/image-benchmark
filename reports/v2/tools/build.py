"""Render the two pilot panels from their separate, frozen evidence files."""

import argparse
import html
import json
import re
from pathlib import Path
from statistics import median

from pipeline.bench.protocol import read_json, require
from pipeline.bench.score import score, summarize
from pipeline.panel2 import PILOT, SPEC, overlay, pilot, replay

REPORT = Path(__file__).resolve().parent.parent
DATA = REPORT / "data"


def table(title, headers, rows):
    head = "".join(f'<th scope="col">{html.escape(h)}</th>' for h in headers)
    body = []
    for label, *values in rows:
        cells = "".join(
            f'<td data-label="{html.escape(h)}">{v}</td>' for h, v in zip(headers[1:], values, strict=True)
        )
        body.append(f'<tr><th scope="row">{html.escape(label)}</th>{cells}</tr>')
    return (
        f'<div class="table" tabindex="0" role="region" aria-label="{html.escape(title)}">'
        f'<table class="num"><thead><tr>{head}</tr></thead><tbody>{"".join(body)}</tbody></table></div>'
    )


def counts(tally):
    return f"<b>{tally['pass']}</b> <span>/ {tally['fail']} / {tally['unsure']}</span>"


def comparison(title, result):
    rows = []
    for model, route in PILOT.models.items():
        if model not in result["models"]:
            continue
        row = result["models"][model]
        values = [
            counts(row[key]) if row else "No common pairs"
            for key in ("switches", "controls", "checks", "perfect_pairs")
        ]
        rows.append([route["name"], *values])
    return table(title, ["Generator", "Switches", "Controls", "All checks", "Perfect pairs"], rows)


def by_scene(protocol, p2):
    secondary = p2["complete_delivery"]
    lines = []
    for name, pair in protocol.pairs.items():
        blocks = [b for b in secondary["matched_blocks"] if b.split(".")[0] == name]
        cells = []
        for model in secondary["models"]:
            result = summarize(protocol, p2["images"], model, blocks)
            cells.append(counts(result["switches"]) if result else "Not matched")
        lines.append([pair["name"], *cells])
    return table(
        "Secondary switches by scene",
        ["Scene", *[protocol.models[m]["name"] for m in secondary["models"]]],
        lines,
    )


def delivery(p1, p2):
    rows = []
    for name, model in PILOT.models.items():
        first, second = p1["models"][name], p2["coverage"][name]
        price = model["price"]
        unit = "MP" if price["unit"] == "megapixel" else "image"
        rows.append(
            [
                model["name"],
                f"{first['statuses']['ok']}/30",
                first["scored_images"],
                second["scored_images"],
                f"{first['median_success_ms'] / 1000:.2f} s",
                f"${price['usd']}/{unit}",
            ]
        )
    return table(
        "Delivery, panel coverage and list prices",
        ["Generator", "Delivered", "P1 scored", "P2 scored", "Median", "List USD"],
        rows,
    )


def roster(study, group):
    rows = []
    for key in study[group]:
        model = study["models"][key]
        samples = [row for slot, row in study["slots"].items() if slot.startswith(key + ".")]
        cabins = [row for row in samples if "observed" in row]
        extra = sum(row["status"] == "ok" for row in samples) - len(cabins)
        n = 6 if group == "editors" else 5
        rows.append([
            model["name"], model["provider"], f"{len(cabins)}/{n}",
            f"{extra}/8" if key in study["additional"] else "–",
            f"{median(r['ms'] for r in cabins) / 1000:.2f} s" if cabins else "–",
            f"${model['rate']}/{model['unit']}" if "rate" in model else "–",
        ])
    label = "Editor" if group == "editors" else "Generator"
    return table(f"Exploratory {group}", [label, "Host", "Cabins", "Extra prompts", "Median", "List USD"], rows)


def build():
    evidence = pilot(DATA / "p1/evidence.json")
    supplement = read_json(DATA / "p2/supplement.json")
    p1, p2 = score(PILOT, evidence), replay(evidence, supplement)
    for folder, result in (("p1", p1), ("p2", p2)):
        expected = json.dumps(result, indent=2, sort_keys=True) + "\n"
        require((DATA / folder / "summary.json").read_text() == expected, f"{folder} summary drift")
    for name in ("v2.json", "v2-hf.json", "v2-hf-p2.json"):
        require(
            (DATA / name).read_bytes() == (REPORT.parents[1] / "pipeline/benchmarks" / name).read_bytes(),
            f"{name} differs from protocol",
        )
    protocol, _ = overlay(evidence, supplement)
    primary, secondary = p2["all_routes"], p2["complete_delivery"]
    study = read_json(DATA / "study.json")
    metrics = {
        "p1_scored": len(p1["images"]),
        "p2_scored": len(p2["images"]),
        "p2_valid": sum(r is not None for r in supplement["reviews"].values()),
        "p2_judge": SPEC["candidates"][len(supplement["selection"]) - 1]["model"],
        "p2_unanimous": sum(row["unanimous"] for row in p2["images"].values()),
        "p2_total": 6 * len(p2["images"]),
        "primary_count": len(primary["matched_blocks"]),
        "secondary_count": len(secondary["matched_blocks"]),
        "primary": comparison("P2 across all generators", primary),
        "secondary": comparison("P2 for generators delivering all images", secondary),
        "by_scene": by_scene(protocol, p2),
        "delivery": delivery(p1, p2),
        "editors": roster(study, "editors"),
        "generators": roster(study, "generators"),
    }
    template = (REPORT / "tools/index.template.html").read_text()
    return re.sub(r"{{(\w+)}}", lambda m: str(metrics[m[1]]), template)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    destination = REPORT / "index.html"
    if parser.parse_args().check:
        require(destination.read_text() == build(), "v2 pilot page needs a rebuild")
    else:
        destination.write_text(build())
