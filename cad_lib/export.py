"""Multi-format export pipeline (STEP, STL, 3MF, GLB) with metadata manifest."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

import build123d as bd

from .dfam import STANDARD_FDM, PrinterProfile
from .validate import validate_geometry


def export_model(
    shape: bd.Shape,
    model_name: str,
    exports_root: Path,
    params_dict: dict[str, Any],
    metadata: dict[str, Any] | None = None,
    formats: Iterable[str] = ("step", "stl", "3mf", "glb"),
    profile: PrinterProfile = STANDARD_FDM,
    artifact_suffix: str = "",
    check_bed_fit: bool = True,
    update_manifest: bool = True,
    progress_cb: Callable[[int, str, str], None] | None = None,
) -> dict[str, Any]:
    """Export a build123d Shape/Compound to CAD, slicing, and Three.js formats."""
    fmt_set = {f.lower().strip() for f in formats}
    model_dir = exports_root / model_name
    model_dir.mkdir(parents=True, exist_ok=True)
    stem = f"{model_name}{artifact_suffix}"

    def report(pct: int, stage_key: str, msg: str) -> None:
        if progress_cb is not None:
            progress_cb(pct, stage_key, msg)

    files: dict[str, dict[str, Any]] = {}
    step_path: Path | None = None
    stl_path: Path | None = None

    if "step" in fmt_set:
        report(48, "export_step", "Exporting STEP for Onshape...")
        step_path = model_dir / f"{stem}.step"
        ok = bd.export_step(shape, str(step_path), unit=bd.Unit.MM)
        if not ok or not step_path.exists():
            raise RuntimeError(f"STEP export to {step_path} failed.")
        files["step"] = {
            "filename": step_path.name,
            "url": f"/exports/{model_name}/{step_path.name}",
            "size_bytes": step_path.stat().st_size,
        }

    if "stl" in fmt_set:
        report(58, "export_stl", "Exporting STL mesh...")
        stl_path = model_dir / f"{stem}.stl"
        ok = bd.export_stl(
            shape,
            str(stl_path),
            tolerance=0.02,
            angular_tolerance=0.1,
        )
        if not ok or not stl_path.exists():
            raise RuntimeError(f"STL export to {stl_path} failed.")
        files["stl"] = {
            "filename": stl_path.name,
            "url": f"/exports/{model_name}/{stl_path.name}",
            "size_bytes": stl_path.stat().st_size,
        }

    if "3mf" in fmt_set:
        report(66, "export_3mf", "Exporting 3MF file...")
        tmf_path = model_dir / f"{stem}.3mf"
        mesher = bd.Mesher(unit=bd.Unit.MM)
        mesher.add_shape(shape)
        mesher.write(str(tmf_path))
        if not tmf_path.exists():
            raise RuntimeError(f"3MF export to {tmf_path} failed.")
        files["3mf"] = {
            "filename": tmf_path.name,
            "url": f"/exports/{model_name}/{tmf_path.name}",
            "size_bytes": tmf_path.stat().st_size,
        }

    if "glb" in fmt_set:
        report(74, "export_glb", "Exporting Three.js GLB...")
        glb_path = model_dir / f"{stem}.glb"
        ok = bd.export_gltf(
            shape,
            str(glb_path),
            unit=bd.Unit.MM,
            binary=True,
            linear_deflection=0.02,
            angular_deflection=0.1,
        )
        if not ok or not glb_path.exists():
            raise RuntimeError(f"GLB export to {glb_path} failed.")
        files["glb"] = {
            "filename": glb_path.name,
            "url": f"/exports/{model_name}/{glb_path.name}",
            "size_bytes": glb_path.stat().st_size,
        }

    report(85, "validate", "Validating B-Rep & DfAM...")
    validation = validate_geometry(
        shape,
        stl_path=stl_path,
        step_path=step_path,
        profile=profile,
        check_bed_fit=check_bed_fit,
    )

    meta_payload: dict[str, Any] = {
        "model": model_name,
        "title": (metadata or {}).get("title", model_name.replace("_", " ").title()),
        "description": (metadata or {}).get("description", ""),
        "category": (metadata or {}).get("category", "general"),
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "is_assembly": artifact_suffix == ".assembly",
        "params": params_dict,
        # Observed on build123d 0.14.0: export_gltf writes meters (1/1000 of mm) in glTF Y-up
        # via an Rx(-90 deg) node rotation on Z-up vertices.
        "gltf_unit": "m",
        "gltf_scale_to_mm": 1000.0,
        "gltf_up_axis": "Y",
        "files": files,
        "validation": validation,
    }

    meta_path = model_dir / f"{stem}.meta.json"
    meta_path.write_text(json.dumps(meta_payload, indent=2, ensure_ascii=False), encoding="utf-8")

    if update_manifest:
        _update_manifest(exports_root, meta_payload)
    return meta_payload


def _update_manifest(exports_root: Path, latest_meta: dict[str, Any]) -> None:
    """Update exports/manifest.json with the latest summary for the exported model."""
    manifest_path = exports_root / "manifest.json"
    manifest: dict[str, Any] = {"models": {}}
    if manifest_path.exists():
        try:
            existing = json.loads(manifest_path.read_text(encoding="utf-8"))
            if isinstance(existing, dict) and isinstance(existing.get("models"), dict):
                manifest = existing
        except Exception:
            pass

    manifest["updated_at"] = datetime.now(timezone.utc).isoformat()
    manifest["models"][latest_meta["model"]] = {
        "title": latest_meta["title"],
        "exported_at": latest_meta["exported_at"],
        "status": latest_meta["validation"]["status"],
        "bbox_mm": latest_meta["validation"]["brep"]["bbox_mm"],
        "files": latest_meta["files"],
        "meta_url": f"/exports/{latest_meta['model']}/{latest_meta['model']}.meta.json",
    }
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
