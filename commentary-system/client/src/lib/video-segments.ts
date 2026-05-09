/**
 * Stage 5: Video Generation Prompts
 *
 * Converts commentary output (Stage 4) into Gemini Veo 3.1-compatible
 * 8-second video segment prompts using the 7-layer directorial framework.
 *
 * Visual subject: Two animated characters at an esports commentary desk
 * - Marcus Cole (Caster): Fox character in navy blue suit with tie
 * - Zara Nakamura (Analyst): Bear character in charcoal grey suit, open collar
 * - Setting: Cyberpunk esports studio with neon purple/cyan lighting, city backdrop
 */

import type { TTSOutput, DramaPhase, DerivedSignals, DramaState } from "./commentary-engine";

export interface MatchContext {
  stage1_signals: DerivedSignals[];
  stage2_drama: DramaState[];
}

// ============================================================
// TYPES
// ============================================================

export interface VideoSegment {
  segment_index: number;
  start_time: number;
  end_time: number;
  duration: number;
  prompt: string;
  layers: {
    camera_and_lens: string;
    subject: string;
    action_and_physics: string;
    environment: string;
    lighting: string;
    style_and_texture: string;
    audio: string;
  };
  metadata: {
    drama_phase: string;
    intensity: number;
    speakers_in_segment: string[];
    commentary_lines: Array<{
      speaker: string;
      text: string;
      timestamp: number;
    }>;
    anchor_points: Array<{
      type: "KO";
      timestamp: number;
      description: string;
    }>;
  };
}

export interface VideoGenerationOutput {
  version: "1.0";
  format: "veo-3.1-segments";
  generated_at: string;
  match_info: {
    player_1: string;
    player_2: string;
    total_duration_seconds: number;
  };
  segment_duration: 8;
  total_segments: number;
  aspect_ratio: "16:9";
  resolution: "720p";
  fps: 24;
  character_anchors: {
    marcus: string;
    zara: string;
  };
  environment_anchor: string;
  anchor_points_summary: Array<{
    type: "KO";
    timestamp: number;
    segment_index: number;
    description: string;
  }>;
  segments: VideoSegment[];
}

// ============================================================
// CONSTANTS
// ============================================================

const SEGMENT_DURATION = 8;

const CHARACTER_MARCUS =
  "An anthropomorphic fox character with orange-brown fur, pointed ears, and expressive amber eyes. He wears a tailored navy blue suit with a matching tie and white dress shirt. His posture is energetic and forward-leaning. He sits on the left side of the desk.";

const CHARACTER_ZARA =
  "An anthropomorphic brown bear character with warm dark fur and a friendly face. He wears a charcoal grey suit with an open white collar shirt and a burgundy pocket square. His build is broad and sturdy. He sits on the right side of the desk.";

const ENVIRONMENT =
  "A high-end esports commentary studio with a curved wooden desk. Behind the desk, a large window reveals a cyberpunk cityscape at night with neon purple and cyan lights on buildings. The studio has subtle cyan LED strips along the desk edge and recessed ceiling lights. Broadcast monitors flank both sides. The atmosphere is professional yet futuristic.";

const STYLE_TEXTURE =
  "3D Pixar-quality animation. Detailed fur textures with individual strands visible. Fine fabric weave on suits. Subtle subsurface scattering on skin/fur. Soft depth of field. No motion blur. Clean, sharp rendering. Cinematic color grading with purple-cyan tones.";

const LIGHTING_BASE =
  "Three-point studio lighting: key light from above-right casting soft shadows, fill light from left at 60% intensity, cyan-tinted rim light from behind creating edge separation. Neon ambient glow from the cityscape window provides purple-pink environmental fill.";

// ============================================================
// UTILITIES
// ============================================================

/** Truncates a string to maxLen characters, appending ellipsis if needed */
function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + "...";
}

// ============================================================
// CAMERA LOGIC
// ============================================================

type ShotType = "wide" | "marcus_closeup" | "zara_closeup" | "over_shoulder_marcus" | "over_shoulder_zara" | "two_shot";

function getCameraShot(
  speakers: string[],
  prevShot: ShotType | null,
  segmentIndex: number,
  intensity: number,
  hasKO: boolean = false
): { shot: ShotType; description: string } {
  // First segment always starts wide
  if (segmentIndex === 0) {
    return {
      shot: "wide",
      description: "Camera locked at eye level. Wide establishing shot on a 24mm lens. Static, no movement.",
    };
  }

  // KO ANCHOR POINT — dramatic camera move
  if (hasKO) {
    return {
      shot: "two_shot",
      description: "Camera at eye level. Dynamic two-shot on a 35mm lens. Quick snap-zoom push-in toward both characters reacting to the knockout. Slight camera shake for impact.",
    };
  }

  // High intensity moments — dynamic shots
  if (intensity >= 0.8) {
    if (speakers.includes("Caster") && !speakers.includes("Analyst")) {
      return {
        shot: "marcus_closeup",
        description: "Camera at eye level. Medium close-up on a 50mm lens. Slow push-in toward the fox character.",
      };
    }
    if (speakers.includes("Analyst") && !speakers.includes("Caster")) {
      return {
        shot: "zara_closeup",
        description: "Camera at eye level. Medium close-up on a 50mm lens. Slow push-in toward the bear character.",
      };
    }
    return {
      shot: "two_shot",
      description: "Camera at eye level. Medium two-shot on a 35mm lens. Slight forward dolly toward both characters.",
    };
  }

  // Normal intensity — alternate between shots to avoid repetition
  if (speakers.length === 1) {
    const speaker = speakers[0];
    if (speaker === "Caster") {
      // Alternate between closeup and over-shoulder
      if (prevShot === "marcus_closeup") {
        return {
          shot: "over_shoulder_zara",
          description: "Camera behind the bear's right shoulder. Medium shot on a 35mm lens framing the fox. Static hold.",
        };
      }
      return {
        shot: "marcus_closeup",
        description: "Camera at eye level. Medium close-up on a 50mm lens centered on the fox character. Static hold.",
      };
    } else {
      if (prevShot === "zara_closeup") {
        return {
          shot: "over_shoulder_marcus",
          description: "Camera behind the fox's left shoulder. Medium shot on a 35mm lens framing the bear. Static hold.",
        };
      }
      return {
        shot: "zara_closeup",
        description: "Camera at eye level. Medium close-up on a 50mm lens centered on the bear character. Static hold.",
      };
    }
  }

  // Both speakers in segment — use two-shot or wide
  if (prevShot === "two_shot" || prevShot === "wide") {
    return {
      shot: "two_shot",
      description: "Camera at eye level. Medium two-shot on a 35mm lens. Gentle lateral track right to left.",
    };
  }
  return {
    shot: "wide",
    description: "Camera locked at eye level. Wide shot on a 24mm lens showing both characters and the full desk. Static hold.",
  };
}

