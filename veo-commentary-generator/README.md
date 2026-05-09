# Veo Commentary Video Generator

Generate e-sports commentary videos using Google Veo 3.1 Fast + Extend.

## Overview

This tool takes a structured JSON script (produced by your commentary system) and generates a continuous video by chaining Veo 3.1 Fast generations with the native Extend feature. Each segment is 8 seconds, and segments are extended sequentially to produce a seamless video.

## Supported Formats

### 1. Live Commentary (legacy)
All segments are Veo-generated in sequence. Camera switches happen via Extend.

### 2. Studio Recap (recommended)
Three-act structure:
- **ACT 1 (INTRO):** Hosts tease the match (Veo-generated, 2-3 segments)
- **ACT 2 (REPLAY):** Raw game footage (your file, no AI needed)
- **ACT 3 (DEBRIEF):** Hosts discuss highlights (Veo-generated, 3-5 segments)

## Setup

```bash
pip install google-genai
```

Set your API key:
```bash
export VEO_API_KEY="your-google-ai-api-key"
```

## Usage

### Generate video from script

```bash
# Generate all segments
python generate_video.py scripts/sample_studio_recap.json --output output/intro.mp4

# Generate specific segment range (e.g., segments 0-1 for intro)
python generate_video.py scripts/sample_studio_recap.json --segments 0-1 --output output/intro.mp4

# Save intermediate files after each extend
python generate_video.py scripts/sample_studio_recap.json --save-intermediates --output output/video.mp4

# Custom rate limit delay
python generate_video.py scripts/sample_studio_recap.json --rate-limit-delay 45 --output output/video.mp4
```

### Studio Recap workflow

```bash
# Step 1: Generate INTRO segments
python generate_video.py scripts/my_script.json --segments 0-1 --output output/intro.mp4

# Step 2: Generate DEBRIEF segments
python generate_video.py scripts/my_script.json --segments 2-5 --output output/debrief.mp4

# Step 3: Concatenate with game replay
python concat_acts.py --intro output/intro.mp4 --replay game_replay.mp4 --debrief output/debrief.mp4 --output output/final.mp4
```

## Script JSON Format

### For `generate_video.py`

The script must have a `segments` array. Each segment needs at minimum a `prompt` field. The generator reads segments sequentially — segment 0 is generated fresh, all subsequent segments use Extend.

```json
{
  "segments": [
    {
      "segment_index": 0,
      "duration": 8,
      "prompt": "Create a single continuous 8-second cinematic shot...",
      "metadata": {
        "drama_phase": "INTRO",
        "intensity": 0.3,
        "commentary_lines": [...]
      }
    }
  ]
}
```

### For Studio Recap format

See `scripts/sample_studio_recap.json` for a complete example.

## Prompting Rules

These rules ensure consistent, high-quality output from Veo 3.1:

1. **30 words max per speaker per segment.** Keeps speech natural within 8 seconds.
2. **Always include dialogue.** Prevents Veo from generating random/unexpected content.
3. **Start every prompt with:** `Create a single continuous 8-second cinematic shot.`
4. **Use structured sections:** Camera, Subject, Action, Environment, Lighting, Style, Audio, Negative.
5. **Keep character descriptions identical** across all segments (use `character_anchors`).
6. **Keep environment description identical** across all segments (use `environment_anchor`).
7. **Negative prompt must include:** `no humans, no realistic faces, no live action, no text overlays, no watermarks, no glitch artifacts, no aspect ratio change`

## Camera Strategies

| Shot Type | Lens | Use When |
|-----------|------|----------|
| Wide establishing | 24mm, static | Opening, closing, both characters |
| Two-shot | 35mm, slight push-in | Conversation, reactions |
| Close-up | 50mm, static hold | Single character analysis |
| Dynamic | 35mm, snap-zoom + shake | KO reactions, high energy |

## Rate Limits

- Default: 2 generations per minute
- The script waits 35 seconds between API calls
- Adjust with `--rate-limit-delay` flag
- If you hit 429 errors, increase the delay or swap API keys

## Known Behaviors

- Veo generates exactly 8-second clips (even if prompt says 7s)
- Extend loses ~1 second per join (overlap/finalize frame)
- 11 segments × ~7s effective = ~77s total video
- Extend works for camera/subject switches (tested)
- Extend requires the video object from the same session (cannot re-upload)
- Internal server errors are transient — retry usually works

## File Structure

```
veo-commentary-generator/
├── generate_video.py          # Main Veo generation pipeline
├── concat_acts.py             # Concatenate INTRO + REPLAY + DEBRIEF
├── scripts/
│   └── sample_studio_recap.json   # Example script (studio recap format)
├── output/                    # Generated videos go here
└── README.md
```

## Model Options

| Model | Extend | Reference Images | Speed | Best For |
|-------|--------|-----------------|-------|----------|
| `veo-3.1-generate-preview` | Yes | Yes | ~70s | Highest quality, character consistency |
| `veo-3.1-fast-generate-preview` | Yes | Yes (untested) | ~70s | Default choice, good balance |
| `veo-3.1-lite-generate-preview` | No | No | ~60s | Single segments only, cheapest |

## Dependencies

- Python 3.9+
- `google-genai` (pip install)
- `ffmpeg` + `ffprobe` (system install, for concat_acts.py)
