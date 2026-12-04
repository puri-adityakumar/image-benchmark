# Image Benchmark

Versioned technical benchmark measuring prompt adherence, cost, and latency across image generation models. All image generation models in this benchmark are served through **GMI Cloud**.

## Repository layout

Each report version and each blog post keeps its own images and data inside its own folder. There is no shared top-level `assets/` directory.

```text
image-benchmark/
├── reports/                      # Public static site deployed to GitHub Pages
│   ├── index.html                # Version index
│   └── v1/                       # Major version 1 report (self-contained HTML, data, images, build tools)
├── docs/
│   ├── decisions/                # Versioning rules, scope notes, pipeline architecture
│   └── blog/                     # Narrative articles for Medium, X, etc. (one folder per post with its own images)
└── pipeline/
    ├── README.md                 # Current archive vs standalone pipeline roadmap
    ├── RUNBOOK.md                # Step-by-step guide to add models (v1.x) or new tests (v2.0)
    └── run-01/                   # Archived run-01 config, blind judge prompts, scripts, and unit tests
```

## Versioning

- **Minor bump (`v1.0` -> `v1.1`):** a new model is added, or a previously blocked model succeeds, against the same locked prompts and checks. Updated inside `reports/v1/` and tagged in Git.
- **Major bump (`v1` -> `v2`):** prompts, checks, or scoring rules change. `reports/v1/` stays frozen and a new `reports/v2/` directory is created.

See `docs/decisions/001-versioning-and-scope.md` for full rules.

## Previewing the reports locally

```bash
python3 -m http.server 8765 --directory reports
```

Then open `http://localhost:8765` (version index) or `http://localhost:8765/v1/` (v1.0 report).

## Rebuilding and validating v1

`reports/v1/index.html` is generated from `reports/v1/tools/index.template.html` and the files in `reports/v1/data/`. Edit the template or data, then run:

```bash
python3 reports/v1/tools/build.py reports/v1
python3 reports/v1/tools/validate.py reports/v1
```

## Running pipeline tests

```bash
python3 -m unittest discover -s pipeline/run-01/scripts -p "test_*.py" -v
```

## Privacy and published media

- Public text-to-image outputs (54 images in `v1.0`) and all scored data (including edit scores) are included in `reports/v1/`.
- The third-party edit source artwork, the 15 edit outputs, raw run logs, and provider credentials are kept local and ignored by Git.
- Prices reported are GMI Cloud list prices before discounts and exclude judge LLM token spend.
