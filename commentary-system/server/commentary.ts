import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";
import { ENV } from "./_core/env";
import { getSetting } from "./settings";

const dramaStateSchema = z.object({
  timestamp: z.number(),
  phase: z.enum(["OPENING", "BUILDUP", "ARMS_RACE", "CLIMAX", "RESOLUTION"]),
  intensity: z.number(),
  gap: z.number(),
  gap_delta: z.number(),
  p1_rate: z.number(),
  p2_rate: z.number(),
  p1_apm: z.number(),
  p2_apm: z.number(),
  p1_lines_sent: z.number(),
  p2_lines_sent: z.number(),
  p1_board_height: z.string(),
  p2_board_height: z.string(),
  p1_attack_type: z.string().nullable(),
  p2_attack_type: z.string().nullable(),
  p1_combo_count: z.number(),
  p2_combo_count: z.number(),
  p1_pieces_placed: z.number(),
  p2_pieces_placed: z.number(),
  event: z.string().nullable(),
  time_remaining: z.number(),
  is_burst: z.boolean(),
  is_danger: z.boolean(),
  is_combo: z.boolean(),
  is_back_to_back: z.boolean(),
});

type DramaStateInput = z.infer<typeof dramaStateSchema>;

// ============================================================
// HELPERS
// ============================================================

function getCategory(phase: string, event: string | null): { category: string } {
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

/**
 * Assign speakers to states enforcing a ~50/50 split.
 * Uses strict alternation as the baseline, with the rule that
 * consecutive same-speaker is only allowed for high-priority events
 * (ko, tetris, etc.) when the previous speaker was the same.
 */
function assignSpeakers(states: DramaStateInput[]): Array<{ speaker: "Caster" | "Analyst" }> {
  const result: Array<{ speaker: "Caster" | "Analyst" }> = [];
  let lastSpeaker: "Caster" | "Analyst" | null = null;

  for (let i = 0; i < states.length; i++) {
    // Alternate speakers strictly
    let speaker: "Caster" | "Analyst";
    if (lastSpeaker === null || lastSpeaker === "Analyst") {
      speaker = "Caster";
    } else {
      speaker = "Analyst";
    }
    result.push({ speaker });
    lastSpeaker = speaker;
  }

  return result;
}

function getPacing(intensity: number): string {
  if (intensity >= 0.8) return "very_fast";
  if (intensity >= 0.6) return "fast";
  if (intensity >= 0.3) return "normal";
  return "slow";
}

function getMaxWords(pacing: string): number {
  // Short punchy lines for fast-paced ~1 min matches
  // Hard cap: 5-10 words. Quick callouts, not full sentences.
  switch (pacing) {
    case "slow": return 10;
    case "normal": return 8;
    case "fast": return 7;
    case "very_fast": return 5;
    default: return 8;
  }
}

/** Estimate speech duration in seconds based on word count and pacing */
function estimateSpeechDuration(text: string, intensity: number): number {
  const wordCount = text.split(/\s+/).length;
  // Average speaking rates (words per second)
  // Normal speech: ~2.5 wps, fast: ~3.5 wps, very fast: ~4 wps, slow: ~2 wps
  let wps: number;
  if (intensity >= 0.8) wps = 4.0;
  else if (intensity >= 0.6) wps = 3.5;
  else if (intensity >= 0.3) wps = 2.5;
  else wps = 2.0;
  
  return Math.ceil(wordCount / wps);
}

/**
 * Convert raw PCM (16-bit signed LE, mono, 24000Hz) to WAV format.
 * Gemini TTS returns audio/L16;codec=pcm;rate=24000
 */
function pcmToWav(pcmBase64: string, sampleRate: number = 24000, channels: number = 1, bitsPerSample: number = 16): string {
  const pcmBuffer = Buffer.from(pcmBase64, "base64");
  const dataSize = pcmBuffer.length;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  
  // WAV header is 44 bytes
  const header = Buffer.alloc(44);
  
  // RIFF chunk descriptor
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4); // ChunkSize
  header.write("WAVE", 8);
  
  // fmt sub-chunk
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM = 16)
  header.writeUInt16LE(1, 20); // AudioFormat (PCM = 1)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  
  // data sub-chunk
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);
  
  const wavBuffer = Buffer.concat([header, pcmBuffer]);
  return wavBuffer.toString("base64");
}

