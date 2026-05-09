import { describe, it, expect } from "vitest";
import { buildStudioRecapSegments, type StudioRecapOutput } from "../client/src/lib/video-segments";

// Helper to create mock TTSOutput
function makeTTSOutput(count: number, matchDuration: number) {
  const items = [];
  const phases = ["opening", "buildup", "arms_race", "climax", "resolution"];
  for (let i = 0; i < count; i++) {
    const t = Math.round((i / count) * matchDuration);
    items.push({
      timestamp: t,
      speaker: i % 2 === 0 ? "Caster" : "Analyst",
      voice: i % 2 === 0 ? "Fenrir" : "Kore",
      raw_text: `Commentary line ${i + 1} about the match`,
      ssml: `<speak>Commentary line ${i + 1}</speak>`,
      drama_phase: phases[Math.min(Math.floor((i / count) * 5), 4)],
      intensity: 0.3 + (i / count) * 0.6,
      emotion: "excited",
      scene_description: "Test scene",
    });
  }
  return items;
}

describe("buildStudioRecapSegments", () => {
  const playerNames = { p1: "Alice", p2: "Bob" };
  const matchDuration = 63;
  const ttsOutput = makeTTSOutput(15, matchDuration);

  it("produces format: studio-recap", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    expect(result.format).toBe("studio-recap");
    expect(result.version).toBe("1.0");
  });

  it("has exactly 3 acts: INTRO, REPLAY, DEBRIEF", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    expect(result.acts).toHaveLength(3);
    expect(result.acts[0].act).toBe("INTRO");
    expect(result.acts[1].act).toBe("REPLAY");
    expect(result.acts[2].act).toBe("DEBRIEF");
  });

  it("INTRO act has 2 segments (no spoilers)", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const introSegs = result.acts[0].segments;
    expect(introSegs.length).toBeGreaterThanOrEqual(2);
    expect(introSegs.length).toBeLessThanOrEqual(3);

    // Check no spoilers — should not mention "wins", "lost", "defeated", "KO"
    for (const seg of introSegs) {
      const allText = seg.metadata.dialogue.map((d) => d.text).join(" ").toLowerCase();
      expect(allText).not.toContain("wins");
      expect(allText).not.toContain("lost");
      expect(allText).not.toContain("defeated");
      expect(allText).not.toContain("knocked out");
    }
  });

  it("REPLAY act has correct duration matching the match", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const replay = result.acts[1];
    expect(replay.start_time).toBe(0);
    expect(replay.end_time).toBe(matchDuration);
    expect(replay.duration_seconds).toBe(matchDuration);
    expect(replay.source).toBe("game_replay.mp4");
  });

  it("DEBRIEF act has 3-5 segments", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const debriefSegs = result.acts[2].segments;
    expect(debriefSegs.length).toBeGreaterThanOrEqual(3);
    expect(debriefSegs.length).toBeLessThanOrEqual(5);
  });

  it("all segments have dialogue with word count metadata", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const allSegs = [...result.acts[0].segments, ...result.acts[2].segments];
    for (const seg of allSegs) {
      expect(seg.metadata.dialogue.length).toBeGreaterThanOrEqual(1);
      for (const d of seg.metadata.dialogue) {
        expect(d.word_count).toBeGreaterThan(0);
        expect(d.text.length).toBeGreaterThan(0);
      }
    }
  });

  it("INTRO dialogue stays within 25 words per speaker", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const introSegs = result.acts[0].segments;
    for (const seg of introSegs) {
      for (const d of seg.metadata.dialogue) {
        expect(d.word_count).toBeLessThanOrEqual(25);
      }
    }
  });

  it("DEBRIEF dialogue stays within 30 words per speaker", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const debriefSegs = result.acts[2].segments;
    for (const seg of debriefSegs) {
      for (const d of seg.metadata.dialogue) {
        expect(d.word_count).toBeLessThanOrEqual(30);
      }
    }
  });

  it("every segment has a full 7-layer prompt with negative prompting", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const allSegs = [...result.acts[0].segments, ...result.acts[2].segments];
    for (const seg of allSegs) {
      expect(seg.prompt).toContain("Camera:");
      expect(seg.prompt).toContain("Subject:");
      expect(seg.prompt).toContain("Action:");
      expect(seg.prompt).toContain("Environment:");
      expect(seg.prompt).toContain("Lighting:");
      expect(seg.prompt).toContain("Style:");
      expect(seg.prompt).toContain("Audio:");
      expect(seg.prompt).toContain("Negative:");
    }
  });

  it("includes character and environment anchors", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    expect(result.character_anchors.marcus).toContain("fox");
    expect(result.character_anchors.zara).toContain("bear");
    expect(result.environment_anchor).toContain("esports");
  });

  it("includes player names in match_info", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    expect(result.match_info.player_1).toBe("Alice");
    expect(result.match_info.player_2).toBe("Bob");
    expect(result.match_info.total_duration_seconds).toBe(63);
  });

  it("DEBRIEF references player names in closing segment", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const debriefSegs = result.acts[2].segments;
    const lastSeg = debriefSegs[debriefSegs.length - 1];
    const allText = lastSeg.metadata.dialogue.map((d) => d.text).join(" ");
    expect(allText).toContain("Alice");
    expect(allText).toContain("Bob");
  });

  it("detects KO anchor points when present in match context", () => {
    const signals = [
      { timestamp: 30, gap: 5, delta_gap: 2, p1_rate: 1.5, p2_rate: 1.0, burst: false, danger: false, event: "ko" },
      { timestamp: 50, gap: 3, delta_gap: -1, p1_rate: 1.2, p2_rate: 1.3, burst: false, danger: false, event: "spike" },
    ];
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration, {
      stage1_signals: signals as any,
      stage2_drama: [],
    });
    expect(result.anchor_points_summary.length).toBe(1);
    expect(result.anchor_points_summary[0].type).toBe("KO");
    expect(result.anchor_points_summary[0].timestamp).toBe(30);
  });

  it("segment indices are sequential across acts", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const introSegs = result.acts[0].segments;
    const debriefSegs = result.acts[2].segments;
    const allIndices = [...introSegs, ...debriefSegs].map((s) => s.segment_index);
    for (let i = 1; i < allIndices.length; i++) {
      expect(allIndices[i]).toBe(allIndices[i - 1] + 1);
    }
  });

  it("INTRO dialogue has at least 5 words per speaker (substantive lines)", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const introSegs = result.acts[0].segments;
    for (const seg of introSegs) {
      for (const d of seg.metadata.dialogue) {
        expect(d.word_count).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it("DEBRIEF dialogue has at least 8 words per speaker (substantive analysis)", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const debriefSegs = result.acts[2].segments;
    for (const seg of debriefSegs) {
      for (const d of seg.metadata.dialogue) {
        expect(d.word_count).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("DEBRIEF references specific timestamps from game data", () => {
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration);
    const debriefSegs = result.acts[2].segments;
    // At least one debrief segment should contain a numeric timestamp reference (e.g., "30 seconds")
    const allDebriefText = debriefSegs.flatMap((s) => s.metadata.dialogue.map((d) => d.text)).join(" ");
    expect(allDebriefText).toMatch(/\d+ seconds/);
  });

  it("DEBRIEF references KO events when present in match context", () => {
    const signals = [
      { timestamp: 42, gap: 5, delta_gap: 2, p1_rate: 1.5, p2_rate: 1.0, burst: false, danger: false, event: "ko" },
    ];
    const result = buildStudioRecapSegments(ttsOutput, playerNames, matchDuration, {
      stage1_signals: signals as any,
      stage2_drama: [],
    });
    const debriefSegs = result.acts[2].segments;
    const allDebriefText = debriefSegs.flatMap((s) => s.metadata.dialogue.map((d) => d.text)).join(" ");
    // Should mention the KO timestamp
    expect(allDebriefText).toContain("42");
    expect(allDebriefText.toLowerCase()).toContain("ko");
  });
});
