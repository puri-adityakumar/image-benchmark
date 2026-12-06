# Image Benchmark launch video

A 68-second launch video for the [v1.0 report](https://puri-adityakumar.github.io/image-benchmark/v1/), and the storyboard page that renders it.

- **Watch or download:** [image-benchmark-launch.mp4](./image-benchmark-launch.mp4) (captions also in [image-benchmark-launch.srt](./image-benchmark-launch.srt))
- **Storyboard:** [puri-adityakumar.github.io/image-benchmark/v1/launch-video/](https://puri-adityakumar.github.io/image-benchmark/v1/launch-video/)

## The video

| | |
| --- | --- |
| Length | 68.4 s, six scenes (problem, scope, pipeline, judges, evaluation, results) |
| Picture | 1920×1080, 30 fps, H.264 High, yuv420p, BT.709 |
| Sound | AAC 48 kHz stereo, voice normalized to about -16 LUFS |
| Captions | Burned in, plus a separate `.srt` file |

The voice is a cloned voice made with [Sarvam](https://www.sarvam.ai/) text-to-speech at 1.3× pace. Images in the video are real outputs from the v1 run, generated through [GMI Cloud](https://docs.gmicloud.ai/model-quickstarts/image/about).

## Files

```text
index.html                   # Storyboard: the six scenes in HTML/CSS, a player, captions, and the script
image-benchmark-launch.mp4   # Final video
image-benchmark-launch.srt   # Captions
assets/                      # Report images used in the scenes
vo/script.json               # Voice script, written the way it should be spoken
vo/timing.json               # Chosen take per scene, with speech-to-text word timestamps
vo/timeline.json             # Where each take and caption sits on the video timeline
vo/voiceover.m4a             # The full voice track the storyboard plays
tools/make-vo.mjs            # Records the voice takes with Sarvam
tools/build-timeline.mjs     # Builds captions, the SRT, and the voice track
tools/render.mjs             # Captures the storyboard frame by frame in headless Chrome
```

## How the storyboard works

- Open `index.html` and press play. The voice track is the clock: scenes and captions follow it.
- Click a scene's script to edit it. **Copy script** and **Download JSON** export the current script and timing.
- Keys: `Space` or `K` plays and pauses, the arrow keys jump between scenes.
- Add `?render` to the URL to show only the 1920×1080 frame. `window.__storyboard.seek(seconds)` draws any moment, which is how frames are captured.

## Rebuild the video

You need Node 22 or newer, `ffmpeg`, and Google Chrome. Run everything from this folder:

```bash
cd reports/v1/launch-video

# 1. Record one voice take per scene into build/voice/ and update vo/timing.json.
#    Leave out SARVAM_VOICE_ID to use the stock voice named in vo/script.json.
SARVAM_API_KEY=your-key SARVAM_VOICE_ID=your-voice-id node tools/make-vo.mjs

# 2. Place the takes on the timeline: captions, SRT, vo/voiceover.m4a, and the
#    VOICE block in index.html. Scene lengths come from SCENES in index.html.
node tools/build-timeline.mjs

# 3. Capture 2,052 frames into build/frames/ (set CHROME if Chrome is not in the default macOS place).
node tools/render.mjs frames --workers 4

# 4. Encode the frames and the voice into the final MP4.
ffmpeg -y -framerate 30 -i build/frames/f%05d.png -i build/voice/voiceover.wav \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 18 -profile:v high -level 4.1 -g 60 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart \
  image-benchmark-launch.mp4
```

To check single moments without rendering everything: `node tools/render.mjs stills 1.5,30.6` saves PNGs to `build/stills/`.

To preview the storyboard locally, run `python3 -m http.server 8765 --directory reports` from the repo root and open `http://localhost:8765/v1/launch-video/`.

## Privacy notes

- No API keys or voice IDs are stored here. Pass them as environment variables.
- `build/` holds the raw voice takes and about 1.6 GB of frames. It is local only and gitignored.
- The edit task's source artwork is third-party, so the storyboard shows a placeholder tile for it, the same as the main report.
