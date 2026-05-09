/**
 * Commentary Generation System Engine
 * Implements the 5-stage pipeline from the specification (v2)
 * Updated for granular per-player GameState schema
 */

// ============================================================
// TYPES
// ============================================================

export type AttackType =
  | "single"
  | "double"
  | "triple"
  | "tetris"
  | "t-spin_mini"
  | "t-spin_single"
  | "t-spin_double"
  | "t-spin_triple"
  | "perfect_clear"
  | "combo"
  | null;

export type BoardHeight = "low" | "medium" | "high" | "critical";

export type GameEvent =
  | "ko"
  | "tetris"
  | "t-spin"
  | "spike"
  | "perfect_clear"
  | "all_clear"
  | "back_to_back"
  | "downstack"
  | "combo_break"
  | "garbage_received"
  | "top_out"
  | null;

export interface PlayerState {
  lines_sent: number;
  board_height: BoardHeight | string;
  attack_type: AttackType;
  combo_count: number;
  back_to_back: boolean;
  pieces_placed: number;
  apm: number;
}

export interface GameStateFrame {
  timestamp: number;
  p1: PlayerState;
  p2: PlayerState;
  event: GameEvent | string | null;
}

export interface DerivedSignals {
  timestamp: number;
  gap: number;
  gap_delta: number;
  p1_rate: number;
  p2_rate: number;
  p1_apm: number;
  p2_apm: number;
  time_remaining: number;
  is_burst: boolean;
  is_danger: boolean;
  is_combo: boolean;
  is_back_to_back: boolean;
  p1_lines_sent: number;
  p2_lines_sent: number;
  p1_board_height: string;
  p2_board_height: string;
  p1_attack_type: AttackType;
  p2_attack_type: AttackType;
  p1_combo_count: number;
  p2_combo_count: number;
  p1_pieces_placed: number;
  p2_pieces_placed: number;
  event: GameEvent | string | null;
}

export type DramaPhase = "OPENING" | "BUILDUP" | "ARMS_RACE" | "CLIMAX" | "RESOLUTION";

export interface DramaState {
  timestamp: number;
  phase: DramaPhase;
  intensity: number;
  signals: DerivedSignals;
  should_speak: boolean;
}

export type CommentaryCategory = "PBP" | "TSA" | "ER" | "NB";

export interface CommentaryLine {
  timestamp: number;
  speaker: "Caster" | "Analyst";
  category: CommentaryCategory;
  raw_text: string;
  drama_phase: DramaPhase;
  intensity: number;
}

export interface TTSOutput {
  timestamp: number;
  speaker: "Caster" | "Analyst";
  voice: string;
  tts_prompt: string;
  raw_text: string;
  audio_tag: string;
  drama_phase: string;
  intensity: number;
  category: string;
  max_duration_seconds: number;
}

// ============================================================
// STAGE 1: INGESTION & DERIVATION
// ============================================================

