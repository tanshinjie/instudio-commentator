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

describe("settings.getAll", () => {
  it("returns default settings with provider configuration", async () => {
    const caller = appRouter.createCaller(createPublicContext());
    const settings = await caller.settings.getAll();

    // Should have default TTS provider
    expect(settings.tts_provider).toBeDefined();
    expect(["gemini", "elevenlabs"]).toContain(settings.tts_provider);

    // Should have auto_fallback setting
    expect(settings.auto_fallback).toBeDefined();

    // Should have voice settings
    expect(settings.gemini_voice_male).toBeDefined();
    expect(settings.gemini_voice_female).toBeDefined();
    expect(settings.elevenlabs_voice_male).toBeDefined();
    expect(settings.elevenlabs_voice_female).toBeDefined();

    // Should have API key status booleans
    expect(typeof settings.gemini_key_configured).toBe("string");
    expect(typeof settings.elevenlabs_key_configured).toBe("string");
  });
});

describe("settings.updateBatch", () => {
  it("updates multiple settings at once", async () => {
    const caller = appRouter.createCaller(createPublicContext());

    // Update the TTS provider (input is a flat Record<string, string>)
    await caller.settings.updateBatch({
      tts_provider: "elevenlabs",
      auto_fallback: "true",
    });

    // Verify the update persisted
    const updated = await caller.settings.getAll();
    expect(updated.tts_provider).toBe("elevenlabs");
    expect(updated.auto_fallback).toBe("true");

    // Reset back to gemini for other tests
    await caller.settings.updateBatch({
      tts_provider: "gemini",
    });
  });
});
