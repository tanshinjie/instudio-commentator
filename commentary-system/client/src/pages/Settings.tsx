import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Save, CheckCircle2, Settings as SettingsIcon } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";

const GEMINI_VOICES = [
  { id: "Fenrir", label: "Fenrir (Male, Excitable)" },
  { id: "Kore", label: "Kore (Female, Firm)" },
  { id: "Puck", label: "Puck (Male, Upbeat)" },
  { id: "Charon", label: "Charon (Male, Informative)" },
  { id: "Aoede", label: "Aoede (Female, Breezy)" },
  { id: "Leda", label: "Leda (Female, Youthful)" },
  { id: "Orus", label: "Orus (Male, Firm)" },
  { id: "Zephyr", label: "Zephyr (Female, Bright)" },
];

const ELEVENLABS_VOICES = [
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam (Male)" },
  { id: "29vD33N1CtxCmqQRPOHJ", label: "Drew (Male)" },
  { id: "ErXwobaYiN019PkySvjV", label: "Antoni (Male)" },
  { id: "TxGEqnHWrfWFTfGW9XjX", label: "Josh (Male)" },
  { id: "VR6AewLTigWG4xSOukaG", label: "Arnold (Male)" },
  { id: "D38z5RcWu1voky8WS1ja", label: "Fin (Male)" },
  { id: "21m00Tcm4TlvDq8ikWAM", label: "Rachel (Female)" },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Bella (Female)" },
  { id: "MF3mGyEYCl7XYWbV9V6O", label: "Elli (Female)" },
  { id: "XrExE9yKIg1WjnnlVkGX", label: "Emily (Female)" },
];

const ELEVENLABS_MODELS = [
  { id: "eleven_flash_v2_5", label: "Flash v2.5 (Low Latency)" },
  { id: "eleven_multilingual_v2", label: "Multilingual v2 (Quality)" },
  { id: "eleven_turbo_v2_5", label: "Turbo v2.5 (Fast)" },
];