// ============================================================
// ACTION LOGIC
// ============================================================

function getAction(
  speakers: string[],
  intensity: number,
  lines: Array<{ speaker: string; text: string }>,
  phase: string,
  hasKO: boolean = false
): string {
  const activeSpeaker = speakers.length === 1 ? speakers[0] : null;

  // KO ANCHOR POINT — explosive reaction
  if (hasKO) {
    return "Both characters react explosively to the knockout. The fox jumps up slightly from his seat, slamming one hand on the desk with excitement. The bear throws both paws up in the air, mouth open in shock. Their eyes are wide, bodies leaning forward with pure adrenaline.";
  }

  if (intensity >= 0.9) {
    // Climax — explosive reactions
    if (activeSpeaker === "Caster") {
      return "The fox leans forward energetically, gesturing with both hands raised. His ears perk up and his mouth opens wide as he speaks with visible excitement. The bear reacts beside him, nodding vigorously.";
    }
    if (activeSpeaker === "Analyst") {
      return "The bear slaps the desk lightly with one paw, leaning forward with wide eyes. His expression is animated and excited. The fox watches with an enthusiastic grin, nodding along.";
    }
    return "Both characters lean forward simultaneously, the fox gesturing with one hand while the bear nods emphatically. Their body language radiates shared excitement.";
  }

  if (intensity >= 0.6) {
    // Arms race / high energy
    if (activeSpeaker === "Caster") {
      return "The fox gestures with his right hand, making a sweeping motion as he speaks. His posture is upright and engaged. The bear listens attentively, occasionally glancing toward the monitors.";
    }
    if (activeSpeaker === "Analyst") {
      return "The bear raises one finger to make a point, speaking with measured intensity. His head tilts slightly as he explains. The fox watches with interest, ears forward.";
    }
    return "The fox finishes speaking and turns toward the bear, who picks up the conversation with a hand gesture. Natural conversational exchange between the two characters.";
  }

  // Low-medium intensity — calm, conversational
  if (activeSpeaker === "Caster") {
    return "The fox speaks calmly, making a small hand gesture. His expression is focused and professional. The bear sits relaxed with hands clasped on the desk.";
  }
  if (activeSpeaker === "Analyst") {
    return "The bear speaks thoughtfully, one paw resting on the desk. His expression is warm and analytical. The fox listens with a slight smile, ears relaxed.";
  }
  return "Both characters sit at the desk in relaxed conversation. The fox turns to the bear as they exchange commentary, natural and unhurried.";
}

// ============================================================
// LIGHTING VARIATIONS
// ============================================================

function getLighting(intensity: number, phase: string): string {
  if (intensity >= 0.9 || phase === "CLIMAX") {
    return `${LIGHTING_BASE} Neon intensity increases by 30% — cyan and purple ambient glow pulses brighter, simulating excitement from the cityscape screens.`;
  }
  if (phase === "OPENING" || phase === "RESOLUTION") {
    return `${LIGHTING_BASE} Warm color temperature shift. Slightly softer key light. Relaxed ambient glow from the cityscape.`;
  }
  return LIGHTING_BASE;
}

// ============================================================
// FILLER DIALOGUE LOGIC
// ============================================================

/**
 * Generates contextual filler dialogue for segments with no commentary lines.
 * This ensures every segment has speech, constraining character movements
 * and producing smoother extend transitions in Veo 3.1.
 */
