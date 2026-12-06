#!/usr/bin/env python3
"""Render index.html from index.template.html and the report data files."""
import csv, html, json, re, sys
from pathlib import Path

REPO = Path(sys.argv[1])
TPL = Path(__file__).with_name("index.template.html")

S = json.loads((REPO / "data/benchmark-summary.json").read_text())
P = json.loads((REPO / "data/per-image-scores.json").read_text())
T = json.loads((REPO / "data/judge-tokens.json").read_text())
R = list(csv.DictReader((REPO / "data/model-roster.csv").open()))

meta, models, tests, jp = S["meta"], S["models"], S["tests"], S["judge_panel"]
M = {m["id"]: m for m in models}
TESTS = {t["id"]: t for t in tests}
esc = lambda s: html.escape(str(s), quote=False)

# Sanity: the JSON token file and the summary copy must agree.
assert T["totals"] == S["token_usage"]["totals"], "token totals differ between files"
assert len(P) == meta["scored_images"]
for row in R:
    m = next(x for x in models if x["name"] == row["model_name"])
    assert float(row["list_price_t2i_usd"]) == m["list_price_t2i_usd"], row["model_name"]
    if row["all_4_pass"]:
        assert int(row["all_4_pass"]) == m["all_pass"], row["model_name"]

ranked = sorted([m for m in models if m["all_pass"] is not None], key=lambda m: (-m["all_pass"], -m["t2i_pass"]))
partial = [m for m in models if m["all_pass"] is None and m["images_scored"] > 0]
blocked_order = [b["model"] for b in S["blocked_routes"]]
blocked = sorted([m for m in models if m["images_scored"] == 0], key=lambda m: blocked_order.index(m["name"]))
scored = ranked + partial
roster = scored + blocked
SCORED_IDS = [m["id"] for m in scored]

def n(x): return f"{x:,}"
def pct(x): return f"{x:.1f}%"
def secs(x): return f"{x:.1f} s"
def price(x):
    s = f"{x:.4f}".rstrip("0")
    whole, dec = s.split(".")
    return f"${whole}.{dec.ljust(3, '0')}"
def usd4(x): return f"${x:.4f}"
def dims(d): return d.replace("x", " × ")

NUM = ' class="num"'

def table(cls, label, head, rows, foot=None, numcols=(), sort_cols=None, sort_keys=None):
    out = [f'          <div class="table-wrap" role="region" aria-label="{esc(label)}" tabindex="0">',
           f'            <table class="{cls}">']
    if head:
        head_cells = []
        for i, h in enumerate(head):
            attrs = NUM if i in numcols else ""
            if sort_cols and i in sort_cols:
                stype, sdir = sort_cols[i]
                attrs += f' data-sort-type="{stype}" data-sort-default="{sdir}"'
            head_cells.append(f'<th scope="col"{attrs}>{h}</th>')
        out.append(f'              <thead><tr>{"".join(head_cells)}</tr></thead>')
    out.append("              <tbody>")
    for r_idx, r in enumerate(rows):
        keys = sort_keys[r_idx] if sort_keys else None
        k0 = f' data-sort="{esc(keys[0])}"' if keys and keys[0] is not None else ""
        cells = f'<th scope="row"{k0}>{r[0]}</th>'
        for i, c in enumerate(r[1:], start=1):
            attrs = NUM if i in numcols else ""
            if keys and keys[i] is not None:
                attrs += f' data-sort="{esc(keys[i])}"'
            cells += f'<td{attrs}>{c}</td>'
        out.append(f"                <tr>{cells}</tr>")
    out.append("              </tbody>")
    if foot:
        cells = f'<th scope="row">{foot[0]}</th>' + "".join(
            f'<td{NUM if i in numcols else ""}>{c}</td>' for i, c in enumerate(foot[1:], start=1))
        out.append(f"              <tfoot><tr>{cells}</tr></tfoot>")
    out += ["            </table>", "          </div>"]
    return "\n".join(out)

tables = {}