// ============================================================
// TTS PROVIDER FUNCTIONS
// ============================================================

interface TTSResult {
  audioBase64: string;
  mimeType: string;
  provider: string;
  debug: {
    requestBody: any;
    responseMimeType: string;
    audioDataLength: number;
    rawResponse: any;
    conversion: string;
  };
}

async function generateGeminiTTS(tts_prompt: string, voice: string, speaker: string): Promise<TTSResult> {
  if (!ENV.geminiApiKey) {
    throw new Error("GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.");
  }

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${ENV.geminiApiKey}`;

  const requestBody = {
    contents: [{
      parts: [{
        text: tts_prompt,
      }],
    }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voice,
          },
        },
      },
    },
  };

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini TTS API error: ${response.status} - ${errorText}`);
  }

  const result = await response.json();
  const audioData = result.candidates?.[0]?.content?.parts?.[0]?.inlineData;

  if (!audioData) {
    throw new Error("No audio data in Gemini TTS response");
  }

  const mimeType: string = audioData.mimeType || "";
  let audioBase64: string;

  if (mimeType.includes("pcm") || mimeType.includes("L16")) {
    const rateMatch = mimeType.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? parseInt(rateMatch[1]) : 24000;
    audioBase64 = pcmToWav(audioData.data, sampleRate);
  } else {
    audioBase64 = audioData.data;
  }

  const rawResponseSummary = {
    candidates: result.candidates?.map((c: any) => ({
      content: {
        parts: c.content?.parts?.map((p: any) => ({
          inlineData: p.inlineData ? {
            mimeType: p.inlineData.mimeType,
            dataLength: `${Math.round((p.inlineData.data?.length || 0) / 1024)} KB (base64)`,
          } : undefined,
        })),
        role: c.content?.role,
      },
      finishReason: c.finishReason,
    })),
    modelVersion: result.modelVersion,
    usageMetadata: result.usageMetadata,
  };

  return {
    audioBase64,
    mimeType: "audio/wav",
    provider: "gemini",
    debug: {
      requestBody,
      responseMimeType: mimeType,
      audioDataLength: audioData.data?.length || 0,
      rawResponse: rawResponseSummary,
      conversion: mimeType.includes("pcm") || mimeType.includes("L16")
        ? `PCM (${mimeType}) \u2192 WAV (16-bit LE, mono, ${mimeType.match(/rate=(\d+)/)?.[1] || 24000}Hz)`
        : "No conversion needed (already playable format)",
    },
  };
}

