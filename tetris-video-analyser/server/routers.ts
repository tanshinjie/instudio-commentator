import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";
import { z } from "zod";
import { VIDEO_ANALYSER_SYSTEM_PROMPT, VIDEO_ANALYSER_USER_PROMPT } from "./videoAnalyserPrompt";
import type { GameState, PlayerState } from "@shared/types";

function extractYouTubeUrl(input: string): string | null {
  const patterns = [
    /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?v=([\w-]+)/,
    /(?:https?:\/\/)?youtu\.be\/([\w-]+)/,
    /(?:https?:\/\/)?(?:www\.)?youtube\.com\/embed\/([\w-]+)/,
    /(?:https?:\/\/)?(?:www\.)?youtube\.com\/shorts\/([\w-]+)/,
  ];

  for (const pattern of patterns) {
    const match = input.match(pattern);
    if (match && match[1]) {
      return `https://www.youtube.com/watch?v=${match[1]}`;
    }
  }
  return null;
}

const validHeights = ["low", "mid", "high", "critical"];
const validAttackTypes = [
  "single", "double", "triple", "tetris",
  "t-spin_single", "t-spin_double", "t-spin_triple",
  "perfect_clear", "combo", null,
];
const validEvents = [
  "countdown", "game_start", "tetris", "t-spin", "combo", "ko", "match_end",
  "perfect_clear", "all_clear", "back_to_back", "spike", "downstack", null,
];

function validatePlayerState(player: unknown, label: string, index: number): PlayerState {
  if (!player || typeof player !== "object") {
    throw new Error(`Item ${index}: ${label} must be an object`);
  }
  const p = player as Record<string, unknown>;

  if (typeof p.lines_sent !== "number") {
    throw new Error(`Item ${index}: ${label}.lines_sent must be a number`);
  }
  if (!validHeights.includes(p.board_height as string)) {
    throw new Error(`Item ${index}: ${label}.board_height must be one of ${validHeights.join(", ")}`);
  }
  if (!validAttackTypes.includes(p.attack_type as string | null)) {
    throw new Error(`Item ${index}: ${label}.attack_type must be a valid attack type or null`);
  }
  if (typeof p.combo_count !== "number") {
    throw new Error(`Item ${index}: ${label}.combo_count must be a number`);
  }
  if (typeof p.back_to_back !== "boolean") {
    throw new Error(`Item ${index}: ${label}.back_to_back must be a boolean`);
  }
  if (typeof p.pieces_placed !== "number") {
    throw new Error(`Item ${index}: ${label}.pieces_placed must be a number`);
  }
  if (typeof p.apm !== "number") {
    throw new Error(`Item ${index}: ${label}.apm must be a number`);
  }

  return p as unknown as PlayerState;
}

function validateGameStates(data: unknown): GameState[] {
  if (!Array.isArray(data)) {
    throw new Error("Response is not an array");
  }

  const results: GameState[] = [];

  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    if (typeof item.timestamp !== "number") {
      throw new Error(`Item ${i}: timestamp must be a number`);
    }

    const p1 = validatePlayerState(item.p1, "p1", i);
    const p2 = validatePlayerState(item.p2, "p2", i);

    if (!validEvents.includes(item.event)) {
      throw new Error(`Item ${i}: event must be one of ${validEvents.join(", ")} or null`);
    }

    results.push({
      timestamp: item.timestamp,
      p1,
      p2,
      event: item.event,
    });
  }

  return results;
}