# Table: key figures
with_outputs = sum(1 for m in models if m["images_scored"] > 0)
checks_per_image = len(tests[0]["checks"])
assert all(len(t["checks"]) == checks_per_image for t in tests)
tables["key"] = table("kv", "Key figures table", None, [
    ["Models tested", n(len(models))],
    ["Models with outputs", n(with_outputs)],
    ["Images scored", n(meta["scored_images"])],
    ["Checks per image", n(checks_per_image)],
    ["Judge reviews", f'{n(meta["valid_judge_reviews"])} valid of {n(meta["expected_judge_reviews"])}'],
    ["Unanimous checks", f'{n(meta["unanimous_checks"])} of {n(meta["total_checklist_items"])} ({pct(meta["unanimous_pct"])})'],
    ["List spend", f'${meta["list_spend_success_usd"]:.2f} for scored images; ${meta["list_spend_all_requests_usd"]:.2f} for all {meta["submitted_requests_total"]} requests'],
    ["Judging tokens", f'{n(T["totals"]["total_io_tokens"])} input and output'],
    ["Judging wall time", f'{n(T["total_wall_seconds"])} s'],
])

# Table: roster
def status(m):
    note = m["route_note"]
    if m["route_status"] == "healthy":
        return '<span class="status status-ok"><span class="status-dot" aria-hidden="true"></span><span>Complete</span></span>'
    if m["route_status"] == "partial":
        code = re.search(r"\((\d{3})\)", note).group(1)
        return f'<span class="status status-warn"><span class="status-dot" aria-hidden="true"></span><span>Partial: T2I only (edit HTTP&nbsp;{code})</span></span>'
    if "queued" in note:
        secs_ = re.search(r">(\d+)s", note).group(1)
        return f'<span class="status status-bad"><span class="status-dot" aria-hidden="true"></span><span>Blocked: queued past {secs_}&nbsp;s</span></span>'
    code = re.search(r"\((\d{3})\)", note).group(1)
    return f'<span class="status status-bad"><span class="status-dot" aria-hidden="true"></span><span>Blocked: HTTP&nbsp;{code}</span></span>'

MODEL_URLS = {
    "flare": "https://openai.com/index/introducing-images-2-6/",
    "sunburst": "https://openai.com/index/introducing-images-2-6/",
    "banana21": "https://deepmind.google/models/model-cards/nano-banana-2-1/",
    "bananapro": "https://blog.google/innovation-and-ai/products/nano-banana-pro/",
    "hy": "https://arxiv.org/abs/2509.23951",
    "seedream": "https://seed.bytedance.com/en/seedream5_0_pro",
    "fluxdev": "https://bfl.ai/blog/flux-2",
    "fluxklein": "https://bfl.ai/blog/flux2-klein-towards-interactive-visual-intelligence",
    "wan": "https://www.alibabacloud.com/help/en/model-studio/wan-image-generation-and-editing-api-reference",
}

rows = []
for m in roster:
    slugs = f'<code>{esc(m["generate_slug"])}</code>' if m["generate_slug"] == m["edit_slug"] else \
        f'<code>{esc(m["generate_slug"])}</code><br><code>{esc(m["edit_slug"])}</code>'
    if not m["t2i_dims"]:
        size = "No output"
    else:
        size = "<br>".join([dims(d) for d in m["t2i_dims"]] + ([dims(d) for d in m["edit_dims"]] or ["No edit output"]))
    p = price(m["list_price_t2i_usd"]) if m["list_price_t2i_usd"] == m["list_price_edit_usd"] else \
        f'{price(m["list_price_t2i_usd"])}<br>{price(m["list_price_edit_usd"])}'
    url = MODEL_URLS.get(m["id"])
    name_cell = f'<a href="{url}" target="_blank" rel="noopener">{esc(m["name"])}</a>' if url else esc(m["name"])
    rows.append([name_cell, esc(m["owner"]), slugs, size, p, status(m)])
tables["roster"] = table("roster", "Model roster table",
    ["Model", "Owner", "GMI slug", "Output size", "List $/image", "Status"], rows, numcols=(4,))

# Table: blocked routes
def observed(b):
    o = b["observed"]
    q = re.match(r">(\d+)s stuck queued", o)
    if q:
        return f"Stayed queued on GMI past {q.group(1)} s"
    e = re.match(r"Backend error \((\d{3})\) in (~?)([\d.]+)s(?:; T2I (\d+)/(\d+) succeeded)?", o)
    assert e, o
    about = "about " if e.group(2) else ""
    s = f"HTTP {e.group(1)} after {about}{e.group(3)} s"
    if e.group(4):
        s += f"; text-to-image succeeded {e.group(4)} of {e.group(5)}"
    return s