async function generateElevenLabsTTS(tts_prompt: string, speaker: string): Promise<TTSResult> {
  if (!ENV.elevenLabsApiKey) {
    throw new Error("ELEVENLABS_API_KEY is not configured. Please add it in Settings > Secrets.");
  }

  // Get voice ID from settings based on speaker gender
  const isMale = speaker === "Caster"; // Marcus Cole = male Caster
  const voiceId = await getSetting(isMale ? "elevenlabs_voice_male" : "elevenlabs_voice_female");
  const modelId = await getSetting("elevenlabs_model");

  // Strip any TTS markup/tags from the prompt - ElevenLabs just needs plain text
  // The tts_prompt may contain [Audio Profile], [Scene], [Director's Notes] sections
  // Extract just the spoken text from the prompt
  const spokenText = extractSpokenText(tts_prompt);

  const requestBody = {
    text: spokenText,
    model_id: modelId || "eleven_flash_v2_5",
    voice_settings: {
      stability: 0.3, // Lower stability = more expressive/excited
      similarity_boost: 0.8,
      style: 0.7, // Higher style = more expressive
      use_speaker_boost: true,
    },
  };

  const apiUrl = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`;

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "xi-api-key": ENV.elevenLabsApiKey,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`ElevenLabs TTS API error: ${response.status} - ${errorText}`);
  }

  // ElevenLabs returns audio bytes directly
  const audioBuffer = await response.arrayBuffer();
  const audioBase64 = Buffer.from(audioBuffer).toString("base64");

  return {
    audioBase64,
    mimeType: "audio/mpeg",
    provider: "elevenlabs",
    debug: {
      requestBody: { ...requestBody, voiceId, apiUrl },
      responseMimeType: "audio/mpeg",
      audioDataLength: audioBase64.length,
      rawResponse: {
        status: response.status,
        contentType: response.headers.get("content-type"),
        audioSizeBytes: audioBuffer.byteLength,
      },
      conversion: "No conversion needed (MP3 format)",
    },
  };
}

/** Extract the spoken text from a TTS prompt that may contain markup sections */
function extractSpokenText(ttsPrompt: string): string {
  // The TTS prompt format is:
  // [Audio Profile] ... [Scene Description] ... [Director's Notes] ... [Transcript] actual text
  // We want just the transcript text
  const transcriptMatch = ttsPrompt.match(/\[Transcript\]\s*([\s\S]+?)$/);
  if (transcriptMatch) {
    return transcriptMatch[1].trim();
  }
  
  // If no [Transcript] tag, try to find text after the last ] bracket
  const lastBracket = ttsPrompt.lastIndexOf("]");
  if (lastBracket !== -1 && lastBracket < ttsPrompt.length - 5) {
    return ttsPrompt.slice(lastBracket + 1).trim();
  }
  
  // Fallback: use the whole prompt
  return ttsPrompt;
}

// ============================================================
// ROUTER
// ============================================================

export const commentaryRouter = router({
  generateText: publicProcedure
    .input(z.object({
      dramaStates: z.array(dramaStateSchema),
      playerNames: z.object({ p1: z.string(), p2: z.string() }),
      matchStats: z.object({
        totalDuration: z.number(),
        p1TotalLines: z.number(),
        p2TotalLines: z.number(),
        p1MaxApm: z.number(),
        p2MaxApm: z.number(),
        winner: z.string().nullable(),
      }).optional(),
    }))
    .mutation(async ({ input }) => {
      const { dramaStates, playerNames, matchStats } = input;
      const { p1, p2 } = playerNames;

      // First: filter states considering speech duration
      // We don't want commentary at every second if the previous line hasn't finished
      const filteredStates: DramaStateInput[] = [];
      let nextAvailableTime = -Infinity;

      for (const state of dramaStates) {
        // Always allow high-priority events
        const highPriorityEvents = ["ko", "top_out", "tetris", "perfect_clear", "all_clear"];
        if (state.event && highPriorityEvents.includes(state.event)) {
          filteredStates.push(state);
          // Estimate short duration for event calls
          nextAvailableTime = state.timestamp + 2;
          continue;
        }

        if (state.timestamp >= nextAvailableTime) {
          filteredStates.push(state);
          // Estimate how long this commentary will take based on max words for pacing
          const pacing = getPacing(state.intensity);
          const maxWords = getMaxWords(pacing);
          const estimatedDuration = estimateSpeechDuration(
            "x ".repeat(maxWords), // worst case
            state.intensity
          );
          nextAvailableTime = state.timestamp + estimatedDuration;
        }
      }

      // Build a single batch prompt with all states for the LLM
      // This gives context so the LLM won't repeat itself
      // Assign speakers using strict alternation for 50/50 split
      const speakerAssignments = assignSpeakers(filteredStates);
      const statesWithMeta = filteredStates.map((state, idx) => {
        const { category } = getCategory(state.phase, state.event);
        const speaker = speakerAssignments[idx].speaker;
        const pacing = getPacing(state.intensity);
        const maxWords = getMaxWords(pacing);
        return { state, category, speaker, pacing, maxWords };
      });

      // Process in chunks of 8 to keep context manageable
      const lines: Array<{
        timestamp: number;
        speaker: "Caster" | "Analyst";
        category: string;
        raw_text: string;
        drama_phase: string;
        intensity: number;
      }> = [];

      // Debug log: capture prompts and responses
      const debugLog: Array<{
        chunkIndex: number;
        systemPrompt: string;
        userPrompt: string;
        rawResponse: string;
        parsedLines: Array<{ index: number; text: string }>;
        filteredStatesCount: number;
      }> = [];

      const chunkSize = 8;
      for (let chunkStart = 0; chunkStart < statesWithMeta.length; chunkStart += chunkSize) {
        const chunk = statesWithMeta.slice(chunkStart, chunkStart + chunkSize);
        
        // Build a single prompt for the entire chunk
        const stateDescriptions = chunk.map((item, idx) => {
          const s = item.state;
          const p1Attack = s.p1_attack_type ? ` | Attack: ${s.p1_attack_type}` : "";
          const p2Attack = s.p2_attack_type ? ` | Attack: ${s.p2_attack_type}` : "";
          const comboInfo = s.is_combo ? ` | COMBO: ${Math.max(s.p1_combo_count, s.p2_combo_count)}x` : "";
          const b2bInfo = s.is_back_to_back ? " | B2B ACTIVE" : "";
          return `[${idx + 1}] t=${s.timestamp}s | Phase: ${s.phase} | Intensity: ${s.intensity.toFixed(2)} | Speaker: ${item.speaker} | Category: ${item.category} | Max ${item.maxWords} words | Pacing: ${item.pacing}
  ${p1}: ${s.p1_lines_sent} lines, board ${s.p1_board_height}, APM ${Math.round(s.p1_apm)}, ${s.p1_pieces_placed} pieces${p1Attack}${s.p1_combo_count >= 2 ? `, combo ${s.p1_combo_count}` : ""}
  ${p2}: ${s.p2_lines_sent} lines, board ${s.p2_board_height}, APM ${Math.round(s.p2_apm)}, ${s.p2_pieces_placed} pieces${p2Attack}${s.p2_combo_count >= 2 ? `, combo ${s.p2_combo_count}` : ""}
  Gap: ${s.gap} (${s.gap > 0 ? p1 + " leads" : s.gap < 0 ? p2 + " leads" : "tied"}) | Event: ${s.event || "none"} | Time remaining: ${s.time_remaining}s${comboInfo}${b2bInfo}`;
        }).join("\n\n");

        // Include previously generated lines as context
        const previousContext = lines.length > 0
          ? `\nPREVIOUS COMMENTARY (do NOT repeat or paraphrase these):\n${lines.slice(-5).map(l => `  [${l.timestamp}s] ${l.speaker}: "${l.raw_text}"`).join("\n")}\n`
          : "";

        const batchPrompt = `You are generating a sequence of spoken commentary lines for a competitive Tetris match between ${p1} and ${p2}.

COMMENTATORS:
- Marcus Cole (Caster, male): Play-by-Play — fast, excited, authoritative, calls the action with high energy
- Zara Nakamura (Analyst, female): Color commentary — equally excited, fast-paced, insightful, explains why things matter with enthusiasm

CONVERSATIONAL DYNAMICS (HOST AWARENESS):
- Marcus and Zara are co-casting TOGETHER. They are aware of each other.
- When the speaker switches from one to the other, the new speaker should ACKNOWLEDGE or BUILD ON what was just said.
- Natural transitions: "Absolutely...", "And look at...", "You called it...", "Building on that...", "That's exactly right, and..."
- Marcus can set up Zara: "Incredible sequence there" → Zara responds to that energy
- Zara can feed back to Marcus: "The board is stacking up" → Marcus picks up the urgency
- They should NOT sound like isolated monologues — they are a duo reacting together
- Keep transitions brief (2-3 words max) before getting to the substance
- BOTH commentators should sound EXCITED and FAST at all times. Even during calm moments, their baseline energy is high — like two friends who love this game and can't contain their enthusiasm.

CRITICAL RULES:
1. Each line MUST be unique — never repeat the same idea, phrasing, or structure as another line
2. Each line must respect the MAX WORDS limit — this is a HARD LIMIT, not a suggestion
3. KEEP LINES SHORT AND PUNCHY. This is a fast 1-minute match. Think quick callouts, exclamations, and rapid reactions — NOT full sentences or paragraphs. Examples: "Oh the pressure!", "Gap widening!", "Boom Tetris for Jeff!", "Incredible recovery!"
4. For "tetris" events, MUST use: "Boom Tetris for [player name]!"
5. For "ko"/"top_out" events, announce the knockout dramatically but briefly
6. For "perfect_clear"/"all_clear" events, react with high excitement — this is extremely rare
7. For "spike" events, emphasize the sudden burst of damage in few words
8. Match the intensity and pacing — low intensity = calm/measured, high intensity = urgent/excited
9. Do NOT use quotation marks in the output
10. Each line should advance the narrative — don't describe the same situation twice
11. Vary sentence structure, vocabulary, and focus (stats, board state, momentum, player skill, APM, combos, crowd)
12. When combo counts are high (3+), mention the combo chain building
13. When B2B (back-to-back) is active, note the amplified damage
14. Reference APM when it's notably high (100+) to convey pace
15. When speaker changes between consecutive lines, the new speaker MUST acknowledge the previous speaker's point
${previousContext}
GAME STATES TO COMMENTATE:
${stateDescriptions}

OUTPUT FORMAT:
Return exactly ${chunk.length} lines, one per state, numbered [1] through [${chunk.length}].
Each line is ONLY the spoken words — no labels, no metadata, no quotes.

Example format:
[1] Both locked in, pieces flowing!
[2] ${p1} pulling ahead, gap opening!`;

        const systemPrompt = "You are a professional esports commentary writer. Output only the numbered commentary lines as instructed.";

        try {
          const result = await invokeLLM({
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: batchPrompt },
            ],
          });

          const content = result.choices[0]?.message?.content;
          const responseText = typeof content === "string" ? content : "";

          // Parse numbered lines from response
          const lineRegex = /\[(\d+)\]\s*(.+)/g;
          const parsed: Map<number, string> = new Map();
          let match;
          while ((match = lineRegex.exec(responseText)) !== null) {
            parsed.set(parseInt(match[1]), match[2].trim().replace(/^["']|["']$/g, ""));
          }

          // Record debug info
          const parsedLines: Array<{ index: number; text: string }> = [];
          parsed.forEach((text, index) => parsedLines.push({ index, text }));
          debugLog.push({
            chunkIndex: Math.floor(chunkStart / chunkSize),
            systemPrompt,
            userPrompt: batchPrompt,
            rawResponse: responseText,
            parsedLines,
            filteredStatesCount: filteredStates.length,
          });

          // Map parsed results back to states with deduplication
          for (let i = 0; i < chunk.length; i++) {
            const item = chunk[i];
            let raw_text = parsed.get(i + 1) || getFallbackText(item.state, playerNames);
            
            // Deduplication: check similarity against recent lines
            if (lines.length > 0 && isTooSimilar(raw_text, lines.slice(-3).map(l => l.raw_text))) {
              // Use fallback instead of the similar line
              raw_text = getFallbackText(item.state, playerNames);
            }
            
            lines.push({
              timestamp: item.state.timestamp,
              speaker: item.speaker,
              category: item.category,
              raw_text,
              drama_phase: item.state.phase,
              intensity: item.state.intensity,
            });
          }
        } catch (err: any) {
          console.error(`LLM batch error:`, err.message);
          // Fallback for entire chunk
          for (const item of chunk) {
            lines.push({
              timestamp: item.state.timestamp,
              speaker: item.speaker,
              category: item.category,
              raw_text: getFallbackText(item.state, playerNames),
              drama_phase: item.state.phase,
              intensity: item.state.intensity,
            });
          }
        }
      }

      // ============================================================
      // POST-GAME COMMENTARY
      // ============================================================
      // If match ended (any frame has ko/top_out event) and we have stats, generate wrap-up
      const lastState = dramaStates[dramaStates.length - 1];
      const terminalFrame = [...dramaStates].reverse().find(s => s.event === "ko" || s.event === "top_out");
      const matchEnded = !!terminalFrame;

      if (matchEnded && matchStats) {
        const postGameTimestamp = lastState.timestamp + 3;
        // Determine who speaks first in post-game based on alternation
        const lastInGameSpeaker = lines.length > 0 ? lines[lines.length - 1].speaker : "Analyst";
        const firstPostSpeaker: "Caster" | "Analyst" = lastInGameSpeaker === "Caster" ? "Analyst" : "Caster";
        const secondPostSpeaker: "Caster" | "Analyst" = firstPostSpeaker === "Caster" ? "Analyst" : "Caster";
        const firstPostName = firstPostSpeaker === "Caster" ? "Marcus" : "Zara";
        const secondPostName = secondPostSpeaker === "Caster" ? "Marcus" : "Zara";
        const firstPostRole = firstPostSpeaker === "Caster" ? "Play-by-Play" : "Analyst";
        const secondPostRole = secondPostSpeaker === "Caster" ? "Play-by-Play" : "Analyst";

        const postGamePrompt = `You are generating POST-GAME wrap-up commentary for a competitive Tetris match between ${p1} and ${p2}.

MATCH RESULT:
- Winner: ${matchStats.winner || "Unknown"}
- Duration: ${matchStats.totalDuration}s
- ${p1}: ${matchStats.p1TotalLines} lines sent, peak APM: ${matchStats.p1MaxApm}
- ${p2}: ${matchStats.p2TotalLines} lines sent, peak APM: ${matchStats.p2MaxApm}
- Final gap: ${lastState.gap} lines (${lastState.gap > 0 ? p1 + " ahead" : p2 + " ahead"})

COMMENTATORS:
- Marcus Cole (Caster, male): HIGH ENERGY play-by-play, announces results excitedly
- Zara Nakamura (Analyst, female): Equally excited, reflects on key moments or stats

SPEAKER ORDER FOR THIS SEGMENT:
- ${firstPostName} (${firstPostRole}) speaks FIRST. Wraps up the result with excitement.
- ${secondPostName} (${secondPostRole}) speaks SECOND. RESPONDS to ${firstPostName} — references what was just said, builds on it, or adds insight. Use natural transitions like "Absolutely...", "You know what stood out to me...", "Building on that..."
- BOTH should sound EXCITED and FAST. This is a celebration, not a funeral.

RULES:
- Each line should be 15-25 words
- They should feel like two people talking TO each other, not past each other
- Both should speak FAST and with HIGH ENERGY
- Do NOT prefix lines with speaker names

OUTPUT FORMAT:
[1] ${firstPostName}'s excited wrap-up line
[2] ${secondPostName}'s excited response/reflection`;

        try {
          const postGameResult = await invokeLLM({
            messages: [
              { role: "system", content: "You are a professional esports commentary writer. Output only the numbered commentary lines." },
              { role: "user", content: postGamePrompt },
            ],
          });

          const content = postGameResult.choices[0]?.message?.content;
          const responseText = typeof content === "string" ? content : "";

          const lineRegex = /\[(\d+)\]\s*(.+)/g;
          let match;
          const postGameLines: string[] = [];
          while ((match = lineRegex.exec(responseText)) !== null) {
            postGameLines.push(match[2].trim().replace(/^["']|["']$/g, ""));
          }

          // Use the speaker order already computed above for the prompt
          const postSpeaker1 = firstPostSpeaker;
          const postSpeaker2 = secondPostSpeaker;

          if (postGameLines.length >= 1) {
            lines.push({
              timestamp: postGameTimestamp,
              speaker: postSpeaker1,
              category: "NB",
              raw_text: postGameLines[0],
              drama_phase: "RESOLUTION",
              intensity: 0.5,
            });
          }
          if (postGameLines.length >= 2) {
            lines.push({
              timestamp: postGameTimestamp + 4,
              speaker: postSpeaker2,
              category: "NB",
              raw_text: postGameLines[1],
              drama_phase: "RESOLUTION",
              intensity: 0.4,
            });
          }

          debugLog.push({
            chunkIndex: -1, // post-game marker
            systemPrompt: "You are a professional esports commentary writer. Output only the numbered commentary lines.",
            userPrompt: postGamePrompt,
            rawResponse: responseText,
            parsedLines: postGameLines.map((text, i) => ({ index: i + 1, text })),
            filteredStatesCount: 0,
          });
        } catch (err: any) {
          console.error("Post-game commentary error:", err.message);
          // Fallback post-game lines - use same speaker order computed above
          lines.push({
            timestamp: postGameTimestamp,
            speaker: firstPostSpeaker,
            category: "NB",
            raw_text: `And that's the match! ${matchStats.winner || p1} takes it!`,
            drama_phase: "RESOLUTION",
            intensity: 0.5,
          });
          lines.push({
            timestamp: postGameTimestamp + 4,
            speaker: secondPostSpeaker,
            category: "NB",
            raw_text: `What a game. ${matchStats.p1TotalLines + matchStats.p2TotalLines} total lines sent between them.`,
            drama_phase: "RESOLUTION",
            intensity: 0.4,
          });
        }
      }

      return { lines, debug: debugLog };
    }),

  generateTTS: publicProcedure
    .input(z.object({
      tts_prompt: z.string(),
      voice: z.string(),
      speaker: z.string(),
      provider: z.enum(["gemini", "elevenlabs", "auto"]).optional(),
    }))
    .mutation(async ({ input }) => {
      const { tts_prompt, voice, speaker } = input;

      // Determine which provider to use
      let provider = input.provider || await getSetting("tts_provider");
      const autoFallback = (await getSetting("auto_fallback")) === "true";

      // If "auto", use the configured default
      if (provider === "auto") {
        provider = await getSetting("tts_provider");
      }

      // Try Gemini first (or if explicitly selected)
      if (provider === "gemini") {
        try {
          return await generateGeminiTTS(tts_prompt, voice, speaker);
        } catch (err: any) {
          // If quota exhausted (429) and auto-fallback is enabled, try ElevenLabs
          if (autoFallback && err.message?.includes("429") && ENV.elevenLabsApiKey) {
            console.log("[TTS] Gemini quota exhausted, falling back to ElevenLabs");
            return await generateElevenLabsTTS(tts_prompt, speaker);
          }
          throw err;
        }
      }

      // ElevenLabs
      if (provider === "elevenlabs") {
        return await generateElevenLabsTTS(tts_prompt, speaker);
      }

      throw new Error(`Unknown TTS provider: ${provider}`);
    }),
});

