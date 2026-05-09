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

describe("commentary.generateText - duration-aware spacing", () => {
  it("should NOT generate commentary for every consecutive second", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // Simulate 10 consecutive OPENING frames at 0s through 9s
    const dramaStates = Array.from({ length: 10 }, (_, i) => ({
      timestamp: i,
      phase: "OPENING" as const,
      intensity: 0.1,
      gap: 0,
      gap_delta: 0,
      p1_rate: 0,
      p2_rate: 0,
      p1_apm: 0,
      p2_apm: 0,
      p1_lines_sent: 0,
      p2_lines_sent: 0,
      p1_board_height: "low",
      p2_board_height: "low",
      p1_attack_type: null,
      p2_attack_type: null,
      p1_combo_count: 0,
      p2_combo_count: 0,
      p1_pieces_placed: i * 2,
      p2_pieces_placed: i * 2,
      event: null,
      time_remaining: 120,
      is_burst: false,
      is_danger: false,
      is_combo: false,
      is_back_to_back: false,
    }));

    const result = await caller.commentary.generateText({
      dramaStates,
      playerNames: { p1: "Alice", p2: "Bob" },
    });

    // With duration-aware spacing, we should get far fewer than 10 lines
    expect(result.lines.length).toBeLessThanOrEqual(3);
    expect(result.lines.length).toBeGreaterThanOrEqual(1);

    // Lines should not be at consecutive seconds
    if (result.lines.length >= 2) {
      const gap = result.lines[1].timestamp - result.lines[0].timestamp;
      expect(gap).toBeGreaterThanOrEqual(3);
    }
  }, 30000);

  it("should still allow KO events even if close together", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const dramaStates = [
      {
        timestamp: 50,
        phase: "CLIMAX" as const,
        intensity: 1.0,
        gap: 100,
        gap_delta: 10,
        p1_rate: 15,
        p2_rate: 2,
        p1_apm: 120,
        p2_apm: 45,
        p1_lines_sent: 100,
        p2_lines_sent: 50,
        p1_board_height: "low",
        p2_board_height: "critical",
        p1_attack_type: "tetris",
        p2_attack_type: null,
        p1_combo_count: 3,
        p2_combo_count: 0,
        p1_pieces_placed: 80,
        p2_pieces_placed: 60,
        event: "ko",
        time_remaining: 70,
        is_burst: true,
        is_danger: true,
        is_combo: true,
        is_back_to_back: true,
      },
      {
        timestamp: 51,
        phase: "RESOLUTION" as const,
        intensity: 0.7,
        gap: 100,
        gap_delta: 0,
        p1_rate: 0,
        p2_rate: 0,
        p1_apm: 115,
        p2_apm: 0,
        p1_lines_sent: 100,
        p2_lines_sent: 50,
        p1_board_height: "low",
        p2_board_height: "low",
        p1_attack_type: null,
        p2_attack_type: null,
        p1_combo_count: 0,
        p2_combo_count: 0,
        p1_pieces_placed: 80,
        p2_pieces_placed: 0,
        event: null,
        time_remaining: 69,
        is_burst: false,
        is_danger: false,
        is_combo: false,
        is_back_to_back: false,
      },
    ];

    const result = await caller.commentary.generateText({
      dramaStates,
      playerNames: { p1: "Alice", p2: "Bob" },
    });

    // KO event at 50s should always be included
    expect(result.lines.length).toBeGreaterThanOrEqual(1);
    expect(result.lines[0].timestamp).toBe(50);
  }, 30000);
});

describe("commentary.generateTTS - WAV audio output", () => {
  it("should return valid audio or gracefully handle quota/payment errors", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    try {
      const result = await caller.commentary.generateTTS({
        tts_prompt: `# AUDIO PROFILE: Marcus Cole\n## "The Play-by-Play"\n\n## THE SCENE: The Arms Race\nBoth players are firing. The gap is razor-thin at 5 lines.\n\n### DIRECTOR'S NOTES\nStyle: Tense and energetic.\nPace: Fast. Clipped sentences.\n\n#### TRANSCRIPT\nBoth players firing on all cylinders!`,
        voice: "Charon",
        speaker: "Caster",
      });

      // If TTS succeeds, validate the audio format
      expect(result.audioBase64).toBeDefined();
      expect(["audio/wav", "audio/mpeg"]).toContain(result.mimeType);

      const buffer = Buffer.from(result.audioBase64, "base64");
      const header = buffer.slice(0, 4).toString("ascii");
      // Accept WAV (RIFF) or MP3 (ID3) depending on which provider responded
      const isWav = header === "RIFF";
      const isMp3 = header.startsWith("ID3");
      expect(isWav || isMp3).toBe(true);

      if (isWav) {
        const waveFormat = buffer.slice(8, 12).toString("ascii");
        expect(waveFormat).toBe("WAVE");
      }
    } catch (err: any) {
      // Gemini quota (429) or ElevenLabs payment (402) errors are expected in test env
      const msg = err?.message || "";
      const isExpectedError = msg.includes("429") || msg.includes("402") || msg.includes("quota") || msg.includes("payment");
      expect(isExpectedError).toBe(true);
    }
  }, 60000);
});
