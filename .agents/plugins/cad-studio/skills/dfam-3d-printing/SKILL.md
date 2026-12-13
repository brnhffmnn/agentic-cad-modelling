---
name: dfam-3d-printing
description: >-
  Use this skill when designing, reviewing, or troubleshooting 3D models for FDM 3D printing
  (wall thickness, tolerances, clearances, overhangs, bridging, bed adhesion, heat-set inserts,
  metric fasteners, or print orientation).
---

# Design for Additive Manufacturing (FDM 3D Printing)

Apply these rules on every new design and design review so parts print reliably without supports and fit accurately straight off the build plate.

## Core Rules (Standard 0.4 mm Nozzle, 0.2 mm Layer Height)

1. **Wall Thickness as Nozzle Multiples**:
   - Cosmetic / light duty: `0.8 mm` (2 perimeters)
   - Functional (PLA/PETG): at least `1.6 mm` (4 perimeters); load-bearing brackets `2.4–4.0 mm`
   - Helper in `cad_lib`: `wall_multiple(min_mm, nozzle_mm=0.4)`
2. **Bed Adhesion & Bottom Edges**:
   - Place the model cleanly at `Z = 0` via `align_to_bed(part)`.
   - **Never** put a rounded fillet directly on `Z = 0` (creates a 0° overhang and poor first-layer curl). Always use a **45° chamfer (`0.4–0.8 mm`)** on bottom edges (also compensates for elephant's foot).
3. **Overhangs & Horizontal Holes**:
   - Keep unsupported overhangs `<= 45°` from vertical.
   - Model horizontal screw holes (`M4` and larger) with `teardrop_sketch()` when needed to prevent upper-arch sag.
   - Build reinforcing ribs (gussets) at `45°` or triangular profiles rising directly from the base flange.
4. **Clearances & Tolerances**:
   - See [Tolerances & Fasteners](./references/tolerances-and-fasteners.md) for fit clearances, metric through-holes, hex nuts, and heat-set insert dimensions.
5. **Validation**:
   - Run `uv run python scripts/cad_cli.py validate <model>` and check `watertight`, `bed_contact_mm2`, and `overhang_pct`.