rows = [[esc(b["model"].replace(" (Edit only)", " (edit)")), esc(b["owner"]),
         f'{b["attempts_tried"]} ({esc(b["tests_tried"])})', observed(b)] for b in S["blocked_routes"]]
tables["blocked"] = table("blocked-table", "Blocked routes table",
    ["Route", "Owner", "Attempts tried", "What happened"], rows, numcols=())

# Table: tests
STRESS = {"landscape": "Composition and placement", "poster": "Exact text and layout",
          "photo": "Materials, light, and liquid level", "edit": "Local recolor with preservation"}
attempts = {t["id"]: max(i["attempt"] for i in P if i["test"] == t["id"]) for t in tests}
rows = [[esc(t["name"]), "Edit" if t["id"] == "edit" else "Text-to-image", STRESS[t["id"]],
         n(attempts[t["id"]]), n(len(t["checks"])), "Yes" if t["public_images_included"] else "No"] for t in tests]
tables["tests"] = table("tests-table", "Test design table",
    ["Test", "Type", "What it stresses", "Attempts per model", "Checks", "Images published"], rows, numcols=(3, 4))

# Table: scorecard (sortable via data-sort attributes)
rows, sort_keys = [], []
for m in scored:
    if m["all_pass"] is not None:
        allc = f'{m["all_pass"]} ({pct(m["all_pct"])})'
        edit = n(m["edit_pass"])
        p = m["list_price_display"]
    else:
        allc = "Not ranked"
        edit = "HTTP " + re.search(r"\((\d{3})\)", m["route_note"]).group(1)
        p = f'{m["list_price_display"]} (2K min)'
    rows.append([esc(m["name"]), esc(m["owner"]), allc, f'{m["t2i_pass"]} ({pct(m["t2i_pct"])})', edit,
                 f'{m["perfect_images"]}/{m["perfect_total"]}', secs(m["median_seconds"]), p])
    perfect_ratio = round(m["perfect_images"] / m["perfect_total"], 6) if m["perfect_total"] else None
    sort_keys.append([
        m["name"],
        m["owner"],
        m["all_pass"],
        m["t2i_pass"],
        m["edit_pass"],
        perfect_ratio,
        m["median_seconds"],
        m["list_price_t2i_usd"],
    ])
scorecard_sort = {
    0: ("text", "asc"),
    1: ("text", "asc"),
    2: ("num", "desc"),
    3: ("num", "desc"),
    4: ("num", "desc"),
    5: ("num", "desc"),
    6: ("num", "asc"),
    7: ("num", "asc"),
}
tables["scorecard"] = table("scorecard", "Scorecard table",
    ["Model", "Owner", "All tests /72", "Text-to-image /54", "Edit /18", "Perfect images", "Median time", "List $/image"],
    rows, numcols=(2, 3, 4, 5, 6, 7), sort_cols=scorecard_sort, sort_keys=sort_keys)

# Table: edit split
ed = sorted([m for m in ranked], key=lambda m: (-m["by_test"]["edit"]["pass"], ranked.index(m)))
rows = [[esc(m["name"]), n(m["by_test"]["edit"]["pass"]), n(m["by_test"]["edit"]["recolor_pass"]),
         n(m["by_test"]["edit"]["preserve_pass"])] for m in ed]
for m in ed:
    b = m["by_test"]["edit"]; assert b["recolor_pass"] + b["preserve_pass"] == b["pass"]
tables["edit"] = table("edit-scores", "Edit scores table",
    ["Model", "Score /18", "Did the edit /9", "Kept the rest /9"], rows, numcols=(1, 2, 3))

# Table: cost
rows, tot_spend, tot_pass, tot_imgs = [], 0.0, 0, 0
cpp = {}
for m in scored:
    passed = m["all_pass"] if m["all_pass"] is not None else m["t2i_pass"]
    spend = m["success_list_spend_usd"]
    cpp[m["id"]] = spend / passed
    tot_spend += spend; tot_pass += passed; tot_imgs += m["images_scored"]
    edit_price = price(m["list_price_edit_usd"]) if m["edit_dims"] else "No edit output"
    passed_cell = n(passed) if m["all_pass"] is not None else f"{n(passed)} (text-to-image)"
    rows.append([esc(m["name"]), price(m["list_price_t2i_usd"]), edit_price, n(m["images_scored"]),
                 usd4(spend), passed_cell, usd4(spend / passed)])
