// Capture the storyboard frame by frame in headless Chrome over CDP.
//   node tools/render.mjs frames [--fps 30] [--workers 4]   → build/frames/f00000.png …
//   node tools/render.mjs stills 1.5,8.2                   → build/stills/t1.50.png …
// Serves this folder itself. Set CHROME to the Chrome binary if it is not in the macOS default place.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEVTOOLS_PORT = Number(process.env.DEVTOOLS_PORT || 9339);
const [mode = "frames", arg] = process.argv.slice(2);
const opt = Object.fromEntries(process.argv.slice(2).join(" ").match(/--\w+ \S+/g)?.map(s => s.slice(2).split(" ")) ?? []);
const fps = Number(opt.fps ?? 30);
const workers = Number(opt.workers ?? 4);

const MIME = { ".html": "text/html; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".json": "application/json" };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://local").pathname));
  const file = join(root, path === "/" ? "index.html" : path);
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const PAGE = `http://127.0.0.1:${server.address().port}/index.html?render`;

const profile = join(root, "build/.chrome-profile");
rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${DEVTOOLS_PORT}`, `--user-data-dir=${profile}`,
  "--hide-scrollbars", "--mute-audio", "--force-device-scale-factor=1", "--window-size=1920,1080",
  "--no-first-run", "--no-default-browser-check", "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank",
], { stdio: "ignore" });
const done = code => { try { chrome.kill(); } catch {} server.close(); process.exit(code); };
process.on("SIGINT", () => done(130));

let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${DEVTOOLS_PORT}/json/version`)).json()).webSocketDebuggerUrl; }
  catch { await new Promise(r => setTimeout(r, 100)); }
}
if (!wsUrl) { console.error("Chrome did not start"); done(1); }

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let nextId = 1;
const pending = new Map();
const waiters = [];
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  } else if (msg.method) {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].match(msg)) { waiters[i].resolve(msg); waiters.splice(i, 1); }
    }
  }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const waitFor = match => new Promise(resolve => waiters.push({ match, resolve }));

async function openTab() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sessionId);
  const loaded = waitFor(m => m.method === "Page.loadEventFired" && m.sessionId === sessionId);
  await send("Page.navigate", { url: PAGE }, sessionId);
  await loaded;
  const ready = await send("Runtime.evaluate", {
    expression: `(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))); return { total: window.__storyboard.total, broken: [...document.images].filter(i => !i.naturalWidth).length, w: innerWidth, h: innerHeight }; })()`,
    awaitPromise: true, returnByValue: true,
  }, sessionId);
  return { sessionId, info: ready.result.value };
}

async function shot(sessionId, t, file) {
  await send("Runtime.evaluate", { expression: `window.__storyboard.seek(${t}); 0` }, sessionId);
  const { data } = await send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true }, sessionId);
  writeFileSync(file, Buffer.from(data, "base64"));
}

try {
  if (mode === "stills") {
    const dir = join(root, "build/stills");
    mkdirSync(dir, { recursive: true });
    const { sessionId, info } = await openTab();
    console.log("page", JSON.stringify(info));
    for (const t of arg.split(",").map(Number)) await shot(sessionId, t, join(dir, `t${t.toFixed(2)}.png`));
    console.log(`stills saved in build/stills`);
  } else {
    const dir = join(root, "build/frames");
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tabs = await Promise.all(Array.from({ length: workers }, openTab));
    const total = tabs[0].info.total;
    console.log("page", JSON.stringify(tabs[0].info));
    const n = Math.round(total * fps);
    let next = 0, finished = 0;
    const t0 = Date.now();
    await Promise.all(tabs.map(async ({ sessionId }) => {
      while (next < n) {
        const i = next++;
        await shot(sessionId, i / fps, join(dir, `f${String(i).padStart(5, "0")}.png`));
        if (++finished % 300 === 0) console.log(`${finished}/${n} frames · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
    }));
    console.log(`frames done: ${n} at ${fps} fps in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  done(0);
} catch (e) {
  console.error(e);
  done(1);
}
