// Record one voice take per scene with Sarvam, cap long pauses, and check every take with
// speech-to-text word timestamps. Keeps the best of a few takes per scene.
//   SARVAM_API_KEY=... SARVAM_VOICE_ID=svc-... node tools/make-vo.mjs [sceneIndex,...]
// Without SARVAM_VOICE_ID it uses the stock voice named in vo/script.json. TRIES=n sets takes per scene.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = process.env.SARVAM_API_KEY;
if (!key) { console.error("Set SARVAM_API_KEY"); process.exit(1); }
const voiceId = process.env.SARVAM_VOICE_ID;
const auth = { "api-subscription-key": key };
const cfg = JSON.parse(readFileSync(join(root, "vo/script.json"), "utf8"));
const only = process.argv[2] ? process.argv[2].split(",").map(Number) : null;
const tries = Number(process.env.TRIES || 4);
const outDir = join(root, "build/voice");
mkdirSync(outDir, { recursive: true });
const timingPath = join(root, "vo/timing.json");
const timing = existsSync(timingPath) ? JSON.parse(readFileSync(timingPath, "utf8")) : {};

// silenceremove keeps stop_duration + stop_silence of each long pause, so this caps pauses near 0.4 s.
const PAUSE_HALF = 0.2;
// Speech-to-text spellings that sound the same as the script.
const SAME = { inversion: "in version", flair: "flare", o: "oh", zero: "oh", tract: "tracked", kimmy: "kimi" };

const norm = s => {
  let out = s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  for (const [heard, meant] of Object.entries(SAME)) out = out.replace(new RegExp(`\\b${heard}\\b`, "g"), meant);
  return out;
};
function wordDiff(a, b) {
  const A = norm(a).split(" "), B = norm(b).split(" ");
  const dp = Array.from({ length: A.length + 1 }, (_, i) => [i, ...Array(B.length).fill(0)]);
  for (let j = 1; j <= B.length; j++) dp[0][j] = j;
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
  return dp[A.length][B.length];
}

async function tts(text, out) {
  let res;
  if (voiceId) {
    const form = new FormData();
    Object.entries({ voice_id: voiceId, text, language_code: cfg.language, pace: String(cfg.pace), speech_sample_rate: "48000" })
      .forEach(([k, v]) => form.append(k, v));
    res = await fetch("https://api.sarvam.ai/voices/clone", { method: "POST", headers: auth, body: form });
  } else {
    res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ text, language_code: cfg.language, model: "bulbul:v4-flash", speaker: cfg.stockSpeaker, pace: cfg.pace, speech_sample_rate: 48000 }),
    });
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`text-to-speech ${res.status} ${JSON.stringify(d).slice(0, 300)}`);
  writeFileSync(out, Buffer.from(d.audio_b64 ?? d.audios[0], "base64"));
}

async function stt(file) {
  const form = new FormData();
  form.append("file", new Blob([readFileSync(file)], { type: "audio/wav" }), "take.wav");
  form.append("model", "saaras:v4");
  form.append("language_code", cfg.language);
  form.append("mode", "verbatim");
  form.append("timestamp_granularity", "word");
  const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: auth, body: form });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`speech-to-text ${res.status} ${JSON.stringify(d).slice(0, 300)}`);
  return d;
}

const probe = f => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

await Promise.all(cfg.scenes.map(async (s, i) => {
  if (only && !only.includes(i)) return;
  const base = join(outDir, `scene-${i + 1}-${s.id}`);
  let best = null;
  for (let k = 1; k <= tries; k++) {
    const take = `${base}-take${k}`;
    await tts(s.say, `${take}-raw.wav`);
    await run("ffmpeg", ["-y", "-v", "error", "-i", `${take}-raw.wav`, "-af",
      `silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02:stop_periods=-1:stop_duration=${PAUSE_HALF}:stop_silence=${PAUSE_HALF}:stop_threshold=-45dB`,
      "-ar", "48000", "-ac", "1", `${take}.wav`]);
    const d = await stt(`${take}.wav`);
    const errors = wordDiff(s.say, d.transcript);
    if (!best || errors < best.errors) best = { take, errors, d };
    if (errors === 0) break;
  }
  copyFileSync(`${best.take}.wav`, `${base}.wav`);
  timing[s.id] = {
    file: relative(root, `${base}.wav`), raw: +probe(`${best.take}-raw.wav`).toFixed(3), duration: +probe(`${base}.wav`).toFixed(3),
    errors: best.errors, transcript: best.d.transcript, words: best.d.words,
  };
  console.log(`${i + 1} ${s.id.padEnd(11)} ${timing[s.id].duration.toFixed(2)} s  word errors: ${best.errors} | ${best.d.transcript}`);
}));

const ordered = Object.fromEntries(cfg.scenes.filter(s => timing[s.id]).map(s => [s.id, timing[s.id]]));
writeFileSync(timingPath, JSON.stringify(ordered, null, 2) + "\n");
