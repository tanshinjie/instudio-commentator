import { useState, useCallback } from "react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Upload,
  Play,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  FileText,
  Zap,
  Activity,
  MessageSquare,
  Mic,
  Loader2,
  Volume2,
  Settings,
  VolumeX,
  Film,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Link } from "wouter";
import { IntensityTimeline } from "@/components/IntensityTimeline";
import { DebugPanel } from "@/components/DebugPanel";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import {
  computeDerivedSignals,
  detectDramaPhases,
  type GameStateFrame,
  type DerivedSignals,
  type DramaState,
  type DramaPhase,
  type CommentaryLine,
  type TTSOutput,
  buildTTSPrompts,
} from "@/lib/commentary-engine";
import { buildVideoSegments, buildStudioRecapSegments } from "@/lib/video-segments";

const PHASE_COLORS: Record<DramaPhase, string> = {
  OPENING: "bg-slate-100 text-slate-700 border-slate-200",
  BUILDUP: "bg-amber-50 text-amber-700 border-amber-200",
  ARMS_RACE: "bg-blue-50 text-blue-700 border-blue-200",
  CLIMAX: "bg-red-50 text-red-700 border-red-200",
  RESOLUTION: "bg-green-50 text-green-700 border-green-200",
};

const PHASE_DOT_COLORS: Record<DramaPhase, string> = {
  OPENING: "bg-slate-400",
  BUILDUP: "bg-amber-400",
  ARMS_RACE: "bg-blue-500",
  CLIMAX: "bg-red-500",
  RESOLUTION: "bg-green-500",
};

