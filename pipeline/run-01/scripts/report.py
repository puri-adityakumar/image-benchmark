"""Summarize raw three-judge votes and OCR evidence without hiding missing runs."""
import argparse
import json
import re
import statistics
import unicodedata
from collections import Counter
from pathlib import Path

from judge import CONFIG, TESTS, consensus
from media import ROOT, put_json


def normal(value):
    return " ".join(unicodedata.normalize("NFC", value).split())


def text_checks(expected, reviews, raw_ocr, confirmed):
    """OCR exact text counts only when a judge can read the same line in that position."""
    ocr_lines = {normal(line) for line in raw_ocr.splitlines()}
    results = []
    for i, string in enumerate(expected):
        if str(i + 1) in confirmed:
            results.append(confirmed[str(i + 1)])
            continue
        want = normal(string)
        answers = [normal(x["text"][i]) for x in reviews]
        votes = answers.count(want)
        threshold = len(reviews) // 2 + 1
        same_wrong = max(Counter(a for a in answers if a != want and a).values(), default=0)
        if votes >= threshold and want in ocr_lines:
            state = "pass"
        elif same_wrong >= threshold and want not in ocr_lines:
            state = "fail"
        else:
            state = "unsure"
        results.append(state)
    return results


def run_report(run):
    folder = ROOT / "runs" / run
    mapping = json.loads((folder / "private/blind-map.json").read_text())
    judgments = json.loads((folder / "judgments.json").read_text())
    validation = json.loads((folder / "judgment-validation.json").read_text())
    overrides_path = folder / "manual-text-review.json"
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else {}
    results = []
    for uid, item in mapping.items():
        test = TESTS[item["test"]]
        reviews = list(judgments.get(uid, {}).values())
        eligible = len(reviews) == len(CONFIG["judges"])
        votes = [consensus([x["checks"][i] for x in reviews]) if eligible else "unsure" for i in range(6)]
        unanimous = sum(len({x["checks"][i] for x in reviews}) == 1 for i in range(6)) if eligible else 0
        row = {**item, "blind_id": uid, "judges": len(reviews), "checks": votes, "unanimous_checks": unanimous}
        if "exact_lines" in test:
            ocr_path = folder / "ocr" / f"{uid}.txt"
            raw_ocr = ocr_path.read_text(errors="replace") if ocr_path.exists() else ""
            row["exact_text"] = text_checks(test["exact_lines"], reviews, raw_ocr, overrides.get(uid, {}))
        results.append(row)

    rows = [json.loads(p.read_text()) for p in (folder / "records").glob("*.json")]
    status = Counter(row["status"] for row in rows)
    timings = {}
    for model in CONFIG["models"]:
        secs = [row["observed_seconds"] for row in rows if row["model"] == model["id"] and row["status"] == "success"
                and isinstance(row.get("observed_seconds"), (int, float))]
        if secs:
            timings[model["id"]] = round(statistics.median(secs), 1)
    cells = []
    for test_id in TESTS:
        for model in CONFIG["models"]:
            selected = [x for x in results if x["test"] == test_id and x["model"] == model["id"]]
            graded = [x for x in selected if x["judges"] == len(CONFIG["judges"])]
            count = Counter(v for x in graded for v in x["checks"])
            row = {"test":test_id, "model":model["name"], "generated":len(selected), "scored":len(graded),
                   "pass":count["pass"], "fail":count["fail"], "unclear":count["unsure"]}
            if test_id == "poster":
                check = Counter(v for x in graded for v in x["exact_text"])
                row |= {"exact_pass":check["pass"], "exact_fail":check["fail"], "exact_unresolved":check["unsure"]}
            if test_id == "edit":
                point = TESTS[test_id]["preserve_start"]
                row |= {"change":sum(x["checks"][:point].count("pass") for x in graded),
                        "preserved":sum(x["checks"][point:].count("pass") for x in graded)}
            cells.append(row)

    scored = sum(x["judges"] == len(CONFIG["judges"]) for x in results)
    planned = len(TESTS) * len(CONFIG["models"]) * CONFIG["attempts"]
    put_json(folder / "scores.json", {"planned":planned, "records":len(rows), "generation_statuses":dict(status),
             "scored_by_all":scored, "judge_validation":validation, "median_observed_gmi_seconds":timings,
             "per_test":cells, "per_image":results})
    md = ["# GMI image benchmark: local run", "",
          f"- Planned: {planned}; submitted attempt records: {len(rows)}; originals downloaded: {len(mapping)}.",
          f"- Fully scored by the three pinned models: {scored}; valid judge reviews: {validation['valid']}/{validation['expected']}.",
          "- The ratings are prompt-specific, not a general leaderboard. No human preference vote was run.",
          "- Poster lines pass when at least two judges and OCR match the prompt. They fail when at least two judges read the same nonempty wrong string and OCR does not match the prompt. Other cases are unresolved unless manually reviewed.",
          "- Unresolved checks are not silently counted as failures.", ""]
    for test_id, test in TESTS.items():
        note = "Exact text (+ correct, − wrong, ? unresolved)" if test_id == "poster" else "Changed / preserved" if test_id == "edit" else "Unresolved"
        md += [f"## {test['name']}", "", f"| Model | Generated / scored | Checklist passed | {note} |",
               "|---|---:|---:|---:|"]
        for cell in [x for x in cells if x["test"] == test_id]:
            denominator = cell["scored"] * 6
            score = f"{cell['pass']}/{denominator}" if denominator else "n/a"
            detail = (f"+{cell['exact_pass']} −{cell['exact_fail']} ?{cell['exact_unresolved']}" if test_id == "poster"
                      else f"{cell['change']}/{cell['scored']*3} / {cell['preserved']}/{cell['scored']*3}" if test_id == "edit"
                      else str(cell["unclear"]))
            md.append(f"| {cell['model']} | {cell['generated']} / {cell['scored']} | {score} | {detail if denominator else 'n/a'} |")
        md.append("")
    (folder / "summary.md").write_text("\n".join(md))
    print(f"Scored {scored}/{len(mapping)} saved originals locally.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run")
    run_report(parser.parse_args().run)