export function computeDerivedSignals(frames: GameStateFrame[]): DerivedSignals[] {
  if (frames.length === 0) return [];

  const matchDuration = frames[frames.length - 1].timestamp;

  return frames.map((frame, i) => {
    const prev = i > 0 ? frames[i - 1] : frame;
    const gap = frame.p1.lines_sent - frame.p2.lines_sent;
    const prevGap = prev.p1.lines_sent - prev.p2.lines_sent;
    const p1_rate = frame.p1.lines_sent - prev.p1.lines_sent;
    const p2_rate = frame.p2.lines_sent - prev.p2.lines_sent;
    const maxRate = Math.max(p1_rate, p2_rate);

    // Burst detection: high single-second output OR high-value attack types
    const highValueAttacks: (AttackType | string)[] = ["tetris", "t-spin_double", "t-spin_triple", "perfect_clear"];
    const isBurstAttack = highValueAttacks.includes(frame.p1.attack_type) || highValueAttacks.includes(frame.p2.attack_type);
    const is_burst = maxRate >= 4 || isBurstAttack;

    // Danger detection: board height critical
    const is_danger = frame.p1.board_height === "critical" || frame.p2.board_height === "critical";

    // Combo detection
    const is_combo = frame.p1.combo_count >= 3 || frame.p2.combo_count >= 3;

    // Back-to-back detection
    const is_back_to_back = frame.p1.back_to_back || frame.p2.back_to_back;

    return {
      timestamp: frame.timestamp,
      gap,
      gap_delta: gap - prevGap,
      p1_rate,
      p2_rate,
      p1_apm: frame.p1.apm,
      p2_apm: frame.p2.apm,
      time_remaining: matchDuration - frame.timestamp,
      is_burst,
      is_danger,
      is_combo,
      is_back_to_back,
      p1_lines_sent: frame.p1.lines_sent,
      p2_lines_sent: frame.p2.lines_sent,
      p1_board_height: frame.p1.board_height,
      p2_board_height: frame.p2.board_height,
      p1_attack_type: frame.p1.attack_type,
      p2_attack_type: frame.p2.attack_type,
      p1_combo_count: frame.p1.combo_count,
      p2_combo_count: frame.p2.combo_count,
      p1_pieces_placed: frame.p1.pieces_placed,
      p2_pieces_placed: frame.p2.pieces_placed,
      event: frame.event,
    };
  });
}

// ============================================================
// STAGE 2: DRAMA PHASE DETECTION
// ============================================================

export function detectDramaPhases(signals: DerivedSignals[]): DramaState[] {
  let lastKoTime = -Infinity;
  let lastSpeakTime: Record<string, number> = {};

  return signals.map((s) => {
    // Track KO events
    if (s.event === "ko" || s.event === "top_out") {
      lastKoTime = s.timestamp;
    }

    let phase: DramaPhase;
    let intensity: number;

    // Decision hierarchy - first match wins
    if (s.timestamp <= 7) {
      phase = "OPENING";
      intensity = 0.1;
    } else if (s.event === "ko" || s.event === "top_out") {
      phase = "CLIMAX";
      intensity = 1.0;
    } else if (s.timestamp - lastKoTime <= 5 && lastKoTime >= 0) {
      phase = "RESOLUTION";
      const decay = 0.7 - (s.timestamp - lastKoTime) * 0.08;
      intensity = Math.max(0.3, decay);
    } else if (s.event === "perfect_clear" || s.event === "all_clear") {
      phase = "CLIMAX";
      intensity = 0.95;
    } else if (s.is_danger && Math.abs(s.gap) > 50) {
      phase = "CLIMAX";
      intensity = 0.85;
    } else if (s.event === "spike") {
      phase = "ARMS_RACE";
      intensity = 0.75;
    } else if (s.is_combo && s.is_burst) {
      phase = "ARMS_RACE";
      intensity = 0.75;
    } else if (s.is_burst && Math.abs(s.gap) < 30) {
      phase = "ARMS_RACE";
      intensity = 0.7;
    } else if (s.is_burst && Math.abs(s.gap) >= 30) {
      phase = "BUILDUP";
      intensity = 0.6;
    } else if (s.is_combo) {
      phase = "BUILDUP";
      intensity = 0.55;
    } else if (s.event === "back_to_back") {
      phase = "BUILDUP";
      intensity = 0.5;
    } else if (s.event === "downstack") {
      phase = "BUILDUP";
      intensity = 0.4;
    } else if (Math.abs(s.gap) > 50 && Math.abs(s.gap_delta) < 5) {
      phase = "BUILDUP";
      intensity = 0.3;
    } else if (Math.abs(s.gap) < 30) {
      phase = "ARMS_RACE";
      intensity = 0.5;
    } else {
      phase = "BUILDUP";
      intensity = 0.3;
    }

    // APM modifier — high APM from both players increases intensity
    const avgApm = (s.p1_apm + s.p2_apm) / 2;
    if (avgApm > 120) {
      intensity = Math.min(1.0, intensity + 0.1);
    } else if (avgApm > 80) {
      intensity = Math.min(1.0, intensity + 0.05);
    }

    // Time modifier
    if (s.time_remaining < 15) {
      intensity = Math.min(1.0, intensity + 0.3);
    } else if (s.time_remaining < 30) {
      intensity = Math.min(1.0, intensity + 0.15);
    }

    // Silence logic - determine if we should speak
    // Minimum intervals must account for speech duration (~3-6s per line)
    const speakKey = phase === "BUILDUP" && intensity > 0.4 ? "BUILDUP_INTENSIFYING" : phase;
    const speakIntervals: Record<string, number> = {
      OPENING: 5,
      BUILDUP: 8,
      BUILDUP_INTENSIFYING: 5,
      ARMS_RACE: 4,
      CLIMAX: 3,
      RESOLUTION: 6,
    };

    // High-priority events always trigger speech
    const highPriorityEvents: (string | null)[] = ["ko", "top_out", "perfect_clear", "all_clear", "tetris"];
    const isHighPriority = highPriorityEvents.includes(s.event);

    const interval = speakIntervals[speakKey] || 5;
    const lastSpoke = lastSpeakTime[speakKey] ?? -Infinity;
    const should_speak = (s.timestamp - lastSpoke) >= interval || isHighPriority;

    if (should_speak) {
      lastSpeakTime[speakKey] = s.timestamp;
    }

    return {
      timestamp: s.timestamp,
      phase,
      intensity,
      signals: s,
      should_speak,
    };
  });
}

