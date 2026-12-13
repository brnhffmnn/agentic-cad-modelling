# 3D CAD & Print Studio

An AI-controlled parametric CAD & 3D-printing studio built with **build123d** (OpenCASCADE B-Rep), automated **DfAM validation**, clean **STEP export** for Onshape, and an interactive **Three.js** web viewer.

You do not need to write code or run terminal commands yourself: **the AI agent controls the entire pipeline**. You simply chat with the agent in plain language to design and refine parts, and inspect them in the **Three.js viewer**, which the agent automatically starts and opens in **Antigravity's built-in browser** at the right moment in the workflow.

![3D CAD & Print Studio — Three.js Preview](docs/viewer-preview.png)

> [!IMPORTANT]
> **Built on Google Antigravity**: This project was built on and relies on **Google Antigravity**—specifically its `.agents/plugins/` workspace plugin discovery, progressive-disclosure `SKILL.md` skills, specialized subagents (`cad-modeler`, `dfam-reviewer`, `cad-researcher`), interactive `ask_question` design interviews, and **Antigravity's built-in `browser`** for automatic Three.js visual inspection.
>
> While you are always free to run the underlying Python CAD server/CLI (`scripts/cad_cli.py`) and Three.js viewer (`viewer/`) manually, **other AI coding harnesses or agents may not natively discover the plugin, subagents, interview prompts, or built-in browser flow—so the end-to-end AI experience may not work as well outside Antigravity.**

---

## How to Use This Tool (Agent-Driven Workflow)

In normal day-to-day use, you interact only through **chat prompts** and the **Three.js viewer**:

### 1. Describe Your Idea in Any Language
Open this workspace in **Antigravity** and describe the part you want in English, German, French, or any other language. The agent always responds, runs interviews, and localizes the viewer in your language.

Example prompt:
> *"Design a U-shaped wall mount for a power supply (52 × 31 × 110 mm) with 0.3 mm sliding clearance, 3.2 mm walls, and two M4 countersunk mounting holes."*

### 2. Answer the Guided Design Interview (`cad-design-interview`)
After your rough idea, the agent enters the **Initial Design Interview** and asks 1–4 focused questions (`ask_question`) to clarify only missing, design-critical details:
- Dimensions and mating clearances (`0.15 mm` snug, `0.30 mm` sliding, `0.45 mm` loose)
- Fasteners (`M2–M6` clearance holes, counterbores, hex nut pockets, or heat-set inserts)
- Filament (`PLA`, `PETG`, `ABS`), load direction, wall thickness, and printer build volume (`220×220×250` or `256³`)
- Which parameters should be exposed as live sliders in the viewer

*Fast track:* Tell the agent **"use defaults"** or **"just start"** at any time to skip extra questions and build right away.

### 3. Automatic Parametric Build & DfAM / Onshape Validation
Once details are settled, the agent creates the parametric `build123d` model (`models/<name>/model.py` + `params.json`), builds it, exports `.step`, `.3mf`, `.stl`, and `.glb`, and automatically validates:
- **Onshape CAD readiness**: valid closed B-Rep solids (`is_valid == True`) and STEP roundtrip fidelity (`< 0.5%` volume deviation)
- **3D-printing DfAM**: watertight mesh, `Z=0` bed contact, 45° bottom chamfers (no bottom fillets), overhang area (`> 45°`), and estimated filament weight

### 4. Automatic Preview in Antigravity's Built-in Browser
At the preview step, **you do not need to start any server manually**:
1. If your language is not English, the agent automatically generates `viewer/public/locales/<lang>.json` + `config.json` before launch so the viewer opens in your language.
2. The agent starts `viewer/server.mjs` in the background (port `3456`) and opens `http://127.0.0.1:3456` in **Antigravity's built-in browser** (and visually inspects the render itself first).

Inside the Three.js viewer you can:
- Adjust **live parameter sliders** on the left and click **Rebuild** (with a real-time streaming progress overlay)
- Switch between **Print Plate** and **Assembly** views for multi-part models (`build_assembly()` or `view_mode`) on an auto-sized floor grid without overwriting printable exports
- Inspect printability via **Shaded + Edges**, **Wireframe**, **X-Ray**, **Overhang Heatmap** (`45–55°` amber / `>55°` red), and **Section View (`X/Y/Z`)**
- Check **3D Dimensions (`X/Y/Z`)** or press **`M`** to measure **Point** (vertex snap + `ΔX / ΔY / ΔZ`), **Edge** (length or hole `Ø/R`), and **Face** (oriented `W × H mm`, area `mm²`, or cylinder `Ø × L`)
- Switch viewer UI languages anytime from the topbar **Language** dropdown

