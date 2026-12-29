# v2.0-hf-p2 · post-pilot panel recheck

**Frozen after seeing the original pilot's coverage and results, before a replacement judge sees any study image.** This is an exploratory sensitivity analysis, not the original preregistration or a new release. Reka produced valid six-answer rows for 19 of 131 views, including none of the boats, hoop or tower scenes. A generic JSON probe did not catch the loss of entire scene families.

[Decision 001](../../docs/decisions/001-versioning-and-scope.md) requires a new major for a new prompt, check or scoring rule. None changes here. No generator was added or re-tested. `v2.0-hf-p1` and `v2.0-hf-p2` identify **panel revisions within one unreleased pilot**, not release tags. Keep P1's evidence, source views, observations and summary intact. Do not pool scores, rank models or promote this to the GMI release track.

## Selection before scoring

Use the [fixed candidate order and settings](v2-hf-p2.json), [original JSON schema](v2-hf.json), and original judge instructions. Pin the HF provider, one text-then-image message, no tools, isolated contexts. Confirm live support, visual billing, context and rate limits before spending. First try Hy4.1 Flash, then DeepSeek V4.1 Flash 1214 only if the first is unavailable, cannot be bounded or fails a probe. No other provider or model. If neither qualifies, stop.

Each candidate gets at most one request per non-study fixture in order: dots, strips, badges. Stop on its first failed request. To qualify, all three must return a JSON object with only `answers`, exactly six non-empty strings. Constrained answers must exactly equal a listed option, `other` or `unsure`. Transcriptions may be any non-empty string. No trimming, normalization of options, repair, retry, correctness threshold or comparison against expected visual content. This checks transport and option compliance, **not accuracy**. Lock the first qualifying route before sending any study view. Never change it after that, even if its study coverage is poor.

## Replacement and matching

- Reuse every original judge JPEG byte-for-byte, one initial request for **each** of the 131 delivered slots, including those with other missing votes. No new generation or resampling. Shuffle by ascending SHA-256 of `38117:<view sha256>`; the hash and filenames are local only. Use exactly the P1 question text, identical across variants. No generator identity, prompt, keys, earlier observations or metadata in requests.
- Retry only absent or invalid P2 responses, once per view, for the first five such views in that order after initial calls. Retain the first valid response, including any `unsure`. Never retry a valid answer or fill in any P1 gaps. If a safety or cost stop intervenes, label the run partial and report coverage only.
- In a **copy** of P1, drop *every* Reka review. Insert only valid P2 observations; keep the 521 original Gemma, Llama, Nemotron and Qwen-VL observations exactly. Preserve the missing Llama votes at `krea.piers.1.a`, `ideogram.tower.1.b` and missing Qwen-VL vote at `sd3.piers.2.a`. The same six checks, five-review requirement, three-vote consensus, switch, controls and perfect-pair definitions apply. No combining both fifth judges.
- **Primary coverage:** all five planned generators, the strict intersection of fully reviewed A/B pairs across them. At best 3/15 blocks: `couriers.2`, `tower.2`, `tower.3`. Keep all 19 Ideogram refusals visible. Do not expand this cohort's results by dropping a model without a complete block.
- **Secondary, descriptive:** apply the identical intersection rule to **all** generators with 30/30 delivered images: FLUX, Krea, Qwen and SD3. Eligibility depends only on P1 delivery, not scores. At best 13/15 blocks (all except `piers.1` and `piers.2`). Report denominators and exclusions for both. Missing panels are absent, not failures. No aesthetic claim or inference to new prompts.

The two slices overlap. They are not two independent datasets. The expanded slice overweights scenes with more available attempts. Compare within each slice only, and identify changes to the evaluator as a source of uncertainty. Selecting P2 after seeing P1 is itself a limitation.
