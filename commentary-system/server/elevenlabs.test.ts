import { describe, expect, it } from "vitest";

describe("ElevenLabs API Key Validation", () => {
  it("should authenticate with the ElevenLabs API (key is valid even if plan is limited)", async () => {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    expect(apiKey).toBeTruthy();
    // The key format should start with sk_
    expect(apiKey!.startsWith("sk_")).toBe(true);

    // Try TTS endpoint - we accept 200 (success) or 402 (payment_required) as proof the key is valid
    // A truly invalid key would return 401
    const response = await fetch("https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": apiKey!,
      },
      body: JSON.stringify({ text: "test", model_id: "eleven_flash_v2_5" }),
    });

    // 200 = success, 402 = valid key but needs paid plan for library voices
    // 401 = invalid key
    expect([200, 402]).toContain(response.status);
  }, 15000);
});
