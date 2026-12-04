# Benchmark pipeline

## Current state

- `run-01/` holds the exact public-safe configuration, blind judge prompts, scripts, and unit tests used to produce `reports/v1/` (v1.0). It is archived here for transparency and auditability.
- Note on `run-01/`: generation used Factory Script with the GMI Cloud MCP server (`gmi-runner.js`), and judging used Factory's `droid exec` CLI (`judge.py`).

## Next milestone: standalone pipeline

To make the benchmark runnable from any machine, CI job, or sandbox (such as AgentBox V2) without requiring Factory, the next phase replaces those two Factory-specific edges with plain HTTP/API adapters while keeping the exact same blinding, rubric, and 2-of-3 consensus core.

See `docs/decisions/002-standalone-pipeline.md` for the full design and `pipeline/RUNBOOK.md` for the operational workflow.
