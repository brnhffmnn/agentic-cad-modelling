"""Parametric model discovery and schema inspection."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

from pydantic import BaseModel


def get_models_dir(workspace_root: Path) -> Path:
    """Return the models directory inside the workspace."""
    return workspace_root / "models"


def list_models(workspace_root: Path) -> list[dict[str, Any]]:
    """Discover all valid model packages under models/<name>/model.py."""
    models_dir = get_models_dir(workspace_root)
    if not models_dir.exists():
        return []

    items: list[dict[str, Any]] = []
    for entry in sorted(models_dir.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir():
            continue
        model_file = entry / "model.py"
        if not model_file.exists():
            continue
        try:
            mod = load_model_module(workspace_root, entry.name)
            meta = getattr(mod, "METADATA", {}) or {}
            items.append(
                {
                    "name": entry.name,
                    "title": meta.get("title", entry.name.replace("_", " ").title()),
                    "description": meta.get("description", ""),
                    "category": meta.get("category", "general"),
                    "path": str(model_file),
                }
            )
        except Exception as exc:
            items.append(
                {
                    "name": entry.name,
                    "title": entry.name,
                    "description": f"Error loading model: {exc}",
                    "category": "error",
                    "path": str(model_file),
                    "error": str(exc),
                }
            )
    return items


def load_model_module(workspace_root: Path, model_name: str) -> ModuleType:
    """Dynamically load models/<model_name>/model.py and validate its contract."""
    model_file = get_models_dir(workspace_root) / model_name / "model.py"
    if not model_file.exists():
        raise FileNotFoundError(f"Model '{model_name}' not found at {model_file}")

    root_str = str(workspace_root)
    if root_str not in sys.path:
        sys.path.insert(0, root_str)

    mod_key = f"cad_models.{model_name}"
    spec = importlib.util.spec_from_file_location(mod_key, model_file)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not create module spec for {model_file}")

    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_key] = module
    spec.loader.exec_module(module)

    params_cls = getattr(module, "Params", None)
    build_fn = getattr(module, "build", None)
    if params_cls is None or not issubclass(params_cls, BaseModel):
        raise TypeError(f"{model_file} must define a Pydantic class 'Params(BaseModel)'.")
    if build_fn is None or not callable(build_fn):
        raise TypeError(f"{model_file} must define a callable 'build(params)'.")

    return module


def detect_assembly_support(mod: ModuleType, schema: dict[str, Any]) -> dict[str, Any]:
    """Detect whether a model supports a dedicated assembly preview."""
    build_assembly_fn = getattr(mod, "build_assembly", None)
    if callable(build_assembly_fn):
        return {
            "supported": True,
            "strategy": "build_assembly",
            "assembly_value": None,
            "default_value": None,
            "modes": [],
        }

    props = schema.get("properties") or {}
    view_prop = props.get("view_mode") or {}
    enum_vals = view_prop.get("enum") or []
    if isinstance(enum_vals, list) and enum_vals:
        matched = next(
            (v for v in enum_vals if isinstance(v, str) and "assembly" in v.lower()),
            None,
        )
        if matched is not None:
            return {
                "supported": True,
                "strategy": "view_mode",
                "assembly_value": matched,
                "default_value": view_prop.get("default", enum_vals[0]),
                "modes": enum_vals,
            }

    return {
        "supported": False,
        "strategy": None,
        "assembly_value": None,
        "default_value": None,
        "modes": [],
    }


def get_model_schema(workspace_root: Path, model_name: str) -> dict[str, Any]:
    """Return metadata, Pydantic JSON schema, assembly capability, and defaults."""
    mod = load_model_module(workspace_root, model_name)
    params_cls: type[BaseModel] = getattr(mod, "Params")
    meta = getattr(mod, "METADATA", {}) or {}
    schema = params_cls.model_json_schema()
    defaults = params_cls().model_dump()
    return {
        "name": model_name,
        "title": meta.get("title", model_name.replace("_", " ").title()),
        "description": meta.get("description", ""),
        "category": meta.get("category", "general"),
        "notes": meta.get("notes", ""),
        "schema": schema,
        "defaults": defaults,
        "assembly": detect_assembly_support(mod, schema),
    }
