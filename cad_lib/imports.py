"""Helpers for discovering, loading, and inspecting external CAD/mesh files under imports/."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import build123d as bd
import trimesh

from .dfam import align_to_bed

DEFAULT_WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
SUPPORTED_IMPORT_EXTS = {".step", ".stp", ".stl", ".3mf", ".obj", ".glb"}


def get_imports_dir(workspace_root: Path | None = None) -> Path:
    """Return the imports directory path inside the workspace."""
    root = workspace_root or DEFAULT_WORKSPACE_ROOT
    return root / "imports"


def resolve_import(rel_path: str | Path, workspace_root: Path | None = None) -> Path:
    """Resolve a path relative to imports/, guarding against path traversal."""
    imports_dir = get_imports_dir(workspace_root).resolve()
    rel = Path(rel_path)
    if rel.is_absolute():
        raise ValueError(f"Import path must be relative to imports/: {rel_path}")
    candidate = (imports_dir / rel).resolve()
    try:
        candidate.relative_to(imports_dir)
    except ValueError as exc:
        raise ValueError(f"Invalid import path outside imports/: {rel_path}") from exc
    if not candidate.exists() or not candidate.is_file():
        raise FileNotFoundError(f"Import file not found: {candidate}")
    return candidate


def list_imports(workspace_root: Path | None = None) -> list[dict[str, Any]]:
    """Recursively list supported CAD/mesh files inside imports/."""
    imports_dir = get_imports_dir(workspace_root)
    if not imports_dir.exists():
        return []

    items: list[dict[str, Any]] = []
    for path in sorted(imports_dir.rglob("*"), key=lambda p: p.as_posix().lower()):
        if not path.is_file():
            continue
        ext = path.suffix.lower()
        if ext not in SUPPORTED_IMPORT_EXTS:
            continue
        rel = path.relative_to(imports_dir).as_posix()
        items.append(
            {
                "path": rel,
                "name": path.name,
                "format": ext.lstrip("."),
                "size_bytes": path.stat().st_size,
            }
        )
    return items


def load_import_step(
    rel_path: str | Path,
    workspace_root: Path | None = None,
    align_bed: bool = False,
    center_xy: bool = False,
) -> bd.Compound:
    """Load an external STEP/STP file from imports/ as a build123d Compound."""
    path = resolve_import(rel_path, workspace_root=workspace_root)
    if path.suffix.lower() not in {".step", ".stp"}:
        raise ValueError(f"Expected .step/.stp for B-Rep import, got: {path.suffix}")
    shape = bd.import_step(str(path))
    if align_bed:
        aligned = align_to_bed(shape, center_xy=center_xy)
        return aligned if isinstance(aligned, bd.Compound) else bd.Compound([aligned])
    return shape


def inspect_import(rel_path: str | Path, workspace_root: Path | None = None) -> dict[str, Any]:
    """Inspect dimensions, topology, or mesh properties of a file in imports/."""
    path = resolve_import(rel_path, workspace_root=workspace_root)
    ext = path.suffix.lower()
    base: dict[str, Any] = {
        "path": path.relative_to(get_imports_dir(workspace_root).resolve()).as_posix(),
        "format": ext.lstrip("."),
        "size_bytes": path.stat().st_size,
    }

    if ext in {".step", ".stp"}:
        shape = bd.import_step(str(path))
        bbox = shape.bounding_box()
        solids = shape.solids()
        vol = float(shape.volume) if solids else 0.0
        base.update(
            {
                "kind": "brep",
                "is_valid": bool(shape.is_valid),
                "solid_count": len(solids),
                "volume_mm3": round(vol, 2),
                "volume_cm3": round(vol / 1000.0, 3),
                "bbox_mm": {
                    "x": round(float(bbox.size.X), 3),
                    "y": round(float(bbox.size.Y), 3),
                    "z": round(float(bbox.size.Z), 3),
                    "min": [round(float(bbox.min.X), 3), round(float(bbox.min.Y), 3), round(float(bbox.min.Z), 3)],
                    "max": [round(float(bbox.max.X), 3), round(float(bbox.max.Y), 3), round(float(bbox.max.Z), 3)],
                },
            }
        )
        return base

    if ext == ".3mf":
        try:
            mesh = trimesh.load(str(path), force="mesh")
            return _mesh_report(base, mesh)
        except Exception:
            shapes = bd.Mesher().read(str(path))
            comp = bd.Compound(shapes)
            bbox = comp.bounding_box()
            solids = comp.solids()
            vol = float(comp.volume) if solids else 0.0
            base.update(
                {
                    "kind": "mesh",
                    "loader": "build123d.Mesher",
                    "solid_count": len(solids),
                    "triangle_count": len(comp.faces()),
                    "volume_mm3": round(vol, 2),
                    "volume_cm3": round(vol / 1000.0, 3),
                    "bbox_mm": {
                        "x": round(float(bbox.size.X), 3),
                        "y": round(float(bbox.size.Y), 3),
                        "z": round(float(bbox.size.Z), 3),
                        "min": [round(float(bbox.min.X), 3), round(float(bbox.min.Y), 3), round(float(bbox.min.Z), 3)],
                        "max": [round(float(bbox.max.X), 3), round(float(bbox.max.Y), 3), round(float(bbox.max.Z), 3)],
                    },
                }
            )
            return base

    mesh = trimesh.load(str(path), force="mesh")
    return _mesh_report(base, mesh)


def _mesh_report(base: dict[str, Any], mesh: Any) -> dict[str, Any]:
    bounds = mesh.bounds
    size = bounds[1] - bounds[0]
    vol = float(mesh.volume) if getattr(mesh, "is_watertight", False) else 0.0
    base.update(
        {
            "kind": "mesh",
            "loader": "trimesh",
            "watertight": bool(getattr(mesh, "is_watertight", False)),
            "triangle_count": int(len(mesh.faces)),
            "volume_mm3": round(vol, 2),
            "volume_cm3": round(vol / 1000.0, 3),
            "bbox_mm": {
                "x": round(float(size[0]), 3),
                "y": round(float(size[1]), 3),
                "z": round(float(size[2]), 3),
                "min": [round(float(bounds[0][i]), 3) for i in range(3)],
                "max": [round(float(bounds[1][i]), 3) for i in range(3)],
            },
        }
    )
    return base
