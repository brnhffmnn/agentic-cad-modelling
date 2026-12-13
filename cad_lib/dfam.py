"""Design for Additive Manufacturing (DfAM) profiles, fastener tables, and CAD helpers."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import build123d as bd
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.gp import gp_Trsf, gp_Vec


@dataclass(frozen=True)
class PrinterProfile:
    """Physical and process limits for an FDM 3D printer."""

    name: str
    nozzle_mm: float = 0.4
    layer_height_mm: float = 0.2
    bed_x_mm: float = 220.0
    bed_y_mm: float = 220.0
    bed_z_mm: float = 250.0
    min_wall_mm: float = 1.6
    max_overhang_deg: float = 45.0
    clearance_snug: float = 0.15
    clearance_sliding: float = 0.30
    clearance_loose: float = 0.45
    pla_density_g_cm3: float = 1.24
    petg_density_g_cm3: float = 1.27


STANDARD_FDM = PrinterProfile(name="Standard FDM (220x220x250, 0.4mm)")
BAMBU_256 = PrinterProfile(
    name="Bambu Lab 256 (256x256x256, 0.4mm)",
    bed_x_mm=256.0,
    bed_y_mm=256.0,
    bed_z_mm=256.0,
)

# Standard metric hardware dimensions in mm (FDM-adjusted clearances and heat-set inserts)
METRIC_FASTENERS: dict[str, dict[str, float]] = {
    "M2": {
        "nominal": 2.0,
        "clearance_close": 2.2,
        "clearance_normal": 2.4,
        "counterbore_dia": 4.2,
        "counterbore_depth": 2.2,
        "nut_af": 4.0,
        "nut_thickness": 1.6,
        "insert_hole_dia": 3.2,
        "insert_hole_depth": 4.5,
        "insert_min_boss_od": 7.2,
    },
    "M2.5": {
        "nominal": 2.5,
        "clearance_close": 2.7,
        "clearance_normal": 2.9,
        "counterbore_dia": 5.0,
        "counterbore_depth": 2.7,
        "nut_af": 5.0,
        "nut_thickness": 2.0,
        "insert_hole_dia": 3.7,
        "insert_hole_depth": 5.0,
        "insert_min_boss_od": 7.7,
    },
    "M3": {
        "nominal": 3.0,
        "clearance_close": 3.2,
        "clearance_normal": 3.4,
        "counterbore_dia": 6.0,
        "counterbore_depth": 3.2,
        "nut_af": 5.5,
        "nut_thickness": 2.4,
        "insert_hole_dia": 4.2,
        "insert_hole_depth": 6.5,
        "insert_min_boss_od": 8.6,
    },
    "M4": {
        "nominal": 4.0,
        "clearance_close": 4.3,
        "clearance_normal": 4.5,
        "counterbore_dia": 7.6,
        "counterbore_depth": 4.2,
        "nut_af": 7.0,
        "nut_thickness": 3.2,
        "insert_hole_dia": 5.6,
        "insert_hole_depth": 9.0,
        "insert_min_boss_od": 10.4,
    },
    "M5": {
        "nominal": 5.0,
        "clearance_close": 5.3,
        "clearance_normal": 5.5,
        "counterbore_dia": 9.2,
        "counterbore_depth": 5.2,
        "nut_af": 8.0,
        "nut_thickness": 4.7,
        "insert_hole_dia": 6.4,
        "insert_hole_depth": 10.5,
        "insert_min_boss_od": 12.0,
    },
    "M6": {
        "nominal": 6.0,
        "clearance_close": 6.4,
        "clearance_normal": 6.6,
        "counterbore_dia": 10.8,
        "counterbore_depth": 6.2,
        "nut_af": 10.0,
        "nut_thickness": 5.2,
        "insert_hole_dia": 8.0,
        "insert_hole_depth": 13.5,
        "insert_min_boss_od": 14.0,
    },
}


def wall_multiple(min_mm: float, nozzle_mm: float = 0.4) -> float:
    """Round a minimum wall thickness up to an exact nozzle-width multiple."""
    count = math.ceil((min_mm - 1e-6) / nozzle_mm)
    return round(max(1, count) * nozzle_mm, 3)


def bake_transform(shape: bd.Shape, dx: float = 0.0, dy: float = 0.0, dz: float = 0.0) -> Any:
    """Bake any shape location plus translation directly into B-Rep geometry.

    Baking geometry coordinates avoids OCCT RWGltf_CafWriter node-translation bugs
    and ensures STEP, STL, 3MF, and GLB share identical world coordinates.
    """
    trsf = gp_Trsf()
    trsf.SetTranslation(gp_Vec(dx, dy, dz))
    raw = BRepBuilderAPI_Transform(shape.wrapped, trsf, True).Shape()
    if type(shape) is bd.Part:
        result = bd.Part(raw)
    elif type(shape) is bd.Solid:
        result = bd.Solid(raw)
    elif type(shape) is bd.Compound:
        result = bd.Compound(raw)
    else:
        result = bd.Shape(raw)
    if getattr(shape, "label", None):
        result.label = shape.label
    if getattr(shape, "color", None) is not None:
        result.color = shape.color
    return result


def align_to_bed(shape: bd.Shape, center_xy: bool = True) -> Any:
    """Translate a shape so its lowest point sits at Z=0 (and optionally centered in XY)."""
    bbox = shape.bounding_box()
    dz = -bbox.min.Z
    dx = -((bbox.min.X + bbox.max.X) / 2.0) if center_xy else 0.0
    dy = -((bbox.min.Y + bbox.max.Y) / 2.0) if center_xy else 0.0
    return bake_transform(shape, dx=dx, dy=dy, dz=dz)


def teardrop_sketch(radius: float, overhang_angle_deg: float = 45.0) -> bd.Face:
    """Create a 2D teardrop face pointing +Y for support-free horizontal FDM holes."""
    theta = math.radians(90.0 - overhang_angle_deg)
    tx = radius * math.cos(theta)
    ty = radius * math.sin(theta)
    tip_y = ty + tx / math.tan(math.radians(overhang_angle_deg))

    with bd.BuildSketch() as sk:
        bd.Circle(radius)
        with bd.BuildLine():
            bd.Polyline([(-tx, ty), (0.0, tip_y), (tx, ty), (-tx, ty)])
        bd.make_face()
    return sk.sketch.face()