// ============================================================
// STAGE 3: COMMENTARY TEXT GENERATION
// ============================================================

function getCategory(phase: DramaPhase, event: GameEvent | string | null): { category: CommentaryCategory } {
  if (event === "ko" || event === "top_out" || event === "tetris" || event === "perfect_clear" || event === "all_clear") {
    return { category: "ER" };
  }
  if (event === "spike" || event === "combo_break") {
    return { category: "PBP" };
  }

  switch (phase) {
    case "OPENING":
      return { category: "NB" };
    case "BUILDUP":
      return Math.random() > 0.5 ? { category: "PBP" } : { category: "TSA" };
    case "ARMS_RACE":
      return { category: "PBP" };
    case "CLIMAX":
      return { category: "ER" };
    case "RESOLUTION":
      return { category: "NB" };
    default:
      return { category: "PBP" };
  }
}

function getPacing(intensity: number): "slow" | "normal" | "fast" | "very_fast" {
  if (intensity >= 0.8) return "very_fast";
  if (intensity >= 0.6) return "fast";
  if (intensity >= 0.3) return "normal";
  return "slow";
}

function getMaxWords(pacing: string): number {
  switch (pacing) {
    case "slow": return 25;
    case "normal": return 20;
    case "fast": return 15;
    case "very_fast": return 10;
    default: return 20;
  }
}

const P1_NAME = "Player 1";
const P2_NAME = "Player 2";

