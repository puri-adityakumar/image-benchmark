import re, sys, html.parser
from pathlib import Path
repo = Path(sys.argv[1])
src = (repo / "index.html").read_text()
VOID = {"meta","link","img","br","hr","input","source","col","wbr","area","base","embed","track"}
class P(html.parser.HTMLParser):
    def __init__(s):
        super().__init__(); s.stack=[]; s.errors=[]; s.ids={}; s.hrefs=[]; s.srcs=[]
    def handle_starttag(s, tag, attrs):
        a=dict(attrs)
        if "id" in a: s.ids[a["id"]]=s.ids.get(a["id"],0)+1
        if tag=="a" and "href" in a: s.hrefs.append(a["href"])
        for k in ("src","href"):
            if k in a and tag in ("img","script","link"): s.srcs.append(a[k])
        if tag in VOID: return
        if tag=="p" and s.stack and s.stack[-1]=="p": s.errors.append(f"nested p line {s.getpos()}")
        s.stack.append(tag)
    def handle_endtag(s, tag):
        if tag in VOID: return
        if not s.stack or s.stack[-1]!=tag:
            s.errors.append(f"mismatch </{tag}> at {s.getpos()} stack top {s.stack[-3:]}")
            if tag in s.stack:
                while s.stack and s.stack.pop()!=tag: pass
        else: s.stack.pop()
p=P(); p.feed(src)
print("parse errors:", p.errors, "unclosed:", p.stack)
dupes={k:v for k,v in p.ids.items() if v>1}; print("duplicate ids:", dupes)
required = """overview overview-harness results results-scorecard results-breakdown by-test test-landscape test-poster test-photo test-edit cost-latency cost latency by-model model-flare model-banana21 model-sunburst model-bananapro model-hy model-seedream model-blocked method models tests method-generation method-judging method-ocr judges judges-votes judges-agreement judges-tokens limitations appendix appendix-settings appendix-cost-latency appendix-judge-votes appendix-tokens-agent appendix-tokens-batch appendix-judges appendix-data appendix-refs""".split()
mounts = """fig-pipeline fig-overall fig-test-heatmap fig-outcomes fig-checks-landscape fig-checks-poster fig-checks-photo fig-checks-edit grid-landscape grid-poster grid-photo fig-ocr profile-flare profile-banana21 profile-sunburst profile-bananapro profile-hy profile-seedream fig-cost fig-spend fig-speed-quality fig-speed fig-judges fig-agreement fig-unanimity fig-tokens fig-batches""".split()
print("missing ids:", [i for i in required+mounts if p.ids.get(i)!=1])
nonempty=[m for m in mounts if not re.search(rf'<div id="{m}"></div>', src)]
print("mounts not empty div:", nonempty, "count", len(mounts))
print("matrix present:", "matrix" in p.ids, 'id="matrix"' in src)
bad=[h for h in p.hrefs if h.startswith("#") and h[1:] not in p.ids]; print("broken hash links:", bad)
toc = re.search(r'<nav class="toc".*?</nav>', src, re.S).group(0)
print("toc links:", len(re.findall(r'href="#', toc)))
locals_=[x for x in p.srcs+p.hrefs if not re.match(r"(https?:|#|mailto:)", x)]
missing=[x for x in locals_ if not (repo / x).resolve().exists()]
print("local refs:", len(locals_), "missing:", missing)
# dash / banned checks
files = {"index.html": src, "assets/styles.css": (repo/"assets/styles.css").read_text(), "assets/toc.js": (repo/"assets/toc.js").read_text()}
if (repo / "README.md").exists():
    files["README.md"] = (repo / "README.md").read_text()
for name, t in files.items():
    em=[m.start() for m in re.finditer("\u2014", t)]
    en=[t[max(0,m.start()-12):m.start()+6] for m in re.finditer("\u2013", t)]
    print(name, "em:", len(em), "en:", en)
    for pat in ["gradient","box-shadow","Inter[^a-z]","/Users/","[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}","session","credit","border-radius: *([3-9]|[1-9][0-9])","api[_-]?key"]:
        hits=re.findall(pat,t,re.I)
        if hits: print("  ", name, pat, hits[:5])
# order of css and scripts
print([l for l in re.findall(r'<link rel="stylesheet" href="([^"]+)"', src)])
print(re.findall(r'<script src="([^"]+)"', src))
# visible prose word count (excluding tables, prompts, pre, toc, figcaptions)
body = re.search(r"<body>(.*)</body>", src, re.S).group(1)
def words(x):
    x=re.sub(r"<script.*?</script>","",x,flags=re.S); x=re.sub(r"<[^>]+>"," ",x);
    import html as h; return len(h.unescape(x).split())
prose = re.sub(r'<nav class="toc".*?</nav>|<table.*?</table>|<blockquote.*?</blockquote>|<pre>.*?</pre>|<figcaption>.*?</figcaption>|<ol class="checks".*?</ol>', "", body, flags=re.S)
print("words total visible:", words(body), "prose only:", words(prose))
missing_ids = [i for i in required + mounts if p.ids.get(i) != 1]
if p.errors or p.stack or dupes or missing_ids or nonempty or bad or missing:
    sys.exit(1)