function getFillerDialogue(
  phase: string,
  intensity: number,
  primarySpeaker: string,
  segmentIndex: number,
  totalSegments: number
): { primary: string; reaction: string } {
  // Opening / early segments — short and punchy
  if (segmentIndex <= 1 || phase === "OPENING") {
    return primarySpeaker === "Caster"
      ? { primary: "Here we go!", reaction: "Mmm." }
      : { primary: "Watch this.", reaction: "Right." };
  }

  // Resolution / final segments
  if (segmentIndex >= totalSegments - 2 || phase === "RESOLUTION") {
    return primarySpeaker === "Caster"
      ? { primary: "What a match!", reaction: "Incredible." }
      : { primary: "Flawless.", reaction: "No doubt." };
  }

  // High intensity — quick excited reactions
  if (intensity >= 0.8 || phase === "CLIMAX") {
    const highFillers: Array<{ primary: string; reaction: string }> = [
      { primary: "Oh!", reaction: "Unbelievable!" },
      { primary: "Intense!", reaction: "Can't keep up!" },
      { primary: "The pressure!", reaction: "Something's gotta give!" },
      { primary: "Wow.", reaction: "The crowd!" },
    ];
    return highFillers[segmentIndex % highFillers.length];
  }

  // Medium intensity — brief engaged filler
  if (intensity >= 0.5 || phase === "ARMS_RACE") {
    const midFillers: Array<{ primary: string; reaction: string }> = [
      { primary: "Let's see.", reaction: "Could go either way." },
      { primary: "Pace picking up.", reaction: "Feel it building." },
      { primary: "Interesting.", reaction: "Bold move." },
      { primary: "Both strong.", reaction: "Anyone's game." },
      { primary: "Momentum shifting.", reaction: "I see it too." },
    ];
    return midFillers[segmentIndex % midFillers.length];
  }

  // Low intensity — calm transitional
  const lowFillers: Array<{ primary: string; reaction: string }> = [
    { primary: "Steady.", reaction: "Solid." },
    { primary: "Taking their time.", reaction: "Smart." },
    { primary: "Building up.", reaction: "Patience." },
    { primary: "Let's see.", reaction: "Interesting." },
  ];
  return lowFillers[segmentIndex % lowFillers.length];
}

// ============================================================
// POST-MATCH ANALYSIS
// ============================================================

const POST_MATCH_SEGMENT_COUNT = 3; // 3 segments = 24 seconds of post-match analysis

interface KeyMoment {
  timestamp: number;
  description: string;
  intensity: number;
}

/**
 * Extracts the top key moments from the match based on intensity peaks,
 * events, and drama phases.
 */
function extractKeyMoments(
  ttsOutput: TTSOutput[],
  playerNames: { p1: string; p2: string },
  matchContext?: MatchContext
): KeyMoment[] {
  const moments: KeyMoment[] = [];

  // Find the highest intensity commentary lines as key moments
  const sortedByIntensity = [...ttsOutput].sort((a, b) => b.intensity - a.intensity);
  const topMoments = sortedByIntensity.slice(0, 5);

  for (const line of topMoments) {
    moments.push({
      timestamp: line.timestamp,
      description: line.raw_text,
      intensity: line.intensity,
    });
  }

  // Also check for CLIMAX phase moments from drama states
  if (matchContext?.stage2_drama) {
    const climaxStates = matchContext.stage2_drama.filter(
      (s) => s.phase === "CLIMAX" && s.intensity >= 0.85
    );
    for (const state of climaxStates.slice(0, 3)) {
      // Avoid duplicates
      if (!moments.find((m) => Math.abs(m.timestamp - state.timestamp) < 5)) {
        const gap = state.signals.gap;
        const leader = gap > 0 ? playerNames.p1 : playerNames.p2;
        moments.push({
          timestamp: state.timestamp,
          description: `Critical moment at ${state.timestamp}s — ${leader} with a ${Math.abs(gap)}-line lead`,
          intensity: state.intensity,
        });
      }
    }
  }

  // Sort by timestamp for chronological recap
  return moments.sort((a, b) => a.timestamp - b.timestamp).slice(0, 4);
}

/**
 * Builds post-match analysis segments where the hosts recap key moments.
 */
