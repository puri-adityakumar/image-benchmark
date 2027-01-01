const studyImage = slot => `assets/study/${slot}.avif`;

function comparisonDialog() {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "photo-title");
  dialog.innerHTML = `<div><strong id="photo-title"></strong><button type="button">Close ×</button></div>
    <img alt=""><div><button type="button">← Previous</button><button type="button">Next →</button></div>`;
  document.body.append(dialog);
  const [close, prev, next] = dialog.querySelectorAll("button");
  const photo = dialog.querySelector("img");
  let items, current;
  function show(i) {
    current = (i + items.length) % items.length;
    const item = items[current];
    photo.src = item.href || item.querySelector("img").src;
    byId("photo-title").textContent = photo.alt = item.querySelector("img").alt;
    prev.hidden = next.hidden = items.length === 1;
  }
  close.onclick = () => dialog.close();
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  dialog.onkeydown = event => {
    if (event.key === "ArrowLeft") prev.click();
    if (event.key === "ArrowRight") next.click();
  };
  document.addEventListener("click", event => {
    const opener = event.target.closest(".zoom, .images a, .audit-example a");
    if (!opener || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    items = [...opener.closest("section").querySelectorAll(".zoom, .images a, .audit-example a")];
    show(items.indexOf(opener));
    dialog.showModal();
  });
}

const reasons = {
  unretrieved: "Image not retrieved", route_error: "Request error",
  refused: "Safety refusal", not_run: "Not requested",
};

function mountStudy(root, data) {
  const view = root.dataset.view;
  const more = view === "more";
  const edit = view === "edits";
  const {models, slots, prompts} = data;
  const query = new URLSearchParams(location.search);
  const state = {};
  const param = key => `${view}-${key}`;

  function select(key, label, options) {
    const requested = state[key] ?? query.get(param(key));
    state[key] = Object.hasOwn(options, requested) ? requested : Object.keys(options)[0];
    const choices = Object.entries(options).map(([id, text]) =>
      `<option value="${id}" ${state[key] === id ? "selected" : ""}>${safe(text)}</option>`);
    return `<label>${label}<select name="${key}">${choices.join("")}</select></label>`;
  }

  function figure(slot, title, caption) {
    const row = slots[slot];
    const absent = reasons[row?.status];
    const media = absent ? `<span class="absent">${absent}</span>` :
      `<button type="button" class="zoom" aria-label="Enlarge ${safe(title)}">
      <img src="${studyImage(slot)}" width="720" height="720" alt="${safe(title)}" loading="lazy"></button>`;
    return `<figure>${media}<figcaption>${safe(caption)}</figcaption></figure>`;
  }

  function row(id, suffix) {
    const name = models[id].name;
    const slot = `${id}.${suffix}`;
    if (more) {
      return `<article><h3>${safe(name)}</h3><div class="images">${variants.map(v =>
        figure(`${slot}.${v}`, `${name} · ${v.toUpperCase()}`, `Prompt ${v.toUpperCase()}`)).join("")}</div></article>`;
    }
    const o = slots[slot].observed;
    const note = !o ? "" : edit ? `Left: ${o.body_L} · Right: ${o.body_R}` :
      `Badges: ${o.badge_L} / ${o.badge_R} · Panes: ${o.panes_L} / ${o.panes_R}`;
    return `<article><h3>${safe(name)}</h3>${figure(slot, name, note)}</article>`;
  }

  function render() {
    let controls = "";
    if (more) {
      controls += select("pair", "Scene · requested seed", {
        "couriers.2": "Special delivery · 59041", "tower.2": "Night shift · 59041",
        "tower.3": "Night shift · 82763", "piers.3": "Last ferry · 82763",
      });
    } else if (edit) {
      controls += select("badge", "Target", {c: "Circle", t: "Triangle"});
    } else {
      controls += select("mode", "Model input", {
        direct: "Reference image", oracle: "Written description", relay: "Reader caption", blind: "No description",
      });
    }
    const blind = state.mode === "blind";
    if (!more && !blind) controls += select("ref", "Drawing", {A: "A · Circle left", B: "B · Circle right"});
    const direct = edit || state.mode === "direct";
    const roster = more ? data.additional : direct ? data.editors : data.generators;
    controls += select("model", "Model", {
      all: `All ${roster.length} ${direct ? "editors" : "generators"}`,
      ...Object.fromEntries(roster.map(id => [id, models[id].name])),
    });
    const {pair, ref, badge, model, mode} = state;
    const suffix = more ? pair : edit ? `edit${ref}${badge}` : blind ? mode : mode + ref;
    const prompt = more ? `<div class="prompts">${variants.map((v, i) =>
      `<p><b>${v.toUpperCase()}</b>${diff(prompts[pair + "." + v], prompts[pair + "." + variants[1-i]])}</p>`).join("")}</div>` :
      `<blockquote class="prompt">${safe(prompts[suffix])}</blockquote>`;
    const reference = more || blind ? "" : `<article><h3>Drawing ${ref}</h3>${figure(ref,
      `Drawing ${ref}`, direct ? "Reference input" : "For comparison only")}</article>`;
    const note = more ? "Unscored · No judge votes" :
      "Requested seed 38117 · Observations list left then right. “Other” means absent or different.";
    const selection = model === "all" ? roster : [model];
    root.innerHTML = `<div class="controls">${controls}</div>${prompt}<p class="note">${note}</p>
      <div class="study-grid ${more ? "pairs" : ""}" aria-live="polite">${reference}${selection.map(id => row(id, suffix)).join("")}</div>`;
  }

  root.onchange = event => {
    const {name, value} = event.target;
    state[name] = value;
    render();
    root.querySelector(`[name="${name}"]`).focus({preventScroll: true});
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(state)) url.searchParams.set(param(key), value);
    url.hash = view;
    history.replaceState(null, "", url);
  };
  render();
}

comparisonDialog();
const studyViews = document.querySelectorAll(".study");
const studyReady = load("study").then(data => {
  for (const root of studyViews) mountStudy(root, data);
}).catch(() => {
  for (const root of studyViews) root.textContent = "Could not load the study. Reload the page or open the observations in Data.";
});

const initialHash = location.hash;
Promise.all([pilotReady, studyReady]).then(() => {
  if (initialHash && location.hash === initialHash) {
    byId(initialHash.slice(1))?.scrollIntoView({behavior: "instant"});
  }
});
