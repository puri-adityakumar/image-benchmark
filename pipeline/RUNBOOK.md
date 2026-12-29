# Benchmark runbook

Step-by-step workflow for updating **Image Benchmark** when a new image model launches (`v1.x`) or when the rubric changes (`v2.0`).

## Before you start

- Never commit private edit source artwork (`assets/private/`), edit output images, raw run logs (`runs/`), or API keys.
- Decide the version bump first (see `docs/decisions/001-versioning-and-scope.md`):
  - **Same 4 prompts and 24 checks, new model added:** minor bump inside `reports/v1/` (`v1.0` -> `v1.1`).
  - **New prompt, changed checks, or changed scoring rule:** major bump into a new `reports/v2/` folder.

## Historical workflow: adding a new model (`v1.0` -> `v1.1`)

For reference only. Do not modify the archived v1 report or run as part of v2.

1. **Add the model entry** to the locked v1 benchmark config (`pipeline/run-01/benchmark.json` today, or `pipeline/benchmarks/v1.json` once the standalone CLI lands). Do not alter existing prompts or checks.
2. **Pilot check:** run 1 poster and 1 edit attempt on GMI Cloud first to confirm the route is healthy before spending credits on a full run. Record any blocked routes as route failures, not quality failures.
3. **Full generation:** run 3 independent attempts per prompt (1 active request per endpoint at a time). Save every record, including failures and retries.
4. **Blind judging:** assign random IDs, shuffle into batches, and collect independent votes from all 5 judges. Confirm 100% panel coverage (every image scored by all 5 judges).
5. **Score and audit:** tally checks with the published 3-of-5 consensus rule and run the separate Tesseract OCR text audit on posters.
6. **Export into `reports/v1/`:**
   - Update `reports/v1/data/` (`benchmark-summary.json`, `per-image-scores.json`, `judge-tokens.json`, `model-roster.csv`, `report-data.js`).
   - Add web-sized JPEGs (1024x1024 `full/`, 480x480 `thumb/`) for the new model's text-to-image outputs only. Never publish edit images derived from third-party artwork.
   - Update version labels and changelog notes in `reports/v1/tools/index.template.html` and `reports/index.html`.
7. **Rebuild and validate:**
   ```bash
   python3 reports/v1/tools/build.py reports/v1
   python3 reports/v1/tools/validate.py reports/v1
   python3 -m unittest discover -s pipeline/run-01/scripts -p "test_*.py" -v
   ```
8. **Privacy check before pushing:** confirm `git status` shows no private artwork, edit outputs, `.env` files, or local file paths.
9. **Commit, tag, and push:** tag the commit (for example `v1.1`) and push to `main`. GitHub Actions validates and deploys `reports/` to GitHub Pages.

## v2.0 pilot, not a release

1. Follow [Decision 003](../docs/decisions/003-paired-adherence.md). Freeze the paired suite, provider roster, attempts, judge settings and code revision before looking at any output.
2. Use the [offline pipeline](README.md) in a new ignored run directory. Retain every operational failure, missing review and billed request. Do not swap providers silently or reroll poor generations.
3. Verify the panel and matched-block counts, replay the scores, inspect media and review a sanitized export under `reports/v2/`. Keep the pilot clearly separate from GMI scores. Do not tag, deploy or change the latest release for a pilot.

## Release workflow: major version (`v1` -> `v2`)

1. Leave `reports/v1/` untouched (frozen archive).
2. Create a new locked config (`v2.json`) and a fresh `reports/v2/` directory.
3. Run the full GMI model roster against the new rubric so every ranked model in `v2` is scored on identical prompts with complete judge coverage.
4. Only on an approved release, add `v2.0` to the version table in `reports/index.html`, update the "Latest report" link to `./v2/`, record the changelog and tag the release.

## Sandbox automation (AgentBox V2)

Once the standalone CLI (`docs/decisions/002-standalone-pipeline.md`) is implemented, AgentBox V2 runs the exact same steps above in an isolated container:
1. Clone `puri-adityakumar/image-benchmark`.
2. Export `GMI_API_KEY` and judge keys from sandbox secrets.
3. Run `generate` -> `blind` -> `judge` -> `score` -> `export`.
4. Run `build.py`, `validate.py`, and unit tests.
5. Open a PR for review before merging to `main`.