function buildPostMatchSegments(
  ttsOutput: TTSOutput[],
  playerNames: { p1: string; p2: string },
  matchDuration: number,
  startIndex: number,
  lastShot: ShotType | null,
  matchContext?: MatchContext
): VideoSegment[] {
  const segments: VideoSegment[] = [];
  const keyMoments = extractKeyMoments(ttsOutput, playerNames, matchContext);
  let prevShot = lastShot;

  // Determine winner (last line's context or highest total lines)
  const lastLines = ttsOutput.filter((l) => l.timestamp >= matchDuration - 10);
  const hasResolution = lastLines.some((l) => l.drama_phase.toUpperCase() === "RESOLUTION");

  // Post-match dialogue scripts for each segment
  const postMatchDialogue = generatePostMatchDialogue(keyMoments, playerNames, matchDuration, hasResolution);

  for (let i = 0; i < POST_MATCH_SEGMENT_COUNT; i++) {
    const segIndex = startIndex + i;
    const startTime = matchDuration + i * SEGMENT_DURATION;
    const endTime = startTime + SEGMENT_DURATION;
    const dialogue = postMatchDialogue[i];

    // Camera: start wide for recap intro, then alternate between speakers
    let camera: { shot: ShotType; description: string };
    if (i === 0) {
      camera = {
        shot: "wide",
        description: "Camera at eye level. Wide shot on a 24mm lens. Both characters visible, relaxed posture. Slow gentle zoom in.",
      };
    } else if (i === 1) {
      camera = {
        shot: "zara_closeup",
        description: "Camera at eye level. Medium close-up on a 50mm lens centered on the bear character. Static hold with subtle breathing movement.",
      };
    } else {
      camera = {
        shot: "two_shot",
        description: "Camera at eye level. Medium two-shot on a 35mm lens. Gentle lateral track. Both characters in frame for closing remarks.",
      };
    }
    prevShot = camera.shot;

    // Action: relaxed post-match body language
    const actions = [
      "Both characters lean back slightly, relaxed. The fox turns to the bear with a smile. The bear nods thoughtfully, one paw resting on the desk. Their posture shifts from tense to reflective.",
      "The bear gestures with one paw, making analytical points. His expression is warm and impressed. He occasionally glances toward where the game screens would be, recalling key moments.",
      "Both characters face each other in easy conversation. The fox makes a sweeping gesture summarizing the match. The bear laughs lightly and nods in agreement. They look satisfied and engaged.",
    ];

    const audioDescription = `The fox says: '${dialogue.marcus}' The bear responds: '${dialogue.zara}' Soft ambient studio hum. Faint applause fading in background.`;

    const fullPrompt = [
      `Create a single continuous 8-second cinematic shot.`,
      ``,
      `Camera: ${camera.description}`,
      ``,
      `Subject: ${CHARACTER_MARCUS} ${CHARACTER_ZARA}`,
      ``,
      `Action: ${actions[i]}`,
      ``,
      `Environment: ${ENVIRONMENT}`,
      ``,
      `Lighting: ${LIGHTING_BASE} Warm color temperature shift. Slightly softer key light. Relaxed ambient glow from the cityscape.`,
      ``,
      `Style: ${STYLE_TEXTURE}`,
      ``,
      `Audio: ${audioDescription}`,
      ``,
      `Negative: no humans, no realistic faces, no live action, no text overlays, no watermarks, no glitch artifacts, no aspect ratio change.`,
    ].join("\n");

    segments.push({
      segment_index: segIndex,
      start_time: startTime,
      end_time: endTime,
      duration: SEGMENT_DURATION,
      prompt: fullPrompt,
      layers: {
        camera_and_lens: camera.description,
        subject: `${CHARACTER_MARCUS} ${CHARACTER_ZARA}`,
        action_and_physics: actions[i],
        environment: ENVIRONMENT,
        lighting: `${LIGHTING_BASE} Warm color temperature shift. Slightly softer key light. Relaxed ambient glow from the cityscape.`,
        style_and_texture: STYLE_TEXTURE,
        audio: audioDescription,
      },
      metadata: {
        drama_phase: "POST_MATCH",
        intensity: 0.3,
        speakers_in_segment: ["Caster", "Analyst"],
        commentary_lines: [
          { speaker: "Caster", text: dialogue.marcus, timestamp: startTime },
          { speaker: "Analyst", text: dialogue.zara, timestamp: startTime + 4 },
        ],
        anchor_points: [],
      },
    });
  }

  return segments;
}

/**
 * Generates natural post-match dialogue referencing key moments.
 */
function generatePostMatchDialogue(
  keyMoments: KeyMoment[],
  playerNames: { p1: string; p2: string },
  matchDuration: number,
  hasResolution: boolean
): Array<{ marcus: string; zara: string }> {
  const durationStr = matchDuration > 60
    ? `${Math.floor(matchDuration / 60)} minutes and ${matchDuration % 60} seconds`
    : `${matchDuration} seconds`;

  // Segment 1: Immediate reaction / match summary — LONGER post-game analysis
  let seg1Marcus: string;
  if (hasResolution && keyMoments.length > 0) {
    seg1Marcus = `What a match! ${durationStr} of pure intensity from start to finish. That moment when we heard '${truncate(keyMoments[0].description, 60)}' — I got chills. You could feel the entire crowd holding their breath. This is exactly why competitive Tetris is so thrilling to watch.`;
  } else if (hasResolution) {
    seg1Marcus = `What a match! ${durationStr} of pure intensity. That was everything we hoped for and more. Both players came out swinging from the very first piece, and the energy never let up. Absolutely electric atmosphere.`;
  } else {
    seg1Marcus = `Well, there you have it folks. ${durationStr} of competitive Tetris at its finest. The level of play we just witnessed was extraordinary. Every decision mattered, every piece placement counted.`;
  }

  let seg1Zara: string;
  if (keyMoments.length >= 2) {
    seg1Zara = `Absolutely Marcus. We saw at least ${keyMoments.length} defining moments in this match, and each one shifted the momentum in a completely different direction. The mental fortitude required to play at this level is remarkable. Let's break down exactly what happened and why it mattered.`;
  } else if (keyMoments.length === 1) {
    seg1Zara = `Indeed. That one key play around the ${keyMoments[0].timestamp}-second mark really set the tone for everything that followed. It was a masterclass in reading the board and making split-second decisions under pressure. Let me explain why that moment was so pivotal.`;
  } else {
    seg1Zara = `Indeed. Both players showed incredible composure throughout the entire match. The consistency was remarkable — no panic, no wasted moves, just pure calculated aggression from both sides. Let me share my analysis of what we just witnessed.`;
  }

  // Segment 2: Detailed key moment analysis — LONGER with tactical breakdown
  let seg2Zara: string;
  if (keyMoments.length >= 2) {
    const m1 = keyMoments[0];
    const m2 = keyMoments[1];
    seg2Zara = `So looking at the data, at ${m1.timestamp} seconds we saw '${truncate(m1.description, 50)}' — that was the first real turning point. The board dynamics completely shifted after that play. And then at ${m2.timestamp} seconds, '${truncate(m2.description, 50)}' — that sealed the deal. Once that happened, the writing was on the wall. The gap became insurmountable.`;
  } else if (keyMoments.length === 1) {
    const m = keyMoments[0];
    seg2Zara = `The decisive moment was at ${m.timestamp} seconds: '${truncate(m.description, 60)}'. That's where the match was truly won and lost. Everything before was positioning, everything after was the consequence of that single brilliant play. The timing, the execution, the board awareness — all of it came together perfectly.`;
  } else {
    seg2Zara = `What stood out to me was the consistency from both players. Neither gave an inch without a fight. The board management was pristine, the garbage management was textbook, and the downstacking efficiency was world-class from both sides.`;
  }

  let seg2Marcus: string;
  if (keyMoments.length >= 3) {
    const m3 = keyMoments[2];
    seg2Marcus = `And don't forget what happened ${m3.timestamp} seconds in — '${truncate(m3.description, 50)}'. The crowd was on the edge of their seats for that one. You could hear the gasps in the arena. That's the kind of play that separates good players from truly elite competitors. The read, the execution, the timing — chef's kiss.`;
  } else {
    seg2Marcus = `That's a great point Zara. You could feel the momentum shifting back and forth throughout the entire match. The crowd was on the edge of their seats from start to finish. Neither player was willing to concede a single line without making their opponent earn it. That's championship-level mentality right there.`;
  }

  // Segment 3: Closing / looking forward — LONGER with player acknowledgment
  const seg3Marcus = `Incredible match from start to finish. Both ${playerNames.p1} and ${playerNames.p2} should be extremely proud of that performance. The skill on display today was absolutely world-class. I can't wait to see these two face off again. The rivalry is only getting started.`;
  const seg3Zara = `Agreed completely. The skill ceiling in competitive Tetris keeps rising every single tournament, and matches like this one are proof of that. Thank you so much for watching everyone. We'll be back with more action very soon. Until then, keep stacking!`;

  return [
    { marcus: seg1Marcus, zara: seg1Zara },
    { marcus: seg2Marcus, zara: seg2Zara },
    { marcus: seg3Marcus, zara: seg3Zara },
  ];
}

