# Decision 003: v2.0 measures whether a requested change happens

**Status: proposed, unreleased.** The v2.0 question is deliberately narrow: if two instructions exchange the roles of the same objects, does the output change *in the right way*? It is not a preference vote, editing test, or general image ranking.

## What v1 could not separate

At `44dabde`, 13 of 24 v1 checklist items passed on **every** applicable image. Four of the five complete routes scored 69 or 70 out of 72. Even the poster layout passed 103/108 checks, while the separate strict lettering audit found 39 passes, 2 failures and 67 unresolved lines. Those 67 are **not** 67 misspellings. Seven of the twelve unresolved main checks came from one compound item combining camera angle, background and exclusions. These are reasons to measure different things, not to rescore v1.

The [published summary](../../reports/v1/data/benchmark-summary.json) and [per-image observations](../../reports/v1/data/per-image-scores.json) are sufficient to reproduce this audit from the repository root:

```bash
python3 - <<'PY'
import json
from collections import Counter
from pathlib import Path
data = Path("reports/v1/data")
summary = json.loads((data / "benchmark-summary.json").read_text())
rows = json.loads((data / "per-image-scores.json").read_text())
checks = [c for t in summary["tests"] for c in t["checks"]]
print(sum(c["total_pass"] == c["total_attempts"] for c in checks), len(checks))
print([m.get("all_pass") for m in summary["models"] if m.get("all_total") == 72])
print(Counter(v for r in rows if r["test"] == "poster" for v in r["checks"]))
print(Counter(v for r in rows for v in r.get("exact_text", [])))
worst = max(checks, key=lambda c: c["total_unsure"])
print(worst["total_unsure"], sum(c["total_unsure"] for c in checks), worst["label"])
PY
```

## Design choices

- [GenEval](https://arxiv.org/abs/2310.11513) and [T2I-CompBench++](https://arxiv.org/abs/2307.06350) isolate count, binding and spatial relations. Use localized observations that identify the error rather than one holistic similarity score.
- [Winoground-T2I](https://arxiv.org/abs/2312.02338) uses contrastive prompts. Here each original scene has two variants, **two changing answer keys and four fixed controls**. Both variants must get the changing facts right. Drawing a plausible default twice cannot earn a successful switch.
- [Davidsonian Scene Graph](https://google.github.io/dsg/) motivates non-duplicative questions and explicit dependencies. Specify what to do when a referenced object is missing; never give vacuous credit for its color, contents or position. Controls need not pass to identify a switch, so report them alongside it.
- [GenEval 2](https://arxiv.org/abs/2512.16853) documents judge drift; [FineGRAIN](https://proceedings.neurips.cc/paper_files/paper/2025/file/accaab47784b91d9d381868eb638be0a-Paper-Datasets_and_Benchmarks_Track.pdf) studies failure modes of generators **and** vision judges. Ask five models for observations, withhold prompt and answer key, expose disagreement, and keep the exact view auditable. Consensus is not ground truth. No claim of human calibration or replication of those papers' metrics.

## Locked protocol

1. Freeze the suite and study together, including the three seeds, route/parameter roster and five distinct vision models. Each attempt is one fresh text-to-image request per variant per model. Reuse the attempt seed across A and B where supported, not as a claim of identical noise across different models. No input images, rewriting, best-of selection or replacement of poor images.
2. Assign opaque random IDs, strip metadata, and standardize the view (square, no crop, no upscaling, JPEG up to 1024 px). Send **one** view and the same six questions for A and B, in independent contexts, without other outputs or votes. A visible absence or wrong answer is `other`; ambiguity is `unsure`. Transcription is not multiple choice: compare case and punctuation exactly after collapsing whitespace. Retain only recognized labels, `other` or `unsure`, never arbitrary response text. This is a visual transcription check, not v1's separate OCR audit.
3. Require the entire five-judge panel even when the first three agree. Compare each observation with the hidden key, then take **three matching pass or fail votes** per check; otherwise mark it `unsure`. Distinct wrong observations can all support failure. Count unanimity on these three verdicts, not identical strings. A missing judge is not an unsure vote: the image has no score.
4. A **block** is a scene and attempt number. Both A and B must have all five reviews. Routes without any complete blocks are coverage-only. With at least two remaining routes, compare **only the intersection** of their complete blocks. Report every planned slot and omitted block. No common blocks means no comparison. This can bias the observed subset toward easier-to-serve scenes; never extrapolate it to the full suite.
5. Within each matched block, a **switch** requires all four changed facts (two per image) to pass. A **perfect pair** requires all twelve. Either conjunction fails if any constituent explicitly fails, and is unresolved if there is no failure but at least one `unsure`. Also tally the eight individual fixed controls and all twelve checks. Report pass / fail / unsure counts separately. With counts `P/F/U` and `N=P+F+U>0`, the range `P/N` to `(P+U)/N` describes only possible resolutions of unsure votes, **not** a confidence interval. Never substitute zero for an absent result.

The experimental unit for the switch is the **pair**, not twelve independent trials. Report three attempts, not a winner chosen from them. Tiny, authored prompt sets, shared training data, possible judge-family overlap, stochastic providers and repeated views limit any claims of generality.

## Provider and version boundaries

[Decision 001](001-versioning-and-scope.md) governs releases: keep GMI Cloud as the report track. A separately identified **Hugging Face Inference Providers pilot** can exercise this new rubric but is not a GMI run, leaderboard entry, tag, or promotion to latest. Never pool it with published results. Record gateway, pinned downstream provider and settings; a blocked route is an operational result, not a failed image. Keep listed prices, actual charges, and judge costs distinct.

New prompts, checks and scoring require **v2.0**, a new `reports/v2/` directory and a fresh suite. Freeze `reports/v1/` and `pipeline/run-01/`. An unchanged-rubric model addition after release is a minor bump in the same major directory with changelog and release tag; any later change to this rubric requires another major. The offline core follows [Decision 002](002-standalone-pipeline.md); provider calls stay outside it. See the [runbook](../../pipeline/RUNBOOK.md) for release gates.
