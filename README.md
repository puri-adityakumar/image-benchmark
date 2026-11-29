# Nine image models on GMI Cloud, judged blind

A static report on how nine image models handled four prompts on GMI Cloud. Three AI judges scored 69 outputs without seeing which model made them.

- `index.html`: Report, scorecard, prompts, method, and data downloads.
- `assets/styles.css`, `assets/app.css`, and `assets/app.js`: Page styles and interactive charts, image strips, and the 24-check matrix. No build step; Google Fonts is optional.
- `assets/images/`: All 54 text-to-image outputs and an archived first-attempt poster grid.
- `data/`: Benchmark summary, per-image scores, judge token counts, model roster, and the browser data bundle.

The edit scores are public, but the source artwork and 15 edit outputs are not. Prices are GMI Cloud list prices before discounts and exclude judge costs.

## Local preview

Open `index.html` in a browser or run a static server from the report directory:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`.

## Hosting on GitHub Pages

In the repository's Pages settings, choose **Deploy from a branch** and select `main` and `/ (root)`. `.nojekyll` lets GitHub serve the report and data directly.
