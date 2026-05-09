"""
Veo 3.1 Fast + Extend Video Generator
======================================
Generates a continuous video from a segment-based JSON script by chaining
Veo 3.1 Fast generations with the native Extend feature.

Usage:
    python generate_video.py <script.json> [--api-key KEY] [--output output.mp4] [--segments 0-3]

Requirements:
    pip install google-genai

Rate Limits:
    Default: 2 generations per minute. The script waits 35s between calls.
    Adjust RATE_LIMIT_DELAY if your quota differs.
"""

import argparse
import json
import os
import sys
import time
import subprocess
from pathlib import Path

try:
    from google import genai
    from google.genai import types
except ImportError:
    print("ERROR: google-genai package not installed.")
    print("Run: pip install google-genai")
    sys.exit(1)


# ============================================================
# Configuration
# ============================================================

MODEL = "veo-3.1-fast-generate-preview"
ASPECT_RATIO = "16:9"
RATE_LIMIT_DELAY = 35  # seconds between API calls
POLL_INTERVAL = 10     # seconds between status polls
MAX_POLLS = 60         # max polls before timeout (10min)


# ============================================================
# Core Functions
# ============================================================

def load_script(script_path: str) -> dict:
    """Load and validate the video script JSON."""
    with open(script_path) as f:
        script = json.load(f)

    if "segments" not in script:
        raise ValueError("Script must contain a 'segments' array")

    for i, seg in enumerate(script["segments"]):
        if "prompt" not in seg:
            raise ValueError(f"Segment {i} missing 'prompt' field")

    return script


def wait_for_operation(client, operation):
    """Poll until a Veo operation completes."""
    poll_count = 0
    while not operation.done:
        poll_count += 1
        if poll_count > MAX_POLLS:
            raise TimeoutError(f"Operation timed out after {MAX_POLLS * POLL_INTERVAL}s")
        print(f"    Polling ({poll_count})... ", end="", flush=True)
        time.sleep(POLL_INTERVAL)
        operation = client.operations.get(operation)
        print("done" if operation.done else "waiting")
    return operation


def generate_segment(client, prompt: str, video=None):
    """
    Generate a video segment. If `video` is provided, extends from it.
    Returns the generated video object.
    """
    kwargs = {
        "model": MODEL,
        "prompt": prompt,
        "config": types.GenerateVideosConfig(
            aspect_ratio=ASPECT_RATIO,
        ),
    }

    if video is not None:
        kwargs["video"] = video

    operation = client.models.generate_videos(**kwargs)
    print(f"    Operation: {operation.name}")

    operation = wait_for_operation(client, operation)

    if not operation.response or not operation.response.generated_videos:
        error_msg = getattr(operation, "error", "Unknown error")
        raise RuntimeError(f"Generation failed: {error_msg}")

    return operation.response.generated_videos[0]


def get_video_duration(filepath: str) -> str:
    """Get video duration via ffprobe."""
    result = subprocess.run(
        ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", filepath],
        capture_output=True, text=True
    )
    return result.stdout.strip()


# ============================================================
# Main Pipeline
# ============================================================

