(() => {
  "use strict";

  const summary = window.BENCHMARK_SUMMARY;
  const images = window.PER_IMAGE_SCORES || [];
  if (!summary) return;

  const shortNames = {
    flare: "Flare",
    banana21: "Nano Banana 2.1",
    sunburst: "Sunburst",
    bananapro: "Nano Banana Pro",
    hy: "Hy 3.5",
    seedream: "Seedream 5.0",
  };
  const models = summary.models
    .filter(model => model.images_scored > 0)
    .sort((a, b) => {
      const ra = a.all_pass != null ? 0 : 1;
      const rb = b.all_pass != null ? 0 : 1;
      if (ra !== rb) return ra - rb;
      return (b.all_pass ?? -1) - (a.all_pass ?? -1) || (b.t2i_pass ?? -1) - (a.t2i_pass ?? -1);
    });
  const rank = id => {
    const idx = models.findIndex(model => model.id === id);
    return idx === -1 ? 99 : idx;
  };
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

  function svg(width, height, label, description, contents, classes = "op-chart") {
    return `<svg class="${classes}" viewBox="0 0 ${width} ${Math.ceil(height)}" role="img" aria-label="${esc(label)}">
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

  const brandIcons = {
    gmi: '<svg class="op-logo op-logo-wide" viewBox="0 32 718 168" aria-hidden="true"><path fill="currentColor" d="M123.292 132.486H90.1929C87.5475 132.486 85.3844 130.091 85.3844 127.123V105.687C85.3844 102.737 87.5319 100.324 90.1929 100.324H123.292C125.937 100.324 128.1 97.9288 128.1 94.9608V73.5252C128.1 70.5746 130.247 68.162 132.908 68.162H166.007C168.653 68.162 170.816 65.7668 170.816 62.7988V41.3632C170.816 38.4126 168.668 36 166.007 36H90.2084C87.563 36 85.4 38.3952 85.4 41.3632V62.7988C85.4 65.7494 83.2526 68.162 80.5916 68.162H47.4929C44.8475 68.162 42.6844 70.5572 42.6844 73.5252V94.9608C42.6844 97.9114 40.537 100.324 37.876 100.324H4.80842C2.16301 100.324 0 102.719 0 105.687V127.123C0 130.073 2.14745 132.486 4.80842 132.486H37.9071C40.5526 132.486 42.7156 134.881 42.7156 137.849V159.285C42.7156 162.235 44.863 164.648 47.524 164.648H80.6227C83.2681 164.648 85.4311 167.043 85.4311 170.011V191.447C85.4311 194.397 87.5786 196.81 90.2396 196.81H166.038C168.684 196.81 170.847 194.415 170.847 191.447V170.011C170.847 167.061 168.699 164.648 166.038 164.648H132.94C130.294 164.648 128.131 162.253 128.131 159.285V137.849C128.131 134.899 125.984 132.486 123.323 132.486H123.292Z"/><path fill="currentColor" d="M251.408 100.341C254.054 100.341 256.217 102.736 256.217 105.704V127.14C256.217 130.09 254.069 132.503 251.408 132.503H218.31C215.664 132.503 213.501 134.898 213.501 137.866V159.302C213.501 162.252 211.354 164.665 208.693 164.665H175.594C172.949 164.665 170.786 162.27 170.786 159.302V105.722C170.786 102.771 172.933 100.358 175.594 100.358H251.393L251.408 100.341Z"/><path fill="currentColor" d="M510.68 40.1045H481.885V193.435H510.68V40.1045ZM717.43 40.1045H688.635V193.435H717.43V40.1045ZM532.41 40.1045H503.58L538.971 193.435H567.8L532.41 40.1045ZM653.242 40.1045H624.447V193.435H653.242V40.1045ZM596.594 193.435H567.799L603.189 40.1045H631.984L596.594 193.435ZM452.028 114.062V141.104C452.028 141.104 451.889 141.278 451.837 141.365H368.768V114.08H452.063H452.028V114.062Z"/><path fill="currentColor" d="M452.028 141.347V176.998C434.549 189.304 412.194 196.767 389.075 196.767C329.402 196.767 291.217 160.786 291.217 116.405C291.217 72.0236 325.757 36.0429 389.075 36.0429C411.586 36.0429 434.202 43.732 452.028 56.4025V92.0881C438.923 75.6686 414.172 63.3452 389.075 63.3452C345.023 63.3452 318.38 84.1908 318.38 116.422C318.38 148.654 347.071 169.499 389.075 169.499C414.398 169.499 438.802 157.593 451.819 141.399H452.01V141.364L452.028 141.347Z"/></svg>',
    openai: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>',
    gemini: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z"/></svg>',
    claude: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>',
    bytedance: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.8772 1.4685L24 2.5326v18.9426l-4.1228 1.0563V1.4685zm-13.3481 9.428l4.115 1.0641v8.9786l-4.115 1.0642v-11.107zM0 2.572l4.115 1.0642v16.7354L0 21.428V2.572zm17.4553 5.6205v11.107l-4.1228-1.0642V9.2568l4.1228-1.0642z"/></svg>',
    hunyuan: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 0c6.627 0 12 5.373 12 12s-5.373 12-12 12S0 18.627 0 12 5.373 0 12 0zm1.652 1.123l-.01-.001c.533.097 1.023.233 1.41.404 6.084 2.683 7.396 9.214 1.601 14.338a3.781 3.781 0 01-5.337-.328 3.654 3.654 0 01-.884-3.044c-1.934.6-3.295 2.305-3.524 4.45-.204 1.912.324 4.044 2.056 5.634l.245.067C10.1 22.876 11.036 23 12 23c6.075 0 11-4.925 11-11 0-5.513-4.056-10.08-9.348-10.877zM2.748 6.21c-.178.269-.348.536-.51.803l-.235.394.078-.167A10.957 10.957 0 001 12c0 4.919 3.228 9.083 7.682 10.49l.214.065C3.523 18.528 2.84 14.149 6.47 8.68A2.234 2.234 0 102.748 6.21zm10.157-5.172c4.408 1.33 3.61 5.41 2.447 6.924-.86 1.117-2.922 1.46-3.708 2.238-.666.657-1.077 1.462-1.212 2.291A5.303 5.303 0 0112 12.258a5.672 5.672 0 001.404-11.169 10.51 10.51 0 00-.5-.052z"/></svg>',
    grok: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/></svg>',
    kimi: '<svg class="op-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0z"/><path fill="currentColor" d="M11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z"/></svg>',
  };

  // Nested <svg> keeps each logo's own viewBox; explicit geometry replaces the HTML sizing class.
  function icon(key, x, y, width, height) {
    const markup = brandIcons[key];
    if (!markup) return "";
    return markup.replace(/^<svg class="[^"]*"/,
      `<svg class="op-diag-icon" x="${r1(x)}" y="${r1(y)}" width="${r1(width)}" height="${r1(height)}"`);
  }

  const ownerIcons = { OpenAI: "openai", Google: "gemini", ByteDance: "bytedance", Tencent: "hunyuan" };

  const judgeBadgeMap = {
    "gpt-6.2-astra": ["openai", "GPT-6.2 Astra"],
    "gpt-6.2-sol": ["openai", "GPT-6.2 Sol"],
    "claude-fable-5.2": ["claude", "Claude Fable 5.2"],
    "claude-opus-5-5": ["claude", "Claude Opus 5.5"],
    "gemini-4-neon": ["gemini", "Gemini 4 Neon"],
    "grok-4.7": ["grok", "Grok 4.7"],
    "kimi-k3.1-pro": ["kimi", "Kimi K3.1 Pro"],
  };

  // Breaks at " · " first so stat pairs stay whole, then at spaces.
  function wrapText(value, maxWidth, size) {
    const maxChars = Math.max(1, Math.floor(maxWidth / (size * 0.62)));
    const lines = [];
    let current = "";
    for (const segment of String(value).split(" · ")) {
      const joined = current ? `${current} · ${segment}` : segment;
      if (joined.length <= maxChars) {
        current = joined;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const word of segment.split(" ")) {
        const next = current ? `${current} ${word}` : word;
        if (!current || next.length <= maxChars) {
          current = next;
        } else {
          lines.push(current);
          current = word;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  const diagType = {
    title: [12, 16, "op-diag-title"],
    text: [11, 15, "op-diag-text"],
    value: [11, 15, "op-diag-value"],
    note: [10, 14, "op-diag-note"],
  };
  const baseline = (top, size, lineHeight) => top + size + (lineHeight - size) / 2 - 1.5;
  const nodeFrames = {
    plain: "op-diag-node",
    gate: "op-diag-node op-diag-node-gate",
    side: "op-diag-node op-diag-node-side",
    consensus: "op-diag-node",
  };

  function diagNode(x, y, w, items, kind = "plain") {
    const pad = 10;
    const inner = w - pad * 2;
    const left = x + pad;
    let top = y + 7;
    let body = "";
    for (const item of items) {
      if (item.chips) {
        const parts = item.chips.map(([key, label]) => ({
          key,
          label,
          width: (brandIcons[key] ? 15 : 0) + textWidth(label, 10),
        }));
        const first = baseline(top, 10, 15);
        const placed = flow(parts, left, first, inner, 10, 15);
        for (const part of placed.placed) {
          let tx = part.x;
          if (brandIcons[part.key]) {
            body += icon(part.key, part.x, part.y - 9, 11, 11);
            tx += 15;
          }
          body += text(tx, part.y, part.label, "op-diag-chip");
        }
        top = placed.bottom - (first - top) + 15;
      } else if (item.logo) {
        const logoH = 10;
        const logoW = logoH * 718 / 168;
        body += icon(item.logo, left, top + 2.5, logoW, logoH);
        body += text(left + logoW + 5, baseline(top, 11, 15), item.label, "op-diag-text");
        top += 15;
      } else if (item.bullets) {
        for (const entry of item.bullets) {
          wrapText(entry, inner - 11, 11).forEach((part, i) => {
            const bl = baseline(top, 11, 15);
            if (i === 0) body += rect(left, bl - 5, 4, 4, "op-diag-bullet");
            body += text(left + 11, bl, part, "op-diag-text");
            top += 15;
          });
        }
      } else {
        const [size, lineHeight, cls] = diagType[item.type];
        for (const part of wrapText(item.text, inner, size)) {
          body += text(left, baseline(top, size, lineHeight), part, cls);
          top += lineHeight;
        }
      }
    }
    const h = top - y + 7;
    let frame = rect(x, y, w, h, nodeFrames[kind]);
    if (kind === "consensus") frame += rect(x, y, w, 2, "op-diag-bar");
    return { svg: `<g>${frame}${body}</g>`, x, y, w, h, right: x + w, bottom: y + h, cx: x + w / 2, cy: y + h / 2 };
  }

  const nodeHeight = (w, items, kind) => diagNode(0, 0, w, items, kind).h;

  function judgePanel(x, y, w, d) {
    const pad = 10;
    const inner = w - pad * 2;
    let top = y + 7;
    let body = text(x + pad, baseline(top, 12, 16), "Blind judge panel", "op-diag-title");
    top += 16;
    for (const note of ["Isolated read-only agents", `${d.reviews} reviews · no cross-talk`]) {
      for (const part of wrapText(note, inner, 10)) {
        body += text(x + pad, baseline(top, 10, 14), part, "op-diag-note");
        top += 14;
      }
    }
    top += 6;
    const laneW = inner;
    const widest = Math.max(...d.judges.map(j => 31 + textWidth(j.name, 11) + 12 + textWidth(j.effort, 10) + 10));
    const inline = widest <= laneW;
    const laneH = inline ? 28 : 34;
    const laneGap = 6;
    const lanes = d.judges.map((judge, i) => {
      const ly = top + i * (laneH + laneGap);
      const lx = x + pad;
      const tip = `${judge.name} (${judge.model}), ${judge.effort} reasoning, read-only`;
      let lane = rect(lx, ly, laneW, laneH, "op-diag-lane");
      lane += icon(judge.icon, lx + 9, ly + (laneH - 14) / 2, 14, 14);
      if (inline) {
        lane += text(lx + 31, ly + 18, judge.name, "op-diag-name");
        lane += text(lx + laneW - 10, ly + 18, judge.effort, "op-diag-note", "end");
      } else {
        lane += text(lx + 31, ly + 15, judge.name, "op-diag-name");
        lane += text(lx + 31, ly + 28, `${judge.effort} reasoning`, "op-diag-note");
      }
      body += `<g><title>${esc(tip)}</title>${lane}</g>`;
      return { x: lx, right: lx + laneW, cy: ly + laneH / 2 };
    });
    const bottom = top + d.judges.length * (laneH + laneGap) - laneGap + pad;
    const frame = rect(x, y, w, bottom - y, "op-diag-group");
    return { svg: frame + body, lanes, x, y, w, right: x + w, bottom, mid: (lanes[0].cy + lanes[lanes.length - 1].cy) / 2 };
  }

  const linkPath = (d, cls, marker = "") =>
    `<path d="${d}" class="${cls}"${marker ? ` marker-end="url(#${marker})"` : ""}/>`;
  const dot = (x, y) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="2.5" class="op-diag-dot"/>`;
  const M = (x, y) => `M${r1(x)} ${r1(y)}`;
  const H = x => `H${r1(x)}`;
  const V = y => `V${r1(y)}`;

  const diagDefs = `<defs>${[
    ["op-diag-arrow", "op-diag-head"],
    ["op-diag-arrow-side", "op-diag-head-side"],
    ["op-diag-arrow-soft", "op-diag-head-soft"],
  ].map(([id, cls]) => `<marker id="${id}" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0.6L8 4L0 7.4Z" class="${cls}"/></marker>`).join("")}</defs>`;

  function pipelineData() {
    const checks = sum(summary.tests, test => test.checks.length);
    const scored = images.length || summary.meta.scored_images;
    const nJudges = panel.judges.length;
    const audit = summary.poster_line_audit || [];
    const owners = [...new Set(models.map(model => model.owner).filter(Boolean))];
    return {
      prompts: summary.tests.length,
      checks,
      tested: summary.models.length,
      working: models.length,
      blocked: summary.models.length - models.length,
      attempts: images.length ? Math.max(...images.map(item => item.attempt)) : 3,
      scored,
      batches: usage?.by_batch?.length ?? 12,
      nJudges,
      majority: Math.floor(nJudges / 2) + 1,
      reviews: summary.meta.valid_judge_reviews ?? scored * nJudges,
      totalChecks: panel.total_checks ?? summary.meta.total_checklist_items,
      posters: images.filter(item => item.test === "poster").length || audit[0]?.total_posters || 0,
      lines: sum(audit, row => row.total_posters),
      providers: owners.map(owner => [ownerIcons[owner] || "", owner]),
      judges: panel.judges.map(judge => {
        const [iconKey, name] = judgeBadgeMap[judge.model] || ["", judge.model];
        return { icon: iconKey, name, model: judge.model, effort: judge.effort ?? "medium" };
      }),
    };
  }

  function pipelineItems(d) {
    return {
      rubric: [
        { type: "title", text: "Locked rubric" },
        { type: "text", text: `${d.prompts} prompts · ${d.checks} checks` },
        { type: "note", text: "Frozen in benchmark.json before generation" },
      ],
      generation: [
        { type: "title", text: "Generation" },
        { logo: "gmi", label: "Cloud" },
        { type: "text", text: `${d.working} of ${d.tested} routes` },
        { type: "text", text: `${d.attempts} attempts each` },
        { type: "value", text: `${d.scored} scored images` },
        { chips: d.providers },
        ...(d.blocked > 0 ? [{ type: "note", text: `${d.blocked} blocked routes not scored` }] : []),
      ],
      gate: [
        { type: "title", text: "Blinding gate" },
        { type: "text", text: "Random IDs" },
        { type: "text", text: "Strips names, price, timing" },
        { type: "value", text: `${d.batches} shuffled batches` },
      ],
      consensus: [
        { type: "title", text: `${d.majority}-of-${d.nJudges} consensus` },
        { type: "text", text: `${d.majority} matching votes decide; else unresolved` },
        { type: "value", text: `${count(d.totalChecks)} checks` },
      ],
      report: [
        { type: "title", text: "Report" },
        { bullets: ["Scorecard", "Per-check heatmaps", "Cost & latency telemetry", "JSON / CSV exports"] },
      ],
      ocr: [
        { type: "title", text: "Tesseract OCR" },
        { type: "text", text: `${d.posters} posters · ${d.lines} lines` },
      ],
      audit: [
        { type: "title", text: "Exact-text audit" },
        { type: "text", text: "OCR + judge transcriptions" },
        { type: "note", text: "Reported separately · not in ranking" },
      ],
    };
  }

  // Wide: four columns (inputs | blinding gate | judge lanes | consensus over report)
  // with the poster audit as a dashed band underneath the main flow.
  function pipelineWide(width, d) {
    const items = pipelineItems(d);
    const mins = [136, 124, 196, 146];
    const base = sum(mins, value => value);
    const usable = width - 2;
    const gapMin = 26;
    const gap = Math.min(56, gapMin + Math.max(0, usable - base - 3 * gapMin) / 6);
    const spare = Math.max(0, usable - base - 3 * gap);
    const weights = [0.25, 0.2, 0.3, 0.25];
    const cols = [];
    let cx = 1;
    mins.forEach((min, i) => {
      const w = min + spare * weights[i];
      cols.push({ x: cx, w, mid: cx + w / 2, right: cx + w });
      cx += w + gap;
    });
    const [A, B, C, D] = cols;
    const mainTop = 24;
    let links = "";
    let labels = "";

    const rubric = diagNode(A.x, mainTop, A.w, items.rubric);
    const gen = diagNode(A.x, rubric.bottom + 28, A.w, items.generation);
    const judges = judgePanel(C.x, mainTop, C.w, d);
    const mid = judges.mid;
    const gate = diagNode(B.x, mid - nodeHeight(B.w, items.gate, "gate") / 2, B.w, items.gate, "gate");
    const consensus = diagNode(D.x, mid - nodeHeight(D.w, items.consensus, "consensus") / 2, D.w, items.consensus, "consensus");
    const report = diagNode(D.x, consensus.bottom + 28, D.w, items.report);
    const mainBottom = Math.max(gen.bottom, judges.bottom, report.bottom);

    const ocrH = nodeHeight(B.w, items.ocr, "side");
    const auditH = nodeHeight(D.w, items.audit, "side");
    const sideY = mainBottom + Math.max(36, ocrH / 2 + 18, auditH / 2 + 18);
    const ocr = diagNode(B.x, sideY - ocrH / 2, B.w, items.ocr, "side");
    const audit = diagNode(D.x, sideY - auditH / 2, D.w, items.audit, "side");

    const gateLine = line(B.mid, 17, B.mid, mainBottom + 4, "op-diag-gate");
    labels += text(B.mid, 11, "blind boundary", "op-diag-gate-label", "middle");

    links += linkPath(`${M(A.mid, rubric.bottom)}${V(gen.y)}`, "op-diag-link", "op-diag-arrow");
    labels += text(A.mid + 6, (rubric.bottom + gen.y) / 2 + 3.5, "prompts", "op-diag-label");

    const checklistY = mainTop + 22;
    links += linkPath(`${M(A.right, checklistY)}${H(C.x)}`, "op-diag-link-soft", "op-diag-arrow-soft");
    labels += text(B.mid, checklistY - 5, "checklist", "op-diag-label op-halo", "middle");

    const genY = Math.min(Math.max(mid, gen.y + 12), gen.bottom - 12);
    const elbowX = A.right + gap / 2;
    links += linkPath(genY === mid
      ? `${M(gen.right, mid)}${H(B.x)}`
      : `${M(gen.right, genY)}${H(elbowX)}${V(mid)}${H(B.x)}`, "op-diag-link", "op-diag-arrow");

    const fanOut = B.right + gap / 2;
    const fanIn = C.right + gap / 2;
    const firstCy = judges.lanes[0].cy;
    const lastCy = judges.lanes[judges.lanes.length - 1].cy;
    links += linkPath(`${M(gate.right, mid)}${H(fanOut)}`, "op-diag-link");
    links += linkPath(`${M(fanOut, firstCy)}${V(lastCy)}`, "op-diag-link");
    links += linkPath(`${M(fanIn, firstCy)}${V(lastCy)}`, "op-diag-link");
    for (const lane of judges.lanes) {
      links += linkPath(`${M(fanOut, lane.cy)}${H(lane.x)}`, "op-diag-link", "op-diag-arrow");
      links += linkPath(`${M(lane.right, lane.cy)}${H(fanIn)}`, "op-diag-link");
    }
    links += linkPath(`${M(fanIn, mid)}${H(consensus.x)}`, "op-diag-link", "op-diag-arrow");
    links += dot(fanOut, mid) + dot(fanIn, mid);

    links += linkPath(`${M(D.mid, consensus.bottom)}${V(report.y)}`, "op-diag-link", "op-diag-arrow");
    labels += text(D.mid + 6, (consensus.bottom + report.y) / 2 + 3.5, "unblind", "op-diag-label");

    links += linkPath(`${M(A.mid, gen.bottom)}${V(sideY)}${H(ocr.x)}`, "op-diag-link-side", "op-diag-arrow-side");
    labels += text(A.mid + 6, (gen.bottom + sideY) / 2 + 3.5, "posters", "op-diag-label");
    links += linkPath(`${M(ocr.right, sideY)}${H(audit.x)}`, "op-diag-link-side", "op-diag-arrow-side");
    const dropX = C.x + 24;
    links += linkPath(`${M(dropX, judges.bottom)}${V(sideY)}`, "op-diag-link-side");
    links += `<circle cx="${r1(dropX)}" cy="${r1(sideY)}" r="2.5" class="op-diag-dot-side"/>`;
    labels += text(dropX + 6, (judges.bottom + sideY) / 2 + 3.5, "judge transcriptions", "op-diag-label");
    labels += text(dropX + 6, sideY + 15, "side branch · not ranked", "op-diag-label");

    const height = Math.max(ocr.bottom, audit.bottom, sideY + 20) + 2;
    const contents = diagDefs + gateLine + links +
      [rubric, gen, gate, ocr, consensus, report, audit].map(node => node.svg).join("") + judges.svg + labels;
    return { contents, height };
  }

  // Narrow: one top-to-bottom column; judge lanes fan out from a left rail and merge on a
  // right rail, while the poster audit runs down the outer margins to the bottom.
  function pipelineNarrow(width, d) {
    const items = pipelineItems(d);
    const colW = Math.min(width, 480);
    const x0 = Math.round((width - colW) / 2);
    const nx = x0 + 26;
    const nw = colW - 52;
    const cx = x0 + colW / 2;
    const railL = x0 + 13;
    const railR = x0 + colW - 13;
    const sideX = x0 + colW - 3;
    const transX = x0 + 3;
    let links = "";
    let labels = "";

    const rubric = diagNode(nx, 1, nw, items.rubric);
    const gen = diagNode(nx, rubric.bottom + 28, nw, items.generation);
    links += linkPath(`${M(cx, rubric.bottom)}${V(gen.y)}`, "op-diag-link", "op-diag-arrow");
    labels += text(cx + 6, (rubric.bottom + gen.y) / 2 + 3.5, "prompts", "op-diag-label");

    const gateW = Math.min(nw, 240);
    const gate = diagNode(cx - gateW / 2, gen.bottom + 30, gateW, items.gate, "gate");
    links += linkPath(`${M(cx, gen.bottom)}${V(gate.y)}`, "op-diag-link", "op-diag-arrow");
    let gateLine = line(x0, gate.cy, sideX - 8, gate.cy, "op-diag-gate");
    if (gate.x - x0 >= textWidth("blind boundary", 10) + 8) {
      labels += text(x0, gate.cy - 6, "blind boundary", "op-diag-gate-label");
    }

    const judges = judgePanel(nx, gate.bottom + 30, nw, d);
    const firstCy = judges.lanes[0].cy;
    const lastCy = judges.lanes[judges.lanes.length - 1].cy;
    const splitY = judges.y - 14;
    links += linkPath(`${M(cx, gate.bottom)}${V(splitY)}${H(railL)}${V(lastCy)}`, "op-diag-link");
    links += dot(cx, splitY);
    const mergeY = judges.bottom + 14;
    links += linkPath(`${M(railR, firstCy)}${V(mergeY)}${H(cx)}`, "op-diag-link");
    judges.lanes.forEach((lane, i) => {
      links += linkPath(`${M(railL, lane.cy)}${H(lane.x)}`, "op-diag-link", "op-diag-arrow");
      links += linkPath(`${M(lane.right, lane.cy)}${H(railR)}`, "op-diag-link");
      if (i < judges.lanes.length - 1) links += dot(railL, lane.cy);
      if (i > 0) links += dot(railR, lane.cy);
    });

    const consensus = diagNode(nx, judges.bottom + 34, nw, items.consensus, "consensus");
    links += linkPath(`${M(cx, mergeY)}${V(consensus.y)}`, "op-diag-link", "op-diag-arrow");
    const report = diagNode(nx, consensus.bottom + 28, nw, items.report);
    links += linkPath(`${M(cx, consensus.bottom)}${V(report.y)}`, "op-diag-link", "op-diag-arrow");
    labels += text(cx + 6, (consensus.bottom + report.y) / 2 + 3.5, "unblind", "op-diag-label");

    labels += text(cx, report.bottom + 24, "side branch · not ranked", "op-diag-label", "middle");
    const ocr = diagNode(nx, report.bottom + 36, nw, items.ocr, "side");
    const audit = diagNode(nx, ocr.bottom + 28, nw, items.audit, "side");
    links += linkPath(`${M(gen.right, gen.cy)}${H(sideX)}${V(ocr.cy)}${H(ocr.right)}`, "op-diag-link-side", "op-diag-arrow-side");
    links += linkPath(`${M(cx, ocr.bottom)}${V(audit.y)}`, "op-diag-link-side", "op-diag-arrow-side");
    links += linkPath(`${M(nx + 12, judges.bottom)}${V(judges.bottom + 7)}${H(transX)}${V(audit.cy)}${H(audit.x)}`,
      "op-diag-link-side", "op-diag-arrow-side");

    const height = audit.bottom + 2;
    const contents = diagDefs + gateLine + links +
      [rubric, gen, gate, consensus, report, ocr, audit].map(node => node.svg).join("") + judges.svg + labels;
    return { contents, height };
  }

  function pipelineDiagram(width) {
    const d = pipelineData();
    const { contents, height } = width >= 680 ? pipelineWide(width, d) : pipelineNarrow(width, d);
    const judgeList = d.judges.map(judge => `${judge.name} (${judge.effort})`).join(", ");
    const description = `Locked rubric: ${d.prompts} prompts, ${d.checks} checks, frozen before generation. ` +
      `Generation on GMI Cloud: ${d.working} of ${d.tested} routes, ${d.attempts} attempts each, ${d.scored} scored images` +
      `${d.blocked > 0 ? `; ${d.blocked} blocked routes not scored` : ""}. ` +
      `Blinding gate: random IDs; model names, price, and timing stripped; ${d.batches} shuffled batches. ` +
      `Fan-out to ${d.nJudges} isolated read-only judges with no cross-talk (${d.reviews} reviews): ${judgeList}. ` +
      `Fan-in to ${d.majority}-of-${d.nJudges} consensus over ${count(d.totalChecks)} checks; otherwise unresolved. ` +
      `Report: scorecard, per-check heatmaps, cost and latency telemetry, JSON and CSV exports. ` +
      `Side branch: ${d.posters} posters and ${d.lines} lines go through Tesseract OCR and judge transcriptions ` +
      `into an exact-text audit reported separately and not used in the ranking.`;
    return svg(width, height, "Benchmark harness pipeline", description, contents, "op-chart op-diag");
  }
  // Offsets keep each direct label clear of neighboring points across wide and narrow plots.
  const costLabelsWide = {
    flare: [10, -8, "start"],
    sunburst: [10, 8, "start"],
    banana21: [-10, 12, "end"],
    bananapro: [-10, 4, "end"],
    seedream: [0, -11, "middle"],
    hy: [10, 4, "start"],
  };
  const costLabelsNarrow = {
    flare: [8, -8, "start"],
    sunburst: [8, 8, "start"],
    banana21: [0, 19, "middle"],
    bananapro: [-8, -11, "end"],
    seedream: [0, 19, "middle"],
    hy: [10, 4, "start"],
  };

  function costChart(width) {
    const narrow = width < 480;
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
    contents += narrow
      ? text(right, 13, "↖ Better value", "op-cue", "end")
      : text(left + 10, top + 16, "↖ Better value", "op-cue op-halo");

    const offsets = narrow ? costLabelsNarrow : costLabelsWide;
    const values = [];
    for (const model of models) {
      if (model.t2i_pct == null) continue;
      const price = model.list_price_t2i_usd;
      const [dx, dy, anchor] = offsets[model.id] ?? [10, 4, "start"];
      const px = x(price);
      const py = y(model.t2i_pct);
      const description = `${model.name}: $${price.toFixed(4)}, ${model.t2i_pct.toFixed(1)}%.`;
      contents += `<g><title>${esc(description)}</title><circle class="op-dot" cx="${r1(px)}" cy="${r1(py)}" r="4.6"/>
        ${text(px + dx, py + dy, shortName(model), "op-cost-label op-halo", anchor)}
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

  // Offsets keep direct labels clear on the quality-versus-latency scatter across viewports.
  const speedQualityLabelsWide = {
    flare: [-10, 4, "end"],
    sunburst: [10, 4, "start"],
    banana21: [-10, 4, "end"],
    bananapro: [10, 12, "start"],
    seedream: [-10, 4, "end"],
    hy: [10, 4, "start"],
  };
  const speedQualityLabelsNarrow = {
    flare: [-8, -9, "end"],
    sunburst: [8, 4, "start"],
    banana21: [8, 4, "start"],
    bananapro: [-4, 19, "middle"],
    seedream: [6, 17, "end"],
    hy: [10, 4, "start"],
  };

  function speedQualityChart(width) {
    const narrow = width < 480;
    const left = 45;
    const right = width - 21;
    const top = 36;
    const bottom = 307;
    const x = secs => left + secs / 60 * (right - left);
    const y = pct => top + (100 - pct) / 35 * (bottom - top);
    const plotTicks = width < 440 ? [0, 20, 40, 60] : [0, 10, 20, 30, 40, 50, 60];
    let contents = text(0, 13, "Pass rate", "op-muted") + line(left, bottom, right, bottom, "op-axis");
    for (const pct of [70, 80, 90, 100]) {
      contents += line(left, y(pct), right, y(pct), "op-rule");
      contents += text(left - 8, y(pct) + 4, `${pct}%`, "op-muted", "end");
    }
    for (const tick of plotTicks) {
      contents += line(x(tick), bottom, x(tick), bottom + 4, "op-axis");
      contents += text(x(tick), bottom + 19, `${tick} s`, "op-muted", "middle");
    }
    contents += text((left + right) / 2, bottom + 41, "Median time per call (GMI Cloud)", "op-muted", "middle");
    contents += narrow
      ? text(right, 13, "↖ Faster and more accurate", "op-cue", "end")
      : text(left + 10, top + 16, "↖ Faster and more accurate", "op-cue op-halo");

    const offsets = narrow ? speedQualityLabelsNarrow : speedQualityLabelsWide;
    const values = [];
    for (const model of models) {
      if (model.t2i_pct == null || model.median_seconds == null) continue;
      const [dx, dy, anchor] = offsets[model.id] ?? [10, 4, "start"];
      const px = x(model.median_seconds);
      const py = y(model.t2i_pct);
      const description = `${model.name}: median ${seconds(model.median_seconds)}, ${model.t2i_pct.toFixed(1)}% text-to-image.`;
      contents += `<g><title>${esc(description)}</title><circle class="op-dot" cx="${r1(px)}" cy="${r1(py)}" r="4.6"/>
        ${text(px + dx, py + dy, shortName(model), "op-cost-label op-halo", anchor)}
      </g>`;
      values.push(description);
    }
    return svg(width, bottom + 47, "Text-to-image pass rate and median latency", values.join(" "), contents);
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

  const verdictKinds = [["pass", "Pass"], ["fail", "Fail"], ["unsure", "Unsure"]];

  function judgesChart(width) {
    let contents = "";
    let y = 14;
    let bottom = 0;
    const values = panel.judges.map(judge => {
      const name = cap(judge.id);
      const modelLabel = judge.effort ? `${judge.model} · ${judge.effort}` : judge.model;
      contents += text(0, y, name, "op-name");
      contents += text(textWidth(name, 12) + 8, y, modelLabel, "op-muted");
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

  const countWord = n => ({ 3: "three", 5: "five" }[n] || String(n));

  function agreementChart(width) {
    const nWord = countWord(panel.judges.length);
    const names = Object.fromEntries(panel.judges.map(judge => [judge.model, cap(judge.id)]));
    const rows = panel.pairwise_agreement.map(pair => ({
      name: `${names[pair.judge_a] ?? pair.judge_a} and ${names[pair.judge_b] ?? pair.judge_b}`,
      agree: pair.agree,
      of: pair.total,
      pct: pair.pct,
    }));
    rows.push({
      name: `All ${nWord} agree`,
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
    const minPct = Math.min(...rows.map(row => row.pct));
    const axisMin = minPct >= 82 ? 80 : Math.max(0, Math.floor((minPct - 4) / 10) * 10);
    const step = 100 - axisMin <= 20 ? 5 : 10;
    const ticks = [];
    for (let t = axisMin; t <= 100; t += step) ticks.push(t);
    const compactStep = 100 - axisMin <= 20 ? 10 : 20;
    const compactTicks = [];
    for (let t = axisMin; t <= 100; t += compactStep) compactTicks.push(t);
    if (compactTicks[compactTicks.length - 1] !== 100) compactTicks.push(100);
    const chart = pctBars(width, rows, {
      min: axisMin,
      ticks,
      compactTicks,
      caption: axisMin > 0 ? `Same vote on ${panel.total_checks} checks; axis starts at ${axisMin}%` : `Same vote on ${panel.total_checks} checks`,
      shortCaption: axisMin > 0 ? `Axis starts at ${axisMin}%` : "",
    });
    return svg(width, chart.height, "Pairwise agreement between judges",
      `${rows.map(row => `${row.name}: ${row.full}.`).join(" ")} Axis from ${axisMin}% to 100%.`, chart.contents);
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
    const nWord = countWord(panel.judges.length);
    const rows = unanimityByTest();
    const agree = sum(rows, row => row.agree);
    const of = sum(rows, row => row.of);
    rows.push({ name: "all tests", agree, of, pct: agree / of * 100, total: true });
    for (const row of rows) {
      row.short = `${fixed(row.pct, 1)}%`;
      row.full = `${row.short} · ${row.agree} of ${row.of}`;
      row.tip = `${row.name}: all ${nWord} judges agree on ${row.full} checks`;
    }
    const chart = pctBars(width, rows, {
      min: 0,
      ticks: [0, 25, 50, 75, 100],
      compactTicks: [0, 50, 100],
      caption: "",
      shortCaption: "",
    });
    return svg(width, chart.height, `Checks where all ${nWord} judges agree, by test`,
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
      () => panel && mountChart("fig-pipeline", pipelineDiagram, [
        legendKey("op-mark-flow", "scored data flow"),
        legendKey("op-mark-side", "side audit, not ranked"),
        legendKey("op-mark-gate", "blinding boundary"),
      ].join("")),
      () => mountChart("fig-cost", costChart),
      () => mountChart("fig-spend", spendChart),
      () => mountChart("fig-speed-quality", speedQualityChart),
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
