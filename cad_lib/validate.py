"""B-Rep, Onshape STEP roundtrip, and 3D-printing DfAM validation."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import build123d as bd
import numpy as np
import trimesh

from .dfam import STANDARD_FDM, PrinterProfile


def validate_geometry(
    shape: bd.Shape,
    stl_path: Path | None = None,
    step_path: Path | None = None,
    profile: PrinterProfile = STANDARD_FDM,
    check_bed_fit: bool = True,
) -> dict[str, Any]:
    """Validate B-Rep integrity, Onshape STEP roundtrip, and FDM printability."""
    errors: list[str] = []
    warnings: list[str] = []

    is_valid = bool(shape.is_valid)
    if not is_valid:
        errors.append("B-Rep geometry is invalid (shape.is_valid == False).")

    solids = shape.solids()
    solid_count = len(solids)
    if solid_count < 1:
        errors.append("No closed solid found in model (surface/open shell only).")

    bbox = shape.bounding_box()
    size_x = round(float(bbox.size.X), 3)
    size_y = round(float(bbox.size.Y), 3)
    size_z = round(float(bbox.size.Z), 3)
    min_z = round(float(bbox.min.Z), 4)
    max_z = round(float(bbox.max.Z), 4)

    grounded = abs(min_z) <= 0.05
    if not grounded:
        warnings.append(
            f"Model is not resting on print bed Z=0 (min_z={min_z:.3f} mm)."
        )

    fits_bed = (
        size_x <= profile.bed_x_mm
        and size_y <= profile.bed_y_mm
        and size_z <= profile.bed_z_mm
    )
    if check_bed_fit and not fits_bed:
        errors.append(
            f"Model dimensions ({size_x}x{size_y}x{size_z} mm) exceed build volume "
            f"({profile.bed_x_mm}x{profile.bed_y_mm}x{profile.bed_z_mm} mm)."
        )

    volume_mm3 = float(shape.volume) if solid_count > 0 else 0.0
    volume_cm3 = volume_mm3 / 1000.0
    if volume_mm3 <= 0.0:
        errors.append("Model volume is <= 0 mm³.")

    # Onshape STEP roundtrip verification
    step_report: dict[str, Any] = {"checked": False, "ok": None}
    if step_path is not None and step_path.exists():
        try:
            reimported = bd.import_step(str(step_path))
            re_solids = reimported.solids()
            re_vol = float(reimported.volume) if re_solids else 0.0
            vol_diff_pct = (
                abs(re_vol - volume_mm3) / volume_mm3 * 100.0 if volume_mm3 > 0 else 0.0
            )
            step_ok = (
                len(re_solids) == solid_count
                and len(re_solids) >= 1
                and vol_diff_pct < 0.5
            )
            step_report = {
                "checked": True,
                "ok": step_ok,
                "reimported_solids": len(re_solids),
                "volume_diff_pct": round(vol_diff_pct, 4),
            }
            if not step_ok:
                errors.append(
                    f"STEP roundtrip mismatch: solids={len(re_solids)}/{solid_count}, "
                    f"volume_diff={vol_diff_pct:.2f}%."
                )
        except Exception as exc:
            step_report = {"checked": True, "ok": False, "error": str(exc)}
            errors.append(f"STEP re-import failed: {exc}")

    # 3D-Printing mesh checks via trimesh
    mesh_report: dict[str, Any] = {"checked": False}
    if stl_path is not None and stl_path.exists():
        mesh = trimesh.load_mesh(str(stl_path), force="mesh")
        watertight = bool(mesh.is_watertight)
        winding_ok = bool(mesh.is_winding_consistent)
        tri_count = int(len(mesh.faces))

        if not watertight:
            errors.append("Exported STL mesh is not watertight.")
        if not winding_ok:
            warnings.append("STL triangle winding is inconsistent.")

        face_areas = mesh.area_faces
        face_normals = mesh.face_normals
        face_z = mesh.vertices[mesh.faces][:, :, 2]
        face_max_z = face_z.max(axis=1)
        face_min_z = face_z.min(axis=1)

        total_area = float(face_areas.sum()) if tri_count > 0 else 0.0
        bed_mask = (face_max_z <= (min_z + 0.05)) & (face_normals[:, 2] < -0.95)
        bed_contact_mm2 = float(face_areas[bed_mask].sum())

        if bed_contact_mm2 < 4.0:
            warnings.append(
                f"Very small bed contact area ({bed_contact_mm2:.1f} mm²). Consider adding a brim."
            )

        overhang_nz_threshold = -math.sin(math.radians(profile.max_overhang_deg))
        overhang_mask = (face_min_z > (min_z + 0.25)) & (
            face_normals[:, 2] < overhang_nz_threshold
        )
        overhang_area_mm2 = float(face_areas[overhang_mask].sum())
        overhang_pct = (
            (overhang_area_mm2 / total_area * 100.0) if total_area > 0 else 0.0
        )

        if overhang_pct > 2.0 or overhang_area_mm2 > 25.0:
            warnings.append(
                f"Overhangs >{profile.max_overhang_deg:.0f}° detected "
                f"({overhang_area_mm2:.1f} mm², {overhang_pct:.1f}% of surface area) — check support requirements."
            )

        mesh_report = {
            "checked": True,
            "watertight": watertight,
            "winding_consistent": winding_ok,
            "triangle_count": tri_count,
            "total_area_mm2": round(total_area, 2),
            "bed_contact_mm2": round(bed_contact_mm2, 2),
            "overhang_area_mm2": round(overhang_area_mm2, 2),
            "overhang_pct": round(overhang_pct, 2),
        }

    pla_solid_g = volume_cm3 * profile.pla_density_g_cm3
    petg_solid_g = volume_cm3 * profile.petg_density_g_cm3

    status = "fail" if errors else ("warn" if warnings else "pass")
    return {
        "status": status,
        "errors": errors,
        "warnings": warnings,
        "brep": {
            "is_valid": is_valid,
            "solid_count": solid_count,
            "grounded": grounded,
            "fits_bed": fits_bed,
            "bbox_mm": {
                "x": size_x,
                "y": size_y,
                "z": size_z,
                "min": [round(float(bbox.min.X), 3), round(float(bbox.min.Y), 3), min_z],
                "max": [round(float(bbox.max.X), 3), round(float(bbox.max.Y), 3), max_z],
            },
            "volume_mm3": round(volume_mm3, 2),
            "volume_cm3": round(volume_cm3, 3),
        },
        "estimates": {
            "pla_solid_g": round(pla_solid_g, 2),
            "pla_20pct_infill_est_g": round(pla_solid_g * 0.38, 2),
            "petg_solid_g": round(petg_solid_g, 2),
        },
        "onshape_step": step_report,
        "mesh_dfam": mesh_report,
        "printer_profile": profile.name,
    }