function generateCommentaryText(state: DramaState, playerNames: { p1: string; p2: string }): string {
  const { phase, intensity, signals } = state;
  const { gap, p1_lines_sent, p2_lines_sent, p1_board_height, p2_board_height, event, time_remaining, p1_combo_count, p2_combo_count, p1_apm, p2_apm } = signals;
  const { p1, p2 } = playerNames;

  // Signature calls for specific events
  if (event === "tetris") {
    const player = signals.p1_rate > signals.p2_rate ? p1 : p2;
    return `Boom Tetris for ${player}!`;
  }

  if (event === "ko" || event === "top_out") {
    const winner = p1_lines_sent > p2_lines_sent ? p1 : p2;
    const loser = winner === p1 ? p2 : p1;
    return `KO! ${loser} tops out! ${winner} records the knockout!`;
  }

  if (event === "perfect_clear" || event === "all_clear") {
    const player = signals.p1_attack_type === "perfect_clear" ? p1 : p2;
    return `PERFECT CLEAR from ${player}! The board is completely empty!`;
  }

  if (event === "spike") {
    const player = signals.p1_rate > signals.p2_rate ? p1 : p2;
    return `Massive spike from ${player}! That's a huge burst of damage!`;
  }

  // Template-based generation based on phase
  const templates: Record<DramaPhase, string[]> = {
    OPENING: [
      `Both players settling in. Boards are clean, the match is young.`,
      `Early seconds here. ${p1} and ${p2} finding their rhythm.`,
      `The opening phase — pieces flowing, strategies forming.`,
    ],
    BUILDUP: [
      `${gap > 0 ? p1 : p2} building a lead here, ${Math.abs(gap)} lines ahead.`,
      `The gap is ${Math.abs(gap)} lines. ${gap > 0 ? p1 : p2} in control.`,
      `${Math.abs(gap)} line advantage for ${gap > 0 ? p1 : p2}. Pressure mounting.`,
      ...(p1_combo_count >= 3 ? [`${p1} on a ${p1_combo_count}-combo! The lines are stacking up!`] : []),
      ...(p2_combo_count >= 3 ? [`${p2} on a ${p2_combo_count}-combo! The lines are stacking up!`] : []),
      ...(signals.is_back_to_back ? [`Back-to-back bonus active! The damage is amplified!`] : []),
    ],
    ARMS_RACE: [
      `Razor thin! Only ${Math.abs(gap)} lines separating them!`,
      `Both players firing! The gap is just ${Math.abs(gap)} lines!`,
      `Back and forth! ${p1} at ${p1_lines_sent}, ${p2} at ${p2_lines_sent}!`,
      `Neither player giving an inch! APM at ${Math.round(p1_apm)} vs ${Math.round(p2_apm)}!`,
      ...(signals.is_combo ? [`Combo chains flying! ${p1_combo_count > p2_combo_count ? p1 : p2} with a ${Math.max(p1_combo_count, p2_combo_count)}-combo!`] : []),
    ],
    CLIMAX: [
      `The board is critical! This could be it!`,
      `Danger zone! ${p2_board_height === 'critical' ? p2 : p1} is on the edge!`,
      `The knockout is imminent! ${Math.abs(gap)} line gap and the board is stacking!`,
    ],
    RESOLUTION: [
      `And that's the knockout. ${time_remaining} seconds remaining.`,
      `The dust settles. What a sequence that was.`,
      `Reset. ${gap > 0 ? p1 : p2} takes control of this match.`,
    ],
  };

  const options = templates[phase];
  const text = options[Math.floor(Math.random() * options.length)];

  // Trim to max words
  const pacing = getPacing(intensity);
  const maxWords = getMaxWords(pacing);
  const words = text.split(" ");
  if (words.length > maxWords) {
    return words.slice(0, maxWords).join(" ") + "...";
  }
  return text;
}

export function generateCommentary(
  dramaStates: DramaState[],
  playerNames: { p1: string; p2: string } = { p1: P1_NAME, p2: P2_NAME }
): CommentaryLine[] {
  const lines: CommentaryLine[] = [];
  let lastSpeaker: "Caster" | "Analyst" | null = null;

  for (const state of dramaStates) {
    if (!state.should_speak) continue;

    const { category } = getCategory(state.phase, state.signals.event);
    // Strict alternation for 50/50 split
    const speaker: "Caster" | "Analyst" = (lastSpeaker === null || lastSpeaker === "Analyst") ? "Caster" : "Analyst";
    lastSpeaker = speaker;
    const raw_text = generateCommentaryText(state, playerNames);

    lines.push({
      timestamp: state.timestamp,
      speaker,
      category,
      raw_text,
      drama_phase: state.phase,
      intensity: state.intensity,
    });
  }

  return lines;
}

// ============================================================
// STAGE 4: TTS PROMPT CONSTRUCTION
// ============================================================

function getAudioTag(intensity: number): string {
  if (intensity >= 0.9) return "[shouting with excitement]";
  if (intensity >= 0.8) return "[serious, with gravity]";
  if (intensity >= 0.7) return "[excitedly, fast]";
  if (intensity >= 0.6) return "[excitedly]";
  if (intensity >= 0.5) return "[with building energy]";
  return "";
}

