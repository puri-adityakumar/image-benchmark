"""Replay the post-pilot panel without modifying the original evidence."""

import argparse
import hashlib
import json
from pathlib import Path

from .bench.protocol import Protocol, digest, read_json, require
from .bench.score import observations, score, summarize

ROOT = Path(__file__).resolve().parent / "benchmarks"
SUITE = read_json(ROOT / "v2.json")
STUDY = read_json(ROOT / "v2-hf.json")
PILOT = Protocol(SUITE, STUDY)
SPEC = read_json(ROOT / "v2-hf-p2.json")


def pilot(path):
    require(
        hashlib.sha256(path.read_bytes()).hexdigest() == SPEC["parent_evidence_sha256"], "wrong P1 evidence"
    )
    evidence = read_json(path)
    require(PILOT.digest == SPEC["parent_protocol"], "wrong P1 protocol")
    score(PILOT, evidence)
    return evidence


def schedule(evidence):
    def key(row):
        return hashlib.sha256(f"{SPEC['order_seed']}:{row['sha256']}".encode()).hexdigest()

    rows = sorted((r for r in evidence["attempts"] if r["status"] == "ok"), key=key)
    require(len(rows) == SPEC["initial_views"], "unexpected study size")
    return [
        {"id": key(row), "slot": row["slot"], "sha256": row["sha256"], "input": PILOT.questions(row["slot"])}
        for row in rows
    ]


def probe_valid(probe, response):
    if not isinstance(response, dict) or set(response) != {"answers"}:
        return False
    answers = response["answers"]
    return (
        isinstance(answers, list)
        and len(answers) == len(probe["items"])
        and all(
            isinstance(a, str) and a.strip() and (not options or a in options + ["other", "unsure"])
            for a, (_, options) in zip(answers, probe["items"])
        )
    )


def panel(selection):
    require(
        isinstance(selection, list) and 1 <= len(selection) <= len(SPEC["candidates"]), "invalid selection"
    )
    for i, outcome in enumerate(selection):
        require(
            outcome == "qualified"
            if i == len(selection) - 1
            else outcome in ("unavailable", "unbounded", "probe_failed"),
            "invalid qualification order",
        )
    candidate = SPEC["candidates"][len(selection) - 1]
    replacement = dict(candidate, parameters=SPEC["parameters"])
    judges = [replacement if j["id"] == SPEC["replace"] else j for j in STUDY["judges"]]
    study = dict(STUDY, judges=judges, panel_spec=digest(SPEC))
    return Protocol(SUITE, study), candidate["id"]


def overlay(evidence, supplement):
    require(
        set(supplement) == {"spec", "selection", "reviews"} and supplement["spec"] == digest(SPEC),
        "wrong P2 supplement",
    )
    protocol, judge = panel(supplement["selection"])
    reviews = supplement["reviews"]
    order = [row["slot"] for row in schedule(evidence)]
    require(isinstance(reviews, dict) and reviews.keys() == set(order), "record all delivered views")
    rows = []
    for row in evidence["attempts"]:
        if row["status"] != "ok":
            rows.append(row)
            continue
        slot = row["slot"]
        kept = {j: a for j, a in row["reviews"].items() if j != SPEC["replace"]}
        if reviews[slot] is not None:
            pair = protocol.pairs[protocol.slots[slot]["pair"]]
            kept[judge] = observations(pair, reviews[slot])
        rows.append(dict(row, reviews=kept))
    return protocol, {"protocol": protocol.digest, "attempts": rows}


def cohort(protocol, scores, models):
    blocks = [b for b, group in protocol.blocks.items() if all(s in scores for m in models for s in group[m])]
    return {
        "matched_blocks": blocks,
        "models": {m: summarize(protocol, scores, m, blocks) for m in models},
    }


def replay(evidence, supplement):
    protocol, revised = overlay(evidence, supplement)
    result = score(protocol, revised)
    complete = [m for m, stats in result["models"].items() if set(stats["statuses"]) == {"ok"}]
    coverage = {
        m: {k: v for k, v in stats.items() if k not in ("matched", "by_pair")}
        for m, stats in result["models"].items()
    }
    return {
        "panel": SPEC["id"],
        "protocol": protocol.digest,
        "coverage": coverage,
        "images": result["images"],
        "all_routes": cohort(protocol, result["images"], list(protocol.models)),
        "complete_delivery": cohort(protocol, result["images"], complete),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("--supplement", type=Path, help="without this, print the private request schedule")
    args = parser.parse_args()
    original = pilot(args.original)
    if args.supplement:
        result = replay(original, read_json(args.supplement))
    else:
        result = {"spec": digest(SPEC), "requests": schedule(original)}
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
