"""Parametric 3D-printable L-mounting bracket with gussets and metric clearance holes."""

from __future__ import annotations

from typing import Literal

import build123d as bd
from pydantic import BaseModel, Field

from cad_lib import METRIC_FASTENERS, align_to_bed, teardrop_sketch

METADATA = {
    "title": "Parametric L-Mounting Bracket",
    "description": (
        "Sturdy 3D-printable L-bracket with optional side gussets, "
        "metric clearance holes (M3-M5), 45-deg bottom chamfer, and clean STEP export for Onshape."
    ),
    "category": "brackets",
    "notes": "Printable upright on the base flange (Z=0) without supports.",
}


class Params(BaseModel):
    """Parameters for the L-mounting bracket."""

    width_mm: float = Field(40.0, ge=20.0, le=200.0, description="Overall width X (mm)")
    depth_mm: float = Field(35.0, ge=18.0, le=150.0, description="Base flange depth Y (mm)")
    height_mm: float = Field(40.0, ge=18.0, le=150.0, description="Vertical flange height Z (mm)")
    wall_thickness_mm: float = Field(4.0, ge=2.0, le=15.0, description="Wall thickness (mm, multiple of 0.4)")
    hole_size: Literal["M3", "M4", "M5"] = Field("M4", description="Fastener clearance hole size")
    holes_per_flange: int = Field(2, ge=1, le=4, description="Number of holes per flange")
    add_gussets: bool = Field(True, description="Add triangular side gussets")
    gusset_thickness_mm: float = Field(3.2, ge=1.6, le=10.0, description="Side gusset thickness (mm)")
    fillet_radius_mm: float = Field(2.0, ge=0.0, le=8.0, description="Outer corner fillet radius (mm)")
    bottom_chamfer_mm: float = Field(0.6, ge=0.0, le=2.5, description="45-deg bottom chamfer against elephant's foot (mm)")


def _hole_x_positions(
    width_mm: float,
    holes: int,
    hole_dia: float,
    gusset_offset: float,
) -> list[float]:
    """Compute symmetrically distributed X positions avoiding side gussets."""
    margin = gusset_offset + hole_dia * 0.75 + 2.0
    usable_half = width_mm / 2.0 - margin
    if holes <= 1 or usable_half <= 1.0:
        return [0.0]
    step = (2.0 * usable_half) / (holes - 1)
    return [round(-usable_half + i * step, 4) for i in range(holes)]


def build(params: Params) -> bd.Part:
    """Build the parametric L-mounting bracket as a valid B-Rep solid."""
    w = params.width_mm
    d = params.depth_mm
    h = params.height_mm
    t = min(params.wall_thickness_mm, d * 0.4, h * 0.4)

    fastener = METRIC_FASTENERS[params.hole_size]
    hole_dia = fastener["clearance_normal"]

    with bd.BuildPart() as bp:
        # 1. L-profile extruded symmetrically along X so there are no extra split seams
        with bd.BuildSketch(bd.Plane.YZ):
            with bd.BuildLine():
                bd.Polyline(
                    [
                        (0.0, 0.0),
                        (d, 0.0),
                        (d, t),
                        (t, t),
                        (t, h),
                        (0.0, h),
                        (0.0, 0.0),
                    ]
                )
            bd.make_face()
        bd.extrude(amount=w / 2.0, both=True)

        # 2. Optional self-supporting triangular side gussets
        gusset_span_y = d - t - 1.5
        gusset_span_z = h - t - 1.5
        gt = min(params.gusset_thickness_mm, w * 0.25)
        has_gussets = params.add_gussets and gusset_span_y >= 4.0 and gusset_span_z >= 4.0
        if has_gussets:
            for side in (-1.0, 1.0):
                plane_x = side * (w / 2.0)
                extrude_dir = -side * gt
                with bd.BuildSketch(bd.Plane.YZ.offset(plane_x)):
                    with bd.BuildLine():
                        bd.Polyline(
                            [
                                (t - 0.01, t - 0.01),
                                (t + gusset_span_y, t - 0.01),
                                (t - 0.01, t + gusset_span_z),
                                (t - 0.01, t - 0.01),
                            ]
                        )
                    bd.make_face()
                bd.extrude(amount=extrude_dir)

        # 3. Safe outer corner fillets on the free flange ends
        max_fillet = min(params.fillet_radius_mm, (d - t) * 0.3, (h - t) * 0.3, w * 0.15)
        if max_fillet >= 0.2:
            # Front corners of base flange (parallel to Z at Y=d)
            front_edges = (
                bp.edges()
                .filter_by(bd.Axis.Z)
                .filter_by_position(bd.Axis.Y, minimum=d - 0.05, maximum=d + 0.05)
            )
            # Top corners of vertical flange (parallel to Y at Z=h)
            top_edges = (
                bp.edges()
                .filter_by(bd.Axis.Y)
                .filter_by_position(bd.Axis.Z, minimum=h - 0.05, maximum=h + 0.05)
            )
            fillet_targets = list(front_edges) + list(top_edges)
            if fillet_targets:
                bd.fillet(fillet_targets, radius=max_fillet)

        # 4. Metric clearance holes on both flanges
        gusset_offset = gt if has_gussets else 0.0
        xs = _hole_x_positions(w, params.holes_per_flange, hole_dia, gusset_offset)

        # Horizontal flange holes (along Z)
        base_hole_y = t + (d - t) * 0.52
        with bd.Locations([(x, base_hole_y, t) for x in xs]):
            bd.Hole(radius=hole_dia / 2.0, depth=t + 2.0)

        # Vertical flange holes (along Y, teardrop profile pointing +Z for support-free printing)
        vert_hole_z = t + (h - t) * 0.52
        teardrop_face = teardrop_sketch(hole_dia / 2.0, overhang_angle_deg=45.0)
        with bd.BuildSketch(bd.Plane.XZ.offset(0.0)):
            with bd.Locations([(x, vert_hole_z) for x in xs]):
                bd.add(teardrop_face)
        bd.extrude(amount=-t - 2.0, mode=bd.Mode.SUBTRACT)

        # 5. 45-degree bottom chamfer (prevents elephant-foot without overhang issues)
        safe_chamfer = min(params.bottom_chamfer_mm, t * 0.3)
        if safe_chamfer >= 0.1:
            bottom_edges = bp.edges().filter_by_position(
                bd.Axis.Z, minimum=-0.01, maximum=0.01
            )
            if bottom_edges:
                bd.chamfer(bottom_edges, length=safe_chamfer)

    part = align_to_bed(bp.part, center_xy=True)
    part.label = "mounting_bracket"
    part.color = bd.Color(0.22, 0.56, 0.84)
    return part