// ============================================================
// MAIN BUILDER
// ============================================================

export function buildVideoSegments(
  ttsOutput: TTSOutput[],
  playerNames: { p1: string; p2: string },
  matchDuration: number,
  matchContext?: MatchContext
): VideoGenerationOutput {
  // Calculate total segments needed
  const totalSegments = Math.ceil(matchDuration / SEGMENT_DURATION);
  const segments: VideoSegment[] = [];
  let prevShot: ShotType | null = null;

  for (let i = 0; i < totalSegments; i++) {
    const startTime = i * SEGMENT_DURATION;
    const endTime = Math.min((i + 1) * SEGMENT_DURATION, matchDuration);
    const duration = endTime - startTime;

    // Find all commentary lines that fall within this segment's time window
    const linesInSegment = ttsOutput.filter(
      (line) => line.timestamp >= startTime && line.timestamp < endTime
    );

    // Determine dominant phase and intensity for this segment
    let dominantPhase: DramaPhase = "ARMS_RACE";
    if (linesInSegment.length > 0) {
      const topLine = linesInSegment.reduce((best, line) =>
        line.intensity > best.intensity ? line : best
      );
      const phaseStr = topLine.drama_phase.toUpperCase();
      dominantPhase = /** @type {DramaPhase} */ (phaseStr === "OPENING" || phaseStr === "BUILDUP" || phaseStr === "ARMS_RACE" || phaseStr === "CLIMAX" || phaseStr === "RESOLUTION") ? phaseStr : "ARMS_RACE";
    }

    const maxIntensity = linesInSegment.length > 0
      ? Math.max(...linesInSegment.map((l) => l.intensity))
      : 0.3;

    // Determine speakers in this segment
    const speakersSet = new Set(linesInSegment.map((l) => l.speaker));
    const speakers = Array.from(speakersSet);

    // If no lines in this segment, infer from adjacent segments
    if (speakers.length === 0) {
      // Look at the last line before this segment
      const prevLine = ttsOutput.filter((l) => l.timestamp < startTime).pop();
      if (prevLine) speakers.push(prevLine.speaker);
      else speakers.push("Caster");
    }

    // Detect KO anchor points in this segment's time window
    const koAnchors: Array<{ type: "KO"; timestamp: number; description: string }> = [];
    if (matchContext) {
      const koSignals = matchContext.stage1_signals.filter(
        (s) => s.event === "ko" && s.timestamp >= startTime && s.timestamp < endTime
      );
      for (const ko of koSignals) {
        const leader = ko.gap > 0 ? playerNames.p1 : playerNames.p2;
        koAnchors.push({
          type: "KO",
          timestamp: ko.timestamp,
          description: `KO at ${ko.timestamp}s — ${leader} delivers the knockout`,
        });
      }
    }

    // Build layers
    const hasKO = koAnchors.length > 0;
    const camera = getCameraShot(speakers, prevShot, i, maxIntensity, hasKO);
    prevShot = camera.shot;

    const commentaryLines = linesInSegment.map((l) => ({
      speaker: l.speaker,
      text: l.raw_text,
      timestamp: l.timestamp,
    }));

    // Build audio layer — EVERY segment must have dialogue to constrain character
    // movements and ensure smooth extend transitions
    let audioDescription: string;
    if (linesInSegment.length === 0) {
      // Generate contextual filler dialogue based on phase, intensity, and speaker
      const fillerSpeaker = speakers[0];
      const fillerName = fillerSpeaker === "Caster" ? "The fox" : "The bear";
      const otherName = fillerSpeaker === "Caster" ? "The bear" : "The fox";
      const filler = getFillerDialogue(dominantPhase, maxIntensity, fillerSpeaker, i, totalSegments);
      const ambience = maxIntensity >= 0.7
        ? "Excited crowd noise in background."
        : "Soft ambient studio hum.";
      audioDescription = `${fillerName} says: '${filler.primary}' ${otherName} responds: '${filler.reaction}' ${ambience}`;
    } else {
      const dialogueParts = linesInSegment.map((l) => {
        const name = l.speaker === "Caster" ? "The fox" : "The bear";
        return `${name} says: '${l.raw_text}'`;
      });
      const ambience = maxIntensity >= 0.7
        ? "Excited crowd noise in background."
        : "Soft ambient studio hum.";
      audioDescription = `${dialogueParts.join(" ")} ${ambience}`;
    }

    const action = getAction(speakers, maxIntensity, commentaryLines, dominantPhase, hasKO);
    const lighting = getLighting(maxIntensity, dominantPhase);

    // Compose the full prompt (all 7 layers in one text block for Veo)
    const fullPrompt = [
      `Create a single continuous ${duration}-second cinematic shot.`,
      ``,
      `Camera: ${camera.description}`,
      ``,
      `Subject: ${speakers.includes("Caster") && speakers.includes("Analyst")
        ? `${CHARACTER_MARCUS} ${CHARACTER_ZARA}`
        : speakers.includes("Caster")
          ? CHARACTER_MARCUS
          : CHARACTER_ZARA
      }`,
      ``,
      `Action: ${action}`,
      ``,
      `Environment: ${ENVIRONMENT}`,
      ``,
      `Lighting: ${lighting}`,
      ``,
      `Style: ${STYLE_TEXTURE}`,
      ``,
      `Audio: ${audioDescription}`,
      ``,
      `Negative: no humans, no realistic faces, no live action, no text overlays, no watermarks, no glitch artifacts, no aspect ratio change.`,
    ].join("\n");

    segments.push({
      segment_index: i,
      start_time: startTime,
      end_time: endTime,
      duration,
      prompt: fullPrompt,
      layers: {
        camera_and_lens: camera.description,
        subject: speakers.includes("Caster") && speakers.includes("Analyst")
          ? `${CHARACTER_MARCUS} ${CHARACTER_ZARA}`
          : speakers.includes("Caster")
            ? CHARACTER_MARCUS
            : CHARACTER_ZARA,
        action_and_physics: action,
        environment: ENVIRONMENT,
        lighting: lighting,
        style_and_texture: STYLE_TEXTURE,
        audio: audioDescription,
      },
      metadata: {
        drama_phase: dominantPhase,
        intensity: Math.round(maxIntensity * 100) / 100,
        speakers_in_segment: speakers,
        commentary_lines: commentaryLines,
        anchor_points: koAnchors,
      },
    });
  }

  // ============================================================
  // POST-MATCH ANALYSIS SEGMENTS
  // Hosts recap key moments and discuss what just happened
  // ============================================================
  const postMatchSegments = buildPostMatchSegments(
    ttsOutput,
    playerNames,
    matchDuration,
    segments.length,
    prevShot,
    matchContext
  );
  segments.push(...postMatchSegments);

  return {
    version: "1.0",
    format: "veo-3.1-segments",
    generated_at: new Date().toISOString(),
    match_info: {
      player_1: playerNames.p1,
      player_2: playerNames.p2,
      total_duration_seconds: matchDuration,
    },
    segment_duration: 8,
    total_segments: segments.length,
    aspect_ratio: "16:9",
    resolution: "720p",
    fps: 24,
    character_anchors: {
      marcus: CHARACTER_MARCUS,
      zara: CHARACTER_ZARA,
    },
    environment_anchor: ENVIRONMENT,
    anchor_points_summary: segments
      .flatMap((seg) =>
        seg.metadata.anchor_points.map((ap) => ({
          ...ap,
          segment_index: seg.segment_index,
        }))
      ),
    segments,
  };
}

