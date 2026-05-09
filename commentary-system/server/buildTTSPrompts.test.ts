/**
 * Regression test: buildTTSPrompts must not crash when commentary lines
 * have timestamps that don't exist in the stage2_drama array.
 * This happens with post-game commentary lines (timestamp = lastState + 3, +5).
 */
import { describe, it, expect } from "vitest";
import { buildTTSPrompts, type DramaState, type CommentaryLine, type DerivedSignals } from "../client/src/lib/commentary-engine";

function makeDramaState(timestamp: number, phase: "OPENING" | "BUILDUP" | "ARMS_RACE" | "CLIMAX" | "RESOLUTION" = "BUILDUP"): DramaState {
  const signals: DerivedSignals = {
    timestamp,
    gap: 10,
    gap_delta: 0,
    p1_rate: 2,
    p2_rate: 1,
    p1_lines_sent: 50,
    p2_lines_sent: 40,
    p1_board_height: "mid",
    p2_board_height: "low",
    is_burst: false,
    is_danger: false,
    event: null,
    time_remaining: 60,
    p1_apm: 80,
    p2_apm: 70,
    p1_attack_type: null,
    p2_attack_type: null,
    p1_combo_count: 0,
    p2_combo_count: 0,
    p1_pieces_placed: 30,
    p2_pieces_placed: 28,
    is_combo: false,
    is_back_to_back: false,
  };
  return { timestamp, phase, intensity: 0.5, signals, should_speak: true };
}

describe("buildTTSPrompts - missing drama state handling", () => {
  it("should not throw when commentary lines have timestamps not in dramaStates", () => {
    const dramaStates: DramaState[] = [
      makeDramaState(10, "BUILDUP"),
      makeDramaState(20, "ARMS_RACE"),
      makeDramaState(30, "CLIMAX"),
    ];

    // Commentary lines include post-game lines at timestamps 33 and 37
    // which don't exist in dramaStates
    const lines: CommentaryLine[] = [
      { timestamp: 10, speaker: "Caster", category: "PBP", raw_text: "The action is heating up!", drama_phase: "BUILDUP", intensity: 0.5 },
      { timestamp: 20, speaker: "Analyst", category: "TSA", raw_text: "Both players trading blows.", drama_phase: "ARMS_RACE", intensity: 0.7 },
      { timestamp: 30, speaker: "Caster", category: "ER", raw_text: "And that's the knockout!", drama_phase: "CLIMAX", intensity: 1.0 },
      // Post-game lines - timestamps NOT in dramaStates
      { timestamp: 33, speaker: "Caster", category: "NB", raw_text: "What a match!", drama_phase: "RESOLUTION", intensity: 0.5 },
      { timestamp: 37, speaker: "Analyst", category: "NB", raw_text: "Incredible performance.", drama_phase: "RESOLUTION", intensity: 0.4 },
    ];

    // This should NOT throw "Cannot read properties of undefined (reading 'phase')"
    expect(() => {
      const result = buildTTSPrompts(lines, dramaStates, { p1: "Player 1", p2: "Player 2" });
      // Verify all lines produced output
      expect(result).toHaveLength(5);
      // Verify post-game lines still have valid TTS prompts
      expect(result[3].tts_prompt).toContain("What a match!");
      expect(result[4].tts_prompt).toContain("Incredible performance.");
      // Verify the scene description falls back gracefully
      expect(result[3].tts_prompt).toContain("concluded");
      expect(result[4].tts_prompt).toContain("concluded");
    }).not.toThrow();
  });

  it("should use getSceneDescription when drama state IS found", () => {
    const dramaStates: DramaState[] = [
      makeDramaState(10, "BUILDUP"),
    ];

    const lines: CommentaryLine[] = [
      { timestamp: 10, speaker: "Caster", category: "PBP", raw_text: "Here we go!", drama_phase: "BUILDUP", intensity: 0.5 },
    ];

    const result = buildTTSPrompts(lines, dramaStates, { p1: "Alice", p2: "Bob" });
    expect(result).toHaveLength(1);
    // Should use the actual scene description, not the fallback
    expect(result[0].tts_prompt).not.toContain("concluded");
    expect(result[0].tts_prompt).toContain("Here we go!");
  });
});
