# Decision 001: Versioning, provider scope, and media layout

## Benchmark identity and provider note

This project is **Image Benchmark**, a prompt-adherence benchmark for image generation models.

- **Image generation provider:** all image models are run through **GMI Cloud**. Route timeouts or HTTP errors are recorded separately as route failures, never as image quality failures.
- **Scope:** scores measure checklist adherence on locked prompts, not general aesthetics.

## Semantic versioning for reports

- **Minor version bump (`v1.0` -> `v1.1` -> `v1.2`):**
  - Triggered when a new model is added, or when a previously blocked route is re-tested and produces images, using the exact same locked prompts, checks, and scoring rules.
  - Applied inside the current major directory (`reports/v1/`) with a Git release tag (`v1.0`, `v1.1`) and a changelog entry. Updating in place avoids duplicating unchanged model images across every minor release.
- **Major version bump (`v1` -> `v2`):**
  - Triggered when any prompt changes, a test is added or removed, checks are modified, or the scoring/consensus rule changes.
  - The prior major version (`reports/v1/`) stays frozen permanently. A new self-contained directory (`reports/v2/`) is opened so scores from different rubrics are never mixed.

## Media and privacy layout

- **No global `assets/` directory:** every report version keeps its own CSS, scripts, data, and images under `reports/vN/`. Every blog article keeps its own images under `docs/blog/<slug>/`.
- **Private files never enter Git:** third-party edit source artwork, edit outputs derived from it, raw unredacted logs, and API keys are gitignored.
