---
name: parametric-cad-build123d
description: >-
  Use this skill when creating, modifying, or debugging parametric 3D CAD models in Python
  using build123d (`models/<name>/model.py`), exporting STEP/3MF/STL/GLB via `scripts/cad_cli.py`,
  or extending `cad_lib/`.
---

# Parametric CAD with build123d

Create clean, parametric B-Rep models with `build123d` suitable for both FDM 3D printing and downstream editing in Onshape.

## Model Contract (`models/<name>/model.py`)

Every model lives in `models/<name>/model.py` and must define:

1. `METADATA: dict` (`title`, `description`, `category`, optional `notes`).
2. `class Params(BaseModel)` (Pydantic v2) using `Field(default, ge=..., le=..., description=...)` for all design parameters.
3. `def build(params: Params) -> bd.Part | bd.Compound`.
4. Optional for multi-part assemblies: `def build_assembly(params: Params) -> bd.Compound` or a `view_mode: Literal[..., "assembly_preview", ...]` field in `Params` so the Three.js viewer's **Assembly** toggle can build and display the assembled model (`--assembly` → `*.assembly.glb`).

## Step-by-Step Workflow

1. **Scaffold a new model** (or edit an existing one):
   ```powershell
   uv run python scripts/cad_cli.py new my_part --title "My Part"
   ```
2. **Construct geometry**:
   - Prefer `with bd.BuildPart() as bp:` and 2D sketches (`BuildSketch` + `extrude` / `revolve`) for clean B-Rep topology without extra split faces.
   - Clamp derived features (such as `fillet_radius` and `chamfer_length`) against wall thicknesses and flange depths so extreme parameter combinations never crash the OCCT kernel.
   - Use `align_to_bed(part, center_xy=True)` from `cad_lib` to bake the translation into B-Rep geometry (avoids glTF transform artifacts and guarantees `min Z == 0.0`).
   - Reference files under `imports/` can be loaded with `load_import_step("part/original.step")` (B-Rep) or measured via `uv run python scripts/cad_cli.py inspect-import <rel_path>` (`.step`/`.stl`/`.3mf`).
   - See [build123d Patterns](./references/build123d-patterns.md) for detailed API patterns.
3. **Build, export, and validate**:
   ```powershell
   uv run python scripts/cad_cli.py build my_part
   ```
   Parameter override test:
   ```powershell
   uv run python scripts/cad_cli.py build my_part --set width_mm=60 --set hole_size=M5
   ```
4. **Verify output**:
   - Confirm `Status: PASS` (or only documented `WARN`), `valid=True`, `step_roundtrip=True`, and `watertight=True`.
