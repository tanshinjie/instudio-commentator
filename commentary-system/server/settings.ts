import { z } from "zod";
import { eq } from "drizzle-orm";
import { publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { settings } from "../drizzle/schema";
import { ENV } from "./_core/env";

// Default settings
const DEFAULTS: Record<string, string> = {
  tts_provider: "gemini", // "gemini" | "elevenlabs"
  elevenlabs_voice_male: "pNInz6obpgDQGcFmaJgB", // Adam
  elevenlabs_voice_female: "21m00Tcm4TlvDq8ikWAM", // Rachel
  elevenlabs_model: "eleven_flash_v2_5",
  gemini_voice_male: "Fenrir",
  gemini_voice_female: "Kore",
  auto_fallback: "true", // auto-fallback to ElevenLabs on Gemini 429
};

async function getSetting(key: string): Promise<string> {
  const db = await getDb();
  if (!db) return DEFAULTS[key] || "";
  
  const result = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return result.length > 0 ? result[0].value : (DEFAULTS[key] || "");
}

async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  
  await db.insert(settings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
}

export const settingsRouter = router({
  getAll: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return DEFAULTS;
    
    const allSettings = await db.select().from(settings);
    const result: Record<string, string> = { ...DEFAULTS };
    for (const s of allSettings) {
      result[s.key] = s.value;
    }
    
    // Include whether API keys are configured (don't expose the actual keys)
    result["gemini_key_configured"] = ENV.geminiApiKey ? "true" : "false";
    result["elevenlabs_key_configured"] = ENV.elevenLabsApiKey ? "true" : "false";
    
    return result;
  }),

  update: publicProcedure
    .input(z.object({
      key: z.string(),
      value: z.string(),
    }))
    .mutation(async ({ input }) => {
      await setSetting(input.key, input.value);
      return { success: true };
    }),

  updateBatch: publicProcedure
    .input(z.record(z.string(), z.string()))
    .mutation(async ({ input }) => {
      for (const [key, value] of Object.entries(input)) {
        await setSetting(key, value);
      }
      return { success: true };
    }),
});

// Export helper for use by the commentary router
export { getSetting };
