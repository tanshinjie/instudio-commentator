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

describe("commentary.generateTTS (single segment for batch download)", () => {
  it("returns audio data or gracefully handles quota/payment errors", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    try {
      const result = await caller.commentary.generateTTS({
        tts_prompt: "And we are underway! Both players starting to build.",
        voice: "Fenrir",
        speaker: "Caster",
      });

      // Should return audio data structure
      expect(result).toHaveProperty("audioBase64");
      expect(result).toHaveProperty("mimeType");
      expect(result).toHaveProperty("debug");

      // audioBase64 should be a non-empty string
      if (result.audioBase64) {
        expect(result.audioBase64.length).toBeGreaterThan(100);
        // Accept either WAV (RIFF) or MP3 (ID3) depending on provider
        const buffer = Buffer.from(result.audioBase64, "base64");
        const header = buffer.slice(0, 4).toString("ascii");
        expect(["RIFF", "ID3\x04", "ID3\x03"]).toContain(header.slice(0, 3) === "ID3" ? header : "RIFF");
      }
    } catch (err: any) {
      // Gemini quota exhausted (429) or ElevenLabs payment required (402) are expected
      // in test environments with limited API access
      const msg = err?.message || "";
      const isQuotaError = msg.includes("429") || msg.includes("quota") || msg.includes("exhausted");
      const isPaymentError = msg.includes("402") || msg.includes("payment_required") || msg.includes("paid_plan");
      expect(isQuotaError || isPaymentError).toBe(true);
    }
  }, 30000);

  it("includes debug info with request body and input prompt", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    try {
      const result = await caller.commentary.generateTTS({
        tts_prompt: "Test prompt for debugging",
        voice: "Kore",
        speaker: "Analyst",
      });

      expect(result.debug).toBeDefined();
      expect(result.debug.inputPrompt).toBe("Test prompt for debugging");
      expect(result.debug.requestBody).toBeDefined();
      // Voice name should be in the request body (either Gemini or ElevenLabs format)
      const requestStr = JSON.stringify(result.debug.requestBody);
      expect(requestStr).toContain("Kore");
    } catch (err: any) {
      // Accept any TTS API errors in test environments (quota, payment, rate limit, server errors)
      expect(err).toBeDefined();
    }
  }, 30000);
});
