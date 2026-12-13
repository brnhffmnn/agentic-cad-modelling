---
name: cad-design-interview
description: >-
  Use this skill whenever the user describes a rough 3D model idea and key design details
  still need clarification before building, when the user wants to refine or adjust details
  during a Three.js preview, or when Interview Mode is requested.
---

# CAD Design Interview Mode

This skill structures targeted clarification of engineering details—both **before the initial build** (after a rough part idea) and **iteratively during the Three.js preview**.

## Core Rules for Both Modes

1. **Always Speak the User's Language**: Conduct every interview round, all `ask_question` prompts and options, and the summary specification in the language the user used.
2. **Never Re-Ask Answered Details**: Inspect the user's prompt (or existing `models/<name>/model.py` + `.meta.json`) first and skip anything already decided.
3. **Compact Rounds (1–4 Questions per Round)**:
   - Use `ask_question` with clear `(Recommended)` default options for structural choices (fastener type, fit clearance, material, refinement areas).
   - Group missing numeric dimensions in millimeters cleanly in text when free-form numbers are needed.
4. **Respect Fast-Track Requests**: If the user says *"use defaults"*, *"just start"*, or similar, state your assumptions briefly and proceed straight to building.
5. **Research Standard Dimensions First**: For well-known hardware (e.g., Raspberry Pi, power supplies, VESA, DIN rails), use `cad-researcher` / `search_web` rather than asking the user for public datasheet specs.

---

## Mode 1: Initial Design Interview (After Rough Idea)

Trigger this mode whenever a new part idea is still rough, before writing `models/<name>/model.py`.

### Checklist (Ask Only Missing, Relevant Items)

1. **Geometry, Dimensions & Reference (`imports/`)**:
   - Outer dimensions or mating object size (`L × W × H` in mm), or an existing reference file in `imports/`.
   - Required **fit clearance** for mating/sliding/press parts:
     - Snug / Press fit (`0.15 mm`)
     - Sliding fit (`0.30 mm`, default)
     - Loose / Hinge fit (`0.45 mm`)
2. **Fasteners & Interfaces**:
   - Screw size (`M3`, `M4`, `M5`, `M6`, or fastener-free) and mounting style (clearance hole, counterbore/countersink, hex nut pocket, heat-set insert, snap clip).
   - Number and location of mounting points.
3. **Loads, Printing & Material**:
   - Load direction and filament (`PLA`, `PETG`, `ABS/ASA`) — determines wall thickness (`>= 1.6 mm` to `4.0 mm`) and gussets.
   - Printer build volume (`Standard FDM 220×220×250` vs. `Bambu 256³`) and support preference (strictly support-free vs. supports acceptable).
4. **Extra Features & Onshape Target**:
   - Cutouts for cables, connectors, airflow, or edge finishes (chamfers/fillets).
   - Single part vs. multi-part assembly (`Compound` with labeled parts for Onshape, plus `build_assembly` / `view_mode` for the Assembly viewer).
5. **Desired Live Parameters**:
   - Which dimensions/options should be exposed as live `Params` sliders in the Three.js Studio?

### End of Mode 1: Design Brief

Summarize agreed decisions concisely before building:
- **Model name & purpose**
- **Key dimensions & tolerances**
- **Fasteners & DfAM strategy** (print orientation, wall thickness, chamfers/teardrops)
- **Exposed live parameters (`Params`)**

Then proceed directly via `parametric-cad-build123d` / `cad-modeler` to implement, build, and preview in Three.js.

---

## Mode 2: Preview Interview (During Three.js Preview)

Use this mode right after presenting a preview at `http://127.0.0.1:3456` or when the user wants to tweak details interactively.

### Workflow

1. **Summarize Current State**: Briefly state actual dimensions, validation status (`PASS`/`WARN`), and any visual findings from Three.js (overhang heatmap zones, bed contact area, wall thickness).
2. **Targeted Refinement Prompt (`ask_question`)**:
   - Ask (multi-select, in the user's language) which areas to refine, e.g.:
     - `Proportions, wall thickness, or fit clearance`
     - `Fasteners, holes, or heat-set inserts`
     - `Cutouts, cable channels, or ventilation`
     - `Strength & printability (ribs/gussets, overhangs, orientation)`
     - `Edge finishes (chamfers/fillets) or additional live sliders`
     - `Looks good — ready for export / Onshape`
   - If changes are selected, ask for missing exact values in one concise round (or apply them directly if already stated).
3. **Apply & Refresh Preview**:
   - Update `models/<name>/model.py` (and `params.json` if defaults changed).
   - Run `uv run python scripts/cad_cli.py build <name>` and check status, dimensions, and STEP roundtrip.
   - Direct the user to the refreshed Three.js preview (`http://127.0.0.1:3456`) and offer another Preview Interview round until approved.
