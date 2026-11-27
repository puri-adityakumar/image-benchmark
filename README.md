# GMI Cloud Image Model Benchmark (Run-01) — Technical White Paper

Static, zero-build GitHub Pages white paper evaluating nine recently available image-generation models routed through **GMI Cloud** across four locked prompts, three independent attempts per prompt, and a blinded three-judge vision panel.

## What is inside

- `index.html`: Standalone Artificial Analysis-style technical white paper with interactive charts, sortable scorecard, 24-check diagnostic heatmap, 54-image text-to-image gallery with lightbox judge evidence, exact prompts, verbatim judge instructions, and exact judge token accounting.
- `assets/styles.css` & `assets/app.js`: Pure HTML/CSS/SVG/JS implementation with zero build step and zero external runtime dependencies.
- `assets/images/`: Web-optimized JPEGs for all 54 text-to-image originals (18 Moonlit Valley, 18 Midnight Espresso, 18 After the Rain) plus the blind A–F first-attempt poster grid.
- `data/`: Sanitized research exports (`benchmark-summary.json`, `per-image-scores.json`, `judge-tokens.json`, `model-roster.csv`, and `report-data.js`).

## Privacy and asset rights scope

- All local filesystem paths, session identifiers, signed upload URLs, API keys, GMI request identifiers, and internal credit counters are excluded.
- Scores and judge findings for the fourth prompt (**Sunfire to Ice**, a restricted reference-image edit) are included in full, while the supplied reference artwork and 15 edit outputs are omitted from the public image gallery to respect third-party artwork rights.
- Prices reflect GMI Cloud list prices before organization discounts and exclude judge LLM token costs.

## Local preview

Open `index.html` directly in any browser, or run a local static server:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`.

## Hosting on GitHub Pages

1. Push this directory to a GitHub repository.
2. Go to **Settings -> Pages -> Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`.
3. `.nojekyll` is already included so static files and `data/` exports serve directly without a Jekyll build.