export default function Settings() {
  const { data: settingsData, isLoading } = trpc.settings.getAll.useQuery();
  const updateBatch = trpc.settings.updateBatch.useMutation();

  const [localSettings, setLocalSettings] = useState<Record<string, string>>({});
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (settingsData) {
      setLocalSettings(settingsData);
    }
  }, [settingsData]);

  const updateLocal = (key: string, value: string) => {
    setLocalSettings((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    try {
      await updateBatch.mutateAsync(localSettings);
      setHasChanges(false);
      toast.success("Settings saved");
    } catch (err: any) {
      toast.error(`Failed to save: ${err.message}`);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-5 h-5 border-2 border-foreground/30 border-t-foreground rounded-full animate-spin" />
      </div>
    );
  }

  const provider = localSettings.tts_provider || "gemini";
  const geminiKeyConfigured = localSettings.gemini_key_configured === "true";
  const elevenLabsKeyConfigured = localSettings.elevenlabs_key_configured === "true";

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="sm" className="gap-1.5">
                <ArrowLeft className="w-4 h-4" />
                Back
              </Button>
            </Link>
            <div className="flex items-center gap-2">
              <SettingsIcon className="w-4 h-4 text-muted-foreground" />
              <h1 className="text-base font-semibold">TTS Settings</h1>
            </div>
          </div>
          <Button
            onClick={handleSave}
            disabled={!hasChanges || updateBatch.isPending}
            size="sm"
          >
            <Save className="w-3.5 h-3.5 mr-1.5" />
            {updateBatch.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </header>

      <main className="container py-8 space-y-6 max-w-2xl">
        {/* Provider Selection */}
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold mb-1">TTS Provider</h2>
              <p className="text-xs text-muted-foreground mb-3">
                Choose which text-to-speech service to use for audio generation.
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground">Primary Provider</Label>
              <Select value={provider} onValueChange={(v) => updateLocal("tts_provider", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gemini">
                    <div className="flex items-center gap-2">
                      <span>Gemini TTS</span>
                      {geminiKeyConfigured && <CheckCircle2 className="w-3 h-3 text-green-500" />}
                    </div>
                  </SelectItem>
                  <SelectItem value="elevenlabs">
                    <div className="flex items-center gap-2">
                      <span>ElevenLabs</span>
                      {elevenLabsKeyConfigured && <CheckCircle2 className="w-3 h-3 text-green-500" />}
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between py-2 border-t border-border">
              <div>
                <Label className="text-xs font-medium">Auto-Fallback</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Automatically switch to ElevenLabs when Gemini quota is exhausted (429 error)
                </p>
              </div>
              <Switch
                checked={localSettings.auto_fallback === "true"}
                onCheckedChange={(checked) => updateLocal("auto_fallback", checked ? "true" : "false")}
              />
            </div>
          </CardContent>
        </Card>

        {/* API Key Status */}
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold mb-1">API Keys</h2>
              <p className="text-xs text-muted-foreground mb-3">
                API keys are managed via the Secrets panel in the Management UI. Status shown below.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-md border border-border">
                <div>
                  <p className="text-sm font-medium">GEMINI_API_KEY</p>
                  <p className="text-xs text-muted-foreground">For Gemini TTS (gemini-2.5-flash-preview-tts)</p>
                </div>
                <div className={`text-xs font-medium px-2 py-1 rounded ${geminiKeyConfigured ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                  {geminiKeyConfigured ? "Configured" : "Not Set"}
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-md border border-border">
                <div>
                  <p className="text-sm font-medium">ELEVENLABS_API_KEY</p>
                  <p className="text-xs text-muted-foreground">For ElevenLabs TTS</p>
                </div>
                <div className={`text-xs font-medium px-2 py-1 rounded ${elevenLabsKeyConfigured ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                  {elevenLabsKeyConfigured ? "Configured" : "Not Set"}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Gemini Voice Settings */}
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold mb-1">Gemini Voices</h2>
              <p className="text-xs text-muted-foreground mb-3">
                Select voices for each commentator when using Gemini TTS.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Caster (Male) — Marcus Cole
                </Label>
                <Select
                  value={localSettings.gemini_voice_male || "Fenrir"}
                  onValueChange={(v) => updateLocal("gemini_voice_male", v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GEMINI_VOICES.map((v) => (
                      <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Analyst (Female) — Zara Nakamura
                </Label>
                <Select
                  value={localSettings.gemini_voice_female || "Kore"}
                  onValueChange={(v) => updateLocal("gemini_voice_female", v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GEMINI_VOICES.map((v) => (
                      <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ElevenLabs Voice Settings */}
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold mb-1">ElevenLabs Voices</h2>
              <p className="text-xs text-muted-foreground mb-3">
                Select voices and model for each commentator when using ElevenLabs.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Model</Label>
                <Select
                  value={localSettings.elevenlabs_model || "eleven_flash_v2_5"}
                  onValueChange={(v) => updateLocal("elevenlabs_model", v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ELEVENLABS_MODELS.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Caster (Male) — Marcus Cole
                  </Label>
                  <Select
                    value={localSettings.elevenlabs_voice_male || "pNInz6obpgDQGcFmaJgB"}
                    onValueChange={(v) => updateLocal("elevenlabs_voice_male", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ELEVENLABS_VOICES.map((v) => (
                        <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    Analyst (Female) — Zara Nakamura
                  </Label>
                  <Select
                    value={localSettings.elevenlabs_voice_female || "21m00Tcm4TlvDq8ikWAM"}
                    onValueChange={(v) => updateLocal("elevenlabs_voice_female", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ELEVENLABS_VOICES.map((v) => (
                        <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Custom Voice ID (optional)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Paste a custom ElevenLabs voice ID to override the presets above. Leave blank to use presets.
                </p>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    placeholder="Custom male voice ID"
                    value={localSettings.elevenlabs_custom_voice_male || ""}
                    onChange={(e) => updateLocal("elevenlabs_custom_voice_male", e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <Input
                    placeholder="Custom female voice ID"
                    value={localSettings.elevenlabs_custom_voice_female || ""}
                    onChange={(e) => updateLocal("elevenlabs_custom_voice_female", e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
