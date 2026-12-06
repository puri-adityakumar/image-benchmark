#!/usr/bin/env python3
"""Export 5-judge blind panel scores and token telemetry into reports/v1/data/."""
import csv
import itertools
import json
import os
import unicodedata
from collections import Counter
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
BENCH_ROOT = Path(os.environ.get("BENCHMARK_RUNS_ROOT", REPO_ROOT.parent / "gmi-image-benchmark"))
PIPELINE_ROOT = REPO_ROOT / "pipeline/run-01"
DATA_DIR = REPO_ROOT / "reports/v1/data"
RUN_DIR = BENCH_ROOT / "runs/run-01"
FIVE_DIR = RUN_DIR / "five-judge"


def normal(value):
    return " ".join(unicodedata.normalize("NFC", value).split())


def consensus(votes):
    tally = Counter(votes)
    threshold = len(votes) // 2 + 1
    for v in ("pass", "fail"):
        if tally[v] >= threshold:
            return v
    return "unsure"


def text_checks(expected, reviews, raw_ocr):
    ocr_lines = {normal(line) for line in raw_ocr.splitlines()}
    threshold = len(reviews) // 2 + 1
    out = []
    for i, string in enumerate(expected):
        want = normal(string)
        answers = [normal(x["text"][i]) for x in reviews]
        votes = answers.count(want)
        same_wrong = max(Counter(a for a in answers if a != want and a).values(), default=0)
        if votes >= threshold and want in ocr_lines:
            state = "pass"
        elif same_wrong >= threshold and want not in ocr_lines:
            state = "fail"
        else:
            state = "unsure"
        out.append((state, want in ocr_lines, votes, len(reviews)))
    return out


def pct(num, den):
    return round(num / den * 100, 1) if den else 0.0


