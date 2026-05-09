/**
 * Tests for Stage 5: Video Generation Prompts (Veo 3.1 segments)
 */
import { describe, it, expect } from "vitest";
import { buildVideoSegments, type VideoGenerationOutput } from "../client/src/lib/video-segments";
import type { TTSOutput } from "../client/src/lib/commentary-engine";

function makeTTSOutput(count: number, matchDuration: number): TTSOutput[] {
  const lines: TTSOutput[] = [];
  const interval = matchDuration / count;
  for (let i = 0; i < count; i++) {
    lines.push({
      timestamp: Math.round(i * interval),
      speaker: i % 2 === 0 ? "Caster" : "Analyst",
      voice: i % 2 === 0 ? "Fenrir" : "Kore",
      tts_prompt: `TTS prompt for line ${i}`,
      raw_text: `Commentary line ${i} about the match action.`,
      audio_tag: i % 3 === 0 ? "[excitedly]" : "",
      drama_phase: i < 2 ? "opening" : i > count - 3 ? "resolution" : "arms_race",
      intensity: 0.3 + (i / count) * 0.7,
      category: i % 2 === 0 ? "PBP" : "TSA",
      max_duration_seconds: 4,
    });
  }
  return lines;
}

describe("buildVideoSegments", () => {
  it("should produce correct number of 8-second segments for a 125s match", () => {
    const ttsOutput = makeTTSOutput(20, 125);
    const result = buildVideoSegments(ttsOutput, { p1: "Alice", p2: "Bob" }, 125);

    expect(result.format).toBe("veo-3.1-segments");
    expect(result.segment_duration).toBe(8);
    // 16 game segments + 3 post-match analysis segments = 19
    expect(result.total_segments).toBe(Math.ceil(125 / 8) + 3);
    expect(result.segments.length).toBe(19);
  });

  it("should have all 7 layers in each segment", () => {
    const ttsOutput = makeTTSOutput(10, 80);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 80);

    for (const segment of result.segments) {
      expect(segment.layers).toHaveProperty("camera_and_lens");
      expect(segment.layers).toHaveProperty("subject");
      expect(segment.layers).toHaveProperty("action_and_physics");
      expect(segment.layers).toHaveProperty("environment");
      expect(segment.layers).toHaveProperty("lighting");
      expect(segment.layers).toHaveProperty("style_and_texture");
      expect(segment.layers).toHaveProperty("audio");

      // All layers should be non-empty strings
      expect(segment.layers.camera_and_lens.length).toBeGreaterThan(0);
      expect(segment.layers.subject.length).toBeGreaterThan(0);
      expect(segment.layers.action_and_physics.length).toBeGreaterThan(0);
      expect(segment.layers.environment.length).toBeGreaterThan(0);
      expect(segment.layers.lighting.length).toBeGreaterThan(0);
      expect(segment.layers.style_and_texture.length).toBeGreaterThan(0);
      expect(segment.layers.audio.length).toBeGreaterThan(0);
    }
  });

  it("should include character anchors in the output", () => {
    const ttsOutput = makeTTSOutput(5, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 40);

    expect(result.character_anchors.marcus).toContain("fox");
    expect(result.character_anchors.zara).toContain("bear");
  });

  it("should correctly assign commentary lines to their time windows", () => {
    // Create lines at specific timestamps
    const ttsOutput: TTSOutput[] = [
      { timestamp: 2, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "Line at 2s", audio_tag: "", drama_phase: "opening", intensity: 0.3, category: "PBP", max_duration_seconds: 4 },
      { timestamp: 5, speaker: "Analyst", voice: "Kore", tts_prompt: "", raw_text: "Line at 5s", audio_tag: "", drama_phase: "opening", intensity: 0.3, category: "TSA", max_duration_seconds: 4 },
      { timestamp: 10, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "Line at 10s", audio_tag: "", drama_phase: "arms_race", intensity: 0.6, category: "PBP", max_duration_seconds: 4 },
    ];

    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 16);

    // Segment 0: 0-8s should contain lines at 2s and 5s
    expect(result.segments[0].metadata.commentary_lines.length).toBe(2);
    expect(result.segments[0].metadata.commentary_lines[0].text).toBe("Line at 2s");
    expect(result.segments[0].metadata.commentary_lines[1].text).toBe("Line at 5s");

    // Segment 1: 8-16s should contain line at 10s
    expect(result.segments[1].metadata.commentary_lines.length).toBe(1);
    expect(result.segments[1].metadata.commentary_lines[0].text).toBe("Line at 10s");
  });

  it("should start with a wide establishing shot", () => {
    const ttsOutput = makeTTSOutput(5, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 40);

    expect(result.segments[0].layers.camera_and_lens).toContain("Wide");
    expect(result.segments[0].layers.camera_and_lens).toContain("24mm");
  });

  it("should include the full composed prompt in each segment", () => {
    const ttsOutput = makeTTSOutput(5, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 40);

    for (const segment of result.segments) {
      expect(segment.prompt).toContain("Camera:");
      expect(segment.prompt).toContain("Subject:");
      expect(segment.prompt).toContain("Action:");
      expect(segment.prompt).toContain("Environment:");
      expect(segment.prompt).toContain("Lighting:");
      expect(segment.prompt).toContain("Style:");
      expect(segment.prompt).toContain("Audio:");
      expect(segment.prompt).toContain("Negative:");
    }
  });

  it("should include negative prompting in every segment", () => {
    const ttsOutput = makeTTSOutput(5, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 40);

    for (const segment of result.segments) {
      expect(segment.prompt).toContain("no humans");
      expect(segment.prompt).toContain("no realistic faces");
    }
  });

  it("should fill empty segments with filler dialogue (never 'No dialogue')", () => {
    // Only one line at timestamp 0, but match is 24 seconds (3 game segments + 3 post-match = 6)
    const ttsOutput: TTSOutput[] = [
      { timestamp: 0, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "Opening line", audio_tag: "", drama_phase: "opening", intensity: 0.3, category: "PBP", max_duration_seconds: 4 },
    ];

    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 24);

    // 3 game segments + 3 post-match = 6
    expect(result.segments.length).toBe(6);
    // Segment 0 has the line
    expect(result.segments[0].metadata.commentary_lines.length).toBe(1);
    // Game segments 1 and 2 have no commentary lines but MUST have filler dialogue
    expect(result.segments[1].layers.audio).not.toContain("No dialogue");
    expect(result.segments[2].layers.audio).not.toContain("No dialogue");
    // They should contain "says:" indicating character speech
    expect(result.segments[1].layers.audio).toContain("says:");
    expect(result.segments[2].layers.audio).toContain("says:");
    // They should also contain a reaction from the other character
    expect(result.segments[1].layers.audio).toContain("responds:");
    expect(result.segments[2].layers.audio).toContain("responds:");
  });

  it("should never produce a segment without dialogue in the audio layer", () => {
    // Sparse commentary: 2 lines in a 64-second match (8 game segments + 3 post-match = 11)
    const ttsOutput: TTSOutput[] = [
      { timestamp: 5, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "First line", audio_tag: "", drama_phase: "opening", intensity: 0.3, category: "PBP", max_duration_seconds: 4 },
      { timestamp: 50, speaker: "Analyst", voice: "Kore", tts_prompt: "", raw_text: "Late line", audio_tag: "", drama_phase: "resolution", intensity: 0.4, category: "TSA", max_duration_seconds: 4 },
    ];

    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 64);

    // 8 game segments + 3 post-match = 11
    expect(result.segments.length).toBe(11);
    for (const segment of result.segments) {
      expect(segment.layers.audio).toContain("says:");
      expect(segment.layers.audio).not.toContain("No dialogue");
    }
  });

  it("should set correct aspect ratio and resolution", () => {
    const ttsOutput = makeTTSOutput(5, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 40);

    expect(result.aspect_ratio).toBe("16:9");
    expect(result.resolution).toBe("720p");
    expect(result.fps).toBe(24);
  });

  // POST-MATCH ANALYSIS TESTS
  it("should append 3 post-match analysis segments after the game segments", () => {
    const ttsOutput = makeTTSOutput(10, 40);
    const result = buildVideoSegments(ttsOutput, { p1: "Alice", p2: "Bob" }, 40);

    // 40s / 8s = 5 game segments + 3 post-match = 8 total
    expect(result.total_segments).toBe(8);
    expect(result.segments.length).toBe(8);

    // Last 3 segments should be post-match
    const postMatch = result.segments.slice(5);
    expect(postMatch.length).toBe(3);
    for (const seg of postMatch) {
      expect(seg.metadata.drama_phase).toBe("POST_MATCH");
    }
  });

  it("should have post-match segments start after match duration", () => {
    const ttsOutput = makeTTSOutput(5, 24);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 24);

    // 24s / 8s = 3 game segments + 3 post-match = 6 total
    const postMatch = result.segments.slice(3);
    expect(postMatch[0].start_time).toBe(24);
    expect(postMatch[1].start_time).toBe(32);
    expect(postMatch[2].start_time).toBe(40);
  });

  it("should include both speakers in every post-match segment", () => {
    const ttsOutput = makeTTSOutput(10, 80);
    const result = buildVideoSegments(ttsOutput, { p1: "P1", p2: "P2" }, 80);

    const gameSegCount = Math.ceil(80 / 8);
    const postMatch = result.segments.slice(gameSegCount);

    for (const seg of postMatch) {
      expect(seg.metadata.speakers_in_segment).toContain("Caster");
      expect(seg.metadata.speakers_in_segment).toContain("Analyst");
      // Audio should have both characters speaking
      expect(seg.layers.audio).toContain("The fox says:");
      expect(seg.layers.audio).toContain("The bear responds:");
    }
  });

  it("should reference player names in post-match dialogue", () => {
    const ttsOutput = makeTTSOutput(10, 80);
    const result = buildVideoSegments(ttsOutput, { p1: "Alice", p2: "Bob" }, 80);

    const gameSegCount = Math.ceil(80 / 8);
    const postMatch = result.segments.slice(gameSegCount);

    // The closing segment (last one) should mention player names
    const closingSeg = postMatch[postMatch.length - 1];
    expect(closingSeg.layers.audio).toContain("Alice");
    expect(closingSeg.layers.audio).toContain("Bob");
  });

  it("should reference key moment timestamps and descriptions in post-match analysis", () => {
    // Create high-intensity lines at specific timestamps with descriptive text
    const ttsOutput: TTSOutput[] = [
      { timestamp: 5, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "Opening play", audio_tag: "", drama_phase: "opening", intensity: 0.3, category: "PBP", max_duration_seconds: 4 },
      { timestamp: 30, speaker: "Analyst", voice: "Kore", tts_prompt: "", raw_text: "Incredible combo by Alice", audio_tag: "", drama_phase: "climax", intensity: 0.95, category: "TSA", max_duration_seconds: 4 },
      { timestamp: 50, speaker: "Caster", voice: "Fenrir", tts_prompt: "", raw_text: "Decisive T-spin triple", audio_tag: "", drama_phase: "climax", intensity: 0.9, category: "PBP", max_duration_seconds: 4 },
      { timestamp: 70, speaker: "Analyst", voice: "Kore", tts_prompt: "", raw_text: "Game over", audio_tag: "", drama_phase: "resolution", intensity: 0.4, category: "TSA", max_duration_seconds: 4 },
    ];

    const result = buildVideoSegments(ttsOutput, { p1: "Alice", p2: "Bob" }, 80);
    const gameSegCount = Math.ceil(80 / 8);
    const postMatch = result.segments.slice(gameSegCount);

    // The analysis segment (second post-match) should reference timestamps AND actual descriptions
    const analysisSeg = postMatch[1];
    // Should mention a timestamp from the key moments
    expect(analysisSeg.layers.audio).toMatch(/\d+ seconds/);
    // Should reference actual key moment content (not just generic phrases)
    const audioText = analysisSeg.layers.audio;
    const hasKeyMomentContent = audioText.includes("Incredible combo") || audioText.includes("Decisive T-spin") || audioText.includes("Game over");
    expect(hasKeyMomentContent).toBe(true);

    // First post-match segment should also reference match content
    const introSeg = postMatch[0];
    const introAudio = introSeg.layers.audio;
    // Should reference the number of key moments or a specific moment
    const hasMatchReference = introAudio.includes("defining moments") || introAudio.includes("Incredible combo") || introAudio.includes("Decisive");
    expect(hasMatchReference).toBe(true);
  });
});
