# build123d API & Modeling Patterns

## Key Signatures (build123d 0.14.0)

- `export_step(to_export, file_path, unit=Unit.MM, write_pcurves=True, precision_mode=PrecisionMode.AVERAGE)`
- `export_stl(to_export, file_path, tolerance=0.02, angular_tolerance=0.1)` (argument is named `tolerance`, not `linear_deflection`)
- `export_gltf(to_export, file_path, unit=Unit.MM, binary=True, linear_deflection=0.02, angular_deflection=0.1)`
- `Mesher(unit=Unit.MM)` -> `.add_shape(shape)` -> `.write("out.3mf")`
- `import_step(filename)` -> `Compound` (used for STEP roundtrip validation)

## Robust Selectors & Fillets

- Select bottom edges at `Z=0` for a 45° chamfer:
  ```python
  bottom_edges = bp.edges().filter_by_position(bd.Axis.Z, minimum=-0.01, maximum=0.01)
  bd.chamfer(bottom_edges, length=min(params.bottom_chamfer_mm, wall * 0.3))
  ```
- Select vertical edges on a target Y plane:
  ```python
  front_edges = bp.edges().filter_by(bd.Axis.Z).filter_by_position(bd.Axis.Y, minimum=d - 0.05, maximum=d + 0.05)
  ```
- Always apply fillets **after** primary Boolean operations (add/fuse) and **before** small chamfers, clamping radii against the smallest adjacent edge length.
- For horizontal holes (`Plane.XZ` or `Plane.YZ`), use `teardrop_sketch(radius)` from `cad_lib` when 100% support-free FDM printing is required.

## GLB Coordinate Note

`build123d.export_gltf` writes meters (`* 0.001`) in glTF Y-up via an `Rx(-90°)` node rotation. If a shape carries a non-identity `.location`, OCCT's `RWGltf_CafWriter` can emit a mismatched Z-up translation—`align_to_bed()` in `cad_lib/dfam.py` therefore bakes translations directly into the B-Rep geometry via `BRepBuilderAPI_Transform`.