def main():
    parser = argparse.ArgumentParser(
        description="Generate video from segment script using Veo 3.1 Fast + Extend"
    )
    parser.add_argument("script", help="Path to the video script JSON file")
    parser.add_argument("--api-key", help="Google AI API key (or set VEO_API_KEY env var)")
    parser.add_argument("--output", default="output/commentary.mp4", help="Output video path")
    parser.add_argument(
        "--segments",
        help="Segment range to generate, e.g. '0-3' or '0-10'. Default: all segments."
    )
    parser.add_argument(
        "--save-intermediates",
        action="store_true",
        help="Save intermediate video files after each extend"
    )
    parser.add_argument(
        "--rate-limit-delay",
        type=int,
        default=RATE_LIMIT_DELAY,
        help=f"Seconds to wait between API calls (default: {RATE_LIMIT_DELAY})"
    )

    args = parser.parse_args()

    # Resolve API key
    api_key = args.api_key or os.environ.get("VEO_API_KEY")
    if not api_key:
        print("ERROR: No API key provided.")
        print("Either pass --api-key or set VEO_API_KEY environment variable.")
        sys.exit(1)

    # Load script
    print(f"Loading script: {args.script}")
    script = load_script(args.script)
    segments = script["segments"]

    # Parse segment range
    if args.segments:
        parts = args.segments.split("-")
        start_idx = int(parts[0])
        end_idx = int(parts[1]) if len(parts) > 1 else start_idx
        segments = segments[start_idx:end_idx + 1]
        print(f"Generating segments {start_idx} to {end_idx} ({len(segments)} segments)")
    else:
        print(f"Generating all {len(segments)} segments")

    # Setup output directory
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Initialize client
    client = genai.Client(api_key=api_key)
    print(f"Model: {MODEL}")
    print(f"Rate limit delay: {args.rate_limit_delay}s")
    print(f"Output: {output_path}")
    print()

    # Generate segments
    current_video = None
    generated_video_obj = None

    for i, seg in enumerate(segments):
        seg_idx = seg.get("segment_index", i)
        start_time = seg.get("start_time", "?")
        end_time = seg.get("end_time", "?")
        drama_phase = seg.get("metadata", {}).get("drama_phase", "UNKNOWN")
        intensity = seg.get("metadata", {}).get("intensity", "?")

        print(f"{'='*60}")
        print(f"Segment {seg_idx} ({start_time}s - {end_time}s)")
        print(f"  Phase: {drama_phase}, Intensity: {intensity}")
        print(f"  Prompt length: {len(seg['prompt'])} chars")

        # Show anchor points if present
        anchors = seg.get("metadata", {}).get("anchor_points", [])
        if anchors:
            for a in anchors:
                print(f"  ⚓ Anchor: {a['type']} at {a['timestamp']}s — {a['description']}")

        print()

        try:
            if i == 0:
                # First segment: generate fresh
                print("  [GENERATE] Creating initial segment...")
                generated_video_obj = generate_segment(client, seg["prompt"])
            else:
                # Subsequent segments: extend from previous
                print("  [EXTEND] Extending from previous segment...")
                generated_video_obj = generate_segment(
                    client, seg["prompt"], video=current_video
                )

            # Download the video
            client.files.download(file=generated_video_obj.video)

            # Save intermediate if requested
            if args.save_intermediates:
                intermediate_path = output_path.parent / f"seg_{seg_idx:02d}.mp4"
                generated_video_obj.video.save(str(intermediate_path))
                duration = get_video_duration(str(intermediate_path))
                size_kb = intermediate_path.stat().st_size / 1024
                print(f"  Saved intermediate: {intermediate_path} ({size_kb:.1f} KB, {duration}s)")

            # Keep reference for next extend
            current_video = generated_video_obj.video

            print(f"  ✓ Segment {seg_idx} complete")

        except Exception as e:
            print(f"  ✗ Segment {seg_idx} FAILED: {e}")
            print(f"  Saving what we have so far...")
            break

        # Rate limit delay (skip after last segment)
        if i < len(segments) - 1:
            print(f"  Waiting {args.rate_limit_delay}s for rate limit...")
            time.sleep(args.rate_limit_delay)

    # Save final video
    if generated_video_obj:
        generated_video_obj.video.save(str(output_path))
        duration = get_video_duration(str(output_path))
        size_mb = output_path.stat().st_size / (1024 * 1024)
        print(f"\n{'='*60}")
        print(f"DONE!")
        print(f"Final video: {output_path}")
        print(f"Duration: {duration}s")
        print(f"Size: {size_mb:.1f} MB")
    else:
        print("\nNo video generated.")
        sys.exit(1)


if __name__ == "__main__":
    main()
