---
name: onshape-step-workflow
description: >-
  Use this skill when preparing CAD exports for Onshape import, troubleshooting STEP B-Rep
  import issues (surface bodies, missing solids, micro-edges), or guiding the user on
  direct editing and hybrid parametric modeling in Onshape.
---

# Onshape STEP Import & Downstream Editing

Generated `.step` files (`exports/<name>/<name>.step`) are exact B-Rep solids (NURBS and analytic surfaces from the OpenCASCADE kernel, units in millimeters).

## Export Requirements for Clean Onshape Import

1. **No Open Shells / Surface Bodies**: `validation.brep.solid_count >= 1` and `validation.brep.is_valid == True` are mandatory.
2. **STEP Roundtrip Check**: `cad_lib/validate.py` re-imports every exported `.step` file with `build123d.import_step()` and verifies matching solid count and `< 0.5%` volume deviation.
3. **Clean Topology**:
   - Avoid tiny micro-chamfers (`< 0.15 mm`) or modeled cosmetic threads in `.step` exports—add real threads in Onshape (`External Thread` / `Hole` feature) when needed.
   - For multi-part assemblies, use `bd.Compound(children=[...], label=...)` with distinct `.label` names per part so Onshape imports named separate parts into the Part Studio.

## Onshape Import Checklist

1. In an Onshape document, click **`+` -> `Import...`** at the bottom left and select `exports/<name>/<name>.step`.
2. Import options:
   - Single part: **Combine to a single Part Studio** (default).
   - Multi-part assembly: **Split into multiple documents / Part Studios** as needed.
   - Unit: **Millimeter**.
3. If Onshape imports surfaces instead of a solid:
   - Enable `View -> Highlight boundary edges` to locate gaps, then fix coplanar Boolean overlaps in `build123d` using a `0.01 mm` overlap margin.

## Downstream Editing in Onshape (Direct Editing & Mixed Modeling)

Because `.step` files import without a feature history tree, use Onshape's Direct Editing and Mixed Modeling tools:
- **Move Face**: Resize or shift holes, extend flanges, or adjust wall thicknesses.
- **Delete Face**: Remove unwanted holes or chamfers cleanly (Onshape heals adjacent faces automatically).
- **Modify Fillet**: Resize or remove imported fillets directly.
- **Mixed Modeling**: Sketch and extrude new parametric features directly on imported solid faces or mate imported parts in Assemblies.