### 5. Iterate via Prompts or Preview Interview
While looking at the model in the viewer, simply tell the agent what to change (or use the guided **Preview Interview**) to refine proportions, cutouts, ribs, overhangs, or edge finishes. The agent updates the CAD code, rebuilds, and refreshes the preview.

### 6. Adapt External Reference Models (`imports/`, Optional)
To modify or mate against an existing part, drop `.step`/`.stp` (preferred) or `.3mf`/`.stl` files into `imports/<name>/` and mention them in your prompt. The agent measures them and integrates them read-only into your parametric model.

### 7. Print or Continue Editing in Onshape
When satisfied, download the finished files straight from the right sidebar of the viewer (or from `exports/<name>/`):
- **3D Printing**: Download `.3mf` (recommended) or `.stl` and open in PrusaSlicer, OrcaSlicer, or Bambu Studio.
- **Onshape**: Download `.step`, click **`+` → `Import...`** in Onshape (Unit: **Millimeter**), and continue with **Move Face**, **Delete Face**, **Modify Fillet**, or **Mixed Modeling** directly on the exact B-Rep solid.

---

## One-Time Environment Setup

Requires **Python 3.12** managed via [`uv`](https://docs.astral.sh/uv/) and **Node.js 18+**. (You can run these commands once yourself or ask the agent to install dependencies on first run.)

```powershell
# Install Python CAD & validation dependencies (build123d, trimesh, pydantic, numpy)
uv sync --python 3.12

# Install Three.js frontend dependency
npm --prefix viewer install
```

---

## Manual / Standalone Usage (Optional)

Although the project is designed to be driven by the Antigravity agent, the Python CAD CLI, backend server, and Three.js viewer frontend all work standalone if you ever want to run or script them manually:

```powershell
# List available parametric models
uv run python scripts/cad_cli.py list

# Build, export, and validate the included example model
uv run python scripts/cad_cli.py build mounting_bracket

# Build with custom parameter overrides
uv run python scripts/cad_cli.py build mounting_bracket --set width_mm=60 --set hole_size=M5

# Scaffold a new parametric model template
uv run python scripts/cad_cli.py new my_enclosure --title "My Enclosure"

# List and measure external reference files under imports/
uv run python scripts/cad_cli.py imports
uv run python scripts/cad_cli.py inspect-import my_part/original.step

# Start the Three.js viewer server manually (open http://127.0.0.1:3456 in any browser)
node viewer/server.mjs
```

---

## Directory Structure

- `cad_lib/` — Core library: DfAM profiles & metric fasteners (`dfam.py`), import helpers (`imports.py`), model registry (`registry.py`), B-Rep/STEP/mesh validator (`validate.py`), multi-format exporter (`export.py`)
- `imports/` — Read-only drop zone for external reference files (`.step`/`.stp`, `.3mf`/`.stl`; contents gitignored except `imports/README.md`)
- `models/` — Parametric models (`model.py` with Pydantic `Params` + `build()` and `params.json`; includes `models/mounting_bracket/` example, user models gitignored)
- `exports/` — Generated `.step`, `.3mf`, `.stl`, `.glb`, and `.meta.json` artifacts (gitignored)
- `scripts/cad_cli.py` — Standalone Python CLI for building, validating, scaffolding, and inspecting imports
- `viewer/` — Local Node.js + Three.js CAD Studio (`http://127.0.0.1:3456`) with JSON localization in `viewer/public/locales/`
- `docs/` — Documentation assets (including `docs/viewer-preview.png`)
- `.agents/plugins/cad-studio/` — Antigravity plugin bundling skills (`cad-design-interview`, `parametric-cad-build123d`, `dfam-3d-printing`, `onshape-step-workflow`, `threejs-cad-preview`) and subagents (`cad-modeler`, `dfam-reviewer`, `cad-researcher`)