// ============================================================
// STUDIO RECAP MODE
// Three-act structure: Intro → Replay (placeholder) → Debrief
// ============================================================

export interface StudioRecapOutput {
  version: "1.0";
  format: "studio-recap";
  generated_at: string;
  match_info: {
    player_1: string;
    player_2: string;
    total_duration_seconds: number;
  };
  segment_duration: 8;
  aspect_ratio: "16:9";
  resolution: "720p";
  fps: 24;
  character_anchors: {
    marcus: string;
    zara: string;
  };
  environment_anchor: string;
  negative_prompt: string;
  anchor_points_summary: Array<{
    type: "KO";
    timestamp: number;
    description: string;
  }>;
  acts: [
    {
      act: "INTRO";
      description: string;
      segments: StudioSegment[];
    },
    {
      act: "REPLAY";
      source: string;
      start_time: 0;
      end_time: number;
      duration_seconds: number;
    },
    {
      act: "DEBRIEF";
      description: string;
      segments: StudioSegment[];
    }
  ];
}

export interface StudioSegment {
  segment_index: number;
  duration: number;
  prompt: string;
  layers: {
    camera_and_lens: string;
    subject: string;
    action_and_physics: string;
    environment: string;
    lighting: string;
    style_and_texture: string;
    audio: string;
  };
  metadata: {
    act: "INTRO" | "DEBRIEF";
    speakers: string[];
    dialogue: Array<{
      speaker: string;
      text: string;
      word_count: number;
    }>;
  };
}

const NEGATIVE_PROMPT = "no humans, no realistic faces, no live action, no text overlays, no watermarks, no glitch artifacts, no aspect ratio change.";

/**
 * Builds Studio Recap output: three-act structure.
 * ACT 1 (Intro): 2-3 segments of hosts teasing the upcoming match (no spoilers).
 * ACT 2 (Replay): Placeholder for the actual game replay file.
 * ACT 3 (Debrief): 3-5 segments of hosts discussing what happened, referencing specific moments.
 */
