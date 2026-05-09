import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Mock the LLM module
vi.mock("./_core/llm", () => ({
  invokeLLM: vi.fn(),
}));

import { invokeLLM } from "./_core/llm";
const mockedInvokeLLM = vi.mocked(invokeLLM);

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

const validGameStates = [
  {
    timestamp: 0,
    p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
    p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
    event: "countdown",
  },
  {
    timestamp: 1,
    p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 2, apm: 0 },
    p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 1, apm: 0 },
    event: "game_start",
  },
  {
    timestamp: 2,
    p1: { lines_sent: 4, board_height: "low", attack_type: "tetris", combo_count: 1, back_to_back: false, pieces_placed: 5, apm: 24 },
    p2: { lines_sent: 0, board_height: "mid", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 3, apm: 0 },
    event: "tetris",
  },
];

function mockLLMResponse(content: string) {
  mockedInvokeLLM.mockResolvedValueOnce({
    id: "test",
    created: Date.now(),
    model: "gemini-2.5-flash",
    choices: [{
      index: 0,
      message: { role: "assistant", content },
      finish_reason: "stop",
    }],
  });
}

describe("analysis.analyse", () => {
  it("rejects invalid YouTube URLs", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.analysis.analyse({ youtubeUrl: "not-a-url" })
    ).rejects.toThrow("Invalid YouTube URL");
  });

  it("rejects empty URLs", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.analysis.analyse({ youtubeUrl: "" })
    ).rejects.toThrow();
  });

  it("accepts valid youtube.com URLs and returns expanded game state", async () => {
    mockLLMResponse(JSON.stringify({ states: validGameStates }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=3kAO-jhU9Xo",
    });

    expect(result.gameStates).toHaveLength(3);
    expect(result.gameStates[0].timestamp).toBe(0);
    expect(result.gameStates[0].event).toBe("countdown");
    expect(result.gameStates[0].p1.lines_sent).toBe(0);
    expect(result.gameStates[0].p1.board_height).toBe("low");
    expect(result.gameStates[0].p1.combo_count).toBe(0);
    expect(result.gameStates[0].p1.back_to_back).toBe(false);
    expect(result.gameStates[0].p1.pieces_placed).toBe(0);
    expect(result.gameStates[0].p1.apm).toBe(0);
    // game_start is enforced on the first non-countdown null event (timestamp 1 already has it)
    expect(result.gameStates[1].event).toBe("game_start");
    expect(result.gameStates[2].p1.attack_type).toBe("tetris");
    expect(result.gameStates[2].p1.lines_sent).toBe(4);
    expect(result.gameStates[2].p1.apm).toBe(24);
    expect(result.videoUrl).toBe("https://www.youtube.com/watch?v=3kAO-jhU9Xo");
    expect(result.duration).toBe(2);
    expect(result.analysedAt).toBeGreaterThan(0);
  });

  it("accepts youtu.be short URLs", async () => {
    mockLLMResponse(JSON.stringify({ states: validGameStates }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://youtu.be/3kAO-jhU9Xo",
    });

    expect(result.videoUrl).toBe("https://www.youtube.com/watch?v=3kAO-jhU9Xo");
  });

  it("handles LLM returning direct array format", async () => {
    mockLLMResponse(JSON.stringify(validGameStates));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates).toHaveLength(3);
  });

  it("handles LLM returning markdown-wrapped JSON", async () => {
    const wrappedJson = "```json\n" + JSON.stringify({ states: validGameStates }) + "\n```";
    mockLLMResponse(wrappedJson);

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates).toHaveLength(3);
  });

  it("throws when LLM returns invalid JSON", async () => {
    mockLLMResponse("This is not JSON");

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.analysis.analyse({ youtubeUrl: "https://www.youtube.com/watch?v=abc123" })
    ).rejects.toThrow("Failed to parse AI response as JSON");
  });

  it("throws when player state has invalid board_height", async () => {
    const invalidStates = [{
      timestamp: 0,
      p1: { lines_sent: 0, board_height: "invalid", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
      p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
      event: null,
    }];
    mockLLMResponse(JSON.stringify({ states: invalidStates }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.analysis.analyse({ youtubeUrl: "https://www.youtube.com/watch?v=abc123" })
    ).rejects.toThrow("p1.board_height must be one of");
  });

  it("throws when player state has invalid attack_type", async () => {
    const invalidStates = [{
      timestamp: 0,
      p1: { lines_sent: 0, board_height: "low", attack_type: "invalid_attack", combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
      p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
      event: null,
    }];
    mockLLMResponse(JSON.stringify({ states: invalidStates }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.analysis.analyse({ youtubeUrl: "https://www.youtube.com/watch?v=abc123" })
    ).rejects.toThrow("p1.attack_type must be a valid attack type");
  });

  it("validates new event types (spike, perfect_clear, downstack)", async () => {
    const statesWithNewEvents = [
      {
        timestamp: 0,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: "spike",
      },
      {
        timestamp: 1,
        p1: { lines_sent: 10, board_height: "low", attack_type: "perfect_clear", combo_count: 0, back_to_back: true, pieces_placed: 5, apm: 60 },
        p2: { lines_sent: 0, board_height: "critical", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 3, apm: 0 },
        event: "perfect_clear",
      },
      {
        timestamp: 2,
        p1: { lines_sent: 10, board_height: "low", attack_type: null, combo_count: 0, back_to_back: true, pieces_placed: 7, apm: 60 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 5, apm: 0 },
        event: "downstack",
      },
    ];
    mockLLMResponse(JSON.stringify({ states: statesWithNewEvents }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates[0].event).toBe("spike");
    expect(result.gameStates[1].event).toBe("perfect_clear");
    expect(result.gameStates[1].p1.attack_type).toBe("perfect_clear");
    expect(result.gameStates[1].p1.back_to_back).toBe(true);
    // Note: downstack gets overwritten to match_end because it's the last element
    expect(result.gameStates[2].event).toBe("match_end");
  });

  it("enforces match_end on the last GameState even if model omits it", async () => {
    const statesWithoutMatchEnd = [
      {
        timestamp: 0,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: "countdown",
      },
      {
        timestamp: 1,
        p1: { lines_sent: 5, board_height: "low", attack_type: "tetris", combo_count: 0, back_to_back: false, pieces_placed: 10, apm: 30 },
        p2: { lines_sent: 2, board_height: "mid", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 8, apm: 12 },
        event: null,
      },
    ];
    mockLLMResponse(JSON.stringify({ states: statesWithoutMatchEnd }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    // Last element must always be match_end
    expect(result.gameStates[result.gameStates.length - 1].event).toBe("match_end");
  });

  it("preserves match_end if model already provides it on last element", async () => {
    const statesWithMatchEnd = [
      {
        timestamp: 0,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: "countdown",
      },
      {
        timestamp: 1,
        p1: { lines_sent: 50, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 30, apm: 0 },
        p2: { lines_sent: 10, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 20, apm: 0 },
        event: "match_end",
      },
    ];
    mockLLMResponse(JSON.stringify({ states: statesWithMatchEnd }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates[result.gameStates.length - 1].event).toBe("match_end");
  });

  it("enforces game_start on first null event after countdown when model omits it", async () => {
    const statesNoGameStart = [
      {
        timestamp: 0,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: "countdown",
      },
      {
        timestamp: 1,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: null,
      },
      {
        timestamp: 2,
        p1: { lines_sent: 4, board_height: "low", attack_type: "tetris", combo_count: 0, back_to_back: false, pieces_placed: 5, apm: 24 },
        p2: { lines_sent: 0, board_height: "mid", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 3, apm: 0 },
        event: "tetris",
      },
    ];
    mockLLMResponse(JSON.stringify({ states: statesNoGameStart }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates[1].event).toBe("game_start");
  });

  it("enforces game_start on first state when no countdown exists", async () => {
    const statesNoCountdown = [
      {
        timestamp: 0,
        p1: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 0, apm: 0 },
        event: null,
      },
      {
        timestamp: 1,
        p1: { lines_sent: 2, board_height: "low", attack_type: "double", combo_count: 0, back_to_back: false, pieces_placed: 3, apm: 12 },
        p2: { lines_sent: 0, board_height: "low", attack_type: null, combo_count: 0, back_to_back: false, pieces_placed: 2, apm: 0 },
        event: null,
      },
    ];
    mockLLMResponse(JSON.stringify({ states: statesNoCountdown }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=abc123",
    });

    expect(result.gameStates[0].event).toBe("game_start");
    // Last state gets match_end
    expect(result.gameStates[result.gameStates.length - 1].event).toBe("match_end");
  });

  it("sends video URL to LLM with correct expanded message structure", async () => {
    mockLLMResponse(JSON.stringify({ states: validGameStates }));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await caller.analysis.analyse({
      youtubeUrl: "https://www.youtube.com/watch?v=3kAO-jhU9Xo",
    });

    expect(mockedInvokeLLM).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({ role: "system" }),
          expect.objectContaining({
            role: "user",
            content: expect.arrayContaining([
              expect.objectContaining({
                type: "file_url",
                file_url: expect.objectContaining({
                  url: "https://www.youtube.com/watch?v=3kAO-jhU9Xo",
                }),
              }),
            ]),
          }),
        ]),
        response_format: expect.objectContaining({
          type: "json_schema",
        }),
      })
    );
  });
});
