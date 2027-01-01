const byId = id => document.getElementById(id);
const variants = ["a", "b"];
const safe = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const file = (slot, size = "full") => `assets/${size}/${slot}.jpg`;

async function load(name) {
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw new Error(`Cannot load ${name}`);
  return response.json();
}

function diff(a, b) {
  const other = b.split(" ");
  return a.split(" ").map((word, i) => word === other[i] ? safe(word) : `<mark>${safe(word)}</mark>`).join(" ");
}

function caption(row, score, reviews) {
  if (row.status !== "ok") return "Refused";
  if (!score) return `${Object.keys(reviews).length}/5 reviews · not scored`;
  const n = score.checks.filter(v => v === "pass").length;
  const unsure = score.checks.filter(v => v === "unsure").length;
  return `${n}/6 pass${unsure ? ` · ${unsure} unsure` : ""}`;
}

function image(slot, row, label) {
  if (row.status !== "ok") return `<span class="absent">No image<br>Safety refusal</span>`;
  return `<a href="${file(slot)}" target="_blank" rel="noopener" aria-label="Open ${safe(label)} at judge resolution">
    <img src="${file(slot, "thumb")}" width="480" height="480" alt="${safe(label)}" loading="lazy"></a>`;
}

function observation(check, index, item) {
  const expected = check.expected[item.index];
  const value = item.score?.checks[index];
  const verdict = value ? `<span class="${value}">${value}</span>` : "not scored";
  const votes = Object.entries(item.reviews).map(([judge, answers]) =>
    `<li>${safe(judge)}: ${safe(answers[index])}</li>`).join("");
  return `<td><span class="target">${variants[item.index].toUpperCase()} target</span>
    <b>${safe(expected)}</b> · ${verdict}${votes ? `<ul>${votes}</ul>` : ""}</td>`;
}

function audit(pair, items) {
  return `<details><summary>Inspect the six checks</summary>
    <div class="table" tabindex="0" role="region" aria-label="Expected answers and judge observations">
    <table><thead><tr><th>Question</th><th>A · Expected and observed</th><th>B · Expected and observed</th></tr></thead>
    <tbody>${pair.checks.map((c, i) => `<tr><th scope="row"><small>${c.expected[0] === c.expected[1] ? "Control" : "Switch"}</small>
      ${safe(c.question)}</th>${items.map(item => observation(c, i, item)).join("")}</tr>`).join("")}</tbody></table>
    </div></details>`;
}

