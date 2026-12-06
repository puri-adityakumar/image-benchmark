(() => {
  "use strict";

  const summary = window.BENCHMARK_SUMMARY;
  const images = window.PER_IMAGE_SCORES;
  if (!summary || !images) return;

  // Image paths in the data are relative to the report root (the folder above assets/), not the page.
  const scriptSrc = document.currentScript?.src;
  const root = scriptSrc ? new URL("../", scriptSrc) : new URL("./", location.href);
  const asset = path => new URL(path, root).href;

  const shortNames = {
    flare: "Flare",
    banana21: "Nano Banana 2.1",
    sunburst: "Sunburst",
    bananapro: "Nano Banana Pro",
    hy: "Hy 3.5",
    seedream: "Seedream 5.0",
  };
  const allModels = Object.fromEntries(summary.models.map(model => [model.id, model]));
  const models = summary.models
    .filter(model => model?.images_scored > 0)
    .sort((a, b) => {
      const ra = a.all_pass != null ? 0 : 1;
      const rb = b.all_pass != null ? 0 : 1;
      if (ra !== rb) return ra - rb;
      return (b.all_pass ?? -1) - (a.all_pass ?? -1) || (b.t2i_pass ?? -1) - (a.t2i_pass ?? -1);
    });
  const testsById = Object.fromEntries(summary.tests.map(test => [test.id, test]));
  const testIds = ["landscape", "poster", "photo", "edit"].filter(id => testsById[id]);
  const testNames = { landscape: "Landscape", poster: "Poster", photo: "Photo", edit: "Edit" };
  const testSwatch = { landscape: "s1", poster: "s2", photo: "s3", edit: "s4" };
  const darkSwatch = new Set(["s1", "s2"]);
  const shortChecks = {
    landscape: ["S-curve river", "stone arch", "one tiny cottage", "moon behind cloud", "texture and haze", "no people or text"],
    poster: ["headline and subtitle", "silver pot on right", "menu left of pot", "date and address", "cream and cobalt", "no extra text"],
    photo: ["one emerald bottle", "low liquid line", "droplets on glass", "wet slate reflection", "light from left", "angle and no props"],
    edit: ["swirls recolored", "hands recolored", "nothing added", "shapes preserved", "face and hair kept", "cloak and framing kept"],
  };
  const judges = (summary.judge_panel?.judges || []).map(judge => [
    judge.model,
    judge.id.slice(0, 1).toUpperCase() + judge.id.slice(1),
  ]);
  const verdicts = { pass: "Pass", fail: "Fail", unsure: "Unsure" };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const shortName = model => shortNames[model.id] ?? model.short ?? model.name;
  const checkName = (test, i) => shortChecks[test]?.[i] ?? testsById[test].checks[i].label;
  const seconds = value => `${value.toFixed(1)} s`;
  const percent = (pass, total) => `${(pass / total * 100).toFixed(1)}%`;
  const score = (pass, total) => `${pass}/${total} · ${percent(pass, total)}`;
  const testScore = (model, test) => model.by_test?.[test] ?? null;
  const ranked = model => model.all_total != null;
  const round = value => Math.round(value * 10) / 10;
  const dollars = value => `$${Number(value.toFixed(4))}`;

  // Chart text is monospace, so width is a fixed share of the font size per character.
  const charWidth = 0.61;
  const textWidth = (value, size = 11) => String(value).length * size * charWidth;
  const clip = (value, width, size = 11) => {
    const max = Math.floor(width / (size * charWidth));
    return value.length <= max ? value : `${value.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
  };

  const testTotals = Object.fromEntries(testIds.map(test =>
    [test, Math.max(0, ...models.map(model => testScore(model, test)?.total ?? 0))]));
  const fullTotal = testIds.reduce((sum, test) => sum + testTotals[test], 0);

  function missingNote(model) {
    const code = model.route_note?.match(/\((\d{3})\)/)?.[1];
    return code ? `Edit failed (HTTP ${code})` : "Edit not scored";
  }

  function outcome(model) {
    if (ranked(model)) {
      return { pass: model.all_pass, fail: model.all_fail, unsure: model.all_unsure, total: model.all_total, partial: false };
    }
    const parts = testIds.map(test => testScore(model, test)).filter(Boolean);
    const sum = key => parts.reduce((total, part) => total + part[key], 0);
    return { pass: sum("pass"), fail: sum("fail"), unsure: sum("unsure"), total: sum("total"), partial: true };
  }

  function svgText(x, y, value, classes = "", anchor = "start") {
    return `<text x="${round(x)}" y="${round(y)}" class="${classes}" text-anchor="${anchor}">${esc(value)}</text>`;
  }

  function rect(x, y, width, height, classes) {
    return `<rect x="${round(x)}" y="${round(y)}" width="${round(Math.max(0, width))}" height="${round(height)}" class="${classes}"/>`;
  }

  function line(x1, y1, x2, y2, classes) {
    return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" class="${classes}"/>`;
  }

  function svg(width, height, label, description, contents) {
    return `<svg class="rb-chart" width="${width}" height="${round(height)}" viewBox="0 0 ${width} ${round(height)}" role="img" aria-label="${esc(label)}">
      <title>${esc(label)}</title><desc>${esc(description)}</desc>${contents}
    </svg>`;
  }

  // A segment label is drawn only when it fits with a little padding on each side.
  function segmentLabel(x, y, width, height, value, swatch) {
    if (width < textWidth(value) + 8) return "";
    const tone = darkSwatch.has(swatch) || swatch === "pass" || swatch === "fail" ? "rb-on-dark" : "rb-on-light";
    return svgText(x + width / 2, y + height / 2 + 4, value, `rb-seg-label ${tone}`, "middle");
  }

  function legend(items) {
    return `<div class="rb-legend" aria-hidden="true">${items.map(([swatch, label]) =>
      `<span class="rb-key"><i class="rb-key-${swatch}"></i>${esc(label)}</span>`).join("")}</div>`;
  }

  function mountChart(id, render, before = "") {
    const mount = document.getElementById(id);
    if (!mount) return;
    mount.innerHTML = before;
    const plot = document.createElement("div");
    plot.className = "rb-plot";
    mount.append(plot);
    let lastWidth;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const width = Math.floor(plot.getBoundingClientRect().width);
      if (!width || width === lastWidth) return;
      lastWidth = width;
      plot.innerHTML = render(width);
    };
    draw();
    // Deferring to the next frame avoids ResizeObserver loop warnings when a redraw changes height.
    new ResizeObserver(() => { frame ||= requestAnimationFrame(draw); }).observe(plot);
  }

  function mountHtml(id, render) {
    const mount = document.getElementById(id);
    if (mount) mount.innerHTML = render();
    return mount;
  }

  function scrollRegion(label, contents) {
    return `<div class="rb-scroll" role="region" aria-label="${esc(label)}" tabindex="0">${contents}</div>`;
  }

  // Figure: checks passed per model, stacked by test.
  function overallChart(width) {
    const compact = width < 560;
    const nameWidth = compact ? 0 : Math.ceil(Math.max(...models.map(model => textWidth(shortName(model), 12)))) + 18;
    const left = nameWidth;
    const right = width - Math.ceil(textWidth("68/72 · 94.4%")) - 10;
    const x = value => left + value / fullTotal * (right - left);
    const barHeight = 22;
    let y = 2;
    let bars = "";
    let splitDrawn = false;
    const values = [];

    for (const model of models) {
      if (!ranked(model) && !splitDrawn) {
        bars += line(0, y - 4, width, y - 4, "rb-divider");
        y += 10;
        splitDrawn = true;
      }
      const name = shortName(model);
      if (compact) {
        bars += svgText(0, y + 11, name, "rb-chart-name");
        y += 17;
      } else {
        bars += svgText(0, y + barHeight / 2 + 4, name, "rb-chart-name");
      }
      let cursor = 0;
      const parts = [];
      for (const test of testIds) {
        const result = testScore(model, test);
        const x0 = x(cursor);
        if (!result) {
          bars += rect(x0 + 0.5, y + 0.5, x(cursor + testTotals[test]) - x0 - 1, barHeight - 1, "rb-missing");
          cursor += testTotals[test];
          parts.push(`${testNames[test]} not scored`);
          continue;
        }
        const segment = x(cursor + result.pass) - x0;
        const swatch = testSwatch[test];
        bars += rect(x0, y, segment, barHeight, `rb-seg rb-fill-${swatch}`);
        bars += segmentLabel(x0, y, segment, barHeight, result.pass, swatch);
        cursor += result.pass;
        parts.push(`${testNames[test]} ${result.pass}/${result.total}`);
      }
      const total = ranked(model) ? score(model.all_pass, model.all_total) : score(model.t2i_pass, model.t2i_total);
      bars += svgText(x(cursor) + 7, y + barHeight / 2 + 4, total, "rb-chart-count");
      y += barHeight;
      if (!ranked(model)) {
        const note = `${missingNote(model)}, not ranked`;
        bars += svgText(left, y + 16, clip(note, width - left), "rb-muted rb-halo");
        y += 30;
      }
      y += 14;
      values.push(`${model.name}: ${parts.join(", ")}; total ${total}${ranked(model) ? "" : ` text-to-image, ${missingNote(model)}, not ranked`}.`);
    }

    const axisY = y - 2;
    const ticks = compact ? [0, 36, 72] : [0, 18, 36, 54, 72];
    let grid = "";
    for (const tick of ticks.filter(value => value <= fullTotal)) {
      grid += line(x(tick), 0, x(tick), axisY, "rb-rule");
      grid += svgText(x(tick), axisY + 17, tick, "rb-muted", tick === 0 ? "start" : "middle");
    }
    grid += line(left, axisY, right, axisY, "rb-axis");
    return svg(width, axisY + 24, `Checks passed out of ${fullTotal} per model, by test`, values.join(" "), grid + bars);
  }

  // Shade only the cells that lost points, matching the per-test check tables.
  function rampCell(pass, total, extra = "") {
    const pct = pass / total;
    const tone = pct === 1 ? " rb-heat-full" : pct < 0.8 ? " rb-heat-bad" : pct < 0.9 ? " rb-heat-warn" : "";
    return `<td class="rb-heat-cell${tone}">${pass}/${total}${extra}</td>`;
  }

  // Figure: model by test score grid.
  function testHeatmap() {
    const head = `<tr><th scope="col">Model</th>${testIds.map(test =>
      `<th scope="col">${esc(testNames[test])}</th>`).join("")}<th scope="col">All</th></tr>`;
    const rows = models.map(model => {
      const cells = testIds.map(test => {
        const result = testScore(model, test);
        return result ? rampCell(result.pass, result.total)
          : `<td class="rb-heat-na" title="${esc(missingNote(model))}">n/a</td>`;
      }).join("");
      const all = ranked(model) ? rampCell(model.all_pass, model.all_total)
        : rampCell(model.t2i_pass, model.t2i_total, `<span class="rb-heat-sub"> t2i</span>`);
      return `<tr><th scope="row">${esc(shortName(model))}</th>${cells}${all}</tr>`;
    }).join("");
    return `${scrollRegion("Checks passed by model and test", `<table class="rb-table rb-heat">
      <thead>${head}</thead><tbody>${rows}</tbody></table>`)}
      <p class="rb-note">Grey text is a perfect score. Amber cells are below 90%, red cells below 80%.</p>`;
  }

  // Figure: share of checks that passed, failed, or stayed unresolved.
  function outcomesChart(width) {
    const compact = width < 560;
    const rows = models.map(model => ({ model, ...outcome(model) }));
    const label = row => row.partial ? `${shortName(row.model)} (${row.total} t2i)` : shortName(row.model);
    const columnWidth = 50;
    const numbersWidth = columnWidth * 3;
    const nameWidth = compact ? 0 : Math.ceil(Math.max(...rows.map(row => textWidth(label(row), 12)))) + 18;
    const left = nameWidth;
    const right = compact ? width : width - numbersWidth - 14;
    const columns = [["pass", "pass"], ["fail", "fail"], ["unsure", "unres."]];
    const columnX = i => width - (columns.length - 1 - i) * columnWidth;
    const barHeight = 18;
    let contents = columns.map(([key, name], i) => svgText(columnX(i), 11, name, `rb-muted`, "end")).join("");
    let y = 22;
    const values = [];

    for (const row of rows) {
      const textY = compact ? y + 11 : y + barHeight / 2 + 4;
      contents += svgText(0, textY, label(row), "rb-chart-name");
      columns.forEach(([key], i) => {
        contents += svgText(columnX(i), textY, row[key], `rb-chart-count rb-text-${key}`, "end");
      });
      if (compact) y += 17;
      let cursor = left;
      for (const [key] of columns) {
        const segment = row[key] / row.total * (right - left);
        contents += rect(cursor, y, segment, barHeight, `rb-seg rb-fill-${key}`);
        cursor += segment;
      }
      y += barHeight + (compact ? 16 : 12);
      values.push(`${row.model.name}${row.partial ? " (text-to-image only)" : ""}: ${row.pass} pass, ${row.fail} fail, ${row.unsure} unresolved of ${row.total}.`);
    }
    return svg(width, y - 8, "Pass, fail and unresolved checks per model", values.join(" "), contents);
  }

  function checkCell(pass, total, unsure) {
    const tone = pass === total ? "rb-cell-ok" : pass * 3 >= total * 2 ? "rb-cell-warn" : "rb-cell-bad";
    const unresolved = unsure ? `<span aria-hidden="true">?</span><span class="rb-sr">, ${unsure} unresolved</span>` : "";
    return `<td class="${tone}">${pass}/${total}${unresolved}</td>`;
  }

  // Figure: per-test check by model grid.
  function checkTable(test) {
    const checks = testsById[test].checks;
    const columns = models.filter(model => testScore(model, test));
    const head = `<tr><th scope="col">Check</th>${columns.map(model =>
      `<th scope="col">${esc(shortName(model))}</th>`).join("")}<th scope="col">All</th></tr>`;
    const rows = checks.map((check, i) => {
      const cells = columns.map(model => check.by_model[model.id]).filter(Boolean);
      const sum = key => cells.reduce((total, cell) => total + cell[key], 0);
      return `<tr><th scope="row" title="${esc(check.label)}">${esc(checkName(test, i))}</th>${columns.map(model => {
        const cell = check.by_model[model.id];
        return cell?.total ? checkCell(cell.pass, cell.total, cell.unsure) : `<td class="rb-cell-na">n/a</td>`;
      }).join("")}${checkCell(sum("pass"), sum("total"), sum("unsure"))}</tr>`;
    }).join("");
    const results = columns.map(model => testScore(model, test));
    const totalPass = results.reduce((total, result) => total + result.pass, 0);
    const totalChecks = results.reduce((total, result) => total + result.total, 0);
    const foot = `<tr><th scope="row">Model total</th>${results.map(result =>
      `<td>${result.pass}/${result.total}</td>`).join("")}<td>${totalPass}/${totalChecks}</td></tr>`;
    return `<p class="rb-note">Attempts passed out of 3. A ? means at least one attempt was unresolved.</p>
      ${scrollRegion(`${testNames[test]} checks by model`, `<table class="rb-table rb-checks" data-test="${test}">
        <thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>`)}`;
  }

  // Figure: poster exact-text audit by line.
  function ocrChart(width) {
    const lines = summary.poster_line_audit;
    const panelSize = summary.judge_panel?.judges?.length || 3;
    const majority = Math.floor(panelSize / 2) + 1;
    const majorityLabel = `Judges ${majority} of ${panelSize}`;
    const judgeMatchOf = row => row.judge_majority_match ?? row.judge_2of3_match ?? 0;
    const sum = pick => lines.reduce((total, row) => total + pick(row), 0);
    const all = {
      expected: "All lines",
      strict_pass: sum(r => r.strict_pass),
      strict_fail: sum(r => r.strict_fail),
      strict_unresolved: sum(r => r.strict_unresolved),
      judge_majority_match: sum(judgeMatchOf),
      total_posters: sum(r => r.total_posters),
    };
    const compact = width < 600;
    const judgeWidth = Math.ceil(textWidth(majorityLabel)) + 4;
    const labelWidth = compact ? 0 : Math.min(220, Math.ceil(Math.max(...lines.map(row => textWidth(row.expected)))) + 18);
    const left = labelWidth;
    const right = compact ? width : width - judgeWidth - 18;
    const segments = [["strict_pass", "pass"], ["strict_fail", "fail"], ["strict_unresolved", "unsure-light"]];
    const barHeight = 18;
    let contents = svgText(width, 11, majorityLabel, "rb-muted", "end");
    if (!compact) contents += svgText(left, 11, `Strict OCR match, of ${lines[0]?.total_posters ?? 18} posters`, "rb-muted");
    let y = 24;
    const values = [];

    [...lines, all].forEach((row, i) => {
      const total = row === all;
      if (total) {
        contents += line(0, y - 6, width, y - 6, "rb-axis");
        y += 4;
      }
      const textY = compact ? y + 11 : y + barHeight / 2 + 4;
      const judged = `${judgeMatchOf(row)}/${row.total_posters}`;
      const room = compact ? width - textWidth(judged, 12) - 14 : left - 14;
      contents += svgText(0, textY, clip(row.expected, room, total ? 12 : 11), total ? "rb-chart-name" : "rb-ocr-line");
      contents += svgText(width, textY, judged, "rb-chart-count", "end");
      if (compact) y += 17;
      let cursor = left;
      for (const [key, swatch] of segments) {
        const segment = row[key] / row.total_posters * (right - left);
        contents += rect(cursor, y, segment, barHeight, `rb-seg rb-fill-${swatch}`);
        contents += segmentLabel(cursor, y, segment, barHeight, row[key], swatch);
        cursor += segment;
      }
      y += barHeight;
      const counts = `${row.strict_pass} pass, ${row.strict_fail} fail, ${row.strict_unresolved} unresolved of ${row.total_posters}`;
      if (total) {
        contents += svgText(left, y + 15, clip(counts, width - left), "rb-muted");
        y += 20;
      }
      y += compact ? 14 : 10;
      values.push(`${total ? "All lines" : `Line ${row.line_no ?? i + 1}, ${row.expected}`}: ${counts}; judges ${majority} of ${panelSize} matched ${judged}.`);
    });
    return svg(width, y - 6, "Poster exact-text audit by line", values.join(" "), contents);
  }

  function lostPoints(model) {
    return testIds.flatMap(test => {
      const attempts = images.filter(item => item.model === model.id && item.test === test);
      if (!attempts.length) return [];
      const misses = testsById[test].checks.flatMap((_, i) => {
        const fail = attempts.filter(item => item.checks[i] === "fail").length;
        const unsure = attempts.filter(item => item.checks[i] === "unsure").length;
        if (!fail && !unsure) return [];
        const of = attempts.length;
        const detail = fail && unsure ? `${fail} missed, ${unsure} unsure of ${of}`
          : fail ? `${fail} of ${of} missed` : `${unsure} of ${of} unsure`;
        return [`${checkName(test, i)} (${detail})`];
      });
      return misses.length ? [[test, misses]] : [];
    });
  }

  // Per-model profile: key numbers, per-test bars, and where points were lost.
  function profile(model) {
    const editPrice = model.list_price_edit_usd;
    const t2iPrice = model.list_price_t2i_usd;
    const price = testScore(model, "edit") && editPrice != null && editPrice !== t2iPrice
      ? `${dollars(t2iPrice)} · edit ${dollars(editPrice)}` : dollars(t2iPrice);
    const facts = [
      ["Overall", ranked(model) ? score(model.all_pass, model.all_total) : "Not ranked"],
      ["Text-to-image", score(model.t2i_pass, model.t2i_total)],
      ["Edit", model.edit_total ? score(model.edit_pass, model.edit_total) : missingNote(model)],
      ["Perfect images", `${model.perfect_images}/${model.perfect_total}`],
      ["Median time", seconds(model.median_seconds)],
      ["List $/image", price],
      ["List spend", `$${model.success_list_spend_usd.toFixed(2)}`],
    ];
    const bars = testIds.map(test => {
      const result = testScore(model, test);
      const width = result ? result.pass / result.total * 100 : 0;
      const value = result ? `${result.pass}/${result.total}` : "failed";
      return `<li><span>${esc(testNames[test])}</span>
        <span class="rb-pbar-track${result ? "" : " rb-pbar-missing"}" aria-hidden="true"><span class="rb-key-${testSwatch[test]}" style="width:${width.toFixed(1)}%"></span></span>
        <span class="rb-pbar-value">${value}</span></li>`;
    }).join("");
    const lost = lostPoints(model);
    const lostList = lost.length ? `<ul class="rb-lost">${lost.map(([test, misses]) =>
      `<li><span class="rb-lost-test">${esc(testNames[test])}:</span> ${esc(misses.join("; "))}</li>`).join("")}</ul>`
      : `<p class="rb-lost-none">No points lost.</p>`;
    return `<div class="rb-profile">
      <div class="rb-profile-top">
        <dl class="rb-facts">${facts.map(([term, value]) => `<div><dt>${esc(term)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
        <ul class="rb-pbars" aria-label="Checks passed per test, out of 18">${bars}</ul>
      </div>
      <p class="rb-profile-label">Where it lost points</p>
      ${lostList}
    </div>`;
  }

  function createLightbox() {
    const dialog = document.createElement("dialog");
    dialog.className = "rb-lightbox";
    dialog.setAttribute("aria-labelledby", "rb-lightbox-name");
    dialog.innerHTML = `
      <div class="rb-lightbox-controls">
        <button type="button" data-direction="-1"><span aria-hidden="true">← </span>Previous</button>
        <button type="button" data-direction="1">Next<span aria-hidden="true"> →</span></button>
        <span class="rb-lightbox-count" aria-live="polite"></span>
        <span class="rb-lightbox-hint" aria-hidden="true">← / → keys</span>
        <button type="button" class="rb-lightbox-close" autofocus>Close</button>
      </div>
      <div class="rb-lightbox-content">
        <div class="rb-lightbox-image"><img alt=""></div>
        <div class="rb-lightbox-panel"></div>
      </div>`;
    document.body.append(dialog);

    const fullImage = dialog.querySelector("img");
    const panel = dialog.querySelector(".rb-lightbox-panel");
    const count = dialog.querySelector(".rb-lightbox-count");
    const close = dialog.querySelector(".rb-lightbox-close");
    let tiles = [];
    let index = 0;
    let trigger;

    function draw() {
      const item = tiles[index];
      const model = allModels[item.model];
      const test = testsById[item.test];
      const timing = item.observed_seconds == null ? "Time unavailable" : seconds(item.observed_seconds);
      const meta = [model.owner, testNames[item.test] ?? test.name, `Attempt ${item.attempt}`, `${item.width} × ${item.height} px`, timing];

      count.textContent = `${index + 1} of ${tiles.length}`;
      fullImage.alt = `${testNames[item.test] ?? test.name} by ${model.name}, attempt ${item.attempt}`;
      fullImage.src = asset(item.image_full);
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

  function tileNotes(item) {
    return [["fail", "Missed"], ["unsure", "Unsure"]].flatMap(([value, label]) => {
      const names = item.checks.flatMap((verdict, i) => verdict === value ? [checkName(item.test, i)] : []);
      return names.length ? [`${label}: ${names.join(", ")}`] : [];
    });
  }

  function renderTile(item, name, showModel) {
    const total = item.checks.length;
    const notes = tileNotes(item);
    const label = `${name}, attempt ${item.attempt}, ${item.pass_count} of ${total} checks passed${notes.length ? `. ${notes.join(". ")}` : ""}`;
    return `<button type="button" class="rb-tile" data-key="${esc(`${item.model}-${item.attempt}`)}" aria-haspopup="dialog" aria-label="${esc(label)}">
      <img src="${esc(asset(item.image_thumb))}" alt="" loading="lazy" decoding="async" width="480" height="480">
      ${showModel ? `<span class="rb-tile-model">${esc(name)}</span>` : ""}
      <span class="rb-tile-score"><span class="rb-tile-attempt">Attempt ${item.attempt} · </span>${item.pass_count}/${total}</span>
      ${notes.map(note => `<span class="rb-tile-note">${esc(note)}</span>`).join("")}
    </button>`;
  }

  // Image grid: models as columns, attempts as rows; includes an All / Only misses filter.
  function mountGrid(mount, test, openLightbox) {
    const byKey = new Map(images.filter(item => item.test === test && item.image_thumb && item.image_full)
      .map(item => [`${item.model}-${item.attempt}`, item]));
    const columns = models.filter(model => testScore(model, test));
    const attempts = [...new Set([...byKey.values()].map(item => item.attempt))].sort((a, b) => a - b);

    const allItems = [];
    for (const attempt of attempts) {
      for (const model of columns) {
        const item = byKey.get(`${model.id}-${attempt}`);
        if (item) allItems.push({ item, name: shortName(model) });
      }
    }
    const missedItems = allItems.filter(({ item }) => item.pass_count < item.checks.length);

    const rowLabels = attempts.map((attempt, i) =>
      `<span class="rb-grid-row" style="grid-row:${i + 2}" aria-hidden="true">Attempt ${attempt}</span>`).join("");
    const groups = columns.map((model, c) => {
      const name = shortName(model);
      const tiles = attempts.map(attempt => {
        const item = byKey.get(`${model.id}-${attempt}`);
        return item ? renderTile(item, name, false) : `<span class="rb-tile rb-tile-empty">No image</span>`;
      }).join("");
      return `<div class="rb-grid-model" style="grid-column:${c + 2}" role="group" aria-label="${esc(name)}">
        <span class="rb-grid-head">${esc(name)}</span>${tiles}</div>`;
    }).join("");

    const filteredCards = missedItems.map(({ item, name }) => renderTile(item, name, true)).join("");

    mount.innerHTML = `<div class="rb-grid-wrap">
      <div class="rb-grid-bar" role="group" aria-label="Filter ${esc(testNames[test])} outputs">
        <button type="button" class="rb-filter-btn" data-filter="all" aria-pressed="true">All (${allItems.length})</button>
        <button type="button" class="rb-filter-btn" data-filter="misses" aria-pressed="false"${missedItems.length ? "" : " disabled"}>Only misses (${missedItems.length})</button>
      </div>
      <div class="rb-grid" style="--rb-cols:${columns.length}">${rowLabels}${groups}</div>
      <div class="rb-grid-filtered" hidden>${filteredCards}</div>
    </div>`;

    const wrap = mount.querySelector(".rb-grid-wrap");
    const fullGrid = mount.querySelector(".rb-grid");
    const filteredGrid = mount.querySelector(".rb-grid-filtered");
    const filterButtons = [...mount.querySelectorAll(".rb-filter-btn")];

    filterButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        const missesOnly = btn.dataset.filter === "misses";
        filterButtons.forEach(other => other.setAttribute("aria-pressed", String(other === btn)));
        fullGrid.hidden = missesOnly;
        filteredGrid.hidden = !missesOnly;
      });
    });

    wrap.addEventListener("click", event => {
      const button = event.target.closest(".rb-tile[data-key]");
      if (!button) return;
      const container = button.closest(".rb-grid, .rb-grid-filtered");
      if (!container) return;
      // Lightbox order follows the visible layout on screen.
      const placed = [...container.querySelectorAll(".rb-tile[data-key]")].map(element => ({ element, box: element.getBoundingClientRect() }))
        .sort((a, b) => Math.abs(a.box.top - b.box.top) > 8 ? a.box.top - b.box.top : a.box.left - b.box.left);
      const items = placed.map(({ element }) => byKey.get(element.dataset.key));
      openLightbox(items, placed.findIndex(({ element }) => element === button), button);
    });
  }

  // Sortable scorecard table.
  function initScorecardSort() {
    const table = document.querySelector("table.scorecard");
    if (!table) return;
    const headers = [...table.querySelectorAll("thead th[data-sort-type]")];
    const tbody = table.querySelector("tbody");
    if (!headers.length || !tbody) return;

    const baseRows = [...tbody.querySelectorAll("tr")].map((row, index) => ({ row, index }));
    let activeCol = 2;
    let activeDir = "desc";

    const updateIndicators = () => {
      headers.forEach((th, i) => {
        const ind = th.querySelector(".rb-sort-ind");
        if (i === activeCol) {
          th.setAttribute("aria-sort", activeDir === "asc" ? "ascending" : "descending");
          if (ind) ind.textContent = activeDir === "asc" ? "↑" : "↓";
        } else {
          th.removeAttribute("aria-sort");
          if (ind) ind.textContent = "↕";
        }
      });
    };

    const sortBy = (col, dir) => {
      const type = headers[col].dataset.sortType || "text";
      const sorted = [...baseRows].sort((a, b) => {
        const ca = a.row.children[col]?.dataset.sort;
        const cb = b.row.children[col]?.dataset.sort;
        const missingA = ca == null || ca === "";
        const missingB = cb == null || cb === "";
        if (missingA && missingB) return a.index - b.index;
        if (missingA) return 1;
        if (missingB) return -1;
        const cmp = type === "num"
          ? Number(ca) - Number(cb)
          : ca.localeCompare(cb, undefined, { sensitivity: "base" });
        if (cmp !== 0) return dir === "asc" ? cmp : -cmp;
        return a.index - b.index;
      });
      sorted.forEach(({ row }) => tbody.append(row));
      activeCol = col;
      activeDir = dir;
      updateIndicators();
    };

    headers.forEach((th, i) => {
      const label = th.textContent.trim();
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rb-sort-btn";
      btn.innerHTML = `<span>${esc(label)}</span><span class="rb-sort-ind" aria-hidden="true">↕</span>`;
      btn.addEventListener("click", () => {
        const defaultDir = th.dataset.sortDefault || "asc";
        const nextDir = i === activeCol ? (activeDir === "asc" ? "desc" : "asc") : defaultDir;
        sortBy(i, nextDir);
      });
      th.textContent = "";
      th.append(btn);
    });

    updateIndicators();
  }

  // Horizontal scroll indicator for wide tables on narrow viewports.
  function initTableScrollCues() {
    const wraps = [...document.querySelectorAll(".table-wrap")];
    if (!wraps.length) return;
    wraps.forEach(wrap => {
      if (wrap.querySelector("table.kv")) return;
      const hint = document.createElement("p");
      hint.className = "table-scroll-hint";
      hint.setAttribute("aria-hidden", "true");
      hint.textContent = "Scroll sideways →";
      wrap.before(hint);

      const sync = () => {
        const scrollable = wrap.scrollWidth > wrap.clientWidth + 2;
        wrap.dataset.scrollable = String(scrollable);
        hint.dataset.visible = String(scrollable);
        const atEnd = !scrollable || wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
        wrap.dataset.scrollEnd = String(atEnd);
      };

      wrap.addEventListener("scroll", sync, { passive: true });
      new ResizeObserver(sync).observe(wrap);
      sync();
    });
  }

  function init() {
    initScorecardSort();
    initTableScrollCues();
    mountChart("fig-overall", overallChart, legend([
      ...testIds.map(test => [testSwatch[test], testNames[test]]),
      ["missing", "Not scored"],
    ]));
    mountHtml("fig-test-heatmap", testHeatmap);
    mountChart("fig-outcomes", outcomesChart, legend([["pass", "Pass"], ["fail", "Fail"], ["unsure", "Unresolved"]]));
    for (const test of testIds) mountHtml(`fig-checks-${test}`, () => checkTable(test));

    let openLightbox;
    for (const test of ["landscape", "poster", "photo"]) {
      const mount = document.getElementById(`grid-${test}`);
      if (!mount || !testsById[test]) continue;
      openLightbox ??= createLightbox();
      mountGrid(mount, test, openLightbox);
    }

    mountChart("fig-ocr", ocrChart, legend([["pass", "Strict pass"], ["fail", "Strict fail"], ["unsure-light", "Unresolved"]]));
    for (const model of models) mountHtml(`profile-${model.id}`, () => profile(model));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