function getSceneDescription(state: DramaState, playerNames: { p1: string; p2: string }): string {
  const { phase, signals } = state;
  const { gap, p1_lines_sent, p2_lines_sent, p1_board_height, p2_board_height, time_remaining, p1_apm, p2_apm, p1_combo_count, p2_combo_count } = signals;
  const { p1, p2 } = playerNames;

  switch (phase) {
    case "OPENING":
      return "The match is about to begin. Both players are locked in, boards empty, the countdown ticking. The crowd is quiet, anticipation building.";
    case "BUILDUP":
      return `${gap > 0 ? p1 : p2} is in control with ${Math.abs(gap)} lines ahead. Board heights: ${p1} at ${p1_board_height}, ${p2} at ${p2_board_height}. APM: ${Math.round(p1_apm)} vs ${Math.round(p2_apm)}.${p1_combo_count >= 3 || p2_combo_count >= 3 ? ` ${p1_combo_count >= 3 ? p1 : p2} is chaining a ${Math.max(p1_combo_count, p2_combo_count)}-combo.` : ""}`;
    case "ARMS_RACE":
      return `Both players are firing. The gap is razor-thin at ${Math.abs(gap)} lines. APM: ${Math.round(p1_apm)} vs ${Math.round(p2_apm)}. Every Tetris matters. The pace is frantic — pieces slamming down on both sides.`;
    case "CLIMAX":
      return `${p2_board_height === 'critical' ? p2 : p1}'s board is nearly full — blocks are in the top rows. ${gap > 0 ? p1 : p2} has sent ${Math.max(p1_lines_sent, p2_lines_sent)} lines. The knockout is imminent. The crowd is on their feet.`;
    case "RESOLUTION":
      return `The KO graphic flashes. The board resets. The dust settles. ${time_remaining} seconds remaining.`;
    default:
      return "The match continues.";
  }
}

function getDirectorsNotes(phase: DramaPhase, intensity: number): { style: string; pace: string } {
  switch (phase) {
    case "OPENING":
      return {
        style: "Energetic and eager. Both commentators are pumped to be here. Bright, forward energy from the first word.",
        pace: "Fast. Upbeat. No dragging — get into it immediately.",
      };
    case "BUILDUP":
      if (intensity > 0.4) {
        return {
          style: "Excited and building. The voice is already elevated — this is going somewhere big.",
          pace: "Fast. Momentum is carrying the words forward.",
        };
      }
      return {
        style: "Confident and energetic. Quick observations delivered with punch.",
        pace: "Brisk. No pauses. Keep the energy flowing.",
      };
    case "ARMS_RACE":
      return {
        style: "High-octane. Both commentators are feeding off the action. Urgent, electric, breathless.",
        pace: "Very fast. Rapid-fire. Clipped sentences. No dead air.",
      };
    case "CLIMAX":
      if (intensity >= 0.95) {
        return {
          style: 'Explosive. Full projection. The signature moment. The "Vocal Smile" — you must hear the grin. SCREAM if needed.',
          pace: "Maximum speed burst, then a beat of silence after the call.",
        };
      }
      return {
        style: "Intense and urgent. The tension is palpable. Both voices are tight with anticipation.",
        pace: "Fast. Punchy. Every word hits hard.",
      };
    case "RESOLUTION":
      return {
        style: "Triumphant and celebratory. The energy stays high — this is the payoff moment.",
        pace: "Fast but allowing a breath. Celebratory rhythm.",
      };
    default:
      return { style: "Energetic and engaged.", pace: "Fast." };
  }
}

