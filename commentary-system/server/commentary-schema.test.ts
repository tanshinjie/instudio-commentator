import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {} } as any,
    res: { clearCookie: () => {} } as any,
  };
}

describe("commentary.generateText with new granular schema", () => {
  it("accepts the new per-player schema with all fields", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const dramaStates = [
      {
        timestamp: 12,
        phase: "BUILDUP" as const,
        intensity: 0.5,
        gap: 2,
        gap_delta: 2,
        p1_rate: 2,
        p2_rate: 1,
        p1_apm: 70,
        p2_apm: 60,
        p1_lines_sent: 4,
        p2_lines_sent: 2,
        p1_board_height: "low",
        p2_board_height: "medium",
        p1_attack_type: "tetris",
        p2_attack_type: "double",
        p1_combo_count: 2,
        p2_combo_count: 1,
        p1_pieces_placed: 20,
        p2_pieces_placed: 18,
        event: "tetris",
        time_remaining: 43,
        is_burst: true,
        is_danger: false,
        is_combo: false,
        is_back_to_back: false,
      },
    ];

    const result = await caller.commentary.generateText({
      dramaStates,
      playerNames: { p1: "Samuel", p2: "Gadiel" },
    });

    expect(result).toHaveProperty("lines");
    expect(result).toHaveProperty("debug");
    expect(Array.isArray(result.lines)).toBe(true);
    expect(result.lines.length).toBeGreaterThanOrEqual(1);

    // Verify the line has the expected structure
    const line = result.lines[0];
    expect(line).toHaveProperty("timestamp");
    expect(line).toHaveProperty("speaker");
    expect(line).toHaveProperty("category");
    expect(line).toHaveProperty("raw_text");
    expect(line).toHaveProperty("drama_phase");
    expect(line).toHaveProperty("intensity");
  }, 30000);

  it("includes APM and combo info in the LLM prompt (debug output)", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const dramaStates = [
      {
        timestamp: 36,
        phase: "ARMS_RACE" as const,
        intensity: 0.75,
        gap: 1,
        gap_delta: 1,
        p1_rate: 4,
        p2_rate: 3,
        p1_apm: 100,
        p2_apm: 88,
        p1_lines_sent: 14,
        p2_lines_sent: 13,
        p1_board_height: "low",
        p2_board_height: "medium",
        p1_attack_type: "tetris",
        p2_attack_type: "double",
        p1_combo_count: 4,
        p2_combo_count: 1,
        p1_pieces_placed: 60,
        p2_pieces_placed: 55,
        event: "spike",
        time_remaining: 19,
        is_burst: true,
        is_danger: false,
        is_combo: true,
        is_back_to_back: true,
      },
    ];

    const result = await caller.commentary.generateText({
      dramaStates,
      playerNames: { p1: "Samuel", p2: "Gadiel" },
    });

    // Check that the debug prompt includes APM and combo info
    expect(result.debug).toBeDefined();
    expect(result.debug!.length).toBeGreaterThan(0);
    const prompt = result.debug![0].userPrompt;
    expect(prompt).toContain("APM 100");
    expect(prompt).toContain("APM 88");
    expect(prompt).toContain("combo 4");
    expect(prompt).toContain("B2B ACTIVE");
    expect(prompt).toContain("COMBO: 4x");
  }, 30000);
});
