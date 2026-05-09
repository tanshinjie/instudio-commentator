"""
Concatenate Acts for Studio Recap Format
=========================================
Takes the generated INTRO video, game REPLAY file, and DEBRIEF video,
then concatenates them into a single final MP4.

Usage:
    python concat_acts.py --intro output/intro.mp4 --replay replay.mp4 --debrief output/debrief.mp4 --output final.mp4

Requirements:
    ffmpeg (system install)
"""

import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def get_video_info(filepath: str) -> dict:
    """Get video duration and resolution via ffprobe."""
    result = subprocess.run(
        ["ffprobe", "-v", "quiet", "-print_format", "json",
         "-show_format", "-show_streams", filepath],
        capture_output=True, text=True
    )
    import json
    data = json.loads(result.stdout)
    duration = float(data.get("format", {}).get("duration", 0))
    video_stream = next(
        (s for s in data.get("streams", []) if s["codec_type"] == "video"), {}
    )
    return {
        "duration": duration,
        "width": int(video_stream.get("width", 0)),
        "height": int(video_stream.get("height", 0)),
        "fps": video_stream.get("r_frame_rate", "24/1"),
    }


def normalize_video(input_path: str, output_path: str, target_width=1280, target_height=720):
    """
    Normalize a video to consistent resolution, fps, and codec for concatenation.
    """
    cmd = [
        "ffmpeg", "-y", "-i", input_path,
        "-vf", f"scale={target_width}:{target_height}:force_original_aspect_ratio=decrease,"
               f"pad={target_width}:{target_height}:(ow-iw)/2:(oh-ih)/2",
        "-r", "24",
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-c:a", "aac", "-ar", "44100", "-ac", "2",
        "-shortest",
        output_path
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg normalize failed: {result.stderr}")


def concat_videos(video_paths: list, output_path: str):
    """Concatenate videos using ffmpeg concat demuxer."""
    with tempfile.NamedTemporaryFile(mode="w", suffix=".txt", delete=False) as f:
        for path in video_paths:
            f.write(f"file '{os.path.abspath(path)}'\n")
        concat_file = f.name

    try:
        cmd = [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0",
            "-i", concat_file,
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-c:a", "aac", "-ar", "44100",
            output_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"FFmpeg concat failed: {result.stderr}")
    finally:
        os.unlink(concat_file)


def main():
    parser = argparse.ArgumentParser(
        description="Concatenate INTRO + REPLAY + DEBRIEF into final video"
    )
    parser.add_argument("--intro", required=True, help="Path to intro video (Veo-generated)")
    parser.add_argument("--replay", required=True, help="Path to game replay video")
    parser.add_argument("--debrief", required=True, help="Path to debrief video (Veo-generated)")
    parser.add_argument("--output", default="output/final_recap.mp4", help="Output path")
    parser.add_argument("--width", type=int, default=1280, help="Target width (default: 1280)")
    parser.add_argument("--height", type=int, default=720, help="Target height (default: 720)")

    args = parser.parse_args()

    # Validate inputs
    for label, path in [("Intro", args.intro), ("Replay", args.replay), ("Debrief", args.debrief)]:
        if not os.path.exists(path):
            print(f"ERROR: {label} file not found: {path}")
            sys.exit(1)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Get info
    print("Analyzing input videos...")
    for label, path in [("Intro", args.intro), ("Replay", args.replay), ("Debrief", args.debrief)]:
        info = get_video_info(path)
        print(f"  {label}: {info['duration']:.1f}s, {info['width']}x{info['height']}")

    # Normalize all videos to same resolution/fps/codec
    print(f"\nNormalizing to {args.width}x{args.height} @ 24fps...")
    temp_dir = tempfile.mkdtemp()
    normalized = []

    for label, path in [("intro", args.intro), ("replay", args.replay), ("debrief", args.debrief)]:
        norm_path = os.path.join(temp_dir, f"{label}_norm.mp4")
        print(f"  Normalizing {label}...")
        normalize_video(path, norm_path, args.width, args.height)
        normalized.append(norm_path)

    # Concatenate
    print(f"\nConcatenating...")
    concat_videos(normalized, str(output_path))

    # Cleanup temp files
    for f in normalized:
        os.unlink(f)
    os.rmdir(temp_dir)

    # Final info
    final_info = get_video_info(str(output_path))
    size_mb = output_path.stat().st_size / (1024 * 1024)
    print(f"\nDONE!")
    print(f"Output: {output_path}")
    print(f"Duration: {final_info['duration']:.1f}s")
    print(f"Size: {size_mb:.1f} MB")


if __name__ == "__main__":
    main()
