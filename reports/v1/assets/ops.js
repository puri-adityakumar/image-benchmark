(() => {
  "use strict";

  const summary = window.BENCHMARK_SUMMARY;
  const images = window.PER_IMAGE_SCORES || [];
  if (!summary) return;

  const modelOrder = ["flare", "banana21", "sunburst", "bananapro", "hy", "seedream"];
  const shortNames = {
    flare: "Flare",
    banana21: "Nano Banana 2.1",
    sunburst: "Sunburst",
    bananapro: "Nano Banana Pro",
    hy: "Hy 3.5",
    seedream: "Seedream 5.0",
  };
  const rank = id => {
    const i = modelOrder.indexOf(id);
    return i < 0 ? modelOrder.length : i;
  };
  const models = summary.models
    .filter(model => model.images_scored > 0)
    .sort((a, b) => rank(a.id) - rank(b.id));
  const panel = summary.judge_panel;
  const usage = summary.token_usage;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  // Layout uses an estimated monospace advance; 0.62em is slightly wider than the
  // fallback fonts so labels never collide when the web font is missing.
  const textWidth = (value, size = 11) => String(value).length * size * 0.62;
  const r1 = value => Math.round(value * 10) / 10;
  const cap = value => value.slice(0, 1).toUpperCase() + value.slice(1);
  const shortName = model => shortNames[model.id] ?? model.short ?? model.name;
  const fixed = (value, digits) => value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const count = value => value.toLocaleString("en-US");
  const seconds = value => `${fixed(value, 1)} s`;
  const sum = (items, pick) => items.reduce((total, item) => total + (pick(item) || 0), 0);
  const tokens = value => {
    if (value < 1000) return String(value);
    if (value < 10000) return `${(value / 1000).toFixed(1)}k`;
    if (value < 1e6) return `${Math.round(value / 1000)}k`;
    return `${(value / 1e6).toFixed(2)}M`;
  };

  function text(x, y, value, classes = "", anchor = "start") {
    const cls = classes ? ` class="${classes}"` : "";
    const align = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
    return `<text x="${r1(x)}" y="${r1(y)}"${cls}${align}>${esc(value)}</text>`;
  }

  function line(x1, y1, x2, y2, classes) {
    return `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" class="${classes}"/>`;
  }

  function rect(x, y, width, height, classes, title = "") {
    const tip = title ? `<title>${esc(title)}</title>` : "";
    return `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(0, width))}" height="${r1(height)}" class="${classes}">${tip}</rect>`;
  }

  function svg(width, height, label, description, contents) {
    return `<svg class="op-chart" viewBox="0 0 ${width} ${Math.ceil(height)}" role="img" aria-label="${esc(label)}">
      <title>${esc(label)}</title><desc>${esc(description)}</desc>${contents}
    </svg>`;
  }

  function legendKey(mark, label) {
    return `<span class="op-key"><span class="op-mark ${mark}" aria-hidden="true"></span>${esc(label)}</span>`;
  }

  function mountChart(id, render, legend = "") {
    const mount = document.getElementById(id);
    if (!mount) return;
    if (legend) {
      const key = document.createElement("div");
      key.className = "op-legend";
      key.innerHTML = legend;
      mount.append(key);
    }
    let lastWidth;
    const plot = document.createElement("div");
    plot.className = "op-plot";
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

  // Places items left to right and wraps to a new line when the next one would not fit.
  function flow(items, x0, y0, maxWidth, gap, lineHeight) {
    let x = x0;
    let y = y0;
    const placed = items.map(item => {
      if (x > x0 && x + item.width > x0 + maxWidth) {
        x = x0;
        y += lineHeight;
      }
      const spot = { ...item, x, y };
      x += item.width + gap;
      return spot;
    });
    return { placed, bottom: y };
  }

  function mountPipeline() {
    const mount = document.getElementById("fig-pipeline");
    if (!mount) return;
    const checks = sum(summary.tests, test => test.checks.length);
    const attempts = images.length ? Math.max(...images.map(item => item.attempt)) : 3;
    const scored = images.length || summary.meta.scored_images;
    const batches = usage?.by_batch?.length ?? 12;
    const reviews = summary.meta.valid_judge_reviews ?? scored * panel.judges.length;
    const steps = [
      `${summary.tests.length} locked prompts, ${checks} checks`,
      `${models.length} models × ${attempts} attempts on GMI Cloud (${scored} images)`,
      `Random IDs, shuffled batches (${batches})`,
      `${panel.judges.length} AI judges vote per check (${reviews} reviews)`,
      "2 of 3 votes decide; else unresolved",
      "Scores, cost, latency",
    ];
    mount.innerHTML = `<div class="op-flow-wrap"><ol class="op-flow" aria-label="Method pipeline">
      ${steps.map((step, i) => `<li class="op-step">
        <span class="op-step-num" aria-hidden="true">${i + 1}</span>
        <span class="op-step-text">${esc(step)}</span>
      </li>`).join("")}
    </ol></div>`;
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
    let contents = text(0, 13, "Pass rate", "op-muted") + line(left, bottom, right, bottom, "op-axis");
    for (const pct of [70, 80, 90, 100]) {
      contents += line(left, y(pct), right, y(pct), "op-rule");
      contents += text(left - 8, y(pct) + 4, `${pct}%`, "op-muted", "end");
    }
    for (const price of plotTicks) {
      contents += line(x(price), bottom, x(price), bottom + 4, "op-axis");
      contents += text(x(price), bottom + 19, price === 0 ? "$0" : `$${price.toFixed(2)}`, "op-muted", "middle");
    }
    contents += text((left + right) / 2, bottom + 41, "List price per image", "op-muted", "middle");

    const values = [];
    for (const model of models) {
      if (model.t2i_pct == null) continue;
      const price = model.list_price_t2i_usd;
      const [dx, dy, anchor] = costLabels[model.id] ?? [10, 4, "start"];
      const px = x(price);
      const py = y(model.t2i_pct);
      const description = `${model.name}: $${price.toFixed(4)}, ${model.t2i_pct.toFixed(1)}%.`;
      contents += `<g><title>${esc(description)}</title><circle class="op-dot" cx="${r1(px)}" cy="${r1(py)}" r="4.6"/>
        ${text(px + dx, py + dy, shortName(model), "op-cost-label", anchor)}
      </g>`;
      values.push(description);
    }
    return svg(width, bottom + 47, "Text-to-image pass rate and list price per image", values.join(" "), contents);
  }

  function spendChart(width) {
    const rows = models
      .filter(model => model.success_list_spend_usd > 0)
      .sort((a, b) => b.success_list_spend_usd - a.success_list_spend_usd || rank(a.id) - rank(b.id));
    const perCheck = model => {
      const spend = model.success_list_spend_usd;
      return model.all_pass ? { value: spend / model.all_pass, t2iOnly: false } : { value: spend / model.t2i_pass, t2iOnly: true };
    };
    const perLabel = model => {
      const item = perCheck(model);
      return `$${item.value.toFixed(4)} per passed check${item.t2iOnly ? " · t2i only" : ""}`;
    };
    const total = sum(rows, model => model.success_list_spend_usd);
    const scored = sum(rows, model => model.images_scored);
    const valueGap = 8;
    const fullNames = rows.map(model => model.name);
    const wideLeft = Math.max(...fullNames.map(name => textWidth(name, 12))) + 16;
    const wideReserve = valueGap + textWidth("$0.00") + 10 + Math.max(...rows.map(model => textWidth(perLabel(model))));
    const compact = width - wideLeft - wideReserve < 220;

    let contents = "";
    let y = 0;
    const left = compact ? 0 : wideLeft;
    const reserve = compact ? valueGap + textWidth("$0.00") + 4 : wideReserve;
    const barMax = width - left - reserve;
    const x = value => value / rows[0].success_list_spend_usd * barMax;
    const values = rows.map(model => {
      const spend = model.success_list_spend_usd;
      const amount = `$${spend.toFixed(2)}`;
      const barW = x(spend);
      const tip = `${model.name}: $${spend.toFixed(4)} list spend, ${perLabel(model)}`;
      if (compact) {
        contents += text(0, y + 12, shortName(model), "op-name");
        contents += rect(0, y + 19, barW, 14, "op-bar", tip);
        contents += text(barW + valueGap, y + 30, amount, "op-value");
        contents += text(0, y + 49, perLabel(model), "op-muted");
        y += 64;
      } else {
        contents += text(0, y + 15, model.name, "op-name");
        contents += rect(left, y + 4, barW, 14, "op-bar", tip);
        const vx = left + barW + valueGap;
        contents += text(vx, y + 15, amount, "op-value");
        contents += text(vx + textWidth(amount) + 10, y + 15, perLabel(model), "op-muted");
        y += 30;
      }
      return `${tip}.`;
    });
    if (!compact) contents = line(left, -2, left, y - 6, "op-axis") + contents;
    const note = `Total $${total.toFixed(2)} list spend across ${scored} images`;
    contents += line(0, y + 2, width, y + 2, "op-rule");
    contents += text(0, y + 22, note, "op-muted");
    return svg(width, y + 28, "List spend per model, with cost per passed check",
      `${values.join(" ")} Total $${total.toFixed(4)} across ${scored} images.`, contents);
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
    const rows = models
      .filter(model => model.all_latencies?.length)
      .sort((a, b) => a.median_seconds - b.median_seconds);
    const label = model => compact ? shortName(model) : model.name;
    const left = Math.max(...rows.map(model => textWidth(label(model), 12))) + 16;
    const right = width - 18;
    const rowHeight = 56;
    const firstRow = 40;
    const axisY = firstRow + (rows.length - 1) * rowHeight + 32;
    const x = value => left + value / 90 * (right - left);
    let contents = line(left, axisY, right, axisY, "op-axis");
    let calls = 0;

    const values = rows.map((model, i) => {
      const y = firstRow + i * rowHeight;
      contents += text(0, y + 4, label(model), "op-name");
      const dots = [];
      for (const elapsed of model.all_latencies) {
        const px = x(elapsed);
        const offset = dotLane(px, dots);
        dots.push({ x: px, offset });
        const classes = elapsed < 3 ? "op-call-hollow" : "op-call";
        contents += `<circle class="${classes}" cx="${r1(px)}" cy="${r1(y + offset)}" r="3.5"><title>${seconds(elapsed)}</title></circle>`;
      }
      calls += dots.length;
      const under = model.all_latencies.filter(elapsed => elapsed < 3).length;
      const median = x(model.median_seconds);
      const duration = seconds(model.median_seconds);
      contents += line(median, y - 10, median, y + 10, "op-median");
      contents += text(median + 6, y - 20, duration, "op-value");
      let fresh = "";
      if (model.median_fresh_seconds != null) {
        const fx = r1(x(model.median_fresh_seconds));
        const fy = y + 21;
        fresh = `, median excluding calls under 3 s ${seconds(model.median_fresh_seconds)}`;
        contents += `<path class="op-fresh" d="M${fx} ${fy - 3.5}L${r1(fx + 3.5)} ${fy}L${fx} ${fy + 3.5}L${r1(fx - 3.5)} ${fy}Z"><title>${esc(`Median excluding calls under 3 s: ${seconds(model.median_fresh_seconds)}`)}</title></path>`;
      }
      return `${model.name}: median ${duration}${fresh}, ${dots.length} timed calls, ${under} under 3 s.`;
    });

    for (const tick of compact ? [0, 30, 60, 90] : [0, 15, 30, 45, 60, 75, 90]) {
      contents += line(x(tick), axisY, x(tick), axisY + 4, "op-axis");
      contents += text(x(tick), axisY + 19, `${tick} s`, "op-muted", "middle");
    }
    return svg(width, axisY + 24, "Observed time per call", `${calls} timed calls. ${values.join(" ")}`, contents);
  }

  const verdictKinds = [["pass", "Pass"], ["fail", "Fail"], ["unsure", "Unclear"]];

  function judgesChart(width) {
    let contents = "";
    let y = 14;
    let bottom = 0;
    const values = panel.judges.map(judge => {
      const name = cap(judge.id);
      contents += text(0, y, name, "op-name");
      contents += text(textWidth(name, 12) + 8, y, judge.model, "op-muted");
      contents += text(width, y, `${judge.total} votes`, "op-muted", "end");
      const barY = y + 8;
      let bx = 0;
      const parts = verdictKinds.map(([kind, label]) => {
        const share = judge[kind] / judge.total;
        const pct = judge[`${kind}_pct`] ?? share * 100;
        const item = { kind, label: `${label} ${judge[kind]} · ${fixed(pct, 1)}%` };
        contents += rect(bx, barY, share * width, 16, `op-${kind}`, `${name} (${judge.model}): ${item.label}`);
        bx += share * width;
        return { ...item, width: 13 + textWidth(item.label) };
      });
      const placed = flow(parts, 0, barY + 16 + 17, width, 18, 17);
      for (const part of placed.placed) {
        contents += rect(part.x, part.y - 8, 8, 8, `op-${part.kind}`);
        contents += text(part.x + 13, part.y, part.label);
      }
      bottom = placed.bottom;
      y = bottom + 34;
      return `${name} (${judge.model}): ${parts.map(part => part.label).join(", ")} of ${judge.total} votes.`;
    });
    return svg(width, bottom + 6, "Votes by judge", values.join(" "), contents);
  }

  function pctBars(width, rows, options) {
    const { min, ticks, compactTicks, caption, shortCaption } = options;
    const left = Math.max(...rows.map(row => textWidth(row.name, 12))) + 14;
    const fullReserve = 8 + Math.max(...rows.map(row => textWidth(row.full)));
    const shortReserve = 8 + Math.max(...rows.map(row => textWidth(row.short)));
    const useFull = width - left - fullReserve >= 180;
    const reserve = options.labelsInside ? 6 : useFull ? fullReserve : shortReserve;
    const right = width - reserve;
    const compact = right - left < 260;
    const x = pct => left + (pct - min) / (100 - min) * (right - left);
    const rowHeight = 30;
    const top = 4;
    let contents = "";
    let y = top;
    const shapes = rows.map(row => {
      if (row.total) y += 10;
      const rowY = y;
      y += rowHeight;
      return { row, rowY };
    });
    const axisY = y + 2;
    for (const tick of compact ? compactTicks : ticks) {
      contents += line(x(tick), top - 2, x(tick), axisY, "op-rule");
      contents += line(x(tick), axisY, x(tick), axisY + 4, "op-axis");
      contents += text(x(tick), axisY + 18, `${tick}%`, "op-muted", "middle");
    }
    contents += line(x(min), axisY, right, axisY, "op-axis");
    for (const { row, rowY } of shapes) {
      if (row.total) contents += line(0, rowY - 6, width, rowY - 6, "op-rule");
      const barEnd = x(row.pct);
      contents += text(0, rowY + 16, row.name, "op-name");
      contents += rect(x(min), rowY + 4, barEnd - x(min), 16, row.total ? "op-bar-hollow" : "op-bar", row.tip);
      contents += text(barEnd + 8, rowY + 16, useFull ? row.full : row.short, "op-value op-halo");
    }
    const captionText = left + textWidth(caption) <= width ? caption : shortCaption;
    if (captionText) contents += text(x(min), axisY + 38, captionText, "op-muted");
    return { contents, height: axisY + (captionText ? 44 : 24) };
  }

  function agreementChart(width) {
    const names = Object.fromEntries(panel.judges.map(judge => [judge.model, cap(judge.id)]));
    const rows = panel.pairwise_agreement.map(pair => ({
      name: `${names[pair.judge_a] ?? pair.judge_a} and ${names[pair.judge_b] ?? pair.judge_b}`,
      agree: pair.agree,
      of: pair.total,
      pct: pair.pct,
    }));
    rows.push({
      name: "All three agree",
      agree: panel.unanimous_checks,
      of: panel.total_checks,
      pct: panel.unanimous_pct ?? panel.unanimous_checks / panel.total_checks * 100,
      total: true,
    });
    for (const row of rows) {
      row.short = `${fixed(row.pct, 1)}%`;
      row.full = `${row.short} · ${row.agree} of ${row.of}`;
      row.tip = `${row.name}: ${row.full} checks`;
    }
    const chart = pctBars(width, rows, {
      min: 80,
      ticks: [80, 85, 90, 95, 100],
      compactTicks: [80, 90, 100],
      caption: `Same vote on ${panel.total_checks} checks; axis starts at 80%`,
      shortCaption: "Axis starts at 80%",
    });
    return svg(width, chart.height, "Pairwise agreement between judges",
      `${rows.map(row => `${row.name}: ${row.full}.`).join(" ")} Axis from 80% to 100%.`, chart.contents);
  }

  function unanimityByTest() {
    return summary.tests.map(test => {
      const items = images.filter(item => item.test === test.id);
      const agree = sum(items, item => item.unanimous_checks);
      const of = items.length * test.checks.length;
      return { name: test.id, agree, of, pct: of ? agree / of * 100 : 0 };
    }).filter(row => row.of);
  }

  function unanimityChart(width) {
    const rows = unanimityByTest();
    const agree = sum(rows, row => row.agree);
    const of = sum(rows, row => row.of);
    rows.push({ name: "all tests", agree, of, pct: agree / of * 100, total: true });
    for (const row of rows) {
      row.short = `${fixed(row.pct, 1)}%`;
      row.full = `${row.short} · ${row.agree} of ${row.of}`;
      row.tip = `${row.name}: all three judges agree on ${row.full} checks`;
    }
    const chart = pctBars(width, rows, {
      min: 0,
      ticks: [0, 25, 50, 75, 100],
      compactTicks: [0, 50, 100],
      caption: "",
      shortCaption: "",
    });
    return svg(width, chart.height, "Checks where all three judges agree, by test",
      rows.map(row => `${row.name}: ${row.full}.`).join(" "), chart.contents);
  }

  const tokenParts = [
    ["input_tokens", "uncached input", "op-s1", "op-on-dark"],
    ["cache_write_tokens", "cache write", "op-s2", "op-on-dark"],
    ["cache_read_tokens", "cache read", "op-s3", "op-on-light"],
    ["output_tokens", "output", "op-s4", "op-on-light"],
  ];

  function tokensChart(width) {
    const agents = usage.by_agent;
    const totalOf = agent => sum(tokenParts, ([key]) => agent[key]);
    const max = Math.max(...agents.map(totalOf));
    const scale = value => value / max * width;
    let contents = "";
    let y = 0;
    const values = agents.map(agent => {
      const total = totalOf(agent);
      const name = agent.agent;
      const end = `${tokens(total)} total · ${tokens(agent.thinking_tokens)} thinking`;
      contents += text(0, y + 12, name, "op-name");
      const modelX = textWidth(name, 12) + 8;
      if (modelX + textWidth(agent.model) + 16 + textWidth(end) <= width) {
        contents += text(modelX, y + 12, agent.model, "op-muted");
      }
      contents += text(width, y + 12, end, "op-muted", "end");
      let bx = 0;
      const exact = [];
      for (const [key, label, fill, ink] of tokenParts) {
        const w = scale(agent[key]);
        contents += rect(bx, y + 20, w, 18, fill, `${name} ${label}: ${count(agent[key])} tokens`);
        const short = tokens(agent[key]);
        if (w >= textWidth(short) + 10) contents += text(bx + 5, y + 33, short, ink);
        exact.push(`${label} ${count(agent[key])}`);
        bx += w;
      }
      y += 58;
      return `${name} (${agent.model}): ${exact.join(", ")}, total ${count(total)}; thinking ${count(agent.thinking_tokens)} reported separately.`;
    });
    const totals = usage.totals;
    const note = `All agents ${tokens(totals.total_io_tokens)} tokens · ${tokens(totals.thinking_tokens)} thinking`;
    contents += line(0, y - 6, width, y - 6, "op-rule");
    contents += text(0, y + 13, note, "op-muted");
    const desc = `${values.join(" ")} All agents: uncached input ${count(totals.input_tokens)}, cache write ${count(totals.cache_write_tokens)}, cache read ${count(totals.cache_read_tokens)}, output ${count(totals.output_tokens)}, total ${count(totals.total_io_tokens)}; thinking ${count(totals.thinking_tokens)}.`;
    return svg(width, y + 19, "Tokens by agent", desc, contents);
  }

  function batchesChart(width) {
    const testRank = ["edit", "landscape", "photo", "poster"];
    const rows = usage.by_batch
      .map((batch, i) => ({ batch, i }))
      .sort((a, b) => testRank.indexOf(a.batch.test) - testRank.indexOf(b.batch.test) || a.i - b.i)
      .map(item => item.batch);
    const suffix = batch => batch.log_source === "isolated-retry" ? "isolated retry" : "";
    const max = Math.max(...rows.map(batch => batch.wall_seconds));
    const left = Math.max(...rows.map(batch => textWidth(batch.batch, 12))) + 14;
    const valueW = Math.max(...rows.map(batch => textWidth(seconds(batch.wall_seconds))));
    const wideReserve = 8 + valueW + 10 + textWidth("isolated retry");
    const compact = width - left - wideReserve < 200;
    const barLeft = compact ? 0 : left;
    const reserve = compact ? 8 + valueW + 4 : wideReserve;
    const x = value => value / max * (width - barLeft - reserve);
    const rowHeight = compact ? 44 : 26;
    let contents = "";
    let y = 0;
    let previous;
    const values = rows.map(batch => {
      if (previous && previous !== batch.test) y += 10;
      previous = batch.test;
      const duration = seconds(batch.wall_seconds);
      const note = suffix(batch);
      const tip = `${batch.batch}: ${duration}, ${batch.images} images, log ${batch.log_source}`;
      const barY = compact ? y + 18 : y + 4;
      contents += text(0, compact ? y + 12 : y + 15, batch.batch, "op-name");
      if (compact && note) contents += text(textWidth(batch.batch, 12) + 8, y + 12, note, "op-muted");
      const barW = x(batch.wall_seconds);
      contents += rect(barLeft, barY, barW, 14, "op-bar", tip);
      const vx = barLeft + barW + 8;
      contents += text(vx, barY + 11, duration, "op-value");
      if (!compact && note) contents += text(vx + textWidth(duration) + 10, barY + 11, note, "op-muted");
      y += rowHeight;
      return `${tip}.`;
    });
    if (!compact) contents = line(left, -2, left, y - 6, "op-axis") + contents;
    const total = usage.total_wall_seconds ?? sum(rows, batch => batch.wall_seconds);
    contents += line(0, y + 2, width, y + 2, "op-rule");
    contents += text(0, y + 22, `Total ${seconds(total)} across ${rows.length} batches`, "op-muted");
    return svg(width, y + 28, "Judging wall time per batch", `${values.join(" ")} Total ${seconds(total)}.`, contents);
  }

  function init() {
    const tasks = [
      mountPipeline,
      () => mountChart("fig-cost", costChart),
      () => mountChart("fig-spend", spendChart),
      () => mountChart("fig-speed", speedChart, [
        legendKey("op-mark-hollow", "call under 3 s"),
        legendKey("op-mark-median", "median"),
        legendKey("op-mark-fresh", "median excluding calls under 3 s"),
      ].join("")),
      () => panel && mountChart("fig-judges", judgesChart),
      () => panel && mountChart("fig-agreement", agreementChart),
      () => images.length && mountChart("fig-unanimity", unanimityChart),
      () => usage && mountChart("fig-tokens", tokensChart, [
        ...tokenParts.map(([, label, fill]) => legendKey(`op-mark-${fill.slice(3)}`, label)),
        `<span class="op-key">thinking reported separately</span>`,
      ].join("")),
      () => usage && mountChart("fig-batches", batchesChart),
    ];
    for (const task of tasks) {
      try {
        task();
      } catch (error) {
        console.error(error);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
