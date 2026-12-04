# Decision 002: Standalone, harness-free benchmark pipeline

## Why the pipeline should not require an agent harness

Run 01 (`pipeline/run-01/`) proved the rubric and blind judging workflow, but two parts were tied to Factory:

1. `gmi-runner.js` and `gmi-reconcile.js` ran inside Factory Script via the `gmi-cloud` MCP server.
2. `judge.py` invoked the `droid exec` CLI with `.factory/droids/`.

A public benchmark should be its own deterministic harness. Anyone should be able to clone this repo, export API keys, and run the exact same steps on a laptop, in CI, or inside a sandbox such as AgentBox V2. An agent or sandbox can still orchestrate a run (trigger the CLI, verify outputs, open a PR), but the scoring pipeline itself should stay plain, repeatable code.

## Target architecture (`pipeline/bench/`)

Split the pipeline into a **vendor-free core** and small **pluggable adapters**:

```text
pipeline/
├── benchmarks/
│   └── v1.json                   # Locked prompts, checks, model roster, judge panel
├── bench/
│   ├── cli.py                    # Single entry point: generate, blind, judge, ocr, score, export
│   ├── core/
│   │   ├── blind.py              # Deterministic blind IDs, shuffled batches, >4 MB JPEG judge view
│   │   ├── consensus.py          # 2-of-3 voting rule, unresolved handling, validation
│   │   ├── ocr.py                # Optional Tesseract exact-text audit
│   │   └── export.py             # Produces report JSON/CSV for reports/vN/data/
│   ├── providers/
│   │   ├── base.py               # ImageProvider protocol: generate(model, prompt, params) -> Result
│   │   └── gmi_http.py           # Standalone GMI Cloud REST adapter (uses GMI_API_KEY)
│   └── judges/
│       ├── base.py               # VisionJudge protocol: score_batch(rubric, images) -> Votes
│       ├── api.py                # Direct vision API adapter (OpenAI, Gemini, Anthropic, or OpenAI-compatible)
│       └── droid.py              # Optional Factory droid adapter for parity with run 01
└── tests/
    └── test_pipeline.py          # Offline unit tests with mocked provider and judge adapters
```

## CLI contract

```bash
# 1. Estimate or run generation for one model or the full roster
python3 -m bench generate --config benchmarks/v1.json --run run-02 --only new-model

# 2. Blind images into shuffled batches
python3 -m bench blind --config benchmarks/v1.json --run run-02

# 3. Run the three independent vision judges
python3 -m bench judge --config benchmarks/v1.json --run run-02 --workers 3

# 4. Run OCR audit, validate 100% panel coverage, and compute scores
python3 -m bench score --config benchmarks/v1.json --run run-02

# 5. Export sanitized JSON/CSV + web JPEGs into reports/v1/
python3 -m bench export --run run-02 --report-dir reports/v1
```

## Environment variables (never committed)

- `GMI_API_KEY`: GMI Cloud API key for image generation.
- Judge credentials: `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` (or a single OpenAI-compatible gateway URL and key when running all judges via one endpoint).

## Running in AgentBox V2 or any sandbox

Because the CLI only needs Python 3, standard HTTP libraries, Pillow, and environment variables, running inside AgentBox V2 becomes a thin wrapper: clone repo, inject keys, run the five CLI steps above, rebuild and validate `reports/v1/`, and open a pull request.
