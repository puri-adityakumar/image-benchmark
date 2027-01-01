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

## P2 · post-pilot recheck, 29 December 2026 UTC

We saw P1 before freezing the [replacement protocol](../../pipeline/benchmarks/panel-2.md) in `7a72b1691727cf586b5376b9ed791cd5fb66b1b8`. This is not the original preregistration. Hy4.1 Flash on Featherless passed all three [synthetic transport and vocabulary probes](probes/) in order. These check compliance, not vision accuracy. No fallback was used. Hy received every original judge JPEG exactly once and returned 131 valid reviews with no retries. No image was regenerated. P2 removes **every** Reka response and preserves all 521 other reviews and all three gaps. The [supplement](data/p2/supplement.json) holds only the new observations.

P2 has 652/655 valid reviews, **128 fully reviewed images**, and 497/768 unanimous check verdicts. Only two verdicts changed across the 114 checks with complete panels in both runs: the gull's perch on `flux.piers.2.a` and `flux.piers.3.a`. The main difference is the new coverage.

| Generator | P2 reviewed images | Switches, all five | Perfect, all five | Switches, delivery subset | Perfect, delivery subset |
| --- | ---: | ---: | ---: | ---: | ---: |
| FLUX.1 Dev | 30 | 1/3 | 1/3 | 3/13 | 3/13 |
| Ideogram 4 FP8 | 10 | 2/3 | 1/3 | Not eligible | Not eligible |
| Krea 2 Turbo | 29 | 1/3 | 1/3 | 4/13 | 4/13 |
| Qwen-Image | 30 | 3/3 | 3/3 | 7/13 | 6/13 |
| Stable Diffusion 3 Medium | 29 | 1/3 | 1/3 | 2/13 | 2/13 |

- **All five routes:** only `couriers.2`, `tower.2` and `tower.3` match. All five passed the scarf switch. Only three of the ten tower switches passed. Two of three shared pairs test the same scene. On `tower.3`, Ideogram moved the dark window correctly but drew four windows instead of three in [A](assets/full/ideogram.tower.3.a.jpg) and [B](assets/full/ideogram.tower.3.b.jpg). That’s a switch, not a perfect pair.
- **Secondary, complete delivery:** all four models with 30 delivered images share 13 pairs. The two missing ferry blocks are `piers.1` and `piers.2`. There is no weighting for unequal scene coverage. Krea and Qwen each passed 137/156 individual checks, but Krea passed 4 switches and 102/104 controls versus Qwen’s 7 switches and 96/104 controls. In [Qwen A](assets/full/qwen.piers.3.a.jpg) and [B](assets/full/qwen.piers.3.b.jpg), both codes change correctly but the gull stands on the sign, not the clock.
- **Judge caveat:** 29/52 switches in that secondary subset contain at least one changed fact with a 3–2 split. [Krea B, first boat pair](assets/full/krea.boats.1.b.jpg) appears to show the requested four left lanterns. The five counts were 5, 3, 4, 3 and 4. The recorded verdict is a failure because only two matched the key. Do not interpret the panel's 0/12 lantern switches as proof that no generator drew the correct counts. We do not overwrite the votes.

The [two P2 slices](data/p2/summary.json) overlap. Do **not** sum them, compare their rates directly, or treat P2 as independent replication. Five authored scenes are not a general ranking. Route refusals and missing panels are not zeroes.

```bash
python3 -m pipeline.panel2 reports/v2/data/p1/evidence.json \
  --supplement reports/v2/data/p2/supplement.json | cmp - reports/v2/data/p2/summary.json
python3 -m reports.v2.tools.build --check
python3 -m unittest discover -s pipeline/tests -p 'test_*.py' -v
python3 -m http.server 8765 --directory reports
```

Open `http://localhost:8765/v2/` to switch between panels, scenes and seeds, inspect every check and save labeled PNGs for a single pair or all five generators. A five-model sheet shows refusals explicitly. Rebuild the page after template edits with `python3 -m reports.v2.tools.build`. The report reads only its own local data and images at runtime. Use Python 3.12 and Pillow 11.3 or newer with AVIF support for the media checks.

## Exploratory sections, not additional votes

[Decision 004](../../docs/decisions/004-site-and-research.md) separates this public subset from the panel. [Study data](data/study.json) contains the displayed roster, exact prompts, delivery status, successful latency in milliseconds, recorded list tariffs where available, reader checks and single-view observations. A slot joins a short model key to the prompt key. The `images` map gives SHA-256 for each 720 px AVIF under `assets/study/`, including reference drawings A and B. These display copies are not the 1024 px judge views. The study is a frozen export; original provider containers are deliberately not part of the build.

The additional text examples cover `couriers.2`, `tower.2`, `tower.3` and `piers.3` only. Attempts 2 and 3 request seeds 59041 and 82763. The displayed subset has 66 images out of 72 planned slots. No review, failed review or estimated score is attached to these examples. A request error, a safety refusal, an unretrieved file and a request never sent are distinct from a quality failure.

The cabin subset contains 88 images: 14 edits, eight image-guided remakes and 66 text-only generations. Each workflow requested seed 38117; equal seeds do not imply equal randomness. The separate reader Hy4.1 Flash read six facts per reference and interpreted four text-only rules. Its `look` and `rule` fields record agreement with the keys, not a generation model’s internal understanding.

- `editAc`, `editBc`, `editAt`, `editBt` target the circle or triangle on A or B, respectively. The expected yellow sides are left, right, right, left. Inspect the target and the opposite blue body separately. The four intended crossings require both badge choices and both drawings.
- `direct` uses the drawing and the paper instruction. `oracle` supplies a written description; `relay` uses the independent reader’s literal caption. `blind` receives neither image nor description and is counted once per generator.
- Eight anchors are car count, the lower side, both badges, both pane counts, sun side and tree count. Remakes add the two blue bodies. Raised edges and shadows are observed separately. `other` means a visible mismatch or absence; `unsure` means ambiguous. All these observations come from a single inspection per image. Different checkpoints handled image and text workflows.

`pipeline/tests/test_public_study.py` validates delivered files and gaps, checks the extra prompts against the frozen suite, recomputes the descriptive edit and recreation findings from the exported observations, and checks every derivative’s digest, dimensions, format and metadata. It does not regenerate or rejudge images.
