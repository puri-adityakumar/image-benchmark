(() => {
  "use strict";

  const SUMMARY = window.BENCHMARK_SUMMARY;
  const PER_IMAGE = window.PER_IMAGE_SCORES;
  if (!SUMMARY || !PER_IMAGE) {
    console.error("Benchmark data bundle missing.");
    return;
  }

  const MODELS = SUMMARY.models;
  const MODELS_BY_ID = Object.fromEntries(MODELS.map(m => [m.id, m]));
  const SCORED_MODELS = MODELS.filter(m => m.images_scored > 0);
  const TESTS_BY_ID = Object.fromEntries(SUMMARY.tests.map(t => [t.id, t]));

  const esc = s => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const fmtInt = n => Number(n ?? 0).toLocaleString("en-US");
  const fmtPct = n => (n == null ? "n/a" : `${Number(n).toFixed(1)}%`);

  // ---- Tooltip controller ----
  const tooltip = document.getElementById("chart-tooltip");
  function showTooltip(evt, html) {
    tooltip.innerHTML = html;
    tooltip.classList.add("visible");
    tooltip.setAttribute("aria-hidden", "false");
    moveTooltip(evt);
  }
  function moveTooltip(evt) {
    const pad = 14;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = tooltip.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if (x + rect.width > vw - 12) x = evt.clientX - rect.width - pad;
    if (y + rect.height > vh - 12) y = evt.clientY - rect.height - pad;
    tooltip.style.left = `${Math.max(8, x)}px`;
    tooltip.style.top = `${Math.max(8, y)}px`;
  }
  function hideTooltip() {
    tooltip.classList.remove("visible");
    tooltip.setAttribute("aria-hidden", "true");
  }

  function bindTooltip(el, htmlFn) {
    el.addEventListener("mouseenter", e => showTooltip(e, typeof htmlFn === "function" ? htmlFn() : htmlFn));
    el.addEventListener("mousemove", moveTooltip);
    el.addEventListener("mouseleave", hideTooltip);
  }

  // ---- 1. Sortable Leaderboard Table ----
  let sortKey = "all_pct";
  let sortDir = "desc";

  function renderLeaderboard() {
    const tbody = document.getElementById("leaderboard-tbody");
    const rows = [...SCORED_MODELS].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "string") {
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      if (av === bv) {
        return (b.t2i_pct ?? 0) - (a.t2i_pct ?? 0);
      }
      return sortDir === "asc" ? av - bv : bv - av;
    });

    tbody.innerHTML = rows.map(m => {
      const allCell = m.all_pct != null
        ? `<strong>${m.all_pass}/${m.all_total}</strong> <span class="subtext">${m.all_pct.toFixed(1)}%</span>`
        : `<span class="pill pill-blocked">n/a (edit 400)</span>`;
      const t2iCell = `<strong>${m.t2i_pass}/${m.t2i_total}</strong> <span class="subtext">${m.t2i_pct.toFixed(1)}%</span>`;
      const editCell = m.edit_pct != null
        ? `<strong>${m.edit_pass}/${m.edit_total}</strong> <span class="subtext">${m.edit_pct.toFixed(1)}%</span>`
        : `<span class="pill pill-fail">HTTP 400</span>`;
      const perfectCell = `<strong>${m.perfect_images}/${m.perfect_total}</strong> <span class="subtext">${Math.round(m.perfect_images / m.perfect_total * 100)}%</span>`;
      const timeCell = `<strong>${m.median_seconds.toFixed(1)} s</strong><span class="subtext">fresh: ${m.median_fresh_seconds.toFixed(1)} s</span>`;
      const priceCell = `<strong>${esc(m.list_price_display)}</strong><span class="subtext">run: $${m.success_list_spend_usd.toFixed(2)}</span>`;

      return `<tr>
        <td>
          <div class="model-cell">
            <span class="swatch" style="background:${m.color}"></span>
            <div>
              <div>${esc(m.name)}</div>
              <span class="subtext mono">${esc(m.generate_slug)}</span>
            </div>
          </div>
        </td>
        <td><span class="owner-badge">${esc(m.owner)}</span></td>
        <td class="num">${allCell}</td>
        <td class="num">${t2iCell}</td>
        <td class="num">${editCell}</td>
        <td class="num">${perfectCell}</td>
        <td class="num">${timeCell}</td>
        <td class="num">${priceCell}</td>
      </tr>`;
    }).join("");

    document.querySelectorAll("#leaderboard-table thead th.sortable").forEach(th => {
      const key = th.dataset.sort;
      th.classList.toggle("sorted", key === sortKey);
      const ind = th.querySelector(".sort-ind");
      if (ind) {
        ind.textContent = key === sortKey ? (sortDir === "desc" ? "▼" : "▲") : "↕";
      }
    });
  }

  document.querySelectorAll("#leaderboard-table thead th.sortable").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortKey === key) {
        sortDir = sortDir === "desc" ? "asc" : "desc";
      } else {
        sortKey = key;
        sortDir = (key === "median_seconds" || key === "list_price_t2i_usd" || key === "name" || key === "owner") ? "asc" : "desc";
      }
      renderLeaderboard();
    });
  });

  // ---- 2. Interactive Horizontal Stacked Bar Chart ----
  function renderAccuracyBarChart(metric = "all") {
    const container = document.getElementById("accuracy-bar-chart");
    const items = SCORED_MODELS.map(m => {
      if (metric === "all") {
        if (m.all_total == null) return { m, blocked: true, note: "Edit route blocked (400)" };
        return { m, pass: m.all_pass, fail: m.all_fail, unsure: m.all_unsure, total: m.all_total };
      }
      if (metric === "t2i") {
        const fail = ["landscape", "poster", "photo"].reduce((s, k) => s + (m.by_test[k]?.fail ?? 0), 0);
        const unsure = ["landscape", "poster", "photo"].reduce((s, k) => s + (m.by_test[k]?.unsure ?? 0), 0);
        return { m, pass: m.t2i_pass, fail, unsure, total: m.t2i_total };
      }
      const bt = m.by_test[metric];
      if (!bt) return { m, blocked: true, note: "Edit route blocked (400)" };
      return { m, pass: bt.pass, fail: bt.fail, unsure: bt.unsure, total: bt.total };
    }).sort((a, b) => {
      if (a.blocked && !b.blocked) return 1;
      if (!a.blocked && b.blocked) return -1;
      if (a.blocked && b.blocked) return 0;
      const ap = a.pass / a.total;
      const bp = b.pass / b.total;
      if (bp !== ap) return bp - ap;
      return (a.m.median_seconds ?? 999) - (b.m.median_seconds ?? 999);
    });

    const W = 940;
    const leftPad = 210;
    const rightPad = 148;
    const barW = W - leftPad - rightPad;
    const rowH = 44;
    const topPad = 26;
    const H = topPad + items.length * rowH + 26;

    const ticks = [0, 25, 50, 75, 100];
    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Model checklist accuracy bar chart">`;

    // Gridlines
    ticks.forEach(t => {
      const x = leftPad + (t / 100) * barW;
      svg += `<line x1="${x}" y1="${topPad - 6}" x2="${x}" y2="${H - 22}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${t === 0 ? "" : "3,3"}" />`;
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#64748b">${t}%</text>`;
    });

    items.forEach((it, idx) => {
      const y = topPad + idx * rowH;
      const cy = y + 17;
      svg += `<text x="${leftPad - 12}" y="${cy}" text-anchor="end" font-size="13" font-weight="600" fill="#0f172a">${esc(it.m.name)}</text>`;
      svg += `<text x="${leftPad - 12}" y="${cy + 14}" text-anchor="end" font-size="11" fill="#64748b">${esc(it.m.owner)}</text>`;

      if (it.blocked) {
        svg += `<rect x="${leftPad}" y="${y + 5}" width="${barW}" height="24" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-dasharray="4,3" />`;
        svg += `<text x="${leftPad + 12}" y="${y + 21}" font-size="12" fill="#64748b" font-weight="500">${esc(it.note)}</text>`;
        svg += `<text x="${leftPad + barW + 12}" y="${y + 21}" font-size="12" fill="#94a3b8" font-family="IBM Plex Mono, monospace">n/a</text>`;
        return;
      }

      const pW = (it.pass / it.total) * barW;
      const uW = (it.unsure / it.total) * barW;
      const fW = (it.fail / it.total) * barW;
      const pct = (it.pass / it.total * 100).toFixed(1);

      svg += `<g class="bar-row" data-idx="${idx}" style="cursor:pointer">`;
      svg += `<rect x="${leftPad}" y="${y + 5}" width="${barW}" height="24" rx="5" fill="#f1f5f9" />`;
      if (pW > 0) svg += `<rect x="${leftPad}" y="${y + 5}" width="${pW}" height="24" rx="4" fill="${it.m.color}" />`;
      if (uW > 0) svg += `<rect x="${leftPad + pW}" y="${y + 5}" width="${uW}" height="24" fill="#f59e0b" fill-opacity="0.45" />`;
      if (fW > 0) svg += `<rect x="${leftPad + pW + uW}" y="${y + 5}" width="${fW}" height="24" rx="3" fill="#ef4444" fill-opacity="0.78" />`;
      svg += `<text x="${leftPad + barW + 12}" y="${y + 21}" font-size="12.5" font-weight="700" fill="#0f172a" font-family="IBM Plex Mono, monospace">${pct}% (${it.pass}/${it.total})</text>`;
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll(".bar-row").forEach(g => {
      const it = items[Number(g.dataset.idx)];
      bindTooltip(g, () => `
        <div class="tt-title">${esc(it.m.name)} (${esc(it.m.owner)})</div>
        <div class="tt-row"><span>Passed</span><strong>${it.pass} / ${it.total} (${(it.pass / it.total * 100).toFixed(1)}%)</strong></div>
        <div class="tt-row"><span>Unresolved (?)</span><strong>${it.unsure}</strong></div>
        <div class="tt-row"><span>Failed</span><strong>${it.fail}</strong></div>
        <div class="tt-row"><span>List Price / Img</span><strong>${esc(it.m.list_price_display)}</strong></div>
        <div class="tt-row"><span>Median GMI Time</span><strong>${it.m.median_seconds.toFixed(1)} s</strong></div>
      `);
    });
  }

  document.querySelectorAll("#bar-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#bar-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderAccuracyBarChart(btn.dataset.metric);
    });
  });

  // ---- 3. Cost vs Quality Frontier Scatter ----
  function renderCostScatter(scope = "all") {
    const container = document.getElementById("cost-scatter-chart");
    const pts = SCORED_MODELS
      .filter(m => scope === "t2i" ? m.t2i_pct != null : m.all_pct != null)
      .map(m => ({
        m,
        x: m.list_price_t2i_usd,
        y: scope === "t2i" ? m.t2i_pct : m.all_pct,
        num: scope === "t2i" ? `${m.t2i_pass}/54` : `${m.all_pass}/72`,
      }));

    // Compute Pareto frontier (lower cost, higher accuracy)
    const sortedByCost = [...pts].sort((a, b) => a.x - b.x || b.y - a.y);
    const frontier = [];
    let bestY = -1;
    sortedByCost.forEach(p => {
      if (p.y > bestY) {
        frontier.push(p);
        bestY = p.y;
      }
    });

    const W = 540, H = 330;
    const pad = { top: 24, right: 28, bottom: 48, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xMin = 0, xMax = 0.15;
    const yMin = scope === "t2i" ? 68 : 74;
    const yMax = 98;
    const sx = v => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;
    const sy = v => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    // Careful non-overlapping label offsets
    const labelOffsets = {
      hy:        { dx: 11,  dy: 4,   anchor: "start" },
      banana21:  { dx: -11, dy: -6,  anchor: "end" },
      flare:     { dx: 11,  dy: -6,  anchor: "start" },
      sunburst:  { dx: 11,  dy: 14,  anchor: "start" },
      seedream:  { dx: 0,   dy: -13, anchor: "middle" },
      bananapro: { dx: -11, dy: 4,   anchor: "end" },
    };

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Quality versus list price scatter plot">`;

    // Horizontal gridlines
    const yTicks = scope === "t2i" ? [70, 75, 80, 85, 90, 95] : [75, 80, 85, 90, 95];
    yTicks.forEach(t => {
      const y = sy(t);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${t}%</text>`;
    });

    // Vertical gridlines
    [0, 0.03, 0.06, 0.09, 0.12, 0.15].forEach(t => {
      const x = sx(t);
      svg += `<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${H - pad.bottom}" stroke="#e2e8f0" stroke-dasharray="${t === 0 ? "" : "3,3"}" />`;
      svg += `<text x="${x}" y="${H - pad.bottom + 18}" text-anchor="middle" font-size="11" fill="#64748b">$${t.toFixed(2)}</text>`;
    });

    // Axes labels
    svg += `<text x="${pad.left + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="12" font-weight="600" fill="#334155">GMI List Price per Image (USD, before discount)</text>`;
    svg += `<text transform="translate(16, ${pad.top + plotH / 2}) rotate(-90)" text-anchor="middle" font-size="12" font-weight="600" fill="#334155">Checklist Pass Rate (%)</text>`;

    // Pareto frontier polyline
    if (frontier.length >= 2) {
      const d = frontier.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
      svg += `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="1.8" stroke-dasharray="5,4" opacity="0.65" />`;
    }

    // Points
    pts.forEach((p, idx) => {
      const cx = sx(p.x);
      const cy = sy(p.y);
      const off = labelOffsets[p.m.id] || { dx: 10, dy: 4, anchor: "start" };
      svg += `<g class="scatter-pt" data-idx="${idx}" style="cursor:pointer">`;
      svg += `<circle cx="${cx}" cy="${cy}" r="11" fill="${p.m.color}" fill-opacity="0.14" />`;
      svg += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${p.m.color}" stroke="#ffffff" stroke-width="2" />`;
      svg += `<text x="${cx + off.dx}" y="${cy + off.dy}" text-anchor="${off.anchor}" font-size="11.5" font-weight="600" fill="#0f172a">${esc(p.m.short)}</text>`;
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll(".scatter-pt").forEach(g => {
      const p = pts[Number(g.dataset.idx)];
      bindTooltip(g, () => `
        <div class="tt-title">${esc(p.m.name)} (${esc(p.m.owner)})</div>
        <div class="tt-row"><span>${scope === "t2i" ? "Text-to-Image" : "All 4 Tests"}</span><strong>${p.num} (${p.y.toFixed(1)}%)</strong></div>
        <div class="tt-row"><span>List Price / Img</span><strong>${esc(p.m.list_price_display)}</strong></div>
        <div class="tt-row"><span>Median Latency</span><strong>${p.m.median_seconds.toFixed(1)} s</strong></div>
      `);
    });
  }

  document.querySelectorAll("#cost-scatter-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#cost-scatter-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderCostScatter(btn.dataset.scope);
    });
  });

  // ---- 4. Latency vs Quality Frontier Scatter ----
  function renderSpeedScatter(mode = "all") {
    const container = document.getElementById("speed-scatter-chart");
    const pts = SCORED_MODELS.map(m => {
      const isT2iOnly = m.all_pct == null;
      return {
        m,
        isT2iOnly,
        x: mode === "fresh" ? m.median_fresh_seconds : m.median_seconds,
        y: isT2iOnly ? m.t2i_pct : m.all_pct,
        num: isT2iOnly ? `${m.t2i_pass}/54 (T2I)` : `${m.all_pass}/72`,
      };
    });

    // Pareto frontier on the 5 full-suite models
    const fullSorted = pts.filter(p => !p.isT2iOnly).sort((a, b) => a.x - b.x || b.y - a.y);
    const frontier = [];
    let bestY = -1;
    fullSorted.forEach(p => {
      if (p.y > bestY) {
        frontier.push(p);
        bestY = p.y;
      }
    });

    const W = 540, H = 330;
    const pad = { top: 24, right: 28, bottom: 48, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xMin = 10, xMax = 66;
    const yMin = 74, yMax = 98;
    const sx = v => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;
    const sy = v => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    const offsetsAll = {
      hy:        { dx: 11,  dy: 4,   anchor: "start" },
      banana21:  { dx: 10,  dy: -8,  anchor: "start" },
      bananapro: { dx: 10,  dy: 13,  anchor: "start" },
      flare:     { dx: 0,   dy: -12, anchor: "middle" },
      sunburst:  { dx: 0,   dy: 18,  anchor: "middle" },
      seedream:  { dx: -11, dy: 4,   anchor: "end" },
    };
    const offsetsFresh = {
      hy:        { dx: 11,  dy: 4,   anchor: "start" },
      banana21:  { dx: 10,  dy: -8,  anchor: "start" },
      bananapro: { dx: 10,  dy: 13,  anchor: "start" },
      flare:     { dx: 0,   dy: -12, anchor: "middle" },
      sunburst:  { dx: -11, dy: 4,   anchor: "end" },
      seedream:  { dx: -4,  dy: 21,  anchor: "end" },
    };
    const labelOffsets = mode === "fresh" ? offsetsFresh : offsetsAll;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Quality versus observed GMI latency scatter plot">`;

    [75, 80, 85, 90, 95].forEach(t => {
      const y = sy(t);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${t}%</text>`;
    });

    [10, 20, 30, 40, 50, 60].forEach(t => {
      const x = sx(t);
      svg += `<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${H - pad.bottom}" stroke="#e2e8f0" stroke-dasharray="${t === 10 ? "" : "3,3"}" />`;
      svg += `<text x="${x}" y="${H - pad.bottom + 18}" text-anchor="middle" font-size="11" fill="#64748b">${t}s</text>`;
    });

    svg += `<text x="${pad.left + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="12" font-weight="600" fill="#334155">Median Observed GMI Completion Time (${mode === "fresh" ? "Fresh >=3s Calls" : "All Timed Calls"})</text>`;
    svg += `<text transform="translate(16, ${pad.top + plotH / 2}) rotate(-90)" text-anchor="middle" font-size="12" font-weight="600" fill="#334155">Checklist Pass Rate (%)</text>`;

    if (frontier.length >= 2) {
      const d = frontier.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
      svg += `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="1.8" stroke-dasharray="5,4" opacity="0.65" />`;
    }

    pts.forEach((p, idx) => {
      const cx = sx(p.x);
      const cy = sy(p.y);
      const off = labelOffsets[p.m.id] || { dx: 10, dy: 4, anchor: "start" };
      const label = p.isT2iOnly ? `${p.m.short} (T2I)` : p.m.short;
      svg += `<g class="speed-pt" data-idx="${idx}" style="cursor:pointer">`;
      svg += `<circle cx="${cx}" cy="${cy}" r="11" fill="${p.m.color}" fill-opacity="0.14" />`;
      if (p.isT2iOnly) {
        svg += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="#ffffff" stroke="${p.m.color}" stroke-width="2.5" stroke-dasharray="3,2" />`;
      } else {
        svg += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${p.m.color}" stroke="#ffffff" stroke-width="2" />`;
      }
      svg += `<text x="${cx + off.dx}" y="${cy + off.dy}" text-anchor="${off.anchor}" font-size="11.5" font-weight="600" fill="#0f172a">${esc(label)}</text>`;
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll(".speed-pt").forEach(g => {
      const p = pts[Number(g.dataset.idx)];
      bindTooltip(g, () => `
        <div class="tt-title">${esc(p.m.name)} (${esc(p.m.owner)})</div>
        <div class="tt-row"><span>Score</span><strong>${p.num} (${p.y.toFixed(1)}%)</strong></div>
        <div class="tt-row"><span>Median (all timed, n=${p.m.timed_samples})</span><strong>${p.m.median_seconds.toFixed(1)} s</strong></div>
        <div class="tt-row"><span>Median (fresh >=3s, n=${p.m.fresh_timed_samples})</span><strong>${p.m.median_fresh_seconds.toFixed(1)} s</strong></div>
        <div class="tt-row"><span>Min / Max</span><strong>${p.m.min_seconds.toFixed(1)} s / ${p.m.max_seconds.toFixed(1)} s</strong></div>
      `);
    });
  }

  document.querySelectorAll("#speed-scatter-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#speed-scatter-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderSpeedScatter(btn.dataset.mode);
    });
  });

  // Owner legend
  function renderOwnerLegend() {
    const owners = [
      { label: "OpenAI (Flare / Sunburst)", color: "#0d9488" },
      { label: "Google (Nano Banana)", color: "#2563eb" },
      { label: "Tencent (Hy 3.5)", color: "#d97706" },
      { label: "ByteDance (Seedream)", color: "#7c3aed" },
    ];
    document.getElementById("owner-legend").innerHTML = owners.map(o =>
      `<span class="legend-item"><span class="legend-dot" style="background:${o.color}"></span> ${o.label}</span>`
    ).join("");
  }

  // ---- 5. 24-Check Diagnostic Heatmap ----
  function renderHeatmap() {
    const cols = ["flare", "banana21", "sunburst", "bananapro", "seedream", "hy"];
    const table = document.getElementById("heatmap-table");
    let html = `<thead><tr>
      <th>Prompt &amp; Binary Checklist Criterion</th>
      ${cols.map(id => `<th>${esc(MODELS_BY_ID[id].short)}<span class="subtext">${esc(MODELS_BY_ID[id].owner)}</span></th>`).join("")}
      <th>All Models</th>
    </tr></thead><tbody>`;

    SUMMARY.tests.forEach(t => {
      html += `<tr class="heatmap-group-row"><td colspan="${cols.length + 2}">${esc(t.name)} (${t.id === "edit" ? "Reference Edit · 15 images" : "Text-to-Image · 18 images"})</td></tr>`;
      t.checks.forEach(chk => {
        const rowCells = cols.map(id => {
          const cell = chk.by_model[id];
          if (!cell) {
            return `<td class="hm-cell hm-na" data-tip="${esc(MODELS_BY_ID[id].name)}: Route blocked (HTTP 400)">n/a</td>`;
          }
          const cls = cell.pass === 3 ? "hm-3" : cell.pass === 2 ? "hm-2" : cell.pass === 1 ? "hm-1" : "hm-0";
          const suffix = cell.unsure > 0 ? `?` : "";
          const tip = `${MODELS_BY_ID[id].name} · Check ${chk.index}: ${cell.pass} pass, ${cell.fail} fail, ${cell.unsure} unsure`;
          return `<td class="hm-cell ${cls}" data-tip="${esc(tip)}">${cell.pass}/${cell.total}${suffix}</td>`;
        }).join("");

        const pctCls = chk.pass_pct >= 90 ? "pill-pass" : chk.pass_pct >= 65 ? "pill-unsure" : "pill-fail";
        html += `<tr>
          <td><span class="mono" style="color:#64748b;margin-right:6px">C${chk.index}</span>${esc(chk.label)}</td>
          ${rowCells}
          <td class="num"><span class="pill ${pctCls}">${chk.total_pass}/${chk.total_attempts} (${chk.pass_pct.toFixed(0)}%)</span></td>
        </tr>`;
      });
    });

    html += `</tbody>`;
    table.innerHTML = html;

    table.querySelectorAll("td.hm-cell").forEach(td => {
      bindTooltip(td, () => `<div class="tt-title">${esc(td.dataset.tip)}</div>`);
    });
  }

  // ---- 6. Full Model Roster & Blocked Routes ----
  function renderRoster() {
    const tbody = document.getElementById("roster-tbody");
    tbody.innerHTML = MODELS.map(m => {
      const slugs = m.edit_slug !== m.generate_slug
        ? `<code style="display:inline-block;margin-bottom:3px">${esc(m.generate_slug)}</code><br/><code>${esc(m.edit_slug)}</code>`
        : `<code>${esc(m.generate_slug)}</code>`;

      const dims = m.images_scored
        ? `T2I: ${m.t2i_dims.join(", ") || "n/a"}${m.edit_dims.length ? `<span class="subtext">Edit: ${m.edit_dims.join(", ")}</span>` : ""}`
        : `<span class="subtext">Target: ${m.text_args.size || m.text_args.image_size || `${m.text_args.width}x${m.text_args.height}`}</span>`;

      const paramParts = [];
      if (m.text_args.quality) paramParts.push(`quality=${m.text_args.quality}`);
      if (m.text_args.thinking) paramParts.push(`thinking=${m.text_args.thinking}`);
      if (m.text_args.output_format || m.text_args.image_output_format) paramParts.push("png");
      if (m.explicit_seed) paramParts.push("explicit_seed");
      const paramStr = paramParts.length ? paramParts.map(p => `<code>${esc(p)}</code>`).join(" ") : `<span class="subtext">default</span>`;

      const statusBadge = m.route_status === "healthy"
        ? `<span class="pill pill-pass">Healthy (12/12)</span>`
        : m.route_status === "partial"
          ? `<span class="pill pill-unsure">T2I Only (9/12)</span>`
          : `<span class="pill pill-blocked">Blocked at Pilot</span>`;

      return `<tr>
        <td>
          <div class="model-cell">
            <span class="swatch" style="background:${m.color}"></span>
            <span>${esc(m.name)}</span>
          </div>
        </td>
        <td><span class="owner-badge">${esc(m.owner)}</span><span class="subtext">${esc(m.route_provider)}</span></td>
        <td>${slugs}</td>
        <td class="mono" style="font-size:12px">${dims}</td>
        <td>${paramStr}</td>
        <td class="num mono">$${m.list_price_t2i_usd.toFixed(4)}</td>
        <td class="num mono">$${m.list_price_edit_usd.toFixed(4)}</td>
        <td>${statusBadge}<span class="subtext">${esc(m.route_note)}</span></td>
      </tr>`;
    }).join("");

    const blockedBody = document.getElementById("blocked-tbody");
    blockedBody.innerHTML = SUMMARY.blocked_routes.map(b => `
      <tr>
        <td><strong>${esc(b.model)}</strong><span class="subtext">${esc(b.owner)}</span></td>
        <td><code>${esc(b.slug)}</code></td>
        <td><span class="pill ${b.status === "failed" ? "pill-fail" : "pill-blocked"}">${esc(b.status)}</span></td>
        <td>${esc(b.observed)}<span class="subtext">Pilot slots: ${esc(b.tests_tried)}</span></td>
      </tr>
    `).join("");
  }

  // ---- 7. Blind Poster Reveal ----
  const revealBtn = document.getElementById("reveal-btn");
  const revealGrid = document.getElementById("reveal-grid");
  let revealed = false;

  revealGrid.innerHTML = SUMMARY.poster_blind_grid_key.map(item => {
    const m = MODELS_BY_ID[item.id];
    const scoreCls = item.score === "6/6" ? "pill-pass" : "pill-unsure";
    return `<div class="reveal-item">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px">
        <div><span class="reveal-slot">${esc(item.slot)}</span><strong>${esc(item.model)}</strong></div>
        <span class="pill ${scoreCls}">${esc(item.score)}</span>
      </div>
      <div style="font-size:12px;color:#475569">${esc(m.owner)} · ${esc(item.note)}</div>
    </div>`;
  }).join("");

  revealBtn.addEventListener("click", () => {
    revealed = !revealed;
    revealGrid.style.display = revealed ? "grid" : "none";
    revealBtn.textContent = revealed ? "Hide A–F Model Identities" : "Reveal A–F Model Identities";
  });

  // ---- 8. Interactive 54-Image T2I Explorer & Lightbox ----
  let galleryTest = "poster";
  let galleryAttempt = "1";
  let activeGalleryItems = [];

  function renderGallery() {
    const container = document.getElementById("gallery-container");
    const attemptTabs = document.getElementById("gallery-attempt-tabs");

    if (galleryTest === "edit") {
      attemptTabs.style.display = "none";
      const editModels = SCORED_MODELS.filter(m => m.by_test.edit != null);
      const editMisses = PER_IMAGE.filter(x => x.test === "edit" && x.pass_count < 6);
      container.innerHTML = `
        <div class="rights-notice">
          <h3>Reference Edit Images Withheld (Scores &amp; Judge Findings Included in Full)</h3>
          <p style="margin:0 0 14px;color:#334155;font-size:14px">
            The <em>Sunfire to Ice</em> test edited a supplied third-party illustration. To respect artwork rights, neither the source reference nor the 15 generated edit images are distributed in this public repository. All 90 binary edit checklist judgments remain published below and in <code>data/per-image-scores.json</code>.
          </p>
          <div class="table-wrap" style="margin-bottom:16px">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Owner</th>
                  <th class="num">Total Passed (18)</th>
                  <th class="num">Recolor Checks (9)</th>
                  <th class="num">Preservation Checks (9)</th>
                  <th class="num">Edit List Price</th>
                </tr>
              </thead>
              <tbody>
                ${editModels.sort((a, b) => b.edit_pass - a.edit_pass).map(m => `
                  <tr>
                    <td><div class="model-cell"><span class="swatch" style="background:${m.color}"></span>${esc(m.name)}</div></td>
                    <td><span class="owner-badge">${esc(m.owner)}</span></td>
                    <td class="num"><strong>${m.by_test.edit.pass}/18</strong> (${m.by_test.edit.pct.toFixed(1)}%)</td>
                    <td class="num">${m.by_test.edit.recolor_pass}/9</td>
                    <td class="num">${m.by_test.edit.preserve_pass}/9</td>
                    <td class="num mono">$${m.list_price_edit_usd.toFixed(4)}</td>
                  </tr>
                `).join("")}
                <tr>
                  <td><div class="model-cell"><span class="swatch" style="background:${MODELS_BY_ID.seedream.color}"></span>Seedream 5.0 Pro</div></td>
                  <td><span class="owner-badge">ByteDance</span></td>
                  <td class="num"><span class="pill pill-fail">Blocked (HTTP 400)</span></td>
                  <td class="num">n/a</td>
                  <td class="num">n/a</td>
                  <td class="num mono">$0.0850</td>
                </tr>
              </tbody>
            </table>
          </div>
          <h4 style="margin:0 0 8px;font-size:14px">Exact Non-Passing Edit Checks (3 of 15 Images)</h4>
          <div class="finding-list">
            ${editMisses.map(item => {
              const badIdx = item.checks.map((v, i) => [v, i]).filter(([v]) => v !== "pass");
              const testDef = TESTS_BY_ID.edit;
              return `<div class="finding-card ${item.fail_count > 0 ? "danger" : "warn"}" style="padding:12px 15px">
                <strong>${esc(MODELS_BY_ID[item.model].name)} · Attempt ${item.attempt} (${item.pass_count}/6 passed)</strong>
                ${badIdx.map(([v, ci]) => `
                  <div style="margin-top:6px;font-size:13px;color:#334155">
                    <span class="pill ${v === "fail" ? "pill-fail" : "pill-unsure"}" style="margin-right:6px">C${ci + 1}: ${v}</span>
                    <strong>${esc(testDef.checks[ci].label)}</strong>
                    <div style="margin-top:4px;font-size:12px;color:#475569">
                      ${Object.entries(item.judges).map(([jm, jd]) => `<div><span class="judge-tag ${jd.checks[ci]}">${esc(jm.split("-")[0])} ${jd.checks[ci]}</span> ${esc(jd.evidence[ci])}</div>`).join("")}
                    </div>
                  </div>
                `).join("")}
              </div>`;
            }).join("")}
          </div>
        </div>
      `;
      return;
    }

    attemptTabs.style.display = "inline-flex";
    const modelOrder = ["flare", "banana21", "sunburst", "bananapro", "seedream", "hy"];
    activeGalleryItems = PER_IMAGE
      .filter(x => x.test === galleryTest && (galleryAttempt === "all" || String(x.attempt) === galleryAttempt))
      .sort((a, b) => {
        if (a.attempt !== b.attempt) return a.attempt - b.attempt;
        return modelOrder.indexOf(a.model) - modelOrder.indexOf(b.model);
      });

    container.innerHTML = `<div class="gallery-grid">
      ${activeGalleryItems.map((item, idx) => {
        const m = MODELS_BY_ID[item.model];
        const scoreCls = item.pass_count === 6 ? "perfect" : item.pass_count >= 5 ? "good" : "low";
        const timeStr = item.observed_seconds != null ? `${item.observed_seconds.toFixed(1)}s` : "reconciled";
        return `<article class="img-card" data-gidx="${idx}" tabindex="0" role="button" aria-label="Inspect ${esc(m.name)} attempt ${item.attempt}">
          <div class="img-thumb-wrap">
            <img src="./${esc(item.image_thumb)}" alt="${esc(m.name)} - ${esc(TESTS_BY_ID[item.test].name)} attempt ${item.attempt}" loading="lazy" />
            <span class="img-attempt-tag">Attempt ${item.attempt}</span>
            <span class="img-score-tag ${scoreCls}">${item.pass_count}/6</span>
          </div>
          <div class="img-card-body">
            <div class="img-card-top">
              <span class="img-card-name">${esc(m.short)}</span>
              <span class="img-card-meta">${esc(m.owner)} · ${timeStr}</span>
            </div>
            <div class="check-dots" title="Checks 1 to 6: ${item.checks.join(", ")}">
              ${item.checks.map(v => `<span class="check-dot ${v}"></span>`).join("")}
            </div>
          </div>
        </article>`;
      }).join("")}
    </div>`;

    container.querySelectorAll(".img-card").forEach(card => {
      const open = () => openModal(activeGalleryItems[Number(card.dataset.gidx)]);
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  document.querySelectorAll("#gallery-test-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#gallery-test-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      galleryTest = btn.dataset.test;
      renderGallery();
    });
  });

  document.querySelectorAll("#gallery-attempt-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#gallery-attempt-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      galleryAttempt = btn.dataset.attempt;
      renderGallery();
    });
  });

  // Lightbox Modal
  const modal = document.getElementById("image-modal");
  const modalImg = document.getElementById("modal-img");
  const modalPanel = document.getElementById("modal-panel");

  function openModal(item) {
    const m = MODELS_BY_ID[item.model];
    const testDef = TESTS_BY_ID[item.test];
    modalImg.src = `./${item.image_full}`;
    modalImg.alt = `${m.name} - ${testDef.name} attempt ${item.attempt}`;

    const checksHtml = testDef.checks.map((chk, ci) => {
      const res = item.checks[ci];
      const pillCls = res === "pass" ? "pill-pass" : res === "fail" ? "pill-fail" : "pill-unsure";
      const evHtml = Object.entries(item.judges).map(([jm, jd]) => {
        const shortJ = jm === "gpt-6.2-sol" ? "Sol" : jm === "gemini-4-neon" ? "Neon" : "Opus";
        return `<div class="judge-ev-row">
          <span class="judge-tag ${jd.checks[ci]}">${shortJ} · ${jd.checks[ci]}</span>
          <span>${esc(jd.evidence[ci])}</span>
        </div>`;
      }).join("");
      return `<div class="modal-check-row">
        <div class="modal-check-head">
          <span>C${ci + 1}. ${esc(chk.label)}</span>
          <span class="pill ${pillCls}">${res}</span>
        </div>
        <div class="judge-ev-list">${evHtml}</div>
      </div>`;
    }).join("");

    let ocrSection = "";
    if (item.test === "poster") {
      ocrSection = `<div class="modal-check-row">
        <div class="modal-check-head"><span>Poster OCR vs. Blind Judge Transcription</span></div>
        <div style="font-size:12px;color:#334155;margin-bottom:6px">
          Strict OCR+Judge states (L1–L6): <code>${item.exact_text_strict.join(", ")}</code>
        </div>
        <div style="font-size:11.5px;color:#475569">
          <strong>Raw Tesseract OCR excerpt:</strong>
          <div class="mono" style="margin-top:4px;background:#ffffff;border:1px solid #e2e8f0;padding:8px;border-radius:6px;white-space:pre-wrap">${esc((item.ocr_excerpt || []).join("\n") || "(empty)")}</div>
        </div>
      </div>`;
    }

    modalPanel.innerHTML = `
      <div class="modal-top">
        <div>
          <div style="font-size:16px;font-weight:700">${esc(m.name)} · Attempt ${item.attempt}</div>
          <div class="subtext">${esc(testDef.name)} · ${esc(m.owner)} · ${item.width}x${item.height} · ${item.observed_seconds != null ? `${item.observed_seconds.toFixed(1)}s on GMI` : "timestamp reconciled"} · ${item.pass_count}/6 passed (${item.unanimous_checks}/6 unanimous)</div>
        </div>
        <button class="modal-close" id="modal-close-btn" aria-label="Close inspection">&times;</button>
      </div>
      ${checksHtml}
      ${ocrSection}
    `;

    document.getElementById("modal-close-btn").addEventListener("click", closeModal);
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  modal.addEventListener("click", e => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modal.classList.contains("open")) closeModal();
  });

  // ---- 9. Poster OCR Audit Table ----
  function renderOcrAudit() {
    const tbody = document.getElementById("ocr-audit-tbody");
    const notes = [
      "Split stacked 2-line headlines (e.g. Seedream) or failed stylized display type (Hy)",
      "Misread script/italic glyphs ('coffee pop-up' -> 'auiice Pop up')",
      "Converted Unicode middot '·' to ASCII hyphen '-' on 17/18; Seedream-3 added '......'",
      "Converted Unicode middot '·' to '-' or ':' on 18/18; Seedream-3 added '........'",
      "Converted both middot '·' and en-dash '–' to ASCII hyphens on 18/18",
      "Simple all-caps sans/serif without punctuation; only Hy-1 failed OCR",
    ];
    tbody.innerHTML = SUMMARY.poster_line_audit.map((row, i) => `
      <tr>
        <td class="mono">L${row.line_no}</td>
        <td><code>${esc(row.expected)}</code></td>
        <td class="num"><strong>${row.strict_pass}/18</strong>${row.strict_fail ? ` <span class="pill pill-fail">${row.strict_fail} fail</span>` : ""}</td>
        <td class="num">${row.ocr_exact_match}/18</td>
        <td class="num"><span class="pill ${row.judge_2of3_match === 18 ? "pill-pass" : "pill-unsure"}">${row.judge_2of3_match}/18</span></td>
        <td style="font-size:12.5px;color:#475569">${esc(notes[i])}</td>
      </tr>
    `).join("");
  }

  // ---- 10. Pipeline Architecture Diagram SVG ----
  function renderPipelineDiagram() {
    const stages = [
      { n: "01", title: "Lock Spec", lines: ["4 prompts · 24 checks", "9 GMI model configs", "0-charge cost estimate"] },
      { n: "02", title: "GMI Pilot & Run", lines: ["1 active / endpoint", "Explicit seeds & nonces", "Isolate blocked routes"] },
      { n: "03", title: "Reconcile", lines: ["Check receipts safely", "Archive 8 collisions", "Corrective trials only"] },
      { n: "04", title: "Blind Package", lines: ["SHA-256 random IDs", "Shuffle batch order", ">4MB -> Q96 JPEG view"] },
      { n: "05", title: "3-Judge Panel", lines: ["Headless dispatcher", "Sol · Neon · Opus", "Parallel + Tesseract OCR"] },
      { n: "06", title: "Validate & Score", lines: ["207/207 valid JSON", ">=2/3 majority vote", "Split votes stay '?'"] },
    ];
    const W = 1100, H = 148;
    const boxW = 160, boxH = 104, gap = 22, startX = 12, startY = 22;
    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Six-stage benchmark pipeline diagram">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
        </marker>
      </defs>`;

    stages.forEach((st, i) => {
      const x = startX + i * (boxW + gap);
      svg += `<rect x="${x}" y="${startY}" width="${boxW}" height="${boxH}" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.3" />`;
      svg += `<rect x="${x}" y="${startY}" width="${boxW}" height="28" rx="10" fill="#0f172a" />`;
      svg += `<rect x="${x}" y="${startY + 18}" width="${boxW}" height="10" fill="#0f172a" />`;
      svg += `<text x="${x + 11}" y="${startY + 18}" font-size="11" font-weight="700" fill="#93c5fd" font-family="IBM Plex Mono, monospace">${st.n}</text>`;
      svg += `<text x="${x + 33}" y="${startY + 18}" font-size="12" font-weight="700" fill="#ffffff">${esc(st.title)}</text>`;
      st.lines.forEach((ln, li) => {
        svg += `<text x="${x + 11}" y="${startY + 48 + li * 18}" font-size="11.5" fill="#334155">${esc(ln)}</text>`;
      });
      if (i < stages.length - 1) {
        const ax1 = x + boxW + 2;
        const ax2 = x + boxW + gap - 3;
        const ay = startY + boxH / 2;
        svg += `<line x1="${ax1}" y1="${ay}" x2="${ax2}" y2="${ay}" stroke="#94a3b8" stroke-width="1.6" marker-end="url(#arrow)" />`;
      }
    });

    svg += `</svg>`;
    document.getElementById("pipeline-diagram").innerHTML = svg;
  }

  // ---- 11. Locked Prompts Viewer ----
  function renderPromptViewer(testId = "landscape") {
    const t = TESTS_BY_ID[testId];
    const exactBlock = t.exact_lines
      ? `<div style="margin-top:14px"><strong style="font-size:13px">Exact Required Unicode Lines (6):</strong>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${t.exact_lines.map((l, i) => `<code>${i + 1}. ${esc(l)}</code>`).join("")}</div>
        </div>`
      : "";
    const editNote = t.id === "edit"
      ? `<div style="margin-top:12px;font-size:12.5px;color:#475569">Checklist split: Checks 1–3 measure <strong>requested recolor changes</strong>; Checks 4–6 measure <strong>subject and framing preservation</strong> against the padded 4:3 reference.</div>`
      : "";

    document.getElementById("prompt-viewer").innerHTML = `
      <div class="prompt-box">
        <div style="font-family:var(--font-mono);font-size:11px;font-weight:700;text-transform:uppercase;color:#2563eb;margin-bottom:6px">Locked Prompt · ${esc(t.name)}</div>
        ${esc(t.prompt)}
      </div>
      <strong style="font-size:13.5px;display:block;margin-bottom:8px">Six Binary Checklist Items (Pass / Fail / Unsure)</strong>
      <ol class="checklist-ol">
        ${t.checks.map(c => `<li>${esc(c.label)} <span class="mono" style="color:#64748b;font-size:12px">(${c.total_pass}/${c.total_attempts} passed overall)</span></li>`).join("")}
      </ol>
      ${exactBlock}
      ${editNote}
    `;
  }

  document.querySelectorAll("#prompt-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#prompt-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderPromptViewer(btn.dataset.prompt);
    });
  });

  // ---- 12. Agent Instructions & Handoffs Viewer ----
  function renderAgentViewer(tab = "dispatcher") {
    const jp = SUMMARY.judge_panel;
    let title = "";
    let body = "";

    if (tab === "dispatcher") {
      title = "Headless Batch Dispatcher Command & Isolation Rules (gpt-6.2-sol, medium effort)";
      body = `# CLI invocation per blind batch (12 batches total, 3 parallel workers)\n${jp.dispatcher_command}\n\n# Dispatcher role constraints\n- Never grades images directly; only spawns judge-sol, judge-neon, and judge-opus in parallel via Task\n- Passes identical randomized blind IDs, file paths, rubric checks, and JSON schema to all 3 judges\n- Withholds generator identities, costs, other judge votes, and expected poster strings\n- Validates 207/207 judge/image rows with strict schema checking; retries isolated via --log-dir`;
    } else if (tab.startsWith("judge-")) {
      title = `Project Droid Definition (.factory/droids/${tab}.md)`;
      body = jp.agent_instructions[tab];
    } else if (tab === "handoff-poster") {
      title = "Sanitized Dispatcher & Judge Handoff Template (Midnight Espresso Poster Batch)";
      body = jp.handoff_examples.poster;
    } else if (tab === "handoff-edit") {
      title = "Sanitized Dispatcher & Judge Handoff Template (Sunfire to Ice Reference Edit Batch)";
      body = jp.handoff_examples.edit;
    }

    document.getElementById("agent-viewer").innerHTML = `
      <div style="font-size:12.5px;font-weight:600;color:#475569;margin-bottom:8px">${esc(title)}</div>
      <pre class="code-block"><code>${esc(body)}</code></pre>
    `;
  }

  document.querySelectorAll("#agent-tabs .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#agent-tabs .tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderAgentViewer(btn.dataset.agent);
    });
  });

  // ---- 13. Judge Calibration Chart & Agreement Table ----
  function renderJudgeCalibration() {
    const judges = SUMMARY.judge_panel.judges;
    const container = document.getElementById("judge-calibration-chart");
    const W = 520, leftPad = 140, rightPad = 24, barW = W - leftPad - rightPad, rowH = 52, topPad = 18;
    const H = topPad + judges.length * rowH + 34;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Judge vote strictness distribution">`;
    judges.forEach((j, idx) => {
      const y = topPad + idx * rowH;
      const pW = (j.pass / j.total) * barW;
      const uW = (j.unsure / j.total) * barW;
      const fW = (j.fail / j.total) * barW;
      svg += `<text x="${leftPad - 10}" y="${y + 16}" text-anchor="end" font-size="12.5" font-weight="700" fill="#0f172a">${esc(j.model)}</text>`;
      svg += `<text x="${leftPad - 10}" y="${y + 30}" text-anchor="end" font-size="11" fill="#64748b">${esc(j.agent)} · ${esc(j.effort)}</text>`;
      svg += `<g class="jcal-row" data-idx="${idx}" style="cursor:pointer">`;
      svg += `<rect x="${leftPad}" y="${y + 6}" width="${pW}" height="24" rx="4" fill="#10b981" />`;
      svg += `<rect x="${leftPad + pW}" y="${y + 6}" width="${uW}" height="24" fill="#f59e0b" />`;
      svg += `<rect x="${leftPad + pW + uW}" y="${y + 6}" width="${fW}" height="24" rx="3" fill="#ef4444" />`;
      svg += `<text x="${leftPad + 8}" y="${y + 22}" font-size="11.5" font-weight="700" fill="#ffffff">${j.pass_pct.toFixed(1)}% pass</text>`;
      svg += `</g>`;
    });

    svg += `<text x="${leftPad}" y="${H - 8}" font-size="11" fill="#059669" font-weight="600">■ Pass</text>`;
    svg += `<text x="${leftPad + 64}" y="${H - 8}" font-size="11" fill="#d97706" font-weight="600">■ Unsure</text>`;
    svg += `<text x="${leftPad + 140}" y="${H - 8}" font-size="11" fill="#dc2626" font-weight="600">■ Fail</text>`;
    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll(".jcal-row").forEach(g => {
      const j = judges[Number(g.dataset.idx)];
      bindTooltip(g, () => `
        <div class="tt-title">${esc(j.model)} (${esc(j.agent)})</div>
        <div class="tt-row"><span>Pass</span><strong>${j.pass}/414 (${j.pass_pct}%)</strong></div>
        <div class="tt-row"><span>Unsure</span><strong>${j.unsure}/414 (${j.unsure_pct}%)</strong></div>
        <div class="tt-row"><span>Fail</span><strong>${j.fail}/414 (${j.fail_pct}%)</strong></div>
      `);
    });

    const tbody = document.getElementById("agreement-tbody");
    tbody.innerHTML = [
      `<tr style="background:#f8fafc;font-weight:700">
        <td>All 3 Judges Unanimous (3/3 exact match)</td>
        <td class="num">${SUMMARY.judge_panel.unanimous_checks} / ${SUMMARY.judge_panel.total_checks}</td>
        <td class="num"><span class="pill pill-pass">${SUMMARY.judge_panel.unanimous_pct}%</span></td>
      </tr>`,
      ...SUMMARY.judge_panel.pairwise_agreement.map(p => `
        <tr>
          <td><code>${esc(p.judge_a)}</code> vs. <code>${esc(p.judge_b)}</code></td>
          <td class="num">${p.agree} / ${p.total}</td>
          <td class="num"><strong>${p.pct.toFixed(1)}%</strong></td>
        </tr>
      `),
    ].join("");
  }

  // ---- 14. Exact Token Usage Chart & Tables ----
  function renderTokenUsage() {
    const tu = SUMMARY.token_usage;
    const agents = tu.by_agent;
    const container = document.getElementById("token-bar-chart");
    const maxTot = Math.max(...agents.map(a => a.total_io_tokens));

    const W = 940, leftPad = 195, rightPad = 145, barW = W - leftPad - rightPad, rowH = 48, topPad = 18;
    const H = topPad + agents.length * rowH + 26;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Exact token usage stacked bar chart by agent">`;
    [0, 200000, 400000, 600000, 800000].forEach(t => {
      if (t > maxTot * 1.1) return;
      const x = leftPad + (t / (maxTot * 1.04)) * barW;
      svg += `<line x1="${x}" y1="${topPad - 4}" x2="${x}" y2="${H - 22}" stroke="#e2e8f0" stroke-dasharray="${t === 0 ? "" : "3,3"}" />`;
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#64748b">${t === 0 ? "0" : `${t / 1000}k`}</text>`;
    });

    agents.forEach((a, idx) => {
      const y = topPad + idx * rowH;
      const scale = barW / (maxTot * 1.04);
      const wIn = a.input_tokens * scale;
      const wCW = a.cache_write_tokens * scale;
      const wCR = a.cache_read_tokens * scale;
      const wOut = a.output_tokens * scale;

      svg += `<text x="${leftPad - 12}" y="${y + 17}" text-anchor="end" font-size="13" font-weight="700" fill="#0f172a">${esc(a.agent)}</text>`;
      svg += `<text x="${leftPad - 12}" y="${y + 31}" text-anchor="end" font-size="11" fill="#64748b">${esc(a.model)}</text>`;
      svg += `<g class="tok-row" data-idx="${idx}" style="cursor:pointer">`;
      svg += `<rect x="${leftPad}" y="${y + 6}" width="${wIn}" height="24" fill="#2563eb" />`;
      svg += `<rect x="${leftPad + wIn}" y="${y + 6}" width="${wCW}" height="24" fill="#0ea5e9" />`;
      svg += `<rect x="${leftPad + wIn + wCW}" y="${y + 6}" width="${wCR}" height="24" fill="#94a3b8" />`;
      svg += `<rect x="${leftPad + wIn + wCW + wCR}" y="${y + 6}" width="${wOut}" height="24" rx="2" fill="#10b981" />`;
      svg += `<text x="${leftPad + wIn + wCW + wCR + wOut + 10}" y="${y + 22}" font-size="12" font-weight="700" fill="#0f172a" font-family="IBM Plex Mono, monospace">${fmtInt(a.total_io_tokens)}</text>`;
      svg += `</g>`;
    });
    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll(".tok-row").forEach(g => {
      const a = agents[Number(g.dataset.idx)];
      bindTooltip(g, () => `
        <div class="tt-title">${esc(a.agent)} · ${esc(a.model)} (12 runs)</div>
        <div class="tt-row"><span>Uncached Input</span><strong>${fmtInt(a.input_tokens)}</strong></div>
        <div class="tt-row"><span>Cache Write</span><strong>${fmtInt(a.cache_write_tokens)}</strong></div>
        <div class="tt-row"><span>Cache Read</span><strong>${fmtInt(a.cache_read_tokens)}</strong></div>
        <div class="tt-row"><span>Output</span><strong>${fmtInt(a.output_tokens)}</strong></div>
        <div class="tt-row"><span>Thinking</span><strong>${fmtInt(a.thinking_tokens)}</strong></div>
        <div class="tt-row"><span>Total I/O</span><strong>${fmtInt(a.total_io_tokens)}</strong></div>
      `);
    });

    // Agent table
    const atb = document.getElementById("agent-tokens-tbody");
    const tot = tu.totals;
    atb.innerHTML = agents.map(a => `
      <tr>
        <td><strong><code>${esc(a.agent)}</code></strong></td>
        <td>${esc(a.role)}</td>
        <td><code>${esc(a.model)}</code> <span class="subtext">${esc(a.effort)} effort</span></td>
        <td class="num">${a.sessions}</td>
        <td class="num">${fmtInt(a.input_tokens)}</td>
        <td class="num">${fmtInt(a.cache_write_tokens)}</td>
        <td class="num">${fmtInt(a.cache_read_tokens)}</td>
        <td class="num">${fmtInt(a.output_tokens)}</td>
        <td class="num">${fmtInt(a.thinking_tokens)}</td>
        <td class="num"><strong>${fmtInt(a.total_io_tokens)}</strong></td>
      </tr>
    `).join("") + `
      <tr style="background:#f8fafc;font-weight:700">
        <td colspan="3">Combined Total (Dispatcher + 3 Blind Vision Judges)</td>
        <td class="num">48</td>
        <td class="num">${fmtInt(tot.input_tokens)}</td>
        <td class="num">${fmtInt(tot.cache_write_tokens)}</td>
        <td class="num">${fmtInt(tot.cache_read_tokens)}</td>
        <td class="num">${fmtInt(tot.output_tokens)}</td>
        <td class="num">${fmtInt(tot.thinking_tokens)}</td>
        <td class="num">${fmtInt(tot.total_io_tokens)}</td>
      </tr>`;

    // Batch table
    const btb = document.getElementById("batch-tokens-tbody");
    btb.innerHTML = tu.by_batch.map(b => `
      <tr>
        <td class="mono"><strong>${esc(b.batch)}</strong></td>
        <td>${esc(TESTS_BY_ID[b.test]?.name || b.test)}</td>
        <td class="num">${b.images}</td>
        <td><span class="pill ${b.log_source === "initial" ? "pill-pass" : "pill-unsure"}">${esc(b.log_source)}</span></td>
        <td class="num">${b.wall_seconds.toFixed(1)} s</td>
        <td class="num">${fmtInt(b.input_tokens)}</td>
        <td class="num">${fmtInt(b.cache_write_tokens)}</td>
        <td class="num">${fmtInt(b.cache_read_tokens)}</td>
        <td class="num">${fmtInt(b.output_tokens)}</td>
        <td class="num">${fmtInt(b.thinking_tokens)}</td>
        <td class="num"><strong>${fmtInt(b.total_io_tokens)}</strong></td>
      </tr>
    `).join("") + `
      <tr style="background:#f8fafc;font-weight:700">
        <td colspan="2">All 12 Validated Batches</td>
        <td class="num">69</td>
        <td>7 initial, 5 retry</td>
        <td class="num">${tu.total_wall_seconds.toFixed(1)} s</td>
        <td class="num">${fmtInt(tot.input_tokens)}</td>
        <td class="num">${fmtInt(tot.cache_write_tokens)}</td>
        <td class="num">${fmtInt(tot.cache_read_tokens)}</td>
        <td class="num">${fmtInt(tot.output_tokens)}</td>
        <td class="num">${fmtInt(tot.thinking_tokens)}</td>
        <td class="num">${fmtInt(tot.total_io_tokens)}</td>
      </tr>`;
  }

  // ---- Active Nav Highlighting on Scroll ----
  const navLinks = [...document.querySelectorAll(".nav-links a")];
  const sections = navLinks.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const id = `#${entry.target.id}`;
          navLinks.forEach(a => a.classList.toggle("active", a.getAttribute("href") === id));
        }
      });
    }, { rootMargin: "-25% 0px -65% 0px" });
    sections.forEach(s => io.observe(s));
  }

  // ---- Initial Render ----
  renderLeaderboard();
  renderAccuracyBarChart("all");
  renderOwnerLegend();
  renderCostScatter("all");
  renderSpeedScatter("all");
  renderHeatmap();
  renderRoster();
  renderGallery();
  renderOcrAudit();
  renderPipelineDiagram();
  renderPromptViewer("landscape");
  renderAgentViewer("dispatcher");
  renderJudgeCalibration();
  renderTokenUsage();
})();
