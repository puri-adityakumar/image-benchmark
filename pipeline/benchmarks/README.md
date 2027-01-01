# v2.0 · The switch test

This is a **text-to-image pilot**, not an edit task. Each model gets ten separate prompts, never a reference image. Two member prompts differ by just one to four words. The question is whether **both** changed facts move with the instruction across **both** images. The other four questions check for collateral mistakes. See [Decision 003](../../docs/decisions/003-paired-adherence.md) for rationale and exact scoring.

| Pair | Switch | Four controls |
| --- | --- | --- |
| Lantern census | Move two lanterns from one boat to the other without changing the total | Boat count, heron's perch, moon side and phase |
| Special delivery | Exchange scarf colors, not the recipients of the key and letter | Character order, key holder, envelope holder, crow's perch |
| Thread the sun | Weave the arrow through the ring the other way | Ring count, arrow direction, feathers, crescent position |
| Last ferry | Exchange two pier codes, not the arrows beside them | Top and bottom arrow directions, clock shape, gull's perch |
| Night shift | Change the exception to “every window glows” | Window count, middle light, ladder side, weather vane |

The [suite](v2.json) is the authority on prompts, options, keys and three attempt seeds. These are authored examples, not samples from a population. As a truncation check, A and B respectively occupy 66/66, 69/69, 65/65, 68/68 and 70/70 tokens with the [reference CLIP tokenizer](https://huggingface.co/openai/clip-vit-base-patch32/blob/main/tokenizer.json) including boundary tokens, without truncation. This does not identify the tokenizers actually used by the hosted models.

## Fixed pilot plan

The [study](v2-hf.json) pins five distinct generators, downstream routes, list rates and judge models on Hugging Face Inference Providers. Use [the offline CLI](../README.md) from the root:

```bash
suite=pipeline/benchmarks/v2.json
study=pipeline/benchmarks/v2-hf.json
run=pipeline/runs/v2-hf
bench() { python3 -m pipeline.bench --suite "$suite" --study "$study" "$@"; }
bench plan
```

- **Generation:** 5 scenes × 2 variants × 3 seeds × 5 generators = 150 planned requests. Use the schedule order, one image at a time, no rerolls or route fallback. A requested seed is not proof of provider determinism. Retain native dimensions because a square request does not fix pixel count. Measure submission to downloaded image, excluding queueing by the local orchestrator. A refusal or declared safety placeholder is a route outcome. Stop a route on a definite access, mapping or pricing failure, or after two consecutive operational failures. Mark remaining slots `not_run`.
- **Judging:** run a non-study transport probe on a neutral fixture first, not an aesthetic calibration. Ask each pinned vision model for the declared JSON schema; if a provider rejects schema mode, test prompt-only JSON once before any study images. Record the chosen transport and hold it fixed per judge. No substitutions based on answers. For each opaque view, pass the image and `input` alone, no model, ID, prompt, targets or comparison image. Use fresh contexts and no tools. Only an invalid or absent review can be tried once more with the same settings, at most five such extra calls per judge. Keep the first valid response, including `unsure`. Never retry a valid observation.
- **Reporting:** 750 planned independent reviews yield at most 900 check decisions. Missing reviews stay missing. Compare on shared complete blocks, not whatever happened to be served for each model. Display attempts in seed order, not by quality. Report repeated-view counts, judge agreement, latency and tariffs separately. One generator and one judge share the Qwen family, so blindness cannot rule out family bias. No unqualified ranking.

The [HF mapping API](https://huggingface.co/docs/inference-providers/hub-api) and [chat router](https://router.huggingface.co/v1/models) describe availability, not guarantees. Tariffs and settings were checked against [FLUX](https://replicate.com/black-forest-labs/flux-dev/api/schema), [Ideogram](https://fal.ai/models/ideogram/v4/api), [Krea](https://fal.ai/models/fal-ai/krea-2/turbo/api), [Qwen](https://replicate.com/qwen/qwen-image/api/schema) and [SD3](https://replicate.com/stability-ai/stable-diffusion-3/api/schema). The two-megapixel planning bound for a 1024² request is conservative, not an observed bill. Verify routes and all-in prices before running. No credentials are required to plan or replay the evidence.