// ============================================================
// SIMILARITY CHECK
// ============================================================

/** Simple word-overlap similarity check. Returns true if new text shares >60% of words with any recent line. */
function isTooSimilar(newText: string, recentTexts: string[]): boolean {
  const normalize = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(w => w.length > 2);
  const newWords = new Set(normalize(newText));
  if (newWords.size === 0) return false;

  for (const recent of recentTexts) {
    const recentWords = new Set(normalize(recent));
    if (recentWords.size === 0) continue;
    
    let overlap = 0;
    Array.from(newWords).forEach(word => {
      if (recentWords.has(word)) overlap++;
    });
    
    const similarity = overlap / Math.min(newWords.size, recentWords.size);
    if (similarity > 0.6) return true;
  }
  return false;
}

// ============================================================
// FALLBACK TEXT
// ============================================================

function getFallbackText(state: DramaStateInput, playerNames: { p1: string; p2: string }): string {
  const { p1, p2 } = playerNames;
  if (state.event === "tetris") {
    return `Boom Tetris for ${state.p1_rate > state.p2_rate ? p1 : p2}!`;
  }
  if (state.event === "ko") {
    return `KO! ${state.gap > 0 ? p1 : p2} records the knockout!`;
  }
  return `The gap is ${Math.abs(state.gap)} lines, ${state.gap > 0 ? p1 : state.gap < 0 ? p2 : "nobody"} in control.`;
}
