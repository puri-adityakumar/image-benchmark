# Benchmark pipeline

`run-01/` archives v1.0, including its Factory/GMI generation and judge scripts. The published run used **3 of 5** (`run_five_judges.py` and `export_five_judge_report.py`), not the three-judge prototype described in the original architecture sketch.

`bench/` is the offline v2.0 [paired-adherence core](../docs/decisions/003-paired-adherence.md). It plans requests, prepares blind views, collects observations, and scores a complete manifest. It cannot contact providers, spend money or deploy a report. Run from the repository root with Python 3.12. Only image preparation and the tests require Pillow.

```bash
python3 -m unittest discover -s pipeline/tests -p 'test_*.py' -v
python3 -m pipeline.bench --help
```

## Run contract

For a frozen suite `$suite`, pilot roster `$study` and new ignored directory `$run` under `pipeline/runs/`:

```bash
bench() { python3 -m pipeline.bench --suite "$suite" --study "$study" "$@"; }
mkdir -p "$run/images"
bench plan > "$run/plan.json"
# After generation and recording all attempts:
bench blind "$run"
# After independent judging:
bench collect "$run" > "$run/private/evidence.json"
bench score "$run/private/evidence.json" > "$run/private/summary.json"
```

1. **Plan.** Suite JSON contains `version: "2.0"`, three distinct `seeds` and `pairs`. Each pair has an `id`, two `prompts` in A/B order and six checks with `id`, `question`, `options` (empty for transcription), and `expected` in A/B order. Study JSON holds `mode: "pilot"`, `suite_sha256`, `models` and `judges`. Each route specifies `id`, `model`, `provider`, `parameters`; generators also declare `seeded`. Digests use SHA-256 of Python `json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)` encoded as UTF-8. `plan` binds both files to one `protocol` digest. Record the Git revision separately.
2. **Generate outside the CLI.** Use each plan slot's literal prompt and non-null seed with its pinned route. Save the original bytes at `images/<slot>.image`. Write `attempts.json` as `{"protocol":"<digest>","attempts":[{"slot":"<slot>","status":"ok","ms":1234}, ...]}`. Include every slot exactly once. Status is `ok`, `route_error`, `timeout`, `refused`, `invalid_image` or `not_run`. Use integer request-to-result milliseconds, `null` only for `not_run`. Non-square, animated or undecodable outputs are `invalid_image`, never cropped. Keep actual costs, failure details and raw responses in a separate private ledger.
3. **Blind.** `blind` creates `private/key.json` and `blind/requests.jsonl` with random `id`, relative `image` and `input`. Keep that key private. Do not reuse a blind directory or overwrite the source images. Give each judge only the request text and the corresponding JPEG bytes. Never send the study, file paths, key or original metadata.
4. **Collect.** Store one validated response per line in `reviews.jsonl` as `{"id":"<blind id>","judge":"<judge id>","answers":["...","...","...","...","...","..."]}`. The operator attaches IDs, not the judge. Omit absent or invalid responses and retain the reason privately. Duplicate or unknown IDs and malformed rows are errors. `collect` verifies view hashes, removes blind IDs and reduces free transcriptions to the known vocabulary before emitting evidence. A partial panel stays visible but cannot be scored.
5. **Replay.** `score` requires all slots and accepts only allowlisted evidence fields. Successful attempts add native square side `size`, view `sha256` and a `reviews` object mapping judge ID to six observations. `images` contains verdicts only for complete panels. `models` reports coverage, successful latency, repeated-view diagnostics and common-block tallies. A null `matched` means no comparison, **not** a score of zero.

Inspect any public export separately. Only vetted text-to-image views and sanitized evidence belong in `reports/v2/`. No private map, raw logs, unreviewed response strings, provider URLs with query parameters, account or billing details, local paths, keys, third-party artwork or derived edits. See the [runbook](RUNBOOK.md).
