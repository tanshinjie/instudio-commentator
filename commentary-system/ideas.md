# Commentary Generation System - Design Ideas

## Context
Internal tool for processing Tetris game state JSON through a 5-stage commentary pipeline. The user is a software engineer who prefers functional, simple designs following shadcn/Vercel style. Light theme default.

---

<response>
<text>
## Idea 1: Broadcast Control Room

**Design Movement**: Industrial Control Panel / Mission Control aesthetic
**Core Principles**: Dense information display, real-time monitoring feel, stage-by-stage progression, data-first layout
**Color Philosophy**: Neutral grays with accent colors per pipeline stage — blue for ingestion, amber for drama detection, green for text gen, purple for TTS construction, red for output. The colors serve as wayfinding, not decoration.
**Layout Paradigm**: Horizontal pipeline strip at top showing flow, with a main workspace below that shows the currently selected stage's details. Left sidebar for file upload and configuration.
**Signature Elements**: (1) Pipeline progress bar with stage indicators that fill as processing completes (2) Monospace code blocks for JSON input/output with syntax highlighting
**Interaction Philosophy**: Upload → Process → Inspect. Each stage can be expanded to show intermediate results. Click any stage node to drill into its output.
**Animation**: Subtle pulse on active processing stage, smooth accordion expansion for stage details, data flowing left-to-right through pipeline indicators.
**Typography System**: JetBrains Mono for code/data, Inter for UI labels and descriptions. Clear hierarchy through weight (600 for headers, 400 for body).
</text>
<probability>0.07</probability>
</response>

<response>
<text>
## Idea 2: Timeline Editor

**Design Movement**: Video/Audio editing software (Premiere Pro, Logic Pro) — timeline-centric
**Core Principles**: Temporal visualization as primary interface, commentary segments as blocks on a timeline, game state as a scrollable waveform-like display
**Color Philosophy**: Dark-on-light with high contrast data visualization. Warm neutrals (stone/slate) for chrome, saturated colors only for data — intensity mapped to a heat gradient from cool blue to hot orange/red.
**Layout Paradigm**: Full-width timeline at bottom (like a video editor), stage inspector panels above. The timeline IS the output — each commentary segment rendered as a colored block at its timestamp position.
**Signature Elements**: (1) Zoomable timeline with intensity heatmap (2) Hoverable commentary blocks showing TTS prompt preview
**Interaction Philosophy**: Upload JSON → see the entire match visualized as a timeline. Hover/click segments to inspect. The timeline tells the story of the match's drama arc.
**Animation**: Timeline scrubbing with smooth interpolation, segments appearing sequentially during processing, intensity bars animating up as drama builds.
**Typography System**: SF Mono for timestamps and data, system-ui stack for interface. Small caps for stage labels.
</text>
<probability>0.05</probability>
</response>

<response>
<text>
## Idea 3: Minimal Pipeline Tool

**Design Movement**: Vercel/Linear-inspired developer tool — clean, functional, no-nonsense
**Core Principles**: Upload-and-go simplicity, progressive disclosure of complexity, copy-paste friendly outputs, keyboard-first
**Color Philosophy**: Near-white background (#FAFAFA), pure black text, single accent (blue-600) for interactive elements. Borders are light gray. No gradients. Color used only for status: green=success, amber=processing, red=error.
**Layout Paradigm**: Single column, top-to-bottom flow. Upload area at top, processing stages as collapsible cards below, final output at bottom with copy/download buttons. No sidebar — everything flows vertically.
**Signature Elements**: (1) Drag-and-drop upload zone with clear file format hint (2) Collapsible stage cards with summary stats (e.g., "12 commentary lines generated, 3 CLIMAX moments detected")
**Interaction Philosophy**: Drop file → watch stages complete → copy output. Minimal clicks. Each stage shows a one-line summary when collapsed, full data when expanded.
**Animation**: Minimal — loading spinners on active stages, checkmarks appearing on completion. No decorative motion.
**Typography System**: Geist Sans for UI, Geist Mono for code blocks. Clean, modern, highly legible at small sizes.
</text>
<probability>0.08</probability>
</response>
