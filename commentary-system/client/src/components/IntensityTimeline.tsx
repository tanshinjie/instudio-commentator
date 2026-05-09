import { type DramaState, type DramaPhase } from "@/lib/commentary-engine";

const PHASE_COLORS: Record<DramaPhase, string> = {
  OPENING: "#94a3b8",
  BUILDUP: "#f59e0b",
  ARMS_RACE: "#3b82f6",
  CLIMAX: "#ef4444",
  RESOLUTION: "#22c55e",
};

interface IntensityTimelineProps {
  dramaStates: DramaState[];
}

export function IntensityTimeline({ dramaStates }: IntensityTimelineProps) {
  if (dramaStates.length === 0) return null;

  const maxTimestamp = dramaStates[dramaStates.length - 1].timestamp;
  const height = 48;
  const width = 100; // percentage

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Intensity Timeline</span>
        <span className="text-[10px] text-muted-foreground font-mono">{maxTimestamp}s</span>
      </div>
      <div className="relative w-full h-12 bg-muted/50 rounded-md border border-border/50 overflow-hidden">
        {/* Bars */}
        <svg
          viewBox={`0 0 ${maxTimestamp} 1`}
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
        >
          {dramaStates.map((state, i) => {
            const nextState = dramaStates[i + 1];
            const barWidth = nextState ? nextState.timestamp - state.timestamp : 1;
            return (
              <rect
                key={state.timestamp}
                x={state.timestamp}
                y={1 - state.intensity}
                width={Math.max(barWidth, 0.5)}
                height={state.intensity}
                fill={PHASE_COLORS[state.phase]}
                opacity={0.8}
              />
            );
          })}
        </svg>
        {/* Speak markers */}
        <svg
          viewBox={`0 0 ${maxTimestamp} 1`}
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
        >
          {dramaStates
            .filter((s) => s.should_speak)
            .map((state) => (
              <line
                key={`speak-${state.timestamp}`}
                x1={state.timestamp}
                x2={state.timestamp}
                y1={0}
                y2={1}
                stroke="currentColor"
                strokeWidth={0.3}
                opacity={0.3}
              />
            ))}
        </svg>
      </div>
      {/* Legend */}
      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
        {(Object.entries(PHASE_COLORS) as [DramaPhase, string][]).map(([phase, color]) => (
          <div key={phase} className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: color }} />
            <span className="text-[10px] text-muted-foreground">{phase}</span>
          </div>
        ))}
        <div className="flex items-center gap-1 ml-2">
          <div className="w-3 h-px bg-foreground/30" />
          <span className="text-[10px] text-muted-foreground">speak</span>
        </div>
      </div>
    </div>
  );
}