export function buildStudioRecapSegments(
  ttsOutput: TTSOutput[],
  playerNames: { p1: string; p2: string },
  matchDuration: number,
  matchContext?: MatchContext
): StudioRecapOutput {
  const keyMoments = extractKeyMoments(ttsOutput, playerNames, matchContext);

  // Detect KO anchor points
  const koAnchors: Array<{ type: "KO"; timestamp: number; description: string }> = [];
  if (matchContext?.stage1_signals) {
    for (const sig of matchContext.stage1_signals) {
      if (sig.event === "ko") {
        koAnchors.push({
          type: "KO",
          timestamp: sig.timestamp,
          description: `KO at ${sig.timestamp}s`,
        });
      }
    }
  }

  // ---- ACT 1: INTRO (2-3 segments, no spoilers) ----
  const introSegments = buildIntroSegments(playerNames, matchDuration);

  // ---- ACT 3: DEBRIEF (3-5 segments, reference specific moments) ----
  const debriefSegments = buildDebriefSegments(playerNames, matchDuration, keyMoments, koAnchors, introSegments.length);

  return {
    version: "1.0",
    format: "studio-recap",
    generated_at: new Date().toISOString(),
    match_info: {
      player_1: playerNames.p1,
      player_2: playerNames.p2,
      total_duration_seconds: matchDuration,
    },
    segment_duration: 8,
    aspect_ratio: "16:9",
    resolution: "720p",
    fps: 24,
    character_anchors: {
      marcus: CHARACTER_MARCUS,
      zara: CHARACTER_ZARA,
    },
    environment_anchor: ENVIRONMENT,
    negative_prompt: NEGATIVE_PROMPT,
    anchor_points_summary: koAnchors,
    acts: [
      {
        act: "INTRO",
        description: "Hosts tease the upcoming match. Build anticipation without spoiling the outcome.",
        segments: introSegments,
      },
      {
        act: "REPLAY",
        source: "game_replay.mp4",
        start_time: 0,
        end_time: matchDuration,
        duration_seconds: matchDuration,
      },
      {
        act: "DEBRIEF",
        description: "Hosts discuss what we just saw — reactions, analysis, highlights of specific moments.",
        segments: debriefSegments,
      },
    ],
  };
}

/**
 * ACT 1: Intro segments (2-3 segments).
 * Tone: Anticipation, hype-building. No spoilers.
 * Word count: 15-25 words per speaker MAX.
 * Camera: Start wide (establishing), then push in slightly.
 * Action: Hosts facing camera, energetic, gesturing toward off-screen monitor.
 */
function buildIntroSegments(
  playerNames: { p1: string; p2: string },
  matchDuration: number
): StudioSegment[] {
  const segments: StudioSegment[] = [];
  const { p1, p2 } = playerNames;

  // Segment 0: Wide establishing shot — both hosts introduce
  const seg0Marcus = `Welcome back everyone. We've got an incredible match to show you today. ${p1} versus ${p2}.`;
  const seg0Zara = `Trust me, you do not want to blink for this one.`;

  segments.push(buildStudioSegment(0, "INTRO", {
    camera: "Camera locked at eye level. Wide establishing shot on a 24mm lens. Static, no movement.",
    action: "Both characters face the camera with energetic postures. The fox gestures with his right hand toward the monitors. The bear nods with a knowing smile.",
    dialogue: [
      { speaker: "Caster", text: seg0Marcus },
      { speaker: "Analyst", text: seg0Zara },
    ],
  }));

  // Segment 1: Slight push-in — build hype
  const durationStr = matchDuration > 60
    ? `just over a minute`
    : `about ${matchDuration} seconds`;

  const seg1Marcus = `This one is ${durationStr} of pure intensity from the very first piece drop.`;
  const seg1Zara = `The level of play here is something special. Let's watch.`;

  segments.push(buildStudioSegment(1, "INTRO", {
    camera: "Camera at eye level. Medium two-shot on a 35mm lens. Slow push-in toward both characters.",
    action: "The fox leans forward with anticipation, ears perked. The bear raises one hand slightly as if presenting something. Both look engaged and excited.",
    dialogue: [
      { speaker: "Caster", text: seg1Marcus },
      { speaker: "Analyst", text: seg1Zara },
    ],
  }));

  return segments;
}

/**
 * ACT 3: Debrief segments (4 segments).
 * Tone: Reflective, analytical, excited recall.
 * Word count: 20-30 words per speaker MAX.
 * Camera: Mix of two-shot and close-ups.
 * Structure: First = immediate reaction, middle = analysis of specific moments, final = wrap-up.
 */