assert abs(round(tot_spend, 4) - meta["list_spend_success_usd"]) < 1e-9, tot_spend
assert tot_imgs == meta["scored_images"]
foot = ["Total", "", "", n(tot_imgs), usd4(tot_spend), n(tot_pass), usd4(tot_spend / tot_pass)]
tables["cost"] = table("cost-table", "Cost table",
    ["Model", "List $/image, text-to-image", "List $/image, edit", "Images scored", "List spend", "Checks passed", "Cost per passed check"],
    rows, foot=foot, numcols=(1, 2, 3, 4, 5, 6))

# Table: latency
rows, under3 = [], 0
for m in scored:
    u = m["timed_samples"] - m["fresh_timed_samples"]; under3 += u
    rows.append([esc(m["name"]), n(m["timed_samples"]), n(u), f'{m["min_seconds"]:.1f}', f'{m["median_seconds"]:.1f}',
                 f'{m["median_fresh_seconds"]:.1f}', f'{m["max_seconds"]:.1f}'])
tables["latency"] = table("latency-table", "Latency table",
    ["Model", "Timed calls", "Under 3 s", "Min", "Median", "Fresh median", "Max"], rows, numcols=(1, 2, 3, 4, 5, 6))

# Table: judges
rows = [[j["id"].capitalize(), f'<code>{esc(j["model"])}</code>', esc(j.get("effort", "medium")), n(j["total"]),
         pct(j["pass_pct"]), pct(j["fail_pct"]), pct(j["unsure_pct"])] for j in jp["judges"]]
tables["judges"] = table("judge-table", "Votes by judge table",
    ["Judge", "Model", "Reasoning", "Votes", "Pass", "Fail", "Unsure"], rows, numcols=(3, 4, 5, 6))

# Tables: tokens
K = ["input_tokens", "cache_write_tokens", "cache_read_tokens", "output_tokens", "thinking_tokens"]
rows = [[esc(a["agent"]), f'<code>{esc(a["model"])}</code>'] + [n(a[k]) for k in K] + [n(a["total_io_tokens"])] for a in T["by_agent"]]
foot = ["Total", ""] + [n(T["totals"][k]) for k in K] + [n(T["totals"]["total_io_tokens"])]
for k in K + ["total_io_tokens"]:
    assert sum(a[k] for a in T["by_agent"]) == T["totals"][k], k
tables["tokens-agent"] = table("token-table", "Token use by agent table",
    ["Agent", "Model", "Uncached input", "Cache write", "Cache read", "Output", "Thinking", "I/O total"], rows, foot=foot,
    numcols=(2, 3, 4, 5, 6, 7))
rows = [[esc(b["batch"]), esc(b["log_source"]), n(b["images"]), f'{b["wall_seconds"]:.1f}'] + [n(b[k]) for k in K] +
        [n(b["total_io_tokens"])] for b in T["by_batch"]]
foot = ["Total", "", n(sum(b["images"] for b in T["by_batch"])), f'{sum(b["wall_seconds"] for b in T["by_batch"]):,.1f}'] + \
       [n(sum(b[k] for b in T["by_batch"])) for k in K] + [n(sum(b["total_io_tokens"] for b in T["by_batch"]))]
tables["tokens-batch"] = table("token-table", "Token use by batch table",
    ["Batch", "Log", "Images", "Time (s)", "Uncached input", "Cache write", "Cache read", "Output", "Thinking", "I/O total"],
    rows, foot=foot, numcols=tuple(range(2, 10)))

# Verify the judge instructions differ only by name, description, model ID, and reasoning effort.
ins = jp["agent_instructions"]
def normalize(text, agent, model):
    text = text.replace(agent, "<AGENT>").replace(model, "<MODEL>")
    text = re.sub(r"^description: .*$", "description: <DESC>", text, flags=re.M)
    return re.sub(r"^reasoningEffort: .*$", "reasoningEffort: <EFFORT>", text, flags=re.M)
judge_models = {j["agent"]: j["model"] for j in jp["judges"]}
norm = {a: normalize(ins[a], a, judge_models[a]) for a in ins}
assert len(set(norm.values())) == 1, "judge instructions differ beyond name, description, model ID, and reasoningEffort"

