![Image benchmark](reports/v1/assets/images/og-image.jpg)

# Image Benchmark

A blind, checklist-driven benchmark testing how well image models follow hard prompts, preserve edits, and balance speed and price.

**[Image benchmark](https://puri-adityakumar.github.io/image-benchmark/)** · **[Original v1.0 report](https://puri-adityakumar.github.io/image-benchmark/v1/)**

**Latest: [the v2.0 switch test](reports/v2/README.md).** Five prompt pairs exchange two details while keeping four controls fixed. The Hugging Face pilot and its separate judge recheck are not a GMI Cloud release or a ranking. The additional examples are unscored, and the reference-image study is exploratory. [Locked cases](pipeline/benchmarks/README.md) · [Method and v1 audit](docs/decisions/003-paired-adherence.md) · [Versions and study boundaries](docs/decisions/004-site-and-research.md)

## Overview

Product demos and vibe-based galleries rarely show whether an image model obeys every detail in a dense prompt, edits only the target region without drifting the rest of an illustration, or justifies its per-image price and wait time. This benchmark measures checklist accuracy, list cost, and end-to-end latency on a fixed set of constrained tasks so builders can compare models on hard requirements rather than cherry-picked aesthetics.

Version 1.0 evaluates **9 image models** across six labs served through [GMI Cloud](https://docs.gmicloud.ai/model-quickstarts/image/about) on **4 locked prompts** and **24 binary yes/no checks** (**69 scored images** from 6 working routes; 3 blocked routes documented transparently). In v1.0, **GPT Image 2.6 Flare** and **Nano Banana 2.1** tied for first at **70 of 72 checks (97.2%)**.

## How v1.0 works

Every image is assigned a random blind ID, shuffled into 12 batches, and scored independently by five read-only vision judges across five labs (GPT-6.2 Astra, Claude Fable 5.2, Gemini 4 Neon, Grok 4.7, and Kimi K3.1 Pro). Three matching votes decide each check; poster text is audited separately with Tesseract OCR.

![Benchmark harness pipeline](reports/v1/assets/images/pipeline-diagram.png)

## Repository layout

```text
reports/         # Static site with the released v1 report and separate v2 pilot
pipeline/run-01/ # Locked prompts, 5-judge blind runner, exporter, and unit tests
pipeline/bench/  # Offline paired benchmark planner, blinding and scoring
pipeline/benchmarks/ # Locked v2 suite and separate pilot panel plans
docs/            # Versioning rules, scope decisions, and narrative blog drafts
```

## Run locally

```bash
# Preview at http://localhost:8765/ (latest), /v1/ or /v2/
python3 -m http.server 8765 --directory reports

# In a Python 3.12 virtual environment, install the AVIF-capable validator
python3 -m pip install 'pillow>=11.3'

# Rebuild and validate reports/v1/index.html
python3 reports/v1/tools/build.py reports/v1
python3 reports/v1/tools/validate.py reports/v1

# Run pipeline unit tests
python3 -m unittest discover -s pipeline/run-01/scripts -p "test_*.py" -v

# Reproduce the pilot report and verify the evidence (no provider credentials)
python3 -m reports.v2.tools.build --check
python3 -m unittest discover -s pipeline/tests -p "test_*.py" -v
```

### Privacy and methodology notes

- All v1 scores and 54 public text-to-image outputs live in `reports/v1/`. The separate pilot keeps all 131 delivered judge views in `reports/v2/`. Its exploratory sections have separate images and records, not extra panel observations.
- The third-party edit source illustration, 15 edit outputs, raw run logs, and credentials stay local and gitignored.
- v1.0 prices reflect GMI Cloud list prices before discounts and exclude judge token spend. The separate v2.0 pilot records downstream provider tariffs, not account charges.

## Author

Built by **Aditya Kumar Puri**

- Portfolio: [adityalogs.xyz](https://adityalogs.xyz)
- X (Twitter): [@adityawaslost](https://x.com/adityawaslost)
- LinkedIn: [linkedin.com/in/puriadityakumar](https://www.linkedin.com/in/puriadityakumar/)
