// Place the voice takes on the video timeline: caption cues from word timestamps, the SRT file,
// one loudness-normalized voice track, and the VOICE block in index.html.
//   node tools/build-timeline.mjs
// Scene lengths come from SCENES in index.html; voice leads and caption chunks are set below.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const at = p => join(root, p);
const timing = JSON.parse(readFileSync(at("vo/timing.json"), "utf8"));
const { pace } = JSON.parse(readFileSync(at("vo/script.json"), "utf8"));
const htmlPath = at("index.html");
const html = readFileSync(htmlPath, "utf8");
const durations = Object.fromEntries([...html.matchAll(/id: "(\w+)", title: "[^"]*", duration: ([\d.]+)/g)].map(m => [m[1], Number(m[2])]));

// lead = seconds of picture before the voice starts. Each chunk is one caption, in written form.
const LAYOUT = [
  { id: "problem", lead: 0.6, chunks: ["Most image leaderboards are beauty contests.", "A polished render wins the vote,", "even when it misses the brief,", "drops a detail, or breaks an edit."] },
  { id: "scope", lead: 0.4, chunks: ["So I built Image Benchmark:", "an open, checklist-driven test of nine models", "across four hard prompts —", "three text-to-image, and one real image edit."] },
  { id: "pipeline", lead: 0.4, chunks: ["Every model runs the exact same prompt", "through GMI Cloud, three times each.", "Outputs are stripped of model names", "and shuffled into blind batches."] },
  { id: "judges", lead: 0.4, chunks: ["Instead of one biased grader,", "five vision models judge every image independently:", "GPT-6.2 Astra, Claude Fable 5.2,", "Gemini 4 Neon, Grok 4.7, and Kimi K3.1 Pro."] },
  { id: "evaluation", lead: 0.4, chunks: ["Each judge scores six binary yes-or-no checks", "with zero cross-talk.", "A check only passes with three-of-five consensus —", "alongside tracked speed and cost."] },
  { id: "results", lead: 0.4, tail: 0.6, chunks: ["In v1.0, GPT Image 2.6 Flare", "and Nano Banana 2.1 tied at seventy of seventy-two.", "The full report is live."] },
];

const norm = w => w.toLowerCase().replace(/[^a-z0-9]/g, "");
const r2 = x => Math.round(x * 100) / 100;
let start = 0;
const scenes = LAYOUT.map(L => {
  const t = timing[L.id];
  const duration = durations[L.id];
  if (!duration) throw new Error(`${L.id}: no duration in index.html SCENES`);
  const words = t.words.map(w => ({ w: norm(w.text), s: +w.start, e: +w.end }));
  let cursor = 0;
  const cues = L.chunks.map((text, k) => {
    const first = norm(text.split(/[\s-]+/)[0]);
    const idx = k === 0 ? 0 : words.findIndex((w, j) => j >= cursor && w.w === first);
    if (idx < 0) throw new Error(`${L.id}: no spoken word "${first}" after word ${cursor}`);
    cursor = idx + 1;
    return [r2(L.lead + words[idx].s), text];
  });
  const speechEnd = L.lead + words[words.length - 1].e;
  if (speechEnd + 0.3 > duration) throw new Error(`${L.id}: voice ends at ${speechEnd.toFixed(2)} s, scene is ${duration} s`);
  const scene = { id: L.id, start: r2(start), lead: L.lead, duration, secs: r2(t.duration), file: t.file, cues, cueEnd: r2(speechEnd + (L.tail ?? 0.5)) };
  start += duration;
  return scene;
});
const total = r2(start);
writeFileSync(at("vo/timeline.json"), JSON.stringify({ total, scenes }, null, 2) + "\n");

// Captions as SRT, for platforms that take a caption file.
const ts = x => {
  const ms = Math.round(x * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
let n = 0;
const srt = scenes.flatMap(s => s.cues.map(([cueAt, text], k) => {
  const end = k + 1 < s.cues.length ? s.cues[k + 1][0] : s.cueEnd;
  return `${++n}\n${ts(s.start + cueAt)} --> ${ts(s.start + end)}\n${text.replace(/\s—$/, "")}\n`;
})).join("\n");
writeFileSync(at("image-benchmark-launch.srt"), srt);

// One voice track: each take at scene start + lead, then two-pass loudness normalization to -16 LUFS.
const inputs = scenes.flatMap(s => ["-i", at(s.file)]);
const delays = scenes.map((s, i) => `[${i}:a]adelay=${Math.round((s.start + s.lead) * 1000)}:all=1[a${i}]`).join(";");
const mix = `${delays};${scenes.map((_, i) => `[a${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0,apad=whole_dur=${total},atrim=0:${total}`;
execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", mix, "-ar", "48000", "-ac", "1", at("build/voice/voiceover-raw.wav")]);
const measured = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", at("build/voice/voiceover-raw.wav"), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8" }).stderr;
const m = JSON.parse(measured.match(/\{[\s\S]*\}/)[0]);
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", at("build/voice/voiceover-raw.wav"), "-af",
  `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
  "-ar", "48000", "-ac", "1", at("build/voice/voiceover.wav")]);
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", at("build/voice/voiceover.wav"), "-c:a", "aac", "-b:a", "160k", "-ac", "2", at("vo/voiceover.m4a")]);

// Refresh the storyboard's VOICE block so its captions and player match the new track.
const block = [
  `    // Recorded voice: Sarvam voice at ${pace}× pace, one take per scene (tools/make-vo.mjs).`,
  "    // Cue times are seconds from scene start, from speech-to-text word timestamps (tools/build-timeline.mjs).",
  '    const VOICE_SRC = "./vo/voiceover.m4a";',
  "    const VOICE = {",
  ...scenes.map(s => `      ${s.id}: {\n        lead: ${s.lead}, secs: ${s.secs}, cueEnd: ${s.cueEnd},\n        cues: [\n${s.cues.map(([a, t]) => `          [${a}, ${JSON.stringify(t)}],`).join("\n")}\n        ],\n      },`),
  "    };",
].join("\n");
const updated = html.replace(/( *\/\/ VOICE:BEGIN\n)[\s\S]*?( *\/\/ VOICE:END\n)/, `$1${block}\n$2`);
if (updated === html && !html.includes(block)) throw new Error("VOICE:BEGIN / VOICE:END markers not found in index.html");
writeFileSync(htmlPath, updated);

console.log(`total ${total} s`);
scenes.forEach(s => console.log(`${s.id.padEnd(11)} starts ${s.start.toFixed(2)} s · voice ${s.secs} s in ${s.duration} s · cues ${s.cues.map(c => c[0]).join(", ")}`));
console.log(`loudness before normalizing: ${m.input_i} LUFS, peak ${m.input_tp} dBTP`);