export function buildTTSPrompts(
  lines: CommentaryLine[],
  dramaStates: DramaState[],
  playerNames: { p1: string; p2: string } = { p1: P1_NAME, p2: P2_NAME }
): TTSOutput[] {
  const stateMap = new Map(dramaStates.map(s => [s.timestamp, s]));

  return lines.map((line, i) => {
    const state = stateMap.get(line.timestamp);
    const audioTag = getAudioTag(line.intensity);
    const scene = state
      ? getSceneDescription(state, playerNames)
      : "The match has concluded. The final result is in.";
    const notes = getDirectorsNotes(line.drama_phase, line.intensity);

    const speakerName = line.speaker === "Caster" ? "Marcus Cole" : "Zara Nakamura";
    const roleTitle = line.speaker === "Caster" ? "The Play-by-Play" : "The Analyst";
    const voice = line.speaker === "Caster" ? "Fenrir" : "Kore";

    const tts_prompt = [
      `# AUDIO PROFILE: ${speakerName}`,
      `## "${roleTitle}"`,
      ``,
      `## THE SCENE: ${getSceneTitle(line.drama_phase)}`,
      scene,
      ``,
      `### DIRECTOR'S NOTES`,
      `Style: ${notes.style}`,
      `Pace: ${notes.pace}`,
      ``,
      `#### TRANSCRIPT`,
      `${audioTag ? audioTag + " " : ""}${line.raw_text}`,
    ].join("\n");

    // Calculate max duration (time until next segment or 5 seconds max)
    const nextLine = lines[i + 1];
    const maxDuration = nextLine
      ? Math.min(nextLine.timestamp - line.timestamp, 5.0)
      : 5.0;

    return {
      timestamp: line.timestamp,
      speaker: line.speaker,
      voice,
      tts_prompt,
      raw_text: line.raw_text,
      audio_tag: audioTag,
      drama_phase: line.drama_phase.toLowerCase(),
      intensity: Math.round(line.intensity * 100) / 100,
      category: line.category,
      max_duration_seconds: Math.round(maxDuration * 10) / 10,
    };
  });
}

function getSceneTitle(phase: DramaPhase): string {
  switch (phase) {
    case "OPENING": return "The Opening";
    case "BUILDUP": return "The Buildup";
    case "ARMS_RACE": return "The Arms Race";
    case "CLIMAX": return "The Knockout";
    case "RESOLUTION": return "The Resolution";
    default: return "The Match";
  }
}

// ============================================================
// FULL PIPELINE
// ============================================================

export interface PipelineResult {
  stage1_signals: DerivedSignals[];
  stage2_drama: DramaState[];
  stage3_commentary: CommentaryLine[];
  stage4_output: TTSOutput[];
  stats: {
    total_frames: number;
    match_duration: number;
    commentary_lines: number;
    phases: Record<DramaPhase, number>;
    avg_intensity: number;
  };
}

export function runPipeline(
  frames: GameStateFrame[],
  playerNames: { p1: string; p2: string } = { p1: "Player 1", p2: "Player 2" }
): PipelineResult {
  // Stage 1
  const stage1_signals = computeDerivedSignals(frames);

  // Stage 2
  const stage2_drama = detectDramaPhases(stage1_signals);

  // Stage 3
  const stage3_commentary = generateCommentary(stage2_drama, playerNames);

  // Stage 4
  const stage4_output = buildTTSPrompts(stage3_commentary, stage2_drama, playerNames);

  // Stats
  const phases: Record<DramaPhase, number> = {
    OPENING: 0,
    BUILDUP: 0,
    ARMS_RACE: 0,
    CLIMAX: 0,
    RESOLUTION: 0,
  };
  let totalIntensity = 0;
  for (const s of stage2_drama) {
    phases[s.phase]++;
    totalIntensity += s.intensity;
  }

  return {
    stage1_signals,
    stage2_drama,
    stage3_commentary,
    stage4_output,
    stats: {
      total_frames: frames.length,
      match_duration: frames.length > 0 ? frames[frames.length - 1].timestamp : 0,
      commentary_lines: stage3_commentary.length,
      phases,
      avg_intensity: stage2_drama.length > 0 ? Math.round((totalIntensity / stage2_drama.length) * 100) / 100 : 0,
    },
  };
}
