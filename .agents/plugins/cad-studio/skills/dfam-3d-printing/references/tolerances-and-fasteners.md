# Tolerances, Clearances & Metric Hardware (FDM)

All values are available directly in `cad_lib/dfam.py` via `STANDARD_FDM` and `METRIC_FASTENERS`.

## Fit Clearances (Total Diametral Gap)

| Fit Type | Clearance (mm) | Use Case |
| :--- | :--- | :--- |
| **Snug / Press Fit** | `0.10 – 0.15` | Clips, press-fit pins, tight lids |
| **Sliding / Slip Fit** | `0.25 – 0.30` | Sliding rails, removable covers |
| **Loose / Hinge Fit** | `0.40 – 0.50` | Hinges, free-rotating shafts |

## Metric Fasteners & Heat-Set Inserts (`METRIC_FASTENERS`)

| Size | Close Through-Hole | Normal Through-Hole | Counterbore Ø | Heat-Set Hole Ø | Insert Depth | Min. Boss OD |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **M2** | `2.2 mm` | `2.4 mm` | `4.2 mm` | `3.2 mm` | `4.5 mm` | `7.2 mm` |
| **M2.5** | `2.7 mm` | `2.9 mm` | `5.0 mm` | `3.7 mm` | `5.0 mm` | `7.7 mm` |
| **M3** | `3.2 mm` | `3.4 mm` | `6.0 mm` | `4.2 mm` | `6.5 mm` | `8.6 mm` |
| **M4** | `4.3 mm` | `4.5 mm` | `7.6 mm` | `5.6 mm` | `9.0 mm` | `10.4 mm` |
| **M5** | `5.3 mm` | `5.5 mm` | `9.2 mm` | `6.4 mm` | `10.5 mm` | `12.0 mm` |
| **M6** | `6.4 mm` | `6.6 mm` | `10.8 mm` | `8.0 mm` | `13.5 mm` | `14.0 mm` |

> [!TIP]
> Always model blind holes for heat-set inserts at least `1.0–1.5 mm` deeper than the insert length so displaced molten plastic has room to flow without blocking the bottom.
