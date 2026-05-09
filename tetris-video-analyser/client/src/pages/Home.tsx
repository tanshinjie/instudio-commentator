import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Copy, Download, Play, Loader2, CheckCircle2, AlertCircle, Gamepad2, Zap, Target, TrendingUp } from "lucide-react";
import type { AnalysisResult, GameState } from "@shared/types";

function YouTubeUrlInput({ onSubmit, isLoading }: { onSubmit: (url: string) => void; isLoading: boolean }) {
  const [url, setUrl] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      toast.error("Please enter a YouTube URL");
      return;
    }
    onSubmit(url.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-3">
      <Input
        type="url"
        placeholder="https://www.youtube.com/watch?v=..."
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={isLoading}
        className="h-11 text-sm font-mono bg-background"
      />
      <Button type="submit" disabled={isLoading || !url.trim()} size="lg" className="h-11 px-6 shrink-0">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <>
            <Play className="h-4 w-4 mr-2" />
            Analyse
          </>
        )}
      </Button>
    </form>
  );
}

function LoadingState({ progress }: { progress: number }) {
  return (
    <Card className="border-dashed">
      <CardContent className="pt-8 pb-8">
        <div className="flex flex-col items-center gap-5">
          <div className="relative">
            <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
              <Loader2 className="h-6 w-6 text-primary animate-spin" />
            </div>
          </div>
          <div className="text-center space-y-1.5">
            <p className="text-sm font-medium text-foreground">Analysing video with Gemini AI</p>
            <p className="text-xs text-muted-foreground">
              Extracting granular per-second game state data — this may take 30-90 seconds
            </p>
          </div>
          <div className="w-full max-w-xs">
            <Progress value={progress} className="h-1.5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function SummaryStats({ gameStates }: { gameStates: GameState[] }) {
  const stats = useMemo(() => {
    if (gameStates.length === 0) return null;

    const lastState = gameStates[gameStates.length - 1];
    const p1TotalLines = lastState.p1.lines_sent;
    const p2TotalLines = lastState.p2.lines_sent;
    const p1TotalPieces = lastState.p1.pieces_placed;
    const p2TotalPieces = lastState.p2.pieces_placed;
    const duration = lastState.timestamp;

    const p1MaxApm = Math.max(...gameStates.map(s => s.p1.apm));
    const p2MaxApm = Math.max(...gameStates.map(s => s.p2.apm));

    const events = gameStates.filter(s => s.event !== null);
    const koCount = events.filter(s => s.event === "ko").length;
    const tetrisCount = events.filter(s => s.event === "tetris").length;
    const tSpinCount = events.filter(s => s.event === "t-spin").length;
    const spikeCount = events.filter(s => s.event === "spike").length;
    const pcCount = events.filter(s => s.event === "perfect_clear" || s.event === "all_clear").length;

    return {
      duration,
      p1TotalLines,
      p2TotalLines,
      p1TotalPieces,
      p2TotalPieces,
      p1MaxApm,
      p2MaxApm,
      koCount,
      tetrisCount,
      tSpinCount,
      spikeCount,
      pcCount,
      totalEvents: events.length,
    };
  }, [gameStates]);

  if (!stats) return null;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="rounded-lg border bg-card p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <TrendingUp className="h-3.5 w-3.5" />
          <span className="text-[11px] font-medium uppercase tracking-wide">Duration</span>
        </div>
        <p className="text-lg font-semibold tabular-nums">{stats.duration}s</p>
      </div>
      <div className="rounded-lg border bg-card p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Zap className="h-3.5 w-3.5" />
          <span className="text-[11px] font-medium uppercase tracking-wide">Lines (P1/P2)</span>
        </div>
        <p className="text-lg font-semibold tabular-nums">{stats.p1TotalLines} / {stats.p2TotalLines}</p>
      </div>
      <div className="rounded-lg border bg-card p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Target className="h-3.5 w-3.5" />
          <span className="text-[11px] font-medium uppercase tracking-wide">Peak APM</span>
        </div>
        <p className="text-lg font-semibold tabular-nums">{stats.p1MaxApm.toFixed(0)} / {stats.p2MaxApm.toFixed(0)}</p>
      </div>
      <div className="rounded-lg border bg-card p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Gamepad2 className="h-3.5 w-3.5" />
          <span className="text-[11px] font-medium uppercase tracking-wide">Events</span>
        </div>
        <p className="text-lg font-semibold tabular-nums">{stats.totalEvents}</p>
        <p className="text-[10px] text-muted-foreground">
          {stats.koCount > 0 && `${stats.koCount} KO `}
          {stats.tetrisCount > 0 && `${stats.tetrisCount} Tetris `}
          {stats.tSpinCount > 0 && `${stats.tSpinCount} T-Spin `}
          {stats.spikeCount > 0 && `${stats.spikeCount} Spike `}
          {stats.pcCount > 0 && `${stats.pcCount} PC`}
        </p>
      </div>
    </div>
  );
}

