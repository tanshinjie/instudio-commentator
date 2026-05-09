/**
 * Unified type exports
 * Import shared types from this single entry point.
 */

export type * from "../drizzle/schema";
export * from "./_core/errors";

export type BoardHeight = "low" | "mid" | "high" | "critical";

export type AttackType =
  | "single"
  | "double"
  | "triple"
  | "tetris"
  | "t-spin_single"
  | "t-spin_double"
  | "t-spin_triple"
  | "perfect_clear"
  | "combo"
  | null;

export type GameEvent =
  | "countdown"
  | "game_start"
  | "tetris"
  | "t-spin"
  | "combo"
  | "ko"
  | "match_end"
  | "perfect_clear"
  | "all_clear"
  | "back_to_back"
  | "spike"
  | "downstack"
  | null;

export interface PlayerState {
  lines_sent: number;
  board_height: BoardHeight;
  attack_type: AttackType;
  combo_count: number;
  back_to_back: boolean;
  pieces_placed: number;
  apm: number;
}

export interface GameState {
  timestamp: number;
  p1: PlayerState;
  p2: PlayerState;
  event: GameEvent;
}

export interface AnalysisResult {
  gameStates: GameState[];
  videoUrl: string;
  analysedAt: number;
  duration: number;
}