function canvasContext(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#faf9f5";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#163e46";
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

async function paint(ctx, item, x, y, size) {
  if (item.row.status !== "ok") {
    ctx.save();
    ctx.fillStyle = "#eeeee8";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#52656a";
    ctx.textAlign = "center";
    ctx.font = "28px monospace";
    ctx.fillText("Safety refusal", x + size / 2, y + size / 2);
    ctx.restore();
    return;
  }
  const view = new Image();
  view.src = file(item.slot);
  await view.decode();
  ctx.drawImage(view, x, y, size, size);
}

function onSave(button, name, render) {
  button.dataset.label ??= button.textContent;
  button.textContent = button.dataset.label;
  button.onclick = async () => {
    button.disabled = true;
    try {
      const ctx = await render();
      const link = document.createElement("a");
      link.download = `switch-${name}.png`;
      link.href = ctx.canvas.toDataURL("image/png");
      link.click();
      button.textContent = button.dataset.label;
    } catch {
      button.textContent = "Could not save. Retry";
    } finally {
      button.disabled = false;
    }
  };
}

async function exportPair(pair, model, seed, items) {
  const ctx = canvasContext(1600, 1060);
  ctx.font = "bold 52px Georgia, serif";
  ctx.fillText(pair.name, 56, 78);
  ctx.font = "28px monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${model.name}  /  Seed ${seed}`, 1544, 74);
  ctx.textAlign = "left";
  ctx.font = "32px Georgia, serif";
  ctx.fillText(pair.change, 56, 135);
  for (const item of items) {
    const x = 56 + 756 * item.index;
    await paint(ctx, item, x, 170, 732);
    const target = pair.checks.filter(c => c.expected[0] !== c.expected[1])
      .map(c => `${c.id.replaceAll("-", " ")}: ${c.expected[item.index]}`).join("  /  ");
    ctx.font = "bold 24px monospace";
    ctx.fillText(`${variants[item.index].toUpperCase()} asks · ${target}`, x, 950, 732);
  }
  ctx.font = "24px monospace";
  ctx.fillText("Image Benchmark v2.0 · Hugging Face pilot, not a ranking", 56, 1021);
  ctx.textAlign = "right";
  ctx.fillText("Aditya Kumar Puri", 1544, 1021);
  return ctx;
}

async function exportSheet(pair, seed, rows, isP1) {
  const ctx = canvasContext(2320, 1216);
  ctx.font = "29px monospace";
  ctx.fillText(`Image Benchmark v2.0  /  ${pair.name}`, 42, 59);
  ctx.textAlign = "right";
  ctx.fillText(`Hugging Face pilot  /  Seed ${seed}`, 2278, 59);
  ctx.textAlign = "left";
  ctx.font = "bold 67px Georgia, serif";
  ctx.fillText(pair.change, 42, 145, 2236);
  ctx.fillRect(42, 184, 2236, 2);
  ctx.fillRect(42, 1116, 2236, 2);
  ctx.font = "27px monospace";
  ctx.fillText("Targets", 42, 242);
  const changed = pair.checks.filter(c => c.expected[0] !== c.expected[1]);
  for (const [i, variant] of variants.entries()) {
    const y = 268 + 412 * i;
    ctx.font = "bold 80px Georgia, serif";
    ctx.fillText(variant.toUpperCase(), 42, y + 87);
    for (const [j, check] of changed.entries()) {
      ctx.font = "25px monospace";
      ctx.fillText(check.id.replaceAll("-", " "), 42, y + 176 + 110 * j, 184);
      ctx.font = "bold 35px sans-serif";
      ctx.fillText(check.expected[i], 42, y + 222 + 110 * j, 184);
    }
  }
  ctx.textAlign = "center";
  ctx.font = "bold 32px sans-serif";
  for (const [i, {model, items}] of rows.entries()) {
    const x = 238 + 410 * i;
    ctx.fillText(model.name, x + 200, 242, 395);
    for (const item of items) await paint(ctx, item, x, 268 + 412 * item.index, 400);
  }
  ctx.textAlign = "left";
  ctx.font = "28px monospace";
  const source = isP1 ? "P1 original pilot" : "P2 post-pilot recheck, same images as P1";
  ctx.fillText(`${source}  /  One seed, no rerolls. Not a ranking.`, 42, 1180);
  ctx.textAlign = "right";
  ctx.fillText("Aditya Kumar Puri", 2278, 1180);
  return ctx;
}

async function gallery() {
  const [suite, study, evidence, p1, p2, fifth, spec] = await Promise.all(
    ["v2", "v2-hf", "p1/evidence", "p1/summary", "p2/summary", "p2/supplement", "v2-hf-p2"].map(load)
  );
  const lookup = Object.fromEntries(evidence.attempts.map(row => [row.slot, row]));
  const replacement = spec.candidates[fifth.selection.length - 1].id;
  const scene = byId("scene");
  const attempt = byId("attempt");
  const panel = byId("panel");
  const query = new URLSearchParams(location.search);
  for (const pair of suite.pairs) scene.add(new Option(pair.name, pair.id));
  suite.seeds.forEach((value, i) => attempt.add(new Option(`${i + 1} · Seed ${value}`, i + 1)));
  for (const control of [scene, attempt, panel]) {
    const value = query.get(control.id);
    if (value && [...control.options].some(o => o.value === value)) control.value = value;
  }
  if (!query.has("scene")) scene.value = "couriers";
  if (!query.has("attempt")) attempt.value = "2";

  function update(event) {
    const pair = suite.pairs.find(p => p.id === scene.value);
    const block = `${scene.value}.${attempt.value}`;
    const seed = suite.seeds[Number(attempt.value) - 1];
    const isP1 = panel.value === "p1";
    const scores = isP1 ? p1.images : p2.images;
    const primary = isP1 ? p1 : p2.all_routes;
    const secondary = !isP1 && p2.complete_delivery.matched_blocks.includes(block);
    const included = primary.matched_blocks.includes(block);
    const memberships = [included && (isP1 ? "FLUX, Krea and Qwen" : "all five generators"),
      secondary && "the four generators with complete delivery"].filter(Boolean);
    byId("membership").textContent = memberships.length
      ? `Matched for ${memberships.join(" and ")}.` : "Individual results only. This pair is not matched under this panel.";
    byId("prompts").innerHTML = pair.prompts.map((prompt, i) =>
      `<p><b>${variants[i].toUpperCase()}</b> ${diff(prompt, pair.prompts[1-i])}</p>`).join("");
    byId("task").textContent = pair.change;
    const container = byId("examples");
    container.replaceChildren();
    const rows = [];
    const targets = pair.checks.map((c, i) => c.expected[0] === c.expected[1] ? null : i).filter(i => i !== null);
    for (const model of study.models) {
      const items = variants.map((variant, index) => {
        const slot = `${model.id}.${block}.${variant}`;
        const row = lookup[slot];
        const reviews = {...row.reviews};
        if (!isP1) {
          delete reviews[spec.replace];
          if (fifth.reviews[slot]) reviews[replacement] = fifth.reviews[slot];
        }
        return {slot, index, row, reviews, score: scores[slot]};
      });
      rows.push({model, items});
      const switches = items.flatMap(item => targets.map(i => item.score?.checks[i]));
      const complete = switches.every(Boolean);
      const verdict = !complete ? "Not scored" : switches.includes("fail") ? "Switch failed"
        : switches.includes("unsure") ? "Switch unresolved" : "Switch passed";
      const article = document.createElement("article");
      article.id = model.id;
      const canExport = items.every(item => item.row.status === "ok");
      article.innerHTML = `<div class="pair-head"><h3>${safe(model.name)}</h3><span>${verdict}</span>
        ${canExport ? '<button type="button">Save pair as PNG</button>' : ""}</div>
        <div class="images">${items.map((item, i) => `<figure>
          ${image(item.slot, item.row, `${model.name}, ${pair.name}, attempt ${attempt.value}, ${variants[i].toUpperCase()}`)}
          <figcaption><b>${variants[i].toUpperCase()}</b> ${caption(item.row, item.score, item.reviews)}</figcaption>
        </figure>`).join("")}</div>${audit(pair, items)}`;
      if (canExport) onSave(article.querySelector("button"), `${model.id}-${pair.id}-${seed}`,
        () => exportPair(pair, model, seed, items));
      container.append(article);
    }
    onSave(byId("sheet"), `all-${pair.id}-${seed}-${panel.value}`, () => exportSheet(pair, seed, rows, isP1));
    if (event) {
      const url = new URL(location.href);
      for (const control of [scene, attempt, panel]) url.searchParams.set(control.id, control.value);
      url.hash = "inspect";
      history.replaceState(null, "", url);
    }
  }
  for (const control of [scene, attempt, panel]) {
    control.disabled = false;
    control.addEventListener("change", update);
  }
  update();
  byId("sheet").disabled = false;
}

const pilotReady = gallery().catch(() => {
  byId("examples").textContent = "The gallery needs its local data files. Serve the reports directory over HTTP or open the evidence files below.";
});
