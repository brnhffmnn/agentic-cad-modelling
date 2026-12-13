"""CLI for parametric build123d CAD builds, DfAM validation, and Onshape STEP exports."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

# Ensure UTF-8 output on Windows consoles
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
if str(WORKSPACE_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKSPACE_ROOT))

from cad_lib import (  # noqa: E402
    BAMBU_256,
    STANDARD_FDM,
    export_model,
    get_model_schema,
    inspect_import,
    list_imports,
    list_models,
    load_model_module,
)
from cad_lib.registry import detect_assembly_support  # noqa: E402

PROFILES = {
    "standard": STANDARD_FDM,
    "bambu": BAMBU_256,
}

MODEL_TEMPLATE = '''"""Parametric 3D model: {title}."""

from __future__ import annotations

import build123d as bd
from pydantic import BaseModel, Field

from cad_lib import align_to_bed

METADATA = {{
    "title": "{title}",
    "description": "Parametric 3D model (build123d -> Onshape STEP & 3D printing).",
    "category": "custom",
}}


class Params(BaseModel):
    """Parameters for {title}."""

    length_mm: float = Field(40.0, ge=10.0, le=200.0, description="Length X (mm)")
    width_mm: float = Field(30.0, ge=10.0, le=200.0, description="Width Y (mm)")
    height_mm: float = Field(15.0, ge=2.0, le=200.0, description="Height Z (mm)")
    bottom_chamfer_mm: float = Field(0.6, ge=0.0, le=3.0, description="45-deg bottom chamfer (mm)")


def build(params: Params) -> bd.Part:
    """Build the B-Rep geometry."""
    with bd.BuildPart() as bp:
        bd.Box(
            params.length_mm,
            params.width_mm,
            params.height_mm,
            align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN),
        )
        if params.bottom_chamfer_mm > 0:
            bottom_edges = bp.edges().filter_by_position(
                bd.Axis.Z, minimum=-0.01, maximum=0.01
            )
            bd.chamfer(bottom_edges, length=params.bottom_chamfer_mm)

    part = align_to_bed(bp.part, center_xy=True)
    part.label = "{name}"
    part.color = bd.Color(0.22, 0.52, 0.82)
    return part
'''


def _parse_override_value(raw: str) -> Any:
    """Parse CLI --set value as JSON literal when possible, otherwise string."""
    lower = raw.lower()
    if lower == "true":
        return True
    if lower == "false":
        return False
    try:
        return json.loads(raw)
    except Exception:
        return raw


def cmd_list(args: argparse.Namespace) -> int:
    models = list_models(WORKSPACE_ROOT)
    if getattr(args, "with_schema", False):
        for item in models:
            if item.get("error"):
                item["schemaData"] = None
                continue
            try:
                item["schemaData"] = get_model_schema(WORKSPACE_ROOT, item["name"])
            except Exception as exc:
                item["schemaData"] = None
                item["schema_error"] = str(exc)
    if args.json:
        print(json.dumps(models, indent=2, ensure_ascii=False))
        return 0
    if not models:
        print("No models found under models/.")
        return 0
    for item in models:
        print(f"- {item['name']}: {item['title']} ({item['category']})")
        if item.get("description"):
            print(f"    {item['description']}")
    return 0


def cmd_schema(args: argparse.Namespace) -> int:
    data = get_model_schema(WORKSPACE_ROOT, args.model)
    print(json.dumps(data, indent=2, ensure_ascii=False))
    return 0


def _emit_progress(enabled: bool, percent: int, stage_key: str, message: str) -> None:
    """Emit structured progress line on stderr for streaming UI consumers."""
    if enabled:
        print(f"[PROGRESS] {int(percent)} {stage_key} {message}", file=sys.stderr, flush=True)


def cmd_build(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    show_progress = bool(getattr(args, "progress", False))
    is_assembly = bool(getattr(args, "assembly", False))

    _emit_progress(show_progress, 10, "load_model", "Loading model & parameters...")
    mod = load_model_module(WORKSPACE_ROOT, args.model)
    params_cls = getattr(mod, "Params")
    build_fn = getattr(mod, "build")
    metadata = getattr(mod, "METADATA", {}) or {}

    raw_params: dict[str, Any] = {}
    default_params_file = WORKSPACE_ROOT / "models" / args.model / "params.json"
    if args.params:
        raw_params.update(json.loads(Path(args.params).read_text(encoding="utf-8")))
    elif default_params_file.exists():
        raw_params.update(json.loads(default_params_file.read_text(encoding="utf-8")))

    if args.params_json:
        raw_params.update(json.loads(args.params_json))

    for item in args.set or []:
        if "=" not in item:
            raise ValueError(f"Invalid --set format '{item}', expected key=value")
        k, v = item.split("=", 1)
        raw_params[k.strip()] = _parse_override_value(v.strip())

    assembly_info = detect_assembly_support(mod, params_cls.model_json_schema())
    if is_assembly:
        if not assembly_info["supported"]:
            raise ValueError(f"Model '{args.model}' does not support an assembly view.")
        if assembly_info["strategy"] == "view_mode" and assembly_info["assembly_value"]:
            raw_params["view_mode"] = assembly_info["assembly_value"]

    params_obj = params_cls(**raw_params)

    _emit_progress(
        show_progress,
        25,
        "build_assembly" if is_assembly else "build_brep",
        "Building assembly geometry..." if is_assembly else "Building B-Rep geometry...",
    )
    if is_assembly and assembly_info["strategy"] == "build_assembly":
        shape = getattr(mod, "build_assembly")(params_obj)
    else:
        shape = build_fn(params_obj)

    formats_arg = getattr(args, "formats", None)
    if formats_arg is None:
        formats = ["glb"] if is_assembly else ["step", "stl", "3mf", "glb"]
    else:
        formats = [f.strip() for f in formats_arg.split(",") if f.strip()]
    profile = PROFILES.get(args.profile, STANDARD_FDM)

    _emit_progress(show_progress, 45, "export_start", "Exporting 3D files...")
    meta = export_model(
        shape=shape,
        model_name=args.model,
        exports_root=WORKSPACE_ROOT / "exports",
        params_dict=params_obj.model_dump(),
        metadata=metadata,
        formats=formats,
        profile=profile,
        artifact_suffix=".assembly" if is_assembly else "",
        check_bed_fit=not is_assembly,
        update_manifest=not is_assembly,
        progress_cb=(
            (lambda pct, sk, msg: _emit_progress(True, pct, sk, msg))
            if show_progress
            else None
        ),
    )
    meta["build_seconds"] = round(time.perf_counter() - t0, 3)
    _emit_progress(show_progress, 100, "done", "Done")

    if args.json:
        print(json.dumps(meta, indent=2, ensure_ascii=False))
    else:
        _print_build_summary(meta)

    return 1 if meta["validation"]["status"] == "fail" else 0


def cmd_validate(args: argparse.Namespace) -> int:
    """Rebuild and print detailed DfAM & Onshape STEP validation report."""
    args.formats = "step,stl,3mf,glb"
    args.params = None
    args.params_json = None
    args.set = []
    args.json = False
    return cmd_build(args)


def cmd_new(args: argparse.Namespace) -> int:
    model_dir = WORKSPACE_ROOT / "models" / args.model
    if model_dir.exists():
        raise FileExistsError(f"Model directory already exists: {model_dir}")
    model_dir.mkdir(parents=True, exist_ok=True)
    title = args.title or args.model.replace("_", " ").title()
    (model_dir / "model.py").write_text(
        MODEL_TEMPLATE.format(name=args.model, title=title),
        encoding="utf-8",
    )
    (model_dir / "params.json").write_text("{}\n", encoding="utf-8")
    print(f"Created model: {model_dir / 'model.py'}")
    return 0


def cmd_imports(args: argparse.Namespace) -> int:
    items = list_imports(WORKSPACE_ROOT)
    if args.json:
        print(json.dumps(items, indent=2, ensure_ascii=False))
        return 0
    if not items:
        print("No external files found under imports/.")
        return 0
    for item in items:
        print(f"- {item['path']} ({item['format'].upper()}, {item['size_bytes']} B)")
    return 0


def cmd_inspect_import(args: argparse.Namespace) -> int:
    info = inspect_import(args.path, workspace_root=WORKSPACE_ROOT)
    if args.json:
        print(json.dumps(info, indent=2, ensure_ascii=False))
        return 0
    bbox = info["bbox_mm"]
    print(f"=== Import: {info['path']} ({info['format'].upper()}) ===")
    print(f"Type:        {info['kind']} ({info['size_bytes']} B)")
    print(f"Dimensions:  {bbox['x']} x {bbox['y']} x {bbox['z']} mm")
    print(f"Bounds Min:  {bbox['min']} | Max: {bbox['max']}")
    if info["kind"] == "brep":
        print(
            f"B-Rep:       valid={info['is_valid']}, solids={info['solid_count']}, "
            f"vol={info['volume_cm3']} cm³"
        )
    else:
        print(
            f"Mesh:        triangles={info['triangle_count']}, "
            f"watertight={info.get('watertight', 'n/a')}, vol={info['volume_cm3']} cm³"
        )
    return 0


def _print_build_summary(meta: dict[str, Any]) -> None:
    val = meta["validation"]
    brep = val["brep"]
    bbox = brep["bbox_mm"]
    est = val["estimates"]
    step = val["onshape_step"]
    mesh = val["mesh_dfam"]

    print(f"=== Build: {meta['model']} ({meta['title']}) ===")
    print(f"Status:       {val['status'].upper()} (Duration: {meta.get('build_seconds', '?')}s)")
    print(f"Dimensions:   {bbox['x']} x {bbox['y']} x {bbox['z']} mm (min Z: {bbox['min'][2]} mm)")
    print(
        f"Volume:       {brep['volume_cm3']} cm³ | "
        f"PLA ~{est['pla_20pct_infill_est_g']} g (20% infill) / {est['pla_solid_g']} g (100%)"
    )
    print(
        f"B-Rep / STEP: valid={brep['is_valid']}, solids={brep['solid_count']}, "
        f"step_roundtrip={step.get('ok')}"
    )
    if mesh.get("checked"):
        print(
            f"3D Print:     watertight={mesh['watertight']}, bed_contact={mesh['bed_contact_mm2']} mm², "
            f"overhangs={mesh['overhang_area_mm2']} mm² ({mesh['overhang_pct']}%)"
        )
    for err in val["errors"]:
        print(f"  [ERROR] {err}")
    for warn in val["warnings"]:
        print(f"  [WARN]  {warn}")
    print("Exports:")
    for fmt, info in meta["files"].items():
        print(f"  - {fmt.upper()}: exports/{meta['model']}/{info['filename']} ({info['size_bytes']} B)")


def main() -> int:
    parser = argparse.ArgumentParser(description="Parametric CAD & 3D-Printing Studio CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_list = sub.add_parser("list", help="List available parametric models")
    p_list.add_argument("--json", action="store_true")
    p_list.add_argument(
        "--with-schema",
        action="store_true",
        help="Include schema and assembly metadata in JSON output",
    )

    p_schema = sub.add_parser("schema", help="Print Pydantic JSON schema for a model")
    p_schema.add_argument("model")

    p_build = sub.add_parser("build", help="Build, export, and validate a model")
    p_build.add_argument("model")
    p_build.add_argument("--params", help="Path to a parameter JSON file")
    p_build.add_argument("--params-json", help="Inline JSON with parameter values")
    p_build.add_argument("--set", action="append", help="Override parameter: key=value")
    p_build.add_argument("--formats", default=None, help="Comma-separated export formats")
    p_build.add_argument("--profile", choices=list(PROFILES.keys()), default="standard")
    p_build.add_argument("--assembly", action="store_true", help="Build assembly preview (*.assembly.glb)")
    p_build.add_argument("--progress", action="store_true", help="Emit progress lines on stderr")
    p_build.add_argument("--json", action="store_true")

    p_val = sub.add_parser("validate", help="Build and print detailed DfAM/STEP validation report")
    p_val.add_argument("model")
    p_val.add_argument("--profile", choices=list(PROFILES.keys()), default="standard")

    p_new = sub.add_parser("new", help="Scaffold a new parametric model template")
    p_new.add_argument("model")
    p_new.add_argument("--title", help="Human-readable model title")

    p_imports = sub.add_parser("imports", help="List external reference files under imports/")
    p_imports.add_argument("--json", action="store_true")

    p_inspect = sub.add_parser("inspect-import", help="Measure an external file under imports/")
    p_inspect.add_argument("path", help="Relative path inside imports/")
    p_inspect.add_argument("--json", action="store_true")

    args = parser.parse_args()
    if args.command == "list":
        return cmd_list(args)
    if args.command == "schema":
        return cmd_schema(args)
    if args.command == "build":
        return cmd_build(args)
    if args.command == "validate":
        return cmd_validate(args)
    if args.command == "new":
        return cmd_new(args)
    if args.command == "imports":
        return cmd_imports(args)
    if args.command == "inspect-import":
        return cmd_inspect_import(args)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
