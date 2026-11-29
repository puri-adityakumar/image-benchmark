(() => {
  "use strict";

  const summary = window.BENCHMARK_SUMMARY;
  const images = window.PER_IMAGE_SCORES;
  if (!summary || !images) return;

  const models = summary.models.filter(model => model.images_scored > 0);
  const modelsById = Object.fromEntries(models.map(model => [model.id, model]));
  const testsById = Object.fromEntries(summary.tests.map(test => [test.id, test]));
  const modelOrder = ["flare", "banana21", "sunburst", "bananapro", "seedream", "hy"];
  const shortNames = {
    flare: "Flare",
    banana21: "Nano Banana 2.1",
    sunburst: "Sunburst",
    bananapro: "Nano Banana Pro",
    seedream: "Seedream 5.0",
    hy: "Hy 3.5",
  };
  const shortChecks = {
    landscape: ["S-curve river", "stone arch", "one tiny cottage", "moon behind cloud", "texture and haze", "no people or text"],
    poster: ["headline and subtitle", "silver pot on right", "menu left of pot", "date and address", "cream and cobalt", "no extra text"],
    photo: ["one emerald bottle", "low liquid line", "droplets on glass", "wet slate reflection", "light from left", "angle and no props"],
  };
  const judges = [
    ["gpt-6.2-sol", "Sol"],
    ["gemini-4-neon", "Neon"],
    ["claude-opus-5-5", "Opus"],
  ];
  const verdicts = { pass: "Pass", fail: "Fail", unsure: "Unclear" };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const shortName = model => shortNames[model.id] ?? model.name;
  const testName = test => test.name.slice(0, 1) + test.name.slice(1).toLowerCase();
  const seconds = value => `${value.toFixed(1)} s`;

  function text(x, y, value, classes = "", anchor = "start") {
    return `<text x="${x}" y="${y}" class="${classes}" text-anchor="${anchor}">${esc(value)}</text>`;
  }

  function line(x1, y1, x2, y2, classes) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${classes}"/>`;
  }

  function svg(width, height, label, description, contents) {
    return `<svg class="rb-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">
      <title>${esc(label)}</title><desc>${esc(description)}</desc>${contents}
    </svg>`;
  }

  function viewControls(parent, label, options, onChange, prefix = "") {
    const controls = document.createElement("div");
    controls.className = "rb-views";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", label);
    if (prefix) {
      controls.classList.add("rb-attempts");
      const heading = document.createElement("span");
      heading.className = "rb-muted";
      heading.setAttribute("aria-hidden", "true");
      heading.textContent = prefix;
      controls.append(heading);
    }
    const buttons = options.map(([key, name], i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "rb-view";
      button.textContent = name;
      if (prefix) button.setAttribute("aria-label", `${prefix} ${name}`);
      button.setAttribute("aria-pressed", String(i === 0));
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
        onChange(key);
      });
      controls.append(button);
      return button;
    });
    parent.append(controls);
  }

  function mountChart(id, render) {
    const mount = document.getElementById(id);
    if (!mount) return;
    let lastWidth;
    const plot = document.createElement("div");
    plot.className = "rb-plot";
    const draw = () => {
      const width = Math.round(plot.getBoundingClientRect().width) || 320;
      if (width === lastWidth) return;
      lastWidth = width;
      plot.innerHTML = render(width);
    };
    mount.append(plot);
    draw();
    new ResizeObserver(draw).observe(plot);
  }

  // Offsets keep each direct label clear of the neighboring points.
  const costLabels = {
    flare: [10, -7, "start"],
    banana21: [-9, -14, "end"],
    sunburst: [10, 3, "start"],
    bananapro: [-9, 20, "end"],
    seedream: [7, -10, "start"],
    hy: [10, 4, "start"],
  };

  function costChart(width) {
    const left = 45;
    const right = width - 21;
    const top = 36;
    const bottom = 307;
    const x = price => left + price / 0.14 * (right - left);
    const y = pct => top + (100 - pct) / 35 * (bottom - top);
    const plotTicks = width < 440 ? [0, 0.04, 0.08, 0.12] : [0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.12, 0.14];
    let contents = text(0, 13, "Pass rate", "rb-muted") + line(left, bottom, right, bottom, "rb-axis");
    for (const pct of [70, 80, 90, 100]) {
      contents += line(left, y(pct), right, y(pct), "rb-rule");
      contents += text(left - 8, y(pct) + 4, `${pct}%`, "rb-muted", "end");
    }
    for (const price of plotTicks) {
      contents += line(x(price), bottom, x(price), bottom + 4, "rb-axis");
      contents += text(x(price), bottom + 19, price === 0 ? "$0" : `$${price.toFixed(2)}`, "rb-muted", "middle");
    }
    contents += text((left + right) / 2, bottom + 41, "List price per image", "rb-muted", "middle");

    const values = [];
    for (const model of models) {
      if (model.t2i_pct == null) continue;
      const price = model.list_price_t2i_usd;
      const [dx, dy, anchor] = costLabels[model.id];
      const px = x(price);
      const py = y(model.t2i_pct);
      const description = `${model.name}: $${price.toFixed(4)}, ${model.t2i_pct.toFixed(1)}%.`;
      contents += `<g><title>${esc(description)}</title><circle class="rb-cost-dot" cx="${px}" cy="${py}" r="4.6"/>
        ${text(px + dx, py + dy, shortName(model), "rb-cost-label", anchor)}
      </g>`;
      values.push(description);
    }
    return svg(width, bottom + 47, "Text-to-image pass rate and list price per image", values.join(" "), contents);
  }

  // Spread calls that would obscure one another without changing their x position.
  function dotLane(x, dots) {
    const lanes = [0, -6, 6, -12, 12];
    let lane = 0;
    let mostSpace = -1;
    for (const offset of lanes) {
      const distance = Math.min(...dots.map(dot => Math.hypot(dot.x - x, dot.offset - offset)));
      if (distance >= 7) return offset;
      if (distance > mostSpace) {
        lane = offset;
        mostSpace = distance;
      }
    }
    return lane;
  }

  function speedChart(width) {
    const compact = width < 540;
    const left = compact ? 112 : 172;
    const right = width - 18;
    const rowHeight = 48;
    const firstRow = 47;
    const rows = [...models].sort((a, b) => a.median_seconds - b.median_seconds);
    const axisY = firstRow + (rows.length - 1) * rowHeight + 25;
    const x = value => left + value / 90 * (right - left);
    const keyX = right - 74;
    let contents = `<circle class="rb-call-hollow" cx="${keyX}" cy="10" r="3.5"/>`
      + text(keyX + 9, 14, "under 3 s", "rb-muted")
      + line(left, axisY, right, axisY, "rb-axis");

    const values = rows.map((model, i) => {
      const y = firstRow + i * rowHeight;
      const name = compact ? shortName(model) : model.name;
      contents += text(0, y + 4, name, "rb-chart-name rb-speed-label");
      const dots = [];
      for (const elapsed of model.all_latencies) {
        const px = x(elapsed);
        const offset = dotLane(px, dots);
        dots.push({ x: px, offset });
        const classes = elapsed < 3 ? "rb-call-hollow" : "rb-call";
        contents += `<circle class="rb-speed-dot ${classes}" cx="${px}" cy="${y + offset}" r="3.5">
          <title>${seconds(elapsed)}</title></circle>`;
      }
      const median = x(model.median_seconds);
      const duration = seconds(model.median_seconds);
      contents += line(median, y - 10, median, y + 10, "rb-median");
      contents += text(median + 6, y - 20, duration, "rb-chart-count rb-speed-label");
      return `${model.name}: median ${duration}, ${dots.length} timed calls.`;
    });

    for (const tick of compact ? [0, 30, 60, 90] : [0, 15, 30, 45, 60, 75, 90]) {
      contents += line(x(tick), axisY, x(tick), axisY + 4, "rb-axis");
      contents += text(x(tick), axisY + 19, `${tick} s`, "rb-muted", "middle");
    }
    return svg(width, axisY + 24, "Observed time per call", values.join(" "), contents);
  }

  function createLightbox() {
    const dialog = document.createElement("dialog");
    dialog.className = "rb-lightbox";
    dialog.setAttribute("aria-labelledby", "rb-lightbox-name");
    dialog.innerHTML = `
      <div class="rb-lightbox-controls">
        <button type="button" data-direction="-1">Previous</button>
        <button type="button" data-direction="1">Next</button>
        <button type="button" class="rb-lightbox-close" autofocus>Close</button>
      </div>
      <div class="rb-lightbox-content">
        <div class="rb-lightbox-image"><img alt=""></div>
        <div class="rb-lightbox-panel"></div>
      </div>`;
    document.body.append(dialog);

    const fullImage = dialog.querySelector("img");
    const panel = dialog.querySelector(".rb-lightbox-panel");
    const close = dialog.querySelector(".rb-lightbox-close");
    let tiles = [];
    let index = 0;
    let trigger;

    function draw() {
      const item = tiles[index];
      const model = modelsById[item.model];
      const test = testsById[item.test];
      const timing = item.observed_seconds == null ? "Time unavailable" : seconds(item.observed_seconds);
      const meta = [model.owner, testName(test), `Attempt ${item.attempt}`, `${item.width} × ${item.height} px`, timing];

      fullImage.alt = `${testName(test)} by ${model.name}, attempt ${item.attempt}`;
      fullImage.src = `./${item.image_full}`;
      panel.innerHTML = `
        <h2 id="rb-lightbox-name">${esc(model.name)}</h2>
        <p class="rb-lightbox-meta">${esc(meta.join(" · "))}</p>
        ${test.checks.map((check, i) => {
          const verdict = item.checks[i];
          const evidence = judges.map(([id, name]) => {
            const review = item.judges[id];
            const vote = review?.checks[i];
            return `<li>${name} · ${esc(verdicts[vote]?.toLowerCase() ?? "n/a")} · ${esc(review?.evidence[i] ?? "No evidence recorded")}</li>`;
          }).join("");
          return `<details class="rb-check">
            <summary><span class="rb-verdict-${verdict}">${verdicts[verdict]}</span> ${esc(check.label)}</summary>
            <ul>${evidence}</ul>
          </details>`;
        }).join("")}
        ${item.test === "poster" ? `<details class="rb-check">
          <summary>Text read by OCR</summary>
          <pre>${esc(item.ocr_excerpt?.join("\n") || "No text read")}</pre>
        </details>` : ""}`;
      panel.scrollTop = 0;
      dialog.scrollTop = 0;
    }

    function move(direction) {
      index = (index + direction + tiles.length) % tiles.length;
      draw();
    }

    function dismiss() {
      dialog.close();
      document.body.classList.remove("rb-lightbox-open");
      trigger?.focus({ preventScroll: true });
    }

    dialog.querySelectorAll("[data-direction]").forEach(button => {
      button.addEventListener("click", () => move(Number(button.dataset.direction)));
    });
    close.addEventListener("click", dismiss);
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dismiss();
    });
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      dismiss();
    });
    dialog.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const focusedInPanel = panel.contains(document.activeElement);
      move(event.key === "ArrowRight" ? 1 : -1);
      if (focusedInPanel) close.focus();
    });

    return (items, start, button) => {
      tiles = items;
      index = start;
      trigger = button;
      draw();
      dialog.showModal();
      document.body.classList.add("rb-lightbox-open");
    };
  }

  function mountStrip(mount, test, openLightbox) {
    const grid = document.createElement("div");
    grid.className = "rb-strip-grid";

    function draw(attempt) {
      const forAttempt = new Map(images.filter(item => item.test === test && item.attempt === attempt
        && item.image_thumb && item.image_full).map(item => [item.model, item]));
      const tiles = modelOrder.map(id => forAttempt.get(id)).filter(Boolean);
      grid.replaceChildren(...tiles.map((item, index) => {
        const name = shortName(modelsById[item.model]);
        const notes = [["fail", "Missed"], ["unsure", "Unclear"]].flatMap(([value, label]) => {
          const checks = shortChecks[test].filter((_, i) => item.checks[i] === value);
          return checks.length ? [`<span>${label}: ${esc(checks.join(", "))}</span>`] : [];
        });
        const button = document.createElement("button");
        button.type = "button";
        button.className = "rb-tile";
        button.setAttribute("aria-haspopup", "dialog");
        button.innerHTML = `<img src="./${esc(item.image_thumb)}" alt="" loading="lazy" width="360" height="360">
          <span class="rb-tile-caption">
            <span>${esc(name)}</span><span class="rb-muted">${item.pass_count}/${item.checks.length}</span>
          </span>
          ${notes.length ? `<span class="rb-tile-notes">${notes.join("")}</span>` : ""}`;
        button.addEventListener("click", () => openLightbox(tiles, index, button));
        return button;
      }));
    }

    viewControls(mount, "Attempt", [[1, "1"], [2, "2"], [3, "3"]], draw, "Attempt");
    mount.append(grid);
    draw(1);
  }

  function matrixCell(pass, total, unsure) {
    if (!total) return `<td class="rb-muted">n/a</td>`;
    const classes = pass === total ? "rb-muted" : pass * 3 >= total * 2 ? "rb-verdict-unsure" : "rb-verdict-fail";
    const unresolved = unsure ? `<span aria-label="Unresolved vote">?</span>` : "";
    return `<td class="${classes}">${pass}/${total}${unresolved}</td>`;
  }

  function mountMatrix() {
    const mount = document.getElementById("matrix");
    if (!mount) return;
    const ids = modelOrder.filter(id => modelsById[id]);
    mount.innerHTML = `<div class="rb-matrix-scroll" role="region" aria-label="Scores by check" tabindex="0">
      <table class="rb-matrix">
        <thead><tr><th scope="col">Check</th>
          ${ids.map(id => `<th scope="col">${esc(shortName(modelsById[id]))}</th>`).join("")}
          <th scope="col">All</th>
        </tr></thead>
        ${summary.tests.map(test => `<tbody>
          <tr class="rb-matrix-group"><th scope="rowgroup" colspan="${ids.length + 2}">${esc(testName(test))}</th></tr>
          ${test.checks.map(check => `<tr class="rb-matrix-check">
            <th scope="row">${esc(check.label)}</th>
            ${ids.map(id => {
              const item = check.by_model[id];
              return matrixCell(item?.pass, item?.total, item?.unsure);
            }).join("")}
            ${matrixCell(check.total_pass, check.total_attempts, check.total_unsure)}
          </tr>`).join("")}
        </tbody>`).join("")}
      </table>
    </div>`;
  }

  function init() {
    mountChart("chart-cost", costChart);
    mountChart("chart-speed", speedChart);
    let openLightbox;
    for (const test of Object.keys(shortChecks)) {
      const mount = document.getElementById(`strip-${test}`);
      if (!mount) continue;
      openLightbox ??= createLightbox();
      mountStrip(mount, test, openLightbox);
    }
    mountMatrix();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
