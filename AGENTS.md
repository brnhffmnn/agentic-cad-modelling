# 3D CAD & Print Studio — Project Rules

This project is a parametric CAD & 3D-printing studio built with **build123d** (OpenCASCADE B-Rep), automated **DfAM validation**, clean **STEP export** for Onshape, and an interactive **Three.js** web viewer.

## 1. Language & Localization

- **Repository Default Language**: All code, documentation, skills, CLI output, and the base viewer locale (`viewer/public/locales/en.json`) are maintained in **English**.
- **User Language First**: Users may write in any language. Always respond, run design interviews (`ask_question` prompts and options), and summarize results in **the user's language**.
- **Pre-Launch Viewer Localization**: Before launching or opening the Three.js viewer for a user whose language is not English:
  1. Check if `viewer/public/locales/<lang>.json` exists (using ISO 639-1 code such as `de`, `fr`, `es`, `ja`).
  2. If missing, create `viewer/public/locales/<lang>.json` by translating every key from `viewer/public/locales/en.json` into the user's language (preserving `{placeholder}` tokens).
  3. Write `{"defaultLocale": "<lang>"}` to `viewer/public/locales/config.json` (gitignored) so the viewer opens directly in the user's language.

## 2. Directory Structure & Toolchain

- **Python Environment**: Always run `uv run python ...` from the project root (Python 3.12 + `build123d` + `trimesh` + `pydantic`). Do not invoke system Python directly.
- **`cad_lib/`**: Shared CAD, DfAM, registry, import, validation, and export library.
- **`imports/<name>/`**: Read-only folder for external reference models (`.step`/`.stp` preferred; `.3mf`/`.stl` for dimension measurement). Load external files in `models/<name>/model.py` via `load_import_step()` or `inspect_import()`; never overwrite originals.
- **`models/<name>/model.py`**: Every parametric part defines `METADATA: dict`, `class Params(BaseModel)` (with `Field` bounds & descriptions), and `def build(params: Params) -> bd.Part | bd.Compound` (plus optional `build_assembly(params)` or a `view_mode` enum for multi-part assembly previews).
- **`models/<name>/params.json`**: Default parameter set for the model.
- **`scripts/cad_cli.py`**: Central CLI (`list`, `schema`, `build`, `validate`, `new`, `imports`, `inspect-import`).
- **`exports/<name>/`**: Generated artifacts (`.step`, `.stl`, `.3mf`, `.glb`, `.meta.json`) + `exports/manifest.json` (gitignored).
- **`viewer/`**: Local Three.js CAD Studio server (`node viewer/server.mjs`, port `3456`) with JSON locale support under `viewer/public/locales/`.

## 3. Mandatory Workflow for New or Modified 3D Models

1. **Interview Mode & Requirements (`cad-design-interview`)**:
   - After a rough idea, enter the **Initial Design Interview** (`cad-design-interview` skill) and clarify only missing, design-critical details (dimensions in mm, clearances, fasteners M2–M6 / heat-set inserts, load direction, material, build volume, live parameters, Onshape target) in 1–4 concise questions via `ask_question` in the user's language.
   - Never re-ask already specified values; if the user asks to use defaults / just start, state assumptions briefly and build right away.
2. **Design Parametrically in `build123d`**:
   - Define all key dimensions as Pydantic `Params` with safe `ge`/`le` bounds.
   - Use `align_to_bed(part)` so `min Z == 0.0 mm` rests cleanly on the print bed.
   - Always generate valid B-Rep solids (`is_valid == True`, `solids >= 1`); never use mesh hacks for primary CAD geometry.
3. **DfAM Baseline Rules (FDM 0.4 mm Nozzle)**:
   - Keep wall thicknesses as multiples of nozzle width (minimum `1.2–1.6 mm` functional).
   - Model explicit fit clearances (`0.15 mm` snug, `0.30 mm` sliding, `0.45 mm` loose).
   - Never place rounded fillets on the bottom bed edge (`Z=0`): use a `45°` `chamfer` to prevent elephant's foot.
   - Avoid overhangs `> 45°` or handle them via chamfers, gussets, or `teardrop_sketch`.
4. **Build & Validate**:
   - Run `uv run python scripts/cad_cli.py build <name>`.
   - Verify `status == "pass"` (or documented `warn` with zero `fail`), `step_roundtrip == True`, and `watertight == True`.
5. **Localize, Auto-Launch Built-In Browser & Preview Interview**:
   - Ensure the viewer locale matches the user's language (`viewer/public/locales/<lang>.json` + `config.json`), start `node viewer/server.mjs` in the background if not already running (the user should never have to launch it manually), and open `http://127.0.0.1:3456` in **Antigravity's built-in browser** via the `browser` subagent to inspect orientation, scale, 3D dimensions, overhang heatmap, assembly view, and parameter regeneration.
   - Offer the **Preview Interview (`cad-design-interview`)** to refine proportions, holes, cutouts, ribs, overhangs, or live parameters, rebuild, and refresh the preview.
6. **Deliver**:
   - Provide paths to `.step` (Onshape), `.3mf`/`.stl` (slicer), and the Three.js preview link in the user's language.
