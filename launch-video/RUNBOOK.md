# Launch video runbook

Internal reference for producing and updating narrated launch videos for future Image Benchmark releases.

## Prerequisites

- Node.js 22+
- `ffmpeg` and `ffprobe` (with `libx264` and `aac`)
- Google Chrome (set `CHROME=/path/to/chrome` if not in the default macOS path)
- Sarvam API credentials when recording new voiceover takes (`SARVAM_API_KEY`, and optionally `SARVAM_VOICE_ID`)

Never store API keys, voice IDs, or local absolute paths inside the repository.

## Folder contents

```text
launch-video/
  index.html                  # Six-scene HTML/CSS storyboard with timeline player
  image-benchmark-launch.mp4  # Rendered 1080p MP4 (kept under 10 MB)
  image-benchmark-launch.srt  # Subtitle file matching the rendered video
  assets/                     # Images used inside the scenes
  vo/script.json              # Spoken script per scene (written for TTS pronunciation)
  vo/timing.json              # Best take metadata and STT word timestamps per scene
  vo/timeline.json            # Scene start times, voice leads, and caption cues
  vo/voiceover.m4a            # Loudness-normalized voice track for local preview
  tools/make-vo.mjs           # Generates Sarvam TTS takes and runs STT alignment
  tools/build-timeline.mjs    # Builds timeline.json, SRT, voiceover tracks, and index.html VOICE block
  tools/render.mjs            # Captures 1920x1080 frames or spot stills via headless Chrome CDP
  build/                      # Gitignored scratch space (raw voice takes, PNG frames, stills)
```

## Updating or making a new video

Run all commands from `launch-video/`.

### 1. Update scenes, assets, and script

1. Copy any new public report images into `launch-video/assets/`. Keep third-party or private edit source images out of the repo (use the placeholder tile).
2. Update scene copy, numbers, timings (`SCENES`), and layout in `index.html`.
3. Update spoken text in `vo/script.json` (spell numbers and model names how they should be pronounced) and matching written captions in `LAYOUT` inside `tools/build-timeline.mjs`.

Preview interactively at any time:

```bash
python3 -m http.server 8766 --directory launch-video
# Open http://localhost:8766/
```

Controls: `Space` or `K` plays/pauses, arrow keys jump between scenes. Append `?render` to view only the raw 1920x1080 frame (`window.__storyboard.seek(seconds)` renders any timestamp).

### 2. Record voiceover takes (only when script changes)

```bash
cd launch-video
SARVAM_API_KEY=your-key SARVAM_VOICE_ID=your-voice-id node tools/make-vo.mjs
```

- Pass scene indexes (0-based) to re-record specific scenes, for example `node tools/make-vo.mjs 5`.
- Omit `SARVAM_VOICE_ID` to fall back to the stock speaker in `vo/script.json`.
- Outputs go to `build/voice/` and timestamps update `vo/timing.json`.

### 3. Rebuild timeline, captions, and normalized voice track

```bash
cd launch-video
node tools/build-timeline.mjs
```

This writes `vo/timeline.json`, `image-benchmark-launch.srt`, `build/voice/voiceover.wav` (-16 LUFS), `vo/voiceover.m4a`, and updates the `VOICE:BEGIN` / `VOICE:END` block in `index.html`.

### 4. Spot-check key stills before a full render

```bash
cd launch-video
node tools/render.mjs stills 1.5,20.4,67.5
```

Inspect the PNGs in `build/stills/` to verify typography, wrapping, and CTA cards.

### 5. Render all frames and encode under 10 MB

```bash
cd launch-video
node tools/render.mjs frames --workers 4

ffmpeg -y -framerate 30 -i build/frames/f%05d.png -i build/voice/voiceover.wav \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 22 -profile:v high -level 4.1 -g 60 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 128k -ar 48000 -ac 2 -shortest -movflags +faststart \
  image-benchmark-launch.mp4
```

Check that the MP4 stays under 10 MB (`ls -lh image-benchmark-launch.mp4`) so GitHub accepts it for inline README attachments. If it exceeds 10 MB, increase `-crf` by 1 or 2 and re-encode.

### 6. Extract a clean poster image for the report

Pick a clean frame with no caption bar covering the visuals (for v1.0, `20.43 s` is the clean Scene 2 hero frame):

```bash
ffmpeg -y -ss 20.43 -i launch-video/image-benchmark-launch.mp4 \
  -frames:v 1 -vf "scale=1280:-1" -q:v 3 \
  reports/v1/assets/images/launch-video-poster.jpg
```

### 7. Clean up local scratch frames

```bash
rm -rf launch-video/build/frames launch-video/build/stills
```

Keep `launch-video/build/voice/` locally if you may tweak visuals without re-recording voice.

## Publishing the video

- **Hosted report (`reports/v1/index.html`):** Keep `launch-video/` outside `reports/` so GitHub Pages never publishes the storyboard. Embed the MP4 in the report with `<video controls playsinline preload="metadata" poster="...">` loading from jsDelivr (`https://cdn.jsdelivr.net/gh/puri-adityakumar/image-benchmark@main/launch-video/image-benchmark-launch.mp4`) with `raw.githubusercontent.com` as fallback `<source>`.
- **GitHub `README.md` inline player:** GitHub only renders an inline `<video>` player in `README.md` for `https://github.com/user-attachments/assets/<uuid>` URLs. Drag the final `< 10 MB` MP4 into any GitHub issue or comment box (do not submit), copy the generated asset URL, and paste it on its own line in `README.md`.
