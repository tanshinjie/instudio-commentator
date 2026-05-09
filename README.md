# Virtual Game Commentary Studio

AI-powered in-studio game commentary show featuring virtual characters — think Kevin Hart and Snoop Dogg at the Olympics, but with animated characters from Zootopia hosting the desk.

## What It Does

Produces a studio-style commentary video for game replays, structured as a show:

1. **Intro segment** — The virtual host opens the show, sets the stage, and introduces the game
2. **Replay segment** — Cuts to the actual game replay footage
3. **Post-game commentary** — The host returns to break down highlights, share reactions, and wrap up

## Project Structure

| Module | Description |
|--------|-------------|
| `tetris-video-analyser/` | Analyzes Tetris 1v1 replay videos (via YouTube URL) and extracts a second-by-second game state timeline |
| `commentary-system/` | Generates commentary scripts and TTS audio for the studio host segments |
| `veo-commentary-generator/` | Generates animated studio video segments using Veo 3.1 and concatenates the final show |

## AI Models

This project is built on **Google Gemini** models across the full pipeline:

- **Gemini 2.5 Flash** — Video understanding for game state extraction, and commentary script generation
- **Gemini 2.5 Flash TTS** — Voice synthesis for the virtual hosts
- **Veo 3.1 Fast** — Generating the animated studio video segments (Pixar-style 3D characters)
- **ElevenLabs** — Fallback TTS provider

## Why I Built This

Studio sports shows are entertaining because of the personalities behind the desk. But what if you could get that same energy for *any* game replay, on demand, with characters you love?

This project explores that idea — turning raw game replays into produced studio shows where virtual hosts introduce the game, let you watch the action, and then come back to break it all down.

## Who Is It For

- Gamers who want entertaining recaps of their matches
- Content creators looking for a new format for game highlights
- Anyone who ever wished their favorite animated character could commentate their gameplay

## Why Judges Should Pay Attention

- **Novel format**: A full studio show — not just commentary over gameplay, but a produced broadcast with intro, replay, and post-game discussion
- **End-to-end AI**: Gemini models handle video analysis, script writing, voice synthesis, and animated video generation
- **Fun factor**: It turns any game replay into a show you'd actually want to watch
