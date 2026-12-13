---
name: threejs-cad-preview
description: >-
  Use this skill when launching, inspecting, debugging, or extending the local Three.js
  CAD Studio web viewer (`viewer/`), or when visually verifying a 3D model design.
---

# Three.js CAD Studio Preview

The local CAD Studio (`viewer/`) renders parametric models interactively in the browser (`http://127.0.0.1:3456`)—completely offline with no external CDN.

## Pre-Launch Viewer Localization (Required for Non-English Users)

The repository ships with English (`viewer/public/locales/en.json`). Before starting or opening the viewer for a user whose language is not English (e.g., `de`, `fr`, `es`, `ja`):

1. Check whether `viewer/public/locales/<lang>.json` already exists.
2. If missing, read `viewer/public/locales/en.json` and create `viewer/public/locales/<lang>.json` by translating every value into the user's language (preserving all `{placeholder}` tokens and JSON structure).
3. Write `{"defaultLocale": "<lang>"}` to `viewer/public/locales/config.json` (both `<lang>.json` and `config.json` are gitignored) so the viewer starts directly in the user's language.

## Starting the Viewer (Agent-Managed by Default)

In the standard workflow, **the agent starts the viewer automatically** in the background (so the user does not need to launch it manually) via `run_command` (`IsDaemon: true`, `WaitMsBeforeAsync: 1000`):

```powershell
node "c:\Users\Brian\3D Objects\viewer\server.mjs"
```
If port `3456` is already active, reuse the running server. Users may also launch the command manually if they want to run the viewer standalone.

## Architecture

- `viewer/server.mjs`: Static server for `viewer/public/`, `/vendor/three/` (`node_modules/three`), and `/exports/`, plus API:
  - `GET /api/locales` — lists available translations under `viewer/public/locales/` and returns `defaultLocale`
  - `GET /api/models` — lists models with schema, print metadata, and optional assembly metadata
  - `GET /api/models/:name/schema` — returns Pydantic JSON schema and `assembly` capability
  - `POST /api/build` — builds a model synchronously via `cad_cli.py build`
  - `POST /api/build-stream` — NDJSON streaming build with live `[PROGRESS]` updates and optional `--assembly`
- `viewer/public/app.js`: Three.js viewport (`1 unit = 1 mm`, `Y-up`, `220×220 mm` print bed or auto-sized assembly grid at `Y=0`):
  - **Progress Overlay**: Centered card with spinner, progress bar, stage label, and elapsed timer during startup, model switches, and builds.
  - **Print Plate / Assembly Switcher**: Toggles between printable parts and assembled previews (`*.assembly.glb`) without overwriting printable exports.
  - **Display Modes**: `Shaded + Edges`, `Wireframe`, `X-Ray`, `Overhang Heatmap` (marks `>45°` amber and `>55°` red).
  - **3D Dimensions & Measure Tool (`M`)**: Toggleable `X/Y/Z` bounding dimensions plus **Point** (vertex snap + `ΔX / ΔY / ΔZ`), **Edge** (length or circle `Ø/R`), and **Face** (`W × H mm`, area `mm²`, or cylinder `Ø × L`) measurement modes.
  - **Section Clipping (`X/Y/Z`)** and camera presets (`Iso`, `Front`, `Right`, `Top`, `Back`, `Bottom`, `Center`).

## Visual Verification by the Agent

1. Ensure the viewer locale is prepared for the user's language and the server is running on port `3456`.
2. Delegate to the `browser` subagent (`Model: "flash"`) to open `http://127.0.0.1:3456` and inspect:
   - Model rests cleanly on the bed (`Y >= 0`), scale matches the grid, and `X/Y/Z` dimension labels are clear.
   - Zero WebGL or console errors.
   - Parameter changes + Rebuild reload the updated GLB cleanly.

## Preview Interview (Iterative Detail Refinement)

After or during visual inspection in Three.js, use the `cad-design-interview` skill (Mode 2: Preview Interview) to ask targeted refinement questions in the user's language (wall thickness, overhang heatmap zones, holes/cutouts, edge finishes, or extra `Params` sliders). After each confirmed change, update `models/<name>/model.py`, run `uv run python scripts/cad_cli.py build <name>`, and refresh the viewer preview.
