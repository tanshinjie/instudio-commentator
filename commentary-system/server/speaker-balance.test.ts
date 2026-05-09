/**
 * Tests that commentary generation produces a ~50/50 speaker split
 * between Caster and Analyst using strict alternation.
 */
import { describe, it, expect } from "vitest";
import { generateCommentary, detectDramaPhases, computeDerivedSignals, type GameStateFrame } from "../client/src/lib/commentary-engine";

function makeFrames(count: number): GameStateFrame[] {
  const frames: GameStateFrame[] = [];
  for (let i = 0; i < count; i++) {
    frames.push({
      timestamp: i * 4,
      p1: {
        lines_sent: i * 3,
        board_height: Math.min(i, 18),
        attack_type: i % 5 === 0 ? "tetris" : null,
        combo_count: 0,
        pieces_placed: i * 5,
      },
      p2: {
        lines_sent: i * 2,
        board_height: Math.min(i * 0.8, 18),
        attack_type: i % 7 === 0 ? "tetris" : null,
        combo_count: 0,
        pieces_placed: i * 4,
      },
      event: i === count - 1 ? "ko" : null,
    });
  }
  return frames;
}

describe("Speaker balance - 50/50 split", () => {
  it("should alternate speakers strictly (client-side pipeline)", () => {
    const frames = makeFrames(30);
    const signals = computeDerivedSignals(frames);
    const dramaStates = detectDramaPhases(signals);

    // Only states with should_speak will produce lines
    const speakingStates = dramaStates.filter(s => s.should_speak);
    if (speakingStates.length < 2) return; // Not enough data to test

    const lines = generateCommentary(dramaStates, { p1: "Alice", p2: "Bob" });

    // Verify alternation
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].speaker).not.toBe(lines[i - 1].speaker);
    }

    // Verify ~50/50 split (within 1 of each other due to odd counts)
    const casterCount = lines.filter(l => l.speaker === "Caster").length;
    const analystCount = lines.filter(l => l.speaker === "Analyst").length;
    expect(Math.abs(casterCount - analystCount)).toBeLessThanOrEqual(1);
  });

  it("should start with Caster", () => {
    const frames = makeFrames(20);
    const signals = computeDerivedSignals(frames);
    const dramaStates = detectDramaPhases(signals);
    const lines = generateCommentary(dramaStates, { p1: "P1", p2: "P2" });

    if (lines.length > 0) {
      expect(lines[0].speaker).toBe("Caster");
    }
  });

  it("should produce both Caster and Analyst lines regardless of phase distribution", () => {
    // Create a match that's mostly ARMS_RACE (previously 100% Caster)
    const frames = makeFrames(40);
    const signals = computeDerivedSignals(frames);
    const dramaStates = detectDramaPhases(signals);
    const lines = generateCommentary(dramaStates, { p1: "P1", p2: "P2" });

    if (lines.length >= 2) {
      const speakers = new Set(lines.map(l => l.speaker));
      expect(speakers.has("Caster")).toBe(true);
      expect(speakers.has("Analyst")).toBe(true);
    }
  });
});