const playerStateSchema = {
  type: "object" as const,
  properties: {
    lines_sent: { type: "integer" as const, description: "Cumulative lines sent" },
    board_height: { type: "string" as const, enum: ["low", "mid", "high", "critical"], description: "Board fill level" },
    attack_type: { type: ["string", "null"] as const, enum: ["single", "double", "triple", "tetris", "t-spin_single", "t-spin_double", "t-spin_triple", "perfect_clear", "combo", null], description: "Type of line clear this second or null" },
    combo_count: { type: "integer" as const, description: "Current combo count, 0 if none" },
    back_to_back: { type: "boolean" as const, description: "Whether back-to-back bonus is active" },
    pieces_placed: { type: "integer" as const, description: "Cumulative pieces placed" },
    apm: { type: "number" as const, description: "Rolling attacks per minute (10s window)" },
  },
  required: ["lines_sent", "board_height", "attack_type", "combo_count", "back_to_back", "pieces_placed", "apm"] as const,
  additionalProperties: false as const,
};

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  analysis: router({
    analyse: publicProcedure
      .input(z.object({ youtubeUrl: z.string().min(1) }))
      .mutation(async ({ input }) => {
        const normalizedUrl = extractYouTubeUrl(input.youtubeUrl);
        if (!normalizedUrl) {
          throw new Error("Invalid YouTube URL. Please provide a valid YouTube video link.");
        }

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: VIDEO_ANALYSER_SYSTEM_PROMPT,
            },
            {
              role: "user",
              content: [
                {
                  type: "file_url",
                  file_url: {
                    url: normalizedUrl,
                    mime_type: "video/mp4",
                  },
                },
                {
                  type: "text",
                  text: VIDEO_ANALYSER_USER_PROMPT,
                },
              ],
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "game_states",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  states: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        timestamp: { type: "integer", description: "Elapsed seconds from video start" },
                        p1: playerStateSchema,
                        p2: playerStateSchema,
                        event: {
                          type: ["string", "null"],
                          enum: ["countdown", "game_start", "tetris", "t-spin", "combo", "ko", "match_end", "perfect_clear", "all_clear", "back_to_back", "spike", "downstack", null],
                          description: "Discrete event or null",
                        },
                      },
                      required: ["timestamp", "p1", "p2", "event"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["states"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices[0]?.message?.content;
        if (!content || typeof content !== "string") {
          throw new Error("No response received from the AI model. Please try again.");
        }

        // Clean up potential markdown code fences
        let jsonString = content.trim();
        if (jsonString.startsWith("```json")) {
          jsonString = jsonString.slice(7);
        } else if (jsonString.startsWith("```")) {
          jsonString = jsonString.slice(3);
        }
        if (jsonString.endsWith("```")) {
          jsonString = jsonString.slice(0, -3);
        }
        jsonString = jsonString.trim();

        let parsed: unknown;
        try {
          parsed = JSON.parse(jsonString);
        } catch {
          throw new Error("Failed to parse AI response as JSON. The model may have returned an unexpected format.");
        }

        // Handle both direct array and wrapped { states: [...] } format from structured output
        let statesArray: unknown;
        if (Array.isArray(parsed)) {
          statesArray = parsed;
        } else if (parsed && typeof parsed === "object" && "states" in parsed && Array.isArray((parsed as Record<string, unknown>).states)) {
          statesArray = (parsed as Record<string, unknown>).states;
        } else {
          throw new Error("Unexpected response structure from AI model.");
        }

        const gameStates = validateGameStates(statesArray);

        // Enforce: ensure game_start exists after countdown
        if (gameStates.length > 0) {
          const hasGameStart = gameStates.some(s => s.event === "game_start");
          if (!hasGameStart) {
            // Find the first non-countdown state and tag it as game_start
            const firstNonCountdown = gameStates.find(s => s.event !== "countdown");
            if (firstNonCountdown && firstNonCountdown.event === null) {
              firstNonCountdown.event = "game_start";
            } else if (gameStates[0].event !== "countdown") {
              // No countdown at all — tag the first state
              if (gameStates[0].event === null) {
                gameStates[0].event = "game_start";
              }
            }
          }
        }

        // Enforce: last GameState must always have event: "match_end"
        if (gameStates.length > 0) {
          const lastState = gameStates[gameStates.length - 1];
          if (lastState.event !== "match_end") {
            lastState.event = "match_end";
          }
        }

        return {
          gameStates,
          videoUrl: normalizedUrl,
          analysedAt: Date.now(),
          duration: gameStates.length > 0 ? gameStates[gameStates.length - 1].timestamp : 0,
        };
      }),
  }),
});

export type AppRouter = typeof appRouter;
