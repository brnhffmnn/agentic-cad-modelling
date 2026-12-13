# External Reference Models (`imports/`)

Place downloaded or externally created 3D models here when you want to use them as base geometry, mating interfaces, or dimensional references inside parametric scripts (`models/<name>/model.py`).

## Recommended Layout

```text
imports/
└── <project_or_part>/
    ├── original.step        # Preferred: exact B-Rep geometry (for build123d & Onshape)
    ├── original.3mf / .stl  # Mesh files (e.g., from Printables / Thingiverse)
    └── notes.md             # Optional: source URL, license, measured dimensions
```

## Rules & Notes

- **Read-Only Reference**: Do not overwrite files inside `imports/`. All modifications or adapters belong in reproducible Python scripts under `models/<name>/model.py`.
- **`.step` / `.stp`**: Load directly with `load_import_step("<rel_path>")` from `cad_lib` and combine with new features via Boolean operations.
- **`.stl` / `.3mf`**: Measure with `uv run python scripts/cad_cli.py inspect-import <rel_path>` or `inspect_import(...)` and rebuild mating geometry cleanly as B-Rep solids.