def main():
    config = json.loads((PIPELINE_ROOT / "benchmark.json").read_text())
    judges_cfg = config["judges"]
    judge_models = [j["model"] for j in judges_cfg]
    majority = len(judges_cfg) // 2 + 1

    old_summary = json.loads((DATA_DIR / "benchmark-summary.json").read_text())
    old_per_img = json.loads((DATA_DIR / "per-image-scores.json").read_text())
    blind_map = json.loads((RUN_DIR / "private/blind-map.json").read_text())
    judgments = json.loads((FIVE_DIR / "judgments.json").read_text())
    validation = json.loads((FIVE_DIR / "judgment-validation.json").read_text())
    tokens_raw = json.loads((FIVE_DIR / "judge-tokens.json").read_text())

    assert not validation["missing"], f"Incomplete validation: {validation['missing']}"
    assert validation["valid"] == validation["expected"], validation

    record_to_uid = {row["record"]: uid for uid, row in blind_map.items()}
    tests_by_id = {t["id"]: t for t in config["tests"]}

    # 1. Rebuild per-image-scores.json preserving static metadata & image paths
    new_per_img = []
    poster_ocr_raw = {}
    for item in old_per_img:
        rec_id = item["id"]
        uid = record_to_uid[rec_id]
        jmap = judgments[uid]
        assert set(jmap.keys()) == set(judge_models), f"{rec_id} missing judges"

        reviews_ordered = [jmap[m] for m in judge_models]
        checks = []
        unanimous = 0
        for ci in range(6):
            votes = [r["checks"][ci] for r in reviews_ordered]
            checks.append(consensus(votes))
            if len(set(votes)) == 1:
                unanimous += 1

        updated = dict(item)
        updated["checks"] = checks
        updated["pass_count"] = checks.count("pass")
        updated["fail_count"] = checks.count("fail")
        updated["unsure_count"] = checks.count("unsure")
        updated["unanimous_checks"] = unanimous
        updated["judges"] = {
            m: {
                "checks": jmap[m]["checks"],
                "evidence": jmap[m]["evidence"],
                "text": jmap[m]["text"],
            }
            for m in judge_models
        }
        if item["test"] == "poster":
            ocr_path = RUN_DIR / "ocr" / f"{uid}.txt"
            raw_ocr = ocr_path.read_text(errors="replace") if ocr_path.exists() else ""
            poster_ocr_raw[rec_id] = raw_ocr
            tchk = text_checks(tests_by_id["poster"]["exact_lines"], reviews_ordered, raw_ocr)
            updated["exact_text"] = [x[0] for x in tchk]
        new_per_img.append(updated)

    # 2. Rebuild model stats in benchmark-summary.json
    new_models = []
    for m in old_summary["models"]:
        mid = m["id"]
        imgs = [x for x in new_per_img if x["model"] == mid]
        um = dict(m)
        if not imgs:
            new_models.append(um)
            continue

        by_test = {}
        for tid in ("landscape", "poster", "photo", "edit"):
            timgs = [x for x in imgs if x["test"] == tid]
            if not timgs:
                by_test[tid] = None
                continue
            p_cnt = sum(x["pass_count"] for x in timgs)
            f_cnt = sum(x["fail_count"] for x in timgs)
            u_cnt = sum(x["unsure_count"] for x in timgs)
            tot = len(timgs) * 6
            entry = {
                "pass": p_cnt,
                "fail": f_cnt,
                "unsure": u_cnt,
                "total": tot,
                "pct": pct(p_cnt, tot),
            }
            if tid == "poster":
                ec = Counter(v for x in timgs for v in x["exact_text"])
                entry["exact_pass"] = ec["pass"]
                entry["exact_fail"] = ec["fail"]
                entry["exact_unresolved"] = ec["unsure"]
            if tid == "edit":
                entry["recolor_pass"] = sum(x["checks"][:3].count("pass") for x in timgs)
                entry["preserve_pass"] = sum(x["checks"][3:].count("pass") for x in timgs)
            by_test[tid] = entry

        t2i_imgs = [x for x in imgs if x["test"] != "edit"]
        edit_imgs = [x for x in imgs if x["test"] == "edit"]

        t2i_pass = sum(x["pass_count"] for x in t2i_imgs)
        t2i_tot = len(t2i_imgs) * 6
        um["t2i_pass"] = t2i_pass
        um["t2i_total"] = t2i_tot
        um["t2i_pct"] = pct(t2i_pass, t2i_tot)

        if edit_imgs:
            e_pass = sum(x["pass_count"] for x in edit_imgs)
            e_tot = len(edit_imgs) * 6
            all_pass = sum(x["pass_count"] for x in imgs)
            all_fail = sum(x["fail_count"] for x in imgs)
            all_unsure = sum(x["unsure_count"] for x in imgs)
            all_tot = len(imgs) * 6
            um["edit_pass"] = e_pass
            um["edit_total"] = e_tot
            um["edit_pct"] = pct(e_pass, e_tot)
            um["all_pass"] = all_pass
            um["all_fail"] = all_fail
            um["all_unsure"] = all_unsure
            um["all_total"] = all_tot
            um["all_pct"] = pct(all_pass, all_tot)
        else:
            um["edit_pass"] = None
            um["edit_total"] = None
            um["edit_pct"] = None
            um["all_pass"] = None
            um["all_fail"] = None
            um["all_unsure"] = None
            um["all_total"] = None
            um["all_pct"] = None

        um["perfect_images"] = sum(1 for x in imgs if x["pass_count"] == 6)
        um["perfect_total"] = len(imgs)
        um["by_test"] = by_test
        new_models.append(um)

    # 3. Rebuild per-test check tables
    scored_ids = [m["id"] for m in new_models if m["images_scored"] > 0]
    new_tests = []
    for t in old_summary["tests"]:
        tid = t["id"]
        ut = dict(t)
        timgs = [x for x in new_per_img if x["test"] == tid]
        new_checks = []
        for ci, chk in enumerate(t["checks"]):
            by_model = {}
            tot_p = tot_f = tot_u = tot_a = 0
            for mid in scored_ids:
                mimgs = [x for x in timgs if x["model"] == mid]
                if not mimgs:
                    by_model[mid] = None
                    continue
                mp = sum(1 for x in mimgs if x["checks"][ci] == "pass")
                mf = sum(1 for x in mimgs if x["checks"][ci] == "fail")
                mu = sum(1 for x in mimgs if x["checks"][ci] == "unsure")
                mt = len(mimgs)
                by_model[mid] = {"pass": mp, "fail": mf, "unsure": mu, "total": mt}
                tot_p += mp
                tot_f += mf
                tot_u += mu
                tot_a += mt
            new_checks.append({
                "index": chk["index"],
                "label": chk["label"],
                "total_pass": tot_p,
                "total_fail": tot_f,
                "total_unsure": tot_u,
                "total_attempts": tot_a,
                "pass_pct": pct(tot_p, tot_a),
                "by_model": by_model,
            })
        ut["checks"] = new_checks
        new_tests.append(ut)

    # 4. Rebuild poster_line_audit
    poster_imgs = [x for x in new_per_img if x["test"] == "poster"]
    expected_lines = tests_by_id["poster"]["exact_lines"]
    old_audit = {r["line_no"]: r for r in old_summary["poster_line_audit"]}
    new_audit = []
    for li, exp in enumerate(expected_lines):
        want = normal(exp)
        sp = sf = su = ocr_m = jmaj = jall = 0
        for x in poster_imgs:
            raw_ocr = poster_ocr_raw[x["id"]]
            ocr_lines = {normal(line) for line in raw_ocr.splitlines()}
            in_ocr = want in ocr_lines
            if in_ocr:
                ocr_m += 1
            reviews = [x["judges"][m] for m in judge_models]
            answers = [normal(r["text"][li]) for r in reviews]
            votes = answers.count(want)
            if votes >= majority:
                jmaj += 1
            if votes == len(judge_models):
                jall += 1
            st = x["exact_text"][li]
            if st == "pass":
                sp += 1
            elif st == "fail":
                sf += 1
            else:
                su += 1
        new_audit.append({
            "line_no": li + 1,
            "expected": exp,
            "strict_pass": sp,
            "strict_fail": sf,
            "strict_unresolved": su,
            "ocr_exact_match": ocr_m,
            "judge_majority_match": jmaj,
            "judge_2of3_match": jmaj,
            "judge_all_match": jall,
            "total_posters": len(poster_imgs),
            "sample_ocr_reads": old_audit[li + 1].get("sample_ocr_reads", []),
        })

    # 5. Rebuild judge_panel stats
    total_checks = len(new_per_img) * 6
    unanimous_checks = sum(x["unanimous_checks"] for x in new_per_img)
    judge_rows = []
    for j in judges_cfg:
        jm = j["model"]
        votes = [v for x in new_per_img for v in x["judges"][jm]["checks"]]
        c = Counter(votes)
        tot = len(votes)
        judge_rows.append({
            "id": j["id"],
            "agent": j["agent"],
            "model": jm,
            "effort": j["effort"],
            "pass": c["pass"],
            "fail": c["fail"],
            "unsure": c["unsure"],
            "total": tot,
            "pass_pct": pct(c["pass"], tot),
            "fail_pct": pct(c["fail"], tot),
            "unsure_pct": pct(c["unsure"], tot),
        })

    pairwise = []
    for ja, jb in itertools.combinations(judge_models, 2):
        agree = sum(
            1
            for x in new_per_img
            for ci in range(6)
            if x["judges"][ja]["checks"][ci] == x["judges"][jb]["checks"][ci]
        )
        pairwise.append({
            "judge_a": ja,
            "judge_b": jb,
            "agree": agree,
            "total": total_checks,
            "pct": pct(agree, total_checks),
        })
    pairwise.sort(key=lambda r: (-r["pct"], r["judge_a"], r["judge_b"]))

    agent_instructions = {}
    for j in judges_cfg:
        p = PIPELINE_ROOT / ".factory/droids" / f"{j['agent']}.md"
        agent_instructions[j["agent"]] = p.read_text().strip()

    new_panel = {
        "judges": judge_rows,
        "consensus_rule": f"{majority} of {len(judges_cfg)}",
        "pairwise_agreement": pairwise,
        "unanimous_checks": unanimous_checks,
        "total_checks": total_checks,
        "unanimous_pct": pct(unanimous_checks, total_checks),
        "dispatcher_command": (
            "droid exec --cwd <BENCHMARK_ROOT> --auto low "
            "--model <JUDGE_MODEL> --reasoning-effort <EFFORT> "
            "--only-tools Read --disable-builtin-skills "
            "--output-format stream-json --file <HANDOFF_FILE>"
        ),
        "agent_instructions": agent_instructions,
        "handoff_examples": old_summary["judge_panel"].get("handoff_examples", {}),
    }

    # 6. Clean token_usage object (keep judge-tokens.json and benchmark-summary.json identical)
    token_usage = {
        "total_wall_seconds": tokens_raw["total_wall_seconds"],
        "totals": tokens_raw["totals"],
        "by_agent": tokens_raw["by_agent"],
        "by_batch": tokens_raw["by_batch"],
    }

    # 7. Update meta
    new_meta = dict(old_summary["meta"])
    new_meta["date"] = "2026-12-06"
    new_meta["judge_panel_size"] = len(judges_cfg)
    new_meta["consensus_rule"] = f"{majority} of {len(judges_cfg)}"
    new_meta["valid_judge_reviews"] = validation["valid"]
    new_meta["expected_judge_reviews"] = validation["expected"]
    new_meta["total_checklist_items"] = total_checks
    new_meta["unanimous_checks"] = unanimous_checks
    new_meta["unanimous_pct"] = pct(unanimous_checks, total_checks)

    new_summary = dict(old_summary)
    new_summary["meta"] = new_meta
    new_summary["models"] = new_models
    new_summary["tests"] = new_tests
    new_summary["poster_line_audit"] = new_audit
    new_summary["judge_panel"] = new_panel
    new_summary["token_usage"] = token_usage

    # 8. Write all report data artifacts
    (DATA_DIR / "benchmark-summary.json").write_text(json.dumps(new_summary, indent=2) + "\n")
    (DATA_DIR / "per-image-scores.json").write_text(json.dumps(new_per_img, indent=2) + "\n")
    (DATA_DIR / "judge-tokens.json").write_text(json.dumps(token_usage, indent=2) + "\n")

    # Update model-roster.csv
    fieldnames = [
        "model_name", "owner", "hosting", "generate_slug", "edit_slug", "route_status",
        "all_4_pass", "all_4_total", "all_4_pct", "t2i_pass", "t2i_total", "t2i_pct",
        "edit_pass", "edit_total", "edit_pct", "perfect_6of6", "scored_images",
        "median_gmi_seconds", "median_fresh_gmi_seconds", "list_price_t2i_usd", "list_price_edit_usd",
    ]
    with (DATA_DIR / "model-roster.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for m in new_models:
            w.writerow({
                "model_name": m["name"],
                "owner": m["owner"],
                "hosting": m["hosting"],
                "generate_slug": m["generate_slug"],
                "edit_slug": m["edit_slug"],
                "route_status": m["route_status"],
                "all_4_pass": "" if m["all_pass"] is None else m["all_pass"],
                "all_4_total": "" if m["all_total"] is None else m["all_total"],
                "all_4_pct": "" if m["all_pct"] is None else m["all_pct"],
                "t2i_pass": "" if m["t2i_pass"] is None else m["t2i_pass"],
                "t2i_total": "" if m["t2i_total"] is None else m["t2i_total"],
                "t2i_pct": "" if m["t2i_pct"] is None else m["t2i_pct"],
                "edit_pass": "" if m["edit_pass"] is None else m["edit_pass"],
                "edit_total": "" if m["edit_total"] is None else m["edit_total"],
                "edit_pct": "" if m["edit_pct"] is None else m["edit_pct"],
                "perfect_6of6": "" if m["images_scored"] == 0 else m["perfect_images"],
                "scored_images": m["images_scored"],
                "median_gmi_seconds": "" if m["median_seconds"] is None else m["median_seconds"],
                "median_fresh_gmi_seconds": "" if m["median_fresh_seconds"] is None else m["median_fresh_seconds"],
                "list_price_t2i_usd": m["list_price_t2i_usd"],
                "list_price_edit_usd": m["list_price_edit_usd"],
            })

    # Write report-data.js
    js_bundle = (
        "// Sanitized benchmark data bundle for static/offline rendering\n"
        f"window.BENCHMARK_SUMMARY = {json.dumps(new_summary, indent=2)};\n"
        f"window.PER_IMAGE_SCORES = {json.dumps(new_per_img, indent=2)};\n"
    )
    (DATA_DIR / "report-data.js").write_text(js_bundle)

    # Print crisp summary diff for updating report prose
    print("=== UPDATED 5-JUDGE SCORECARD ===")
    ranked = sorted([m for m in new_models if m["all_pass"] is not None], key=lambda x: (-x["all_pass"], -x["t2i_pass"]))
    for rank, m in enumerate(ranked, 1):
        print(f"#{rank} {m['name']:24s} | all={m['all_pass']}/72 ({m['all_pct']}%) | t2i={m['t2i_pass']}/54 ({m['t2i_pct']}%) | edit={m['edit_pass']}/18 | perfect={m['perfect_images']}/12 | fail={m['all_fail']} unsure={m['all_unsure']}")
    for m in new_models:
        if m["all_pass"] is None and m["images_scored"] > 0:
            print(f"-- {m['name']:24s} | t2i={m['t2i_pass']}/54 ({m['t2i_pct']}%) | perfect={m['perfect_images']}/9")
    print("\n=== JUDGE PANEL ===")
    for j in judge_rows:
        print(f"  {j['id']:6s} ({j['model']:18s}, {j['effort']:5s}) | pass={j['pass']} ({j['pass_pct']}%) fail={j['fail']} ({j['fail_pct']}%) unsure={j['unsure']} ({j['unsure_pct']}%)")
    print(f"Unanimous (all {len(judges_cfg)}): {unanimous_checks}/{total_checks} ({pct(unanimous_checks, total_checks)}%)")
    print(f"Pairwise min..max: {pairwise[-1]['pct']}%..{pairwise[0]['pct']}%")
    print("Pairwise top/bottom:", pairwise[0], pairwise[-1])
    print("Poster line audit:", [(r["line_no"], r["strict_pass"], r["strict_fail"], r["strict_unresolved"], r["judge_majority_match"]) for r in new_audit])
    print("Tokens total I/O:", token_usage["totals"]["total_io_tokens"], "thinking:", token_usage["totals"]["thinking_tokens"], "wall_s:", token_usage["total_wall_seconds"])


if __name__ == "__main__":
    main()
