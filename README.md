# GMI Cloud image model benchmark: run 01

A static technical report on how nine image models handled four locked prompts on GMI Cloud. Three AI judges scored 69 outputs blind, without seeing which model made them. Report v1.1.

## Contents of the report

1. Summary, with key figures
2. Models and routes
3. Test design
4. Method: generation, blind judging, and the poster text audit
5. Overall results
6. Results by test
7. Results by model
8. Cost
9. Latency
10. Judge panel
11. Limitations

The appendix covers run settings, token use, judge instructions, data downloads, and method references.

## Files

- `index.html`: The report. Static tables are generated from the files in `data/`.
- `assets/styles.css`: Page layout, type, tables, and the contents rail.
- `assets/toc.js`: Highlights the current section in the contents and opens appendix entries when linked.
- `assets/app.js`, `assets/ops.js`, `assets/app.css`, and `assets/ops.css`: Charts, image grids, and model profiles that fill the empty figure mounts in `index.html`.
- `assets/images/`: All 54 text-to-image outputs and an archived first-attempt poster grid.
- `data/`: Benchmark summary, per-image scores, judge token counts, model roster, and the browser data bundle (`report-data.js`).

No build step is needed to view the report. Google Fonts is optional.

## Rebuilding the page

`index.html` is generated from `tools/index.template.html` and the files in `data/`. Edit the template, not `index.html`, then run:

```bash
python3 tools/build.py .
python3 tools/validate.py .
```

`build.py` fills in every table, prompt, check list, figure and table number, and the contents list. `validate.py` checks structure, links, mounts, and style rules.

The edit scores are public, but the source artwork and 15 edit outputs are not. Prices are GMI Cloud list prices before discounts and exclude judge costs.

## Local preview

Open `index.html` in a browser or run a static server from the report directory:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`.

## Hosting on GitHub Pages

In the repository's Pages settings, choose **Deploy from a branch** and select `main` and `/ (root)`. `.nojekyll` lets GitHub serve the report and data directly.