interface PipelineResult {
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

export default function Home() {
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [expandedStages, setExpandedStages] = useState<Set<number>>(new Set([4]));
  const [fileName, setFileName] = useState<string>("");
  const [p1Name, setP1Name] = useState("Player 1");
  const [p2Name, setP2Name] = useState("Player 2");
  const [rawJson, setRawJson] = useState<string>("");
  const [skipTTS, setSkipTTS] = useState(false);
  const [videoMode, setVideoMode] = useState<"live" | "studio">("live");
  const [processingStage, setProcessingStage] = useState<string>("");
  const [audioUrls, setAudioUrls] = useState<Record<number, string>>({});
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [llmDebug, setLlmDebug] = useState<Array<{
    chunkIndex: number;
    systemPrompt: string;
    userPrompt: string;
    rawResponse: string;
    parsedLines: Array<{ index: number; text: string }>;
    filteredStatesCount: number;
  }>>([]);
  const [ttsDebug, setTtsDebug] = useState<Array<{
    timestamp: number;
    speaker: string;
    voice: string;
    inputPrompt: string;
    requestBody: unknown;
    responseMimeType: string;
    audioDataLength: number;
  }>>([]);

  const generateCommentaryMutation = trpc.commentary.generateText.useMutation();
  const generateTTSMutation = trpc.commentary.generateTTS.useMutation();
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");

  const toggleStage = (stage: number) => {
    setExpandedStages((prev) => {
      const next = new Set(prev);
      if (next.has(stage)) next.delete(stage);
      else next.add(stage);
      return next;
    });
  };

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setRawJson(text);
    };
    reader.readAsText(file);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.endsWith(".json")) {
      toast.error("Please drop a JSON file");
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setRawJson(text);
    };
    reader.readAsText(file);
  }, []);

  const processFile = useCallback(async () => {
    if (!rawJson) {
      toast.error("No JSON file loaded");
      return;
    }

    setIsProcessing(true);
    setAudioUrls({});
    setLlmDebug([]);
    setTtsDebug([]);

    try {
      const frames: GameStateFrame[] = JSON.parse(rawJson);

      if (!Array.isArray(frames) || frames.length === 0) {
        toast.error("JSON must be a non-empty array of game state frames");
        setIsProcessing(false);
        return;
      }

      const first = frames[0];
      if (typeof first.timestamp !== "number" || !first.p1 || typeof first.p1.lines_sent !== "number") {
        toast.error("Invalid frame format. Expected: { timestamp, p1: { lines_sent, board_height, ... }, p2: { ... }, event }");
        setIsProcessing(false);
        return;
      }

      // Stage 1: Ingestion (client-side)
      setProcessingStage("Stage 1: Computing derived signals...");
      const stage1_signals = computeDerivedSignals(frames);

      // Stage 2: Drama Detection (client-side)
      setProcessingStage("Stage 2: Detecting drama phases...");
      const stage2_drama = detectDramaPhases(stage1_signals);

      // Stage 3: Commentary Generation (server-side via Gemini LLM)
      setProcessingStage("Stage 3: Generating commentary via Gemini LLM...");
      
      // Get the states that should speak
      const speakStates = stage2_drama.filter(s => s.should_speak);
      
      // Compute match stats for post-game commentary
      const lastFrame = frames[frames.length - 1];
      const lastSignal = stage1_signals[stage1_signals.length - 1];
      // Check if any frame has a terminal event (ko/top_out), not just the last one
      const terminalFrame = [...frames].reverse().find(f => f.event === "ko" || f.event === "top_out");
      const matchEnded = !!terminalFrame;
      const matchStats = matchEnded ? {
        totalDuration: lastFrame.timestamp,
        p1TotalLines: terminalFrame!.p1.lines_sent,
        p2TotalLines: terminalFrame!.p2.lines_sent,
        p1MaxApm: Math.max(...stage1_signals.map(s => s.p1_apm)),
        p2MaxApm: Math.max(...stage1_signals.map(s => s.p2_apm)),
        winner: lastSignal.gap > 0 ? p1Name : lastSignal.gap < 0 ? p2Name : null,
      } : undefined;

      const commentaryResult = await generateCommentaryMutation.mutateAsync({
        dramaStates: speakStates.map(s => ({
          timestamp: s.timestamp,
          phase: s.phase,
          intensity: s.intensity,
          gap: s.signals.gap,
          gap_delta: s.signals.gap_delta,
          p1_rate: s.signals.p1_rate,
          p2_rate: s.signals.p2_rate,
          p1_apm: s.signals.p1_apm,
          p2_apm: s.signals.p2_apm,
          p1_lines_sent: s.signals.p1_lines_sent,
          p2_lines_sent: s.signals.p2_lines_sent,
          p1_board_height: s.signals.p1_board_height,
          p2_board_height: s.signals.p2_board_height,
          p1_attack_type: s.signals.p1_attack_type,
          p2_attack_type: s.signals.p2_attack_type,
          p1_combo_count: s.signals.p1_combo_count,
          p2_combo_count: s.signals.p2_combo_count,
          p1_pieces_placed: s.signals.p1_pieces_placed,
          p2_pieces_placed: s.signals.p2_pieces_placed,
          event: s.signals.event,
          time_remaining: s.signals.time_remaining,
          is_burst: s.signals.is_burst,
          is_danger: s.signals.is_danger,
          is_combo: s.signals.is_combo,
          is_back_to_back: s.signals.is_back_to_back,
        })),
        playerNames: { p1: p1Name, p2: p2Name },
        matchStats,
      });

      const stage3_commentary = commentaryResult.lines as CommentaryLine[];

      // Capture LLM debug info
      if (commentaryResult.debug) {
        setLlmDebug(commentaryResult.debug as any);
      }

      // Stage 4: TTS Prompt Construction (client-side)
      setProcessingStage("Stage 4: Building TTS prompts...");
      const stage4_output = buildTTSPrompts(stage3_commentary, stage2_drama, { p1: p1Name, p2: p2Name });

      // Stats
      const phases: Record<DramaPhase, number> = {
        OPENING: 0, BUILDUP: 0, ARMS_RACE: 0, CLIMAX: 0, RESOLUTION: 0,
      };
      let totalIntensity = 0;
      for (const s of stage2_drama) {
        phases[s.phase]++;
        totalIntensity += s.intensity;
      }

      setResult({
        stage1_signals,
        stage2_drama,
        stage3_commentary,
        stage4_output,
        stats: {
          total_frames: frames.length,
          match_duration: frames[frames.length - 1].timestamp,
          commentary_lines: stage3_commentary.length,
          phases,
          avg_intensity: stage2_drama.length > 0 ? Math.round((totalIntensity / stage2_drama.length) * 100) / 100 : 0,
        },
      });
      setExpandedStages(new Set([4]));
      toast.success(`Pipeline complete: ${stage3_commentary.length} commentary lines generated`);
    } catch (err: any) {
      toast.error(`Error: ${err.message}`);
    } finally {
      setIsProcessing(false);
      setProcessingStage("");
    }
  }, [rawJson, p1Name, p2Name, generateCommentaryMutation]);

  const generateAudio = useCallback(async (index: number) => {
    if (!result || skipTTS) return;
    const segment = result.stage4_output[index];
    
    try {
      setPlayingIndex(index);
      const audioResult = await generateTTSMutation.mutateAsync({
        tts_prompt: segment.tts_prompt,
        voice: segment.voice,
        speaker: segment.speaker,
      });
      
      if (audioResult.audioBase64) {
        const audioUrl = `data:audio/wav;base64,${audioResult.audioBase64}`;
        setAudioUrls(prev => ({ ...prev, [index]: audioUrl }));
        
        // Capture TTS debug info
        const debugEntry = {
          timestamp: segment.timestamp,
          speaker: segment.speaker,
          voice: segment.voice,
          inputPrompt: segment.tts_prompt,
          requestBody: (audioResult as any).debug?.requestBody || {},
          responseMimeType: (audioResult as any).debug?.responseMimeType || "audio/wav",
          audioDataLength: (audioResult as any).debug?.audioDataLength || audioResult.audioBase64.length,
          rawResponse: (audioResult as any).debug?.rawResponse || null,
          conversion: (audioResult as any).debug?.conversion || null,
        };
        setTtsDebug(prev => [...prev, debugEntry]);

        // Auto-play
        const audio = new Audio(audioUrl);
        audio.onended = () => setPlayingIndex(null);
        audio.play();
      }
    } catch (err: any) {
      toast.error(`TTS Error: ${err.message}`);
      setPlayingIndex(null);
    }
  }, [result, skipTTS, generateTTSMutation]);

  const copyOutput = useCallback(() => {
    if (!result) return;
    navigator.clipboard.writeText(JSON.stringify(result.stage4_output, null, 2));
    toast.success("Copied to clipboard");
  }, [result]);

  const downloadOutput = useCallback(() => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result.stage4_output, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `commentary-output-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded");
  }, [result]);

  const downloadTranscript = useCallback(() => {
    if (!result) return;

    // Detect KO anchor points from stage1 signals
    const koAnchorPoints = result.stage1_signals
      .filter((s) => s.event === "ko")
      .map((s) => {
        const leader = s.gap > 0 ? p1Name : p2Name;
        return {
          type: "KO" as const,
          timestamp: s.timestamp,
          description: `KO at ${s.timestamp}s — ${leader} delivers the knockout`,
        };
      });

    // Build transcript metadata without TTS audio
    const transcript = {
      generated_at: new Date().toISOString(),
      player_1: p1Name,
      player_2: p2Name,
      total_segments: result.stage4_output.length,
      anchor_points: koAnchorPoints,
      segments: result.stage4_output.map((seg, i) => {
        // Check if this segment's timestamp matches a KO event
        const isAnchor = koAnchorPoints.some((ap) => Math.abs(ap.timestamp - seg.timestamp) <= 2);
        return {
          index: i,
          timestamp: seg.timestamp,
          speaker: seg.speaker,
          voice: seg.voice,
          raw_text: seg.raw_text,
          tts_prompt: seg.tts_prompt,
          audio_tag: seg.audio_tag,
          drama_phase: seg.drama_phase,
          intensity: seg.intensity,
          category: seg.category,
          max_duration_seconds: seg.max_duration_seconds,
          is_anchor_point: isAnchor,
          anchor_type: isAnchor ? "KO" : null,
        };
      }),
      match_stats: result.stats,
    };

    const blob = new Blob([JSON.stringify(transcript, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript_${p1Name}_vs_${p2Name}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Transcript downloaded (no audio — ready for external TTS)");
  }, [result, p1Name, p2Name]);

  const downloadVideoScript = useCallback(() => {
    if (!result) return;

    const matchDuration = result.stats.match_duration;
    const matchCtx = {
      stage1_signals: result.stage1_signals,
      stage2_drama: result.stage2_drama,
    };

    let output: unknown;
    let filename: string;
    let successMsg: string;

    if (videoMode === "studio") {
      const studioOutput = buildStudioRecapSegments(
        result.stage4_output, { p1: p1Name, p2: p2Name }, matchDuration, matchCtx
      );
      output = studioOutput;
      const totalSegs = studioOutput.acts[0].segments.length + studioOutput.acts[2].segments.length;
      filename = `studio-recap_${p1Name}_vs_${p2Name}_${Date.now()}.json`;
      successMsg = `Studio Recap exported: ${totalSegs} Veo segments (Intro: ${studioOutput.acts[0].segments.length}, Debrief: ${studioOutput.acts[2].segments.length})`;
    } else {
      const liveOutput = buildVideoSegments(result.stage4_output, { p1: p1Name, p2: p2Name }, matchDuration, matchCtx);
      output = liveOutput;
      filename = `veo-video-script_${p1Name}_vs_${p2Name}_${Date.now()}.json`;
      successMsg = `Video script exported: ${liveOutput.total_segments} segments (8s each)`;
    }

    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(successMsg);
  }, [result, p1Name, p2Name, videoMode]);

  const handleBatchDownload = useCallback(async () => {
    if (skipTTS) {
      toast.error("TTS generation is disabled. Disable 'Skip TTS' to generate audio.");
      return;
    }
    if (!result || result.stage4_output.length === 0) {
      toast.error("No TTS segments to generate");
      return;
    }

    setIsBatchGenerating(true);
    const segments = result.stage4_output;
    const zip = new JSZip();
    const metadataSegments: Array<{
      index: number;
      filename: string;
      timestamp: number;
      speaker: string;
      voice: string;
      raw_text: string;
      drama_phase: string;
      intensity: number;
      category: string;
      duration_seconds: number;
    }> = [];

    let successCount = 0;

    // Generate TTS for each segment sequentially using the existing single TTS endpoint
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      setBatchProgress(`Generating audio ${i + 1}/${segments.length}...`);

      try {
        const ttsResult = await generateTTSMutation.mutateAsync({
          tts_prompt: seg.tts_prompt,
          voice: seg.voice,
          speaker: seg.speaker,
        });

        if (ttsResult.audioBase64) {
          // Decode base64 to binary
          const binaryString = atob(ttsResult.audioBase64);
          const bytes = new Uint8Array(binaryString.length);
          for (let j = 0; j < binaryString.length; j++) {
            bytes[j] = binaryString.charCodeAt(j);
          }

          const paddedIndex = String(i).padStart(3, "0");
          const filename = `${paddedIndex}_${seg.timestamp}s_${seg.speaker.toLowerCase()}.wav`;

          // Calculate duration from WAV data (16-bit PCM, mono)
          const dataSize = bytes.length - 44; // subtract WAV header
          const sampleRate = 24000;
          const duration_seconds = Math.round((dataSize / (sampleRate * 2)) * 100) / 100;

          zip.file(filename, bytes);
          metadataSegments.push({
            index: i,
            filename,
            timestamp: seg.timestamp,
            speaker: seg.speaker,
            voice: seg.voice,
            raw_text: seg.raw_text,
            drama_phase: seg.drama_phase,
            intensity: seg.intensity,
            category: seg.category,
            duration_seconds,
          });
          successCount++;
        }
      } catch (err: any) {
        console.error(`TTS failed for segment ${i}:`, err.message);
      }
    }

    if (successCount === 0) {
      toast.error("All TTS generations failed. Check your API key.");
      setIsBatchGenerating(false);
      setBatchProgress("");
      return;
    }

    // Build metadata.json
    const metadata = {
      generated_at: new Date().toISOString(),
      player_1: p1Name,
      player_2: p2Name,
      total_segments: metadataSegments.length,
      total_duration_seconds: metadataSegments.reduce((sum, s) => sum + s.duration_seconds, 0),
      segments: metadataSegments,
    };

    zip.file("metadata.json", JSON.stringify(metadata, null, 2));

    setBatchProgress("Packaging ZIP...");
    const zipBlob = await zip.generateAsync({ type: "blob" });
    saveAs(zipBlob, `commentary_${p1Name}_vs_${p2Name}.zip`);

    setBatchProgress(`Done! ${successCount} segments`);
    toast.success(`Downloaded ZIP: ${successCount} audio files + metadata.json`);
    setIsBatchGenerating(false);
  }, [result, skipTTS, generateTTSMutation, p1Name, p2Name]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-foreground flex items-center justify-center">
              <Mic className="w-4 h-4 text-background" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">Commentary System</h1>
              <p className="text-xs text-muted-foreground">v2 — Tetris Match Commentary Pipeline</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {result && (
              <>
                {!skipTTS && (
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleBatchDownload}
                  disabled={isBatchGenerating}
                >
                {isBatchGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    {batchProgress || "Generating..."}
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    Download All Audio
                  </>
                )}
              </Button>
                )}
              <Button variant="outline" size="sm" onClick={downloadTranscript}>
                <FileText className="w-3.5 h-3.5 mr-1.5" />
                Download Transcript
              </Button>
              <Button variant="outline" size="sm" onClick={downloadVideoScript}>
                <Film className="w-3.5 h-3.5 mr-1.5" />
                Download Video Script
              </Button>
              <Button variant="outline" size="sm" onClick={copyOutput}>
                <Copy className="w-3.5 h-3.5 mr-1.5" />
                Copy Output
              </Button>
              <Button variant="outline" size="sm" onClick={downloadOutput}>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download JSON
              </Button>
              </>
            )}
            <Link href="/settings">
              <Button variant="ghost" size="sm">
                <Settings className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container py-8 space-y-6 max-w-4xl">
        {/* Upload Section */}
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-4">
              {/* Player Names */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="p1" className="text-xs font-medium text-muted-foreground">Player 1 Name</Label>
                  <Input
                    id="p1"
                    value={p1Name}
                    onChange={(e) => setP1Name(e.target.value)}
                    placeholder="Player 1"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p2" className="text-xs font-medium text-muted-foreground">Player 2 Name</Label>
                  <Input
                    id="p2"
                    value={p2Name}
                    onChange={(e) => setP2Name(e.target.value)}
                    placeholder="Player 2"
                    className="h-9"
                  />
                </div>
              </div>

              {/* Drop Zone */}
              <div
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                className="relative border-2 border-dashed border-border rounded-lg p-8 text-center hover:border-foreground/30 transition-colors cursor-pointer"
                onClick={() => document.getElementById("file-input")?.click()}
              >
                <input
                  id="file-input"
                  type="file"
                  accept=".json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                {fileName ? (
                  <div className="flex items-center justify-center gap-2">
                    <FileJson className="w-5 h-5 text-muted-foreground" />
                    <span className="text-sm font-medium">{fileName}</span>
                    <span className="text-xs text-muted-foreground">
                      ({rawJson ? `${(rawJson.length / 1024).toFixed(1)} KB` : ""})
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Upload className="w-8 h-8 mx-auto text-muted-foreground/60" />
                    <p className="text-sm text-muted-foreground">
                      Drop game state JSON here, or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground/60">
                      Array of frames: {"{ "} timestamp, p1: {"{ "} lines_sent, board_height, attack_type, combo_count, ... {"} "}, p2: {"{ ... }"}, event {"}"}
                    </p>
                  </div>
                )}
              </div>

              {/* Video Mode Selector */}
              <div className="rounded-lg border border-border px-4 py-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Video Output Mode</p>
                <RadioGroup
                  value={videoMode}
                  onValueChange={(v) => setVideoMode(v as "live" | "studio")}
                  className="grid grid-cols-2 gap-3"
                >
                  <Label
                    htmlFor="mode-live"
                    className={`flex items-start gap-2 rounded-md border p-3 cursor-pointer transition-colors ${
                      videoMode === "live" ? "border-foreground bg-muted/50" : "border-border hover:border-muted-foreground/50"
                    }`}
                  >
                    <RadioGroupItem value="live" id="mode-live" className="mt-0.5" />
                    <div>
                      <p className="text-sm font-medium">Live Commentary</p>
                      <p className="text-xs text-muted-foreground">Hosts talk over the game in real-time (8s segments throughout)</p>
                    </div>
                  </Label>
                  <Label
                    htmlFor="mode-studio"
                    className={`flex items-start gap-2 rounded-md border p-3 cursor-pointer transition-colors ${
                      videoMode === "studio" ? "border-foreground bg-muted/50" : "border-border hover:border-muted-foreground/50"
                    }`}
                  >
                    <RadioGroupItem value="studio" id="mode-studio" className="mt-0.5" />
                    <div>
                      <p className="text-sm font-medium">Studio Recap</p>
                      <p className="text-xs text-muted-foreground">Intro → game replay (your footage) → post-game analysis</p>
                    </div>
                  </Label>
                </RadioGroup>
              </div>

              {/* Skip TTS Toggle */}
              <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <VolumeX className="w-4 h-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Skip TTS Generation</p>
                    <p className="text-xs text-muted-foreground">Run Stages 1–4 only (no audio synthesis)</p>
                  </div>
                </div>
                <Switch
                  checked={skipTTS}
                  onCheckedChange={setSkipTTS}
                />
              </div>

              {/* Process Button */}
              <Button
                onClick={processFile}
                disabled={!rawJson || isProcessing}
                className="w-full"
                size="lg"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {processingStage || "Processing..."}
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 mr-2" />
                    Run Pipeline
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Results */}
        {result && (
          <>
            {/* Stats Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard label="Duration" value={`${result.stats.match_duration}s`} />
              <StatCard label="Frames" value={result.stats.total_frames.toString()} />
              <StatCard label="Lines Generated" value={result.stats.commentary_lines.toString()} />
              <StatCard label="Avg Intensity" value={result.stats.avg_intensity.toFixed(2)} />
            </div>

            {/* Intensity Timeline */}
            <Card>
              <CardContent className="pt-4 pb-4">
                <IntensityTimeline dramaStates={result.stage2_drama} />
              </CardContent>
            </Card>

            {/* Phase Distribution */}
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Phases:</span>
                  {(Object.entries(result.stats.phases) as [DramaPhase, number][]).map(([phase, count]) => (
                    <div key={phase} className="flex items-center gap-1.5">
                      <div className={`w-2 h-2 rounded-full ${PHASE_DOT_COLORS[phase]}`} />
                      <span className="text-xs text-muted-foreground">
                        {phase} <span className="font-mono font-medium text-foreground">{count}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Pipeline Stages */}
            <div className="space-y-3">
              <StageCard
                number={1}
                title="Ingestion & Derivation"
                icon={<Zap className="w-4 h-4" />}
                summary={`${result.stage1_signals.length} frames → derived signals (gap, rates, burst/danger flags)`}
                expanded={expandedStages.has(1)}
                onToggle={() => toggleStage(1)}
              >
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-xs font-mono">
                    <thead className="sticky top-0 bg-muted">
                      <tr>
                        <th className="text-left p-1.5 font-medium">t</th>
                        <th className="text-left p-1.5 font-medium">gap</th>
                        <th className="text-left p-1.5 font-medium">Δgap</th>
                        <th className="text-left p-1.5 font-medium">p1_rate</th>
                        <th className="text-left p-1.5 font-medium">p2_rate</th>
                        <th className="text-left p-1.5 font-medium">p1_apm</th>
                        <th className="text-left p-1.5 font-medium">p2_apm</th>
                        <th className="text-left p-1.5 font-medium">burst</th>
                        <th className="text-left p-1.5 font-medium">danger</th>
                        <th className="text-left p-1.5 font-medium">combo</th>
                        <th className="text-left p-1.5 font-medium">b2b</th>
                        <th className="text-left p-1.5 font-medium">event</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.stage1_signals.map((s) => (
                        <tr key={s.timestamp} className="border-t border-border/50">
                          <td className="p-1.5">{s.timestamp}</td>
                          <td className="p-1.5">{s.gap}</td>
                          <td className="p-1.5">{s.gap_delta}</td>
                          <td className="p-1.5">{s.p1_rate}</td>
                          <td className="p-1.5">{s.p2_rate}</td>
                          <td className="p-1.5">{Math.round(s.p1_apm)}</td>
                          <td className="p-1.5">{Math.round(s.p2_apm)}</td>
                          <td className="p-1.5">{s.is_burst ? "●" : "○"}</td>
                          <td className="p-1.5">{s.is_danger ? "⚠" : "○"}</td>
                          <td className="p-1.5">{s.is_combo ? `${Math.max(s.p1_combo_count, s.p2_combo_count)}` : "○"}</td>
                          <td className="p-1.5">{s.is_back_to_back ? "●" : "○"}</td>
                          <td className="p-1.5">{s.event || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </StageCard>

              <StageCard
                number={2}
                title="Drama Phase Detection"
                icon={<Activity className="w-4 h-4" />}
                summary={`Assigned phases: ${Object.entries(result.stats.phases).filter(([,c]) => c > 0).map(([p,c]) => `${p}(${c})`).join(", ")}`}
                expanded={expandedStages.has(2)}
                onToggle={() => toggleStage(2)}
              >
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-xs font-mono">
                    <thead className="sticky top-0 bg-muted">
                      <tr>
                        <th className="text-left p-1.5 font-medium">t</th>
                        <th className="text-left p-1.5 font-medium">phase</th>
                        <th className="text-left p-1.5 font-medium">intensity</th>
                        <th className="text-left p-1.5 font-medium">speak</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.stage2_drama.map((s) => (
                        <tr key={s.timestamp} className="border-t border-border/50">
                          <td className="p-1.5">{s.timestamp}</td>
                          <td className="p-1.5">
                            <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium border ${PHASE_COLORS[s.phase]}`}>
                              {s.phase}
                            </span>
                          </td>
                          <td className="p-1.5">
                            <div className="flex items-center gap-1.5">
                              <div className="w-12 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-foreground/70 rounded-full"
                                  style={{ width: `${s.intensity * 100}%` }}
                                />
                              </div>
                              <span>{s.intensity.toFixed(2)}</span>
                            </div>
                          </td>
                          <td className="p-1.5">{s.should_speak ? "✓" : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </StageCard>

              <StageCard
                number={3}
                title="Commentary Text Generation (Gemini LLM)"
                icon={<MessageSquare className="w-4 h-4" />}
                summary={`${result.stage3_commentary.length} lines — Caster: ${result.stage3_commentary.filter(l => l.speaker === "Caster").length}, Analyst: ${result.stage3_commentary.filter(l => l.speaker === "Analyst").length}`}
                expanded={expandedStages.has(3)}
                onToggle={() => toggleStage(3)}
              >
                <div className="max-h-80 overflow-auto space-y-2 p-1">
                  {result.stage3_commentary.map((line, i) => (
                    <div key={i} className="flex gap-3 p-2 rounded-md bg-muted/50 border border-border/50">
                      <div className="flex-shrink-0 text-xs font-mono text-muted-foreground w-8 pt-0.5">
                        {line.timestamp}s
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                            line.speaker === "Caster" 
                              ? "bg-blue-50 text-blue-700 border-blue-200" 
                              : "bg-purple-50 text-purple-700 border-purple-200"
                          }`}>
                            {line.speaker}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">{line.category}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border ${PHASE_COLORS[line.drama_phase]}`}>
                            {line.drama_phase}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed">{line.raw_text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </StageCard>

              <StageCard
                number={4}
                title={skipTTS ? "TTS Prompt Output (Audio Skipped)" : "TTS Prompt Output & Audio"}
                icon={<Mic className="w-4 h-4" />}
                summary={skipTTS ? `${result.stage4_output.length} TTS prompts ready (TTS generation skipped)` : `${result.stage4_output.length} TTS prompts — click play to synthesize audio`}
                expanded={expandedStages.has(4)}
                onToggle={() => toggleStage(4)}
                actions={
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={copyOutput} className="h-7 text-xs">
                      <Copy className="w-3 h-3 mr-1" /> Copy JSON
                    </Button>
                    <Button variant="outline" size="sm" onClick={downloadOutput} className="h-7 text-xs">
                      <Download className="w-3 h-3 mr-1" /> Download
                    </Button>
                  </div>
                }
              >
                <div className="max-h-96 overflow-auto space-y-2">
                  {result.stage4_output.map((segment, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 rounded-md bg-muted/50 border border-border/50">
                      <div className="flex-shrink-0 text-xs font-mono text-muted-foreground w-8 pt-1">
                        {segment.timestamp}s
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                            segment.speaker === "Caster" 
                              ? "bg-blue-50 text-blue-700 border-blue-200" 
                              : "bg-purple-50 text-purple-700 border-purple-200"
                          }`}>
                            {segment.speaker} ({segment.voice})
                          </span>
                          {segment.audio_tag && (
                            <span className="text-[10px] text-muted-foreground font-mono">{segment.audio_tag}</span>
                          )}
                        </div>
                        <p className="text-sm leading-relaxed mb-2">{segment.raw_text}</p>
                        {audioUrls[i] && (
                          <audio controls src={audioUrls[i]} className="w-full h-8 mt-1" />
                        )}
                      </div>
                      {!skipTTS && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-shrink-0 h-8 w-8 p-0"
                          onClick={() => generateAudio(i)}
                          disabled={playingIndex === i && generateTTSMutation.isPending}
                        >
                          {playingIndex === i && generateTTSMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </StageCard>
            </div>

            {/* Debug Panel */}
            <DebugPanel llmDebug={llmDebug} ttsDebug={ttsDebug} />
          </>
        )}
      </main>
    </div>
  );
}

// ============================================================
// Sub-components
// ============================================================

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card border border-border rounded-lg px-4 py-3">
      <p className="text-xs text-muted-foreground font-medium">{label}</p>
      <p className="text-lg font-semibold font-mono tracking-tight mt-0.5">{value}</p>
    </div>
  );
}

function StageCard({
  number,
  title,
  icon,
  summary,
  expanded,
  onToggle,
  children,
  actions,
}: {
  number: number;
  title: string;
  icon: React.ReactNode;
  summary: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div
        className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors"
        onClick={onToggle}
      >
        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-foreground text-background text-xs font-bold">
          {number}
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{title}</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
          </div>
          <p className="text-xs text-muted-foreground truncate">{summary}</p>
        </div>
        {actions && <div onClick={(e) => e.stopPropagation()}>{actions}</div>}
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        )}
      </div>
      {expanded && (
        <div className="border-t border-border px-4 py-3">
          {children}
        </div>
      )}
    </Card>
  );
}