function buildDebriefSegments(
  playerNames: { p1: string; p2: string },
  matchDuration: number,
  keyMoments: KeyMoment[],
  koAnchors: Array<{ type: "KO"; timestamp: number; description: string }>,
  startIndex: number
): StudioSegment[] {
  const segments: StudioSegment[] = [];
  const { p1, p2 } = playerNames;
  let segIdx = startIndex;

  // Segment: Immediate reaction
  const react_marcus = `What a match! That was absolutely electric from start to finish. Both players brought everything they had.`;
  const react_zara = `Incredible intensity. I need a moment to process what we just witnessed there.`;

  segments.push(buildStudioSegment(segIdx++, "DEBRIEF", {
    camera: "Camera at eye level. Wide two-shot on a 35mm lens. Both characters visible, reacting.",
    action: "The fox throws his hands up in excitement, ears fully forward. The bear leans back with wide eyes, then shakes his head in disbelief. Both are animated and energized.",
    dialogue: [
      { speaker: "Caster", text: react_marcus },
      { speaker: "Analyst", text: react_zara },
    ],
  }));

  // Segment: First key moment analysis
  if (keyMoments.length >= 1) {
    const m1 = keyMoments[0];
    const koMention = koAnchors.length > 0 ? ` And that KO at ${koAnchors[0].timestamp} seconds was devastating.` : "";
    const analysis_zara = `The moment at ${m1.timestamp} seconds was the turning point. That play changed everything.${koMention}`;
    const analysis_marcus = `You could feel the momentum shift right there. The crowd knew it too.`;

    segments.push(buildStudioSegment(segIdx++, "DEBRIEF", {
      camera: "Camera at eye level. Medium close-up on a 50mm lens centered on the bear character. Static hold.",
      action: "The bear gestures analytically with one hand, pointing as if referencing a specific moment. The fox listens intently, nodding.",
      dialogue: [
        { speaker: "Analyst", text: analysis_zara },
        { speaker: "Caster", text: analysis_marcus },
      ],
    }));
  }

  // Segment: Second key moment or deeper analysis
  if (keyMoments.length >= 2) {
    const m2 = keyMoments[1];
    const deep_marcus = `And then at ${m2.timestamp} seconds — did you see that? Absolutely clinical execution under pressure.`;
    const deep_zara = `That's what separates elite players. The read, the timing, the composure. World class.`;

    segments.push(buildStudioSegment(segIdx++, "DEBRIEF", {
      camera: "Camera at eye level. Medium close-up on a 50mm lens centered on the fox character. Slow push-in.",
      action: "The fox leans forward excitedly, gesturing with both hands to emphasize the play. The bear nods vigorously in agreement.",
      dialogue: [
        { speaker: "Caster", text: deep_marcus },
        { speaker: "Analyst", text: deep_zara },
      ],
    }));
  } else {
    const deep_marcus = `The consistency from both players was remarkable. Not a single wasted move the entire match.`;
    const deep_zara = `Textbook execution under pressure. Both of them played at an incredibly high level.`;

    segments.push(buildStudioSegment(segIdx++, "DEBRIEF", {
      camera: "Camera at eye level. Medium close-up on a 50mm lens centered on the fox character. Slow push-in.",
      action: "The fox gestures with his right hand, making a sweeping motion. The bear nods in agreement, arms folded.",
      dialogue: [
        { speaker: "Caster", text: deep_marcus },
        { speaker: "Analyst", text: deep_zara },
      ],
    }));
  }

  // Segment: Wrap-up / sign-off
  const close_marcus = `Incredible performance from both ${p1} and ${p2}. Can't wait to see them clash again.`;
  const close_zara = `Thank you for watching everyone. Until next time, keep stacking!`;

  segments.push(buildStudioSegment(segIdx++, "DEBRIEF", {
    camera: "Camera at eye level. Wide two-shot on a 24mm lens. Slow pull-back to reveal the full studio.",
    action: "Both characters relax into a friendly posture. The fox gives a small wave. The bear smiles warmly and nods toward the camera.",
    dialogue: [
      { speaker: "Caster", text: close_marcus },
      { speaker: "Analyst", text: close_zara },
    ],
  }));

  return segments;
}

/**
 * Helper to build a single StudioSegment with consistent structure.
 */
function buildStudioSegment(
  index: number,
  act: "INTRO" | "DEBRIEF",
  config: {
    camera: string;
    action: string;
    dialogue: Array<{ speaker: string; text: string }>;
  }
): StudioSegment {
  const { camera, action, dialogue } = config;

  // Build audio description from dialogue
  const audioLines = dialogue.map((d) => {
    const charName = d.speaker === "Caster" ? "Marcus (the fox)" : "Zara (the bear)";
    return `${charName} says: "${d.text}"`;
  });
  const audioDescription = audioLines.join(" ");

  // Subject: always both characters in studio mode
  const subject = `${CHARACTER_MARCUS} ${CHARACTER_ZARA}`;

  // Compose full prompt
  const fullPrompt = [
    `Create a single continuous 8-second cinematic shot.`,
    ``,
    `Camera: ${camera}`,
    ``,
    `Subject: ${subject}`,
    ``,
    `Action: ${action}`,
    ``,
    `Environment: ${ENVIRONMENT}`,
    ``,
    `Lighting: ${LIGHTING_BASE} Warm color temperature shift. Relaxed ambient glow from the cityscape.`,
    ``,
    `Style: ${STYLE_TEXTURE}`,
    ``,
    `Audio: ${audioDescription}`,
    ``,
    `Negative: ${NEGATIVE_PROMPT}`,
  ].join("\n");

  return {
    segment_index: index,
    duration: SEGMENT_DURATION,
    prompt: fullPrompt,
    layers: {
      camera_and_lens: camera,
      subject,
      action_and_physics: action,
      environment: ENVIRONMENT,
      lighting: `${LIGHTING_BASE} Warm color temperature shift. Relaxed ambient glow from the cityscape.`,
      style_and_texture: STYLE_TEXTURE,
      audio: audioDescription,
    },
    metadata: {
      act,
      speakers: dialogue.map((d) => d.speaker),
      dialogue: dialogue.map((d) => ({
        speaker: d.speaker,
        text: d.text,
        word_count: d.text.split(/\s+/).length,
      })),
    },
  };
}
