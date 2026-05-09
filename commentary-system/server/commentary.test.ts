import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

describe("commentary.generateText", () => {
  it("should generate commentary lines for given drama states", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.commentary.generateText({
      dramaStates: [
        {
          timestamp: 10,
          phase: "BUILDUP",
          intensity: 0.4,
          gap: 5,
          gap_delta: 2,
          p1_rate: 3,
          p2_rate: 1,
          p1_apm: 70,
          p2_apm: 55,
          p1_lines_sent: 15,
          p2_lines_sent: 10,
          p1_board_height: "low",
          p2_board_height: "medium",
          p1_attack_type: "double",
          p2_attack_type: null,
          p1_combo_count: 1,
          p2_combo_count: 0,
          p1_pieces_placed: 20,
          p2_pieces_placed: 16,
          event: null,
          time_remaining: 110,
          is_burst: false,
          is_danger: false,
          is_combo: false,
          is_back_to_back: false,
        },
      ],
      playerNames: { p1: "Alice", p2: "Bob" },
    });

    expect(result.lines).toBeDefined();
    expect(result.lines.length).toBe(1);
    expect(result.lines[0].timestamp).toBe(10);
    expect(result.lines[0].speaker).toBeDefined();
    expect(result.lines[0].raw_text.length).toBeGreaterThan(0);
  }, 30000);

  it("should handle tetris events with signature call", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.commentary.generateText({
      dramaStates: [
        {
          timestamp: 45,
          phase: "CLIMAX",
          intensity: 0.9,
          gap: 20,
          gap_delta: 4,
          p1_rate: 12,
          p2_rate: 3,
          p1_apm: 110,
          p2_apm: 75,
          p1_lines_sent: 80,
          p2_lines_sent: 60,
          p1_board_height: "low",
          p2_board_height: "high",
          p1_attack_type: "tetris",
          p2_attack_type: null,
          p1_combo_count: 3,
          p2_combo_count: 0,
          p1_pieces_placed: 70,
          p2_pieces_placed: 55,
          event: "tetris",
          time_remaining: 75,
          is_burst: true,
          is_danger: false,
          is_combo: true,
          is_back_to_back: true,
        },
      ],
      playerNames: { p1: "Alice", p2: "Bob" },
    });

    expect(result.lines).toBeDefined();
    expect(result.lines.length).toBe(1);
    // The LLM should include "Boom Tetris" in its response
    expect(result.lines[0].raw_text.toLowerCase()).toContain("tetris");
  }, 30000);
});

describe("commentary.generateTTS", () => {
  it("should generate audio from a TTS prompt", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.commentary.generateTTS({
      tts_prompt: `# AUDIO PROFILE: Marcus Cole
## "The Play-by-Play"

## THE SCENE: The Arms Race
Both players are firing. The gap is razor-thin at 5 lines. Every Tetris matters.

### DIRECTOR'S NOTES
Style: Tense and energetic.
Pace: Fast. Clipped sentences.

#### TRANSCRIPT
Both players firing on all cylinders!`,
      voice: "Charon",
      speaker: "Caster",
    });

    expect(result.audioBase64).toBeDefined();
    expect(result.audioBase64.length).toBeGreaterThan(100);
    expect(result.mimeType).toBeDefined();
  }, 60000);
});
