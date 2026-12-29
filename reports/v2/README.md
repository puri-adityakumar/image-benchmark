# Image Benchmark v2.0 · the switch test

**Unreleased Hugging Face Inference Providers pilot.** Not a GMI Cloud run, ranking or comparison with v1.0. [Decision 003](../../docs/decisions/003-paired-adherence.md) explains the research and major-version boundary; [the run plan](../../pipeline/benchmarks/README.md) documents the fixed tasks. Panel IDs P1 and P2 refer to the same images under different evaluators, not Git tags or minor versions.

## P1 · original, 29 December 2026 UTC

The suite and study were frozen in `e4711e6424781865455ff3c7791f9fde5a38f567`. All 150 requests ran once. Of 131 delivered images, only **19** had all five reviews. The only pair shared by the three eligible routes was `couriers.1` (seed 18473). FLUX.1 Dev, Krea 2 Turbo and Qwen-Image passed 12/12 there. SD3 and Ideogram had no fully reviewed pair. One example is not a leaderboard.

| Generator | Delivered | Valid reviews | Scored images | Complete pairs | Median successful ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| FLUX.1 Dev | 30/30 | 126 | 6 | 2 | 4306 |
| Ideogram 4 FP8 | 11/30 | 44 | 1 | 0 | 8959 |
| Krea 2 Turbo | 30/30 | 124 | 5 | 1 | 3891.5 |
| Qwen-Image | 30/30 | 125 | 5 | 2 | 6998.5 |
| Stable Diffusion 3 Medium | 30/30 | 121 | 2 | 0 | 6802 |

Ideogram returned 19 safety refusals: all six boat and six hoop attempts, four courier and three pier attempts. These are **coverage gaps**, not failures of image quality. All 131 distinct returned images are included, not just those with five reviews. [`assets/full/`](assets/full/) contains the metadata-free 1024² JPEGs that judges saw, with SHA-256 values in [P1 evidence](data/p1/evidence.json). Qwen returned 1328² natively; all others were 1024². [`assets/thumb/`](assets/thumb/) contains only 480² display derivatives.

All five judges passed a neutral JSON probe. After 655 initial reviews and 11 retries, 540 valid rows remained. Reka supplied valid observations for 14/26 couriers, 5/27 piers, and **none** of the other 78 views. Two Llama rows and one Qwen-VL row were also missing. Of 114 checks with a full panel, 34 verdicts were unanimous. [Original coverage](data/p1/coverage.json) and [unaltered summary](data/p1/summary.json) record the denominators.

The generation **list estimate** is $2.955 for delivered images: $0.750 FLUX, $0.165 Ideogram, $0.240 Krea, $0.750 Qwen and $1.050 SD3. This assumes one charged megapixel per 1024² fal output. Judge usage at list rates adds approximately $0.109 including probes and retries with usage. These are estimates, not invoices. No payment details or raw logs are included.

From the repository root, replay P1 without provider access:

```bash
python3 -m pipeline.bench --suite pipeline/benchmarks/v2.json \
  --study pipeline/benchmarks/v2-hf.json score reports/v2/data/p1/evidence.json \
  | cmp - reports/v2/data/p1/summary.json
```
