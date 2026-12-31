"""Validate the complete grid before comparing any model on it."""

import re
from collections import Counter
from statistics import median

from .protocol import require

STATUSES = ("ok", "route_error", "timeout", "refused", "invalid_image", "not_run")


def attempts(protocol, manifest, *, reviewed):
    require(
        set(manifest) == {"protocol", "attempts"} and manifest["protocol"] == protocol.digest,
        "wrong study or unexpected manifest fields",
    )
    grid = {}
    for row in manifest["attempts"]:
        slot, status, ms = row["slot"], row["status"], row["ms"]
        require(slot in protocol.slots and slot not in grid, "unknown or duplicate slot")
        require(status in STATUSES, f"{slot}: unknown route status")
        require(
            ms is None if status == "not_run" else type(ms) is int and ms >= 0, f"{slot}: invalid latency"
        )
        fields = {"slot", "status", "ms"}
        if reviewed and status == "ok":
            fields.update(("size", "sha256", "reviews"))
            require(type(row["size"]) is int and row["size"] > 0, f"{slot}: invalid native size")
            require(re.fullmatch("[a-f0-9]{64}", row["sha256"]), f"{slot}: invalid view hash")
            require(
                isinstance(row["reviews"], dict) and row["reviews"].keys() <= protocol.judges.keys(),
                f"{slot}: unknown judge",
            )
        require(set(row) == fields, f"{slot}: unexpected or missing fields")
        grid[slot] = row
    require(grid.keys() == protocol.slots.keys(), "missing slot; record unavailable routes explicitly")
    return grid


def observations(pair, answers, *, raw=False):
    require(isinstance(answers, list) and len(answers) == 6, "expected six answers")
    result = []
    for check, answer in zip(pair["checks"], answers):
        require(isinstance(answer, str) and answer.strip(), "empty or non-string answer")
        if raw and not check["options"] and answer not in ("other", "unsure"):
            answer = " ".join(answer.split())
            if answer not in check["expected"]:
                answer = "other"
        allowed = check["options"] or check["expected"]
        require(answer in allowed or answer in ("other", "unsure"), "unrecognized observation")
        result.append(answer)
    return result


def consensus(votes):
    require(len(votes) == 5, "need all five votes")
    for verdict in ("pass", "fail"):
        if votes.count(verdict) >= 3:
            return verdict
    return "unsure"


def image_score(protocol, slot, reviews):
    spec = protocol.slots[slot]
    pair = protocol.pairs[spec["pair"]]
    answers = [observations(pair, row) for row in reviews.values()]
    if len(answers) != 5:
        return None
    verdicts, unanimous = [], 0
    for check, column in zip(pair["checks"], zip(*answers)):
        target = check["expected"][spec["variant"]]
        votes = ["unsure" if a == "unsure" else "pass" if a == target else "fail" for a in column]
        verdicts.append(consensus(votes))
        unanimous += len(set(votes)) == 1
    return {"checks": verdicts, "unanimous": unanimous}


def conjunction(items):
    if "fail" in items:
        return "fail"
    return "unsure" if "unsure" in items else "pass"


def tally(items):
    return {v: items.count(v) for v in ("pass", "fail", "unsure")}


def summarize(protocol, scores, model, blocks):
    if not blocks:
        return None
    switches, controls, checks, perfect = [], [], [], []
    for block in blocks:
        slots = protocol.blocks[block][model]
        pair = protocol.pairs[protocol.slots[slots[0]]["pair"]]
        changed, fixed = [], []
        for slot in slots:
            for check, verdict in zip(pair["checks"], scores[slot]["checks"]):
                a, b = check["expected"]
                (changed if a != b else fixed).append(verdict)
        switches.append(conjunction(changed))
        controls.extend(fixed)
        checks.extend(changed + fixed)
        perfect.append(conjunction(changed + fixed))
    return {
        "switches": tally(switches),
        "controls": tally(controls),
        "checks": tally(checks),
        "perfect_pairs": tally(perfect),
    }


def score(protocol, evidence):
    grid = attempts(protocol, evidence, reviewed=True)
    scores = {}
    for slot, row in grid.items():
        if row["status"] == "ok":
            result = image_score(protocol, slot, row["reviews"])
            if result:
                scores[slot] = result
    complete = {
        model: {
            block for block, slots in protocol.blocks.items() if all(slot in scores for slot in slots[model])
        }
        for model in protocol.models
    }
    eligible = [model for model, blocks in complete.items() if blocks]
    common = [
        block
        for block in protocol.blocks
        if len(eligible) >= 2 and all(block in complete[m] for m in eligible)
    ]
    models = {}
    for model in protocol.models:
        rows = [grid[s] for s, spec in protocol.slots.items() if spec["model"] == model]
        delivered = [r for r in rows if r["status"] == "ok"]
        matched = common if model in eligible else []
        models[model] = {
            "statuses": dict(Counter(r["status"] for r in rows)),
            "median_success_ms": median(r["ms"] for r in delivered) if delivered else None,
            "distinct_views": len({r["sha256"] for r in delivered}),
            "reviews": sum(len(r["reviews"]) for r in delivered),
            "scored_images": sum(r["slot"] in scores for r in delivered),
            "complete_pairs": len(complete[model]),
            "matched": summarize(protocol, scores, model, matched),
            "by_pair": {
                name: summarize(protocol, scores, model, [b for b in matched if b.split(".")[0] == name])
                for name in protocol.pairs
            },
        }
    return {
        "protocol": protocol.digest,
        "planned_blocks": len(protocol.blocks),
        "matched_blocks": common,
        "models": models,
        "images": scores,
    }
