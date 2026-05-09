# Project TODO

- [x] YouTube URL input form with validation and submit button
- [x] Server-side video analysis using Gemini AI (invokeLLM) with video_analyser_spec prompt
- [x] GameState JSON output: timestamp, p1_lines_sent, p2_lines_sent, p1_board_height, p2_board_height, event
- [x] Formatted, copyable output panel for JSON results
- [x] Downloadable JSON output
- [x] Loading state with progress indicator during Gemini processing
- [x] Error handling for invalid URLs, unsupported videos, API failures
- [x] Elegant, polished, visually flawless UI design (light theme)
- [x] Expand GameState schema with: attack_type, combo_count, back_to_back, pieces_placed, apm fields per player
- [x] Add more event types: perfect_clear, all_clear, back_to_back_break, spike, downstack
- [x] Enhance the Gemini prompt to extract granular per-second data
- [x] Update response_format JSON schema in backend to match new fields
- [x] Update frontend output panel to display richer data clearly
- [x] Update tests for expanded schema
- [x] Enforce that the last GameState always has event: "match_end"
- [x] Add game_start event type and enforce it as the first non-countdown event