page = TPL.read_text()
page = re.sub(r"\{\{table:([a-z0-9-]+)\}\}", lambda mo: tables[mo.group(1)], page)
page = re.sub(r"\{\{prompt:([a-z]+)\}\}", lambda mo: esc(TESTS[mo.group(1)]["prompt"]), page)
def checks(tid):
    items = "\n".join(f"            <li>{esc(c['label'])}</li>" for c in TESTS[tid]["checks"])
    return f'          <ol class="checks" aria-label="Checks">\n{items}\n          </ol>'
page = re.sub(r"\{\{checks:([a-z]+)\}\}", lambda mo: checks(mo.group(1)), page)
first_agent = jp["judges"][0]["agent"]
page = page.replace("{{instr:judge-primary}}", esc(ins[first_agent].strip()))
page = page.replace("{{instr:judge-sol}}", esc(ins.get("judge-sol", ins[first_agent]).strip()))
page = page.replace("{{dispatcher}}", esc(jp["dispatcher_command"]))

# Number figures and tables in order of appearance, then resolve references.
labels, counters = {}, {"fig": 0, "tab": 0}
def define(mo):
    kind, label = mo.group(1), mo.group(2)
    assert (kind, label) not in labels, label
    counters[kind] += 1
    labels[(kind, label)] = counters[kind]
    return f'{"Figure" if kind == "fig" else "Table"} {counters[kind]}.'
page = re.sub(r"\[\[(fig|tab):([a-z0-9-]+)\]\]", define, page)
page = re.sub(r"\[\[ref-(fig|tab):([a-z0-9-]+)\]\]",
              lambda mo: f'{"Figure" if mo.group(1) == "fig" else "Table"} {labels[(mo.group(1), mo.group(2))]}', page)

# Table of contents from numbered section headings and appendix summaries.
entries = []
for mo in re.finditer(r'<(section|details)[^>]*\bid="([^"]+)"[^>]*>\s*<(h2|h3|summary)>(.*?)</\3>', page):
    tag, id_, htag, text = mo.groups()
    level = 1 if htag == "h2" else 2
    num_m = re.match(r"^([0-9]+(?:\.[0-9]+)?|[A-Z])\.?\s+(.*)$", text)
    num, label = (num_m.group(1), num_m.group(2)) if num_m else ("", text)
    if id_.startswith("model-"):
        label = re.sub(r"\s+\([^)]*\)$", "", label)
    label = label.replace("Judge instructions and runner command", "Judge instructions").replace("Judge instructions and dispatcher command", "Judge instructions")
    entries.append((level, id_, num, label))
lines = ['    <nav class="toc" aria-labelledby="toc-title">', '      <h2 class="toc-title" id="toc-title">Contents</h2>', "      <ol>"]
open_sub = False
for i, (level, id_, num, label) in enumerate(entries):
    link = f'<a href="#{id_}"><span class="toc-num">{num}</span><span class="toc-label">{label}</span></a>'
    nxt = entries[i + 1][0] if i + 1 < len(entries) else 1
    if level == 1:
        if open_sub:
            lines.append("          </ol>\n        </li>"); open_sub = False
        if nxt == 2:
            lines.append(f"        <li>{link}\n          <ol>"); open_sub = True
        else:
            lines.append(f"        <li>{link}</li>")
    else:
        lines.append(f"            <li>{link}</li>")
if open_sub:
    lines.append("          </ol>\n        </li>")
lines += ["      </ol>", "    </nav>"]
page = page.replace("{{toc}}", "\n".join(lines))

assert "{{" not in page and "[[" not in page, "unreplaced marker"
(REPO / "index.html").write_text(page)

print("figures", counters["fig"], "tables", counters["tab"])
for (k, l), v in sorted(labels.items(), key=lambda kv: (kv[0][0], kv[1])):
    print(f"  {k} {v}: {l}")
print("toc entries", len(entries))
for e in entries: print("  ", e)
print("under 3 s calls", under3)
print("cost per passed check", {k: round(v, 5) for k, v in cpp.items()}, "total", round(tot_spend / tot_pass, 5))
print("ranked", [m["id"] for m in ranked], "partial", [m["id"] for m in partial], "blocked", [m["id"] for m in blocked])