function TimelineView({ gameStates }: { gameStates: GameState[] }) {
  const eventStates = gameStates.filter(s => s.event !== null);

  if (eventStates.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-6">No events detected</p>;
  }

  return (
    <div className="space-y-1 max-h-[400px] overflow-auto">
      {eventStates.map((state, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-muted/50 transition-colors">
          <span className="text-xs font-mono text-muted-foreground w-10 shrink-0 tabular-nums">
            {state.timestamp}s
          </span>
          <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-primary/10 text-primary">
            {state.event}
          </span>
          <span className="text-xs text-muted-foreground ml-auto tabular-nums">
            P1: {state.p1.lines_sent}L {state.p1.board_height} | P2: {state.p2.lines_sent}L {state.p2.board_height}
          </span>
        </div>
      ))}
    </div>
  );
}

function ResultPanel({ result }: { result: AnalysisResult }) {
  const [copied, setCopied] = useState(false);
  const jsonString = JSON.stringify(result.gameStates, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      toast.success("JSON copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  };

  const handleDownload = () => {
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tetris-analysis-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("JSON file downloaded");
  };

  return (
    <div className="space-y-4">
      {/* Summary Stats */}
      <SummaryStats gameStates={result.gameStates} />

      {/* Main Output Card */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-green-50 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
              </div>
              <div>
                <CardTitle className="text-base">Analysis Complete</CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  {result.gameStates.length} frames &middot; {result.duration}s duration &middot; {result.gameStates.filter(s => s.event !== null).length} events
                </CardDescription>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleCopy} className="h-8 text-xs">
                {copied ? (
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-green-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button variant="outline" size="sm" onClick={handleDownload} className="h-8 text-xs">
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Download
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="timeline" className="w-full">
            <TabsList className="mb-3">
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="json">Raw JSON</TabsTrigger>
            </TabsList>
            <TabsContent value="timeline">
              <TimelineView gameStates={result.gameStates} />
            </TabsContent>
            <TabsContent value="json">
              <div className="relative rounded-lg border bg-muted/30 overflow-hidden">
                <div className="overflow-auto max-h-[480px]">
                  <pre className="p-4 text-xs leading-relaxed font-mono text-foreground/90">
                    <code>{jsonString}</code>
                  </pre>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

function ErrorState({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <Card className="border-destructive/30 bg-destructive/5">
      <CardContent className="pt-6 pb-6">
        <div className="flex items-start gap-4">
          <div className="h-9 w-9 rounded-lg bg-destructive/10 flex items-center justify-center shrink-0">
            <AlertCircle className="h-4.5 w-4.5 text-destructive" />
          </div>
          <div className="flex-1 space-y-2">
            <p className="text-sm font-medium text-foreground">Analysis Failed</p>
            <p className="text-xs text-muted-foreground leading-relaxed">{error}</p>
            <Button variant="outline" size="sm" onClick={onRetry} className="mt-3 h-8 text-xs">
              Try Again
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Home() {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const analyseMutation = trpc.analysis.analyse.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setError(null);
      setProgress(100);
    },
    onError: (err) => {
      setError(err.message || "An unexpected error occurred. Please try again.");
      setResult(null);
      setProgress(0);
    },
  });

  const handleSubmit = (url: string) => {
    setResult(null);
    setError(null);
    setProgress(0);

    // Simulate progress for UX
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) {
          clearInterval(interval);
          return 90;
        }
        return prev + Math.random() * 6;
      });
    }, 2000);

    analyseMutation.mutate(
      { youtubeUrl: url },
      {
        onSettled: () => {
          clearInterval(interval);
        },
      }
    );
  };

  const handleRetry = () => {
    setError(null);
    setProgress(0);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b bg-background/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="container flex items-center h-14">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-primary flex items-center justify-center">
              <Gamepad2 className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="text-sm font-semibold tracking-tight">Tetris Video Analyser</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 py-12">
        <div className="container max-w-3xl mx-auto space-y-8">
          {/* Hero Section */}
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              Analyse Tetris Gameplay
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-lg">
              Paste a YouTube URL of a Tetris 1v1 match. Gemini AI extracts granular per-second
              game state data including attack types, combos, APM, and piece counts.
            </p>
          </div>

          {/* URL Input */}
          <Card>
            <CardContent className="pt-6">
              <YouTubeUrlInput onSubmit={handleSubmit} isLoading={analyseMutation.isPending} />
            </CardContent>
          </Card>

          {/* States */}
          {analyseMutation.isPending && <LoadingState progress={progress} />}
          {error && <ErrorState error={error} onRetry={handleRetry} />}
          {result && <ResultPanel result={result} />}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t py-4">
        <div className="container">
          <p className="text-xs text-muted-foreground text-center">
            Powered by Gemini AI &middot; Structured output for Commentary Arc Engine
          </p>
        </div>
      </footer>
    </div>
  );
}
