"""
CogniTara Copilot v2.17.0 - Deterministic Monochrome STEM Diagram Generator.

Security & visual invariants:
- Pure deterministic SVG preview (720x440, #ffffff canvas, #111111 ink, #666666 guides).
- Strict XML/attribute escaping on every text label; zero <script>, zero event handlers, zero external URLs.
- PNG-only database/disk storage: `validate_png_data_uri` rejects SVG/HTML/JPEG and enforces <= 350 KB (358,400 bytes).
- Python Pillow headless PNG renderer (`render_stem_diagram_png_data_uri`) produces crisp 720x440 monochrome PNGs
  when client-side `<canvas>` rasterization is not provided.
"""

from __future__ import annotations

import base64
import html
import io
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

DIAGRAM_WIDTH = 720
DIAGRAM_HEIGHT = 440
MAX_PNG_BYTES = 358_400  # 350 KB

_PNG_DATA_URI_RE = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)

_TYPE_ALIASES = {
    "coordinate_graph": "coordinate_graph",
    "cartesian_graph": "coordinate_graph",
    "cartesian": "coordinate_graph",
    "graph": "coordinate_graph",
    "geometry_triangle": "geometry_triangle",
    "right_triangle": "geometry_triangle",
    "triangle": "geometry_triangle",
    "geometry_circle": "geometry_circle",
    "circle": "geometry_circle",
    "circle_theorem": "geometry_circle",
    "venn_diagram": "venn_diagram",
    "venn_2set": "venn_diagram",
    "venn": "venn_diagram",
    "number_line": "number_line",
    "inequality": "number_line",
    "supply_demand": "supply_demand",
    "economics": "supply_demand",
    "bar_histogram": "bar_histogram",
    "histogram": "bar_histogram",
    "circuit_series_parallel": "circuit_series_parallel",
    "circuit": "circuit_series_parallel",
}

CANONICAL_DIAGRAM_TYPES = (
    "coordinate_graph",
    "geometry_triangle",
    "geometry_circle",
    "venn_diagram",
    "number_line",
    "supply_demand",
    "bar_histogram",
    "circuit_series_parallel",
)


def normalize_diagram_type(raw: Any) -> str:
    key = str(raw or "").strip().lower().replace("-", "_").replace(" ", "_")
    return _TYPE_ALIASES.get(key, "coordinate_graph")


def _esc(val: Any, max_len: int = 80) -> str:
    txt = str(val if val is not None else "").strip()[:max_len]
    return html.escape(txt, quote=True)


def _plain(val: Any, max_len: int = 80) -> str:
    return str(val if val is not None else "").strip()[:max_len]


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        n = float(val)
        return n if math.isfinite(n) else default
    except Exception:
        return default


def validate_png_data_uri(raw: Any, max_bytes: int = MAX_PNG_BYTES) -> bytes:
    """Strictly validate a PNG data URI (magic bytes + <= 350 KB + Pillow decode). Rejects SVG/JPEG/HTML."""
    s = str(raw or "").strip()
    if not s:
        raise ValueError("Diagram PNG image_data is required.")
    if "svg" in s[:40].lower():
        raise ValueError("Raw SVG storage is forbidden. Rasterize the diagram to PNG before saving.")
    m = _PNG_DATA_URI_RE.match(s)
    if not m:
        raise ValueError("Only base64 PNG data URIs (data:image/png;base64,...) are allowed for diagram storage.")
    b64 = re.sub(r"\s+", "", m.group(1))
    try:
        raw_bytes = base64.b64decode(b64, validate=True)
    except Exception:
        raise ValueError("Malformed PNG base64 payload.")
    if len(raw_bytes) < 24 or not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("Invalid PNG magic bytes. Only genuine PNG diagrams can be stored.")
    if len(raw_bytes) > max_bytes:
        kb = max_bytes // 1024
        raise ValueError(f"Diagram PNG exceeds the {kb} KB storage limit.")
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
    except Exception:
        raise ValueError("Corrupted PNG diagram image.")
    return raw_bytes


def _svg_wrap(title: str, body: str) -> str:
    safe_title = _esc(title or "STEM Diagram", 90)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {DIAGRAM_WIDTH} {DIAGRAM_HEIGHT}" '
        f'width="{DIAGRAM_WIDTH}" height="{DIAGRAM_HEIGHT}" role="img" aria-label="{safe_title}">'
        f'<rect x="0" y="0" width="{DIAGRAM_WIDTH}" height="{DIAGRAM_HEIGHT}" fill="#ffffff" stroke="#e4e4e7" stroke-width="1"/>'
        f'<text x="360" y="34" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="700" fill="#111111">{safe_title}</text>'
        f"{body}</svg>"
    )


def _render_coordinate_graph_svg(title: str, spec: Dict[str, Any]) -> str:
    ox, oy = 360, 235
    scale = 34
    parts: List[str] = []
    # Grid
    for gx in range(-6, 7):
        px = ox + gx * scale
        parts.append(f'<line x1="{px}" y1="65" x2="{px}" y2="405" stroke="#e4e4e7" stroke-width="1"/>')
        if gx != 0 and gx % 2 == 0:
            parts.append(f'<text x="{px}" y="{oy + 18}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">{gx}</text>')
    for gy in range(-4, 5):
        py = oy - gy * scale
        parts.append(f'<line x1="156" y1="{py}" x2="564" y2="{py}" stroke="#e4e4e7" stroke-width="1"/>')
        if gy != 0 and gy % 2 == 0:
            parts.append(f'<text x="{ox - 12}" y="{py + 4}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">{gy}</text>')

    # Axes
    parts.append(f'<line x1="146" y1="{oy}" x2="576" y2="{oy}" stroke="#111111" stroke-width="2"/>')
    parts.append(f'<line x1="{ox}" y1="412" x2="{ox}" y2="58" stroke="#111111" stroke-width="2"/>')
    parts.append(f'<polygon points="582,{oy} 572,{oy - 5} 572,{oy + 5}" fill="#111111"/>')
    parts.append(f'<polygon points="{ox},52 {ox - 5},62 {ox + 5},62" fill="#111111"/>')
    x_lbl = _esc(spec.get("x_label") or "x", 24)
    y_lbl = _esc(spec.get("y_label") or "y", 24)
    parts.append(f'<text x="588" y="{oy + 4}" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{x_lbl}</text>')
    parts.append(f'<text x="{ox + 12}" y="62" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{y_lbl}</text>')
    parts.append(f'<text x="{ox - 10}" y="{oy + 16}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">O</text>')

    raw_pts = spec.get("points") if isinstance(spec.get("points"), list) else [(-3, -2), (0, 1), (3, 4)]
    pts: List[Tuple[float, float]] = []
    for item in raw_pts[:20]:
        if isinstance(item, (list, tuple)) and len(item) >= 2:
            pts.append((_safe_float(item[0]), _safe_float(item[1])))
        elif isinstance(item, dict):
            pts.append((_safe_float(item.get("x")), _safe_float(item.get("y"))))
    if not pts:
        pts = [(-3, -2), (0, 1), (3, 4)]

    poly_coords = []
    for x_val, y_val in pts:
        px = max(150.0, min(570.0, ox + x_val * scale))
        py = max(62.0, min(408.0, oy - y_val * scale))
        poly_coords.append((px, py, x_val, y_val))
    if len(poly_coords) >= 2:
        pts_attr = " ".join(f"{px:.1f},{py:.1f}" for px, py, _, _ in poly_coords)
        parts.append(f'<polyline points="{pts_attr}" fill="none" stroke="#111111" stroke-width="2.5"/>')
    for px, py, xv, yv in poly_coords:
        parts.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="4.5" fill="#111111"/>')
        lbl = _esc(f"({xv:g}, {yv:g})", 24)
        parts.append(f'<text x="{px + 8:.1f}" y="{py - 8:.1f}" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">{lbl}</text>')

    return _svg_wrap(title, "".join(parts))


def _fmt_measure(val: Any, unit: str = "") -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    if unit and re.fullmatch(r"-?\d+(?:\.\d+)?", s):
        return f"{s} {unit}"
    return s


def _resolve_triangle_spec(title: str, spec: Dict[str, Any]) -> Tuple[List[str], List[str], bool]:
    raw_verts = spec.get("vertices")
    if isinstance(raw_verts, list) and len(raw_verts) >= 3:
        verts = [str(raw_verts[i] or d).strip()[:20] or d for i, d in enumerate(("A", "B", "C"))]
    elif isinstance(raw_verts, str) and len(re.sub(r"[^A-Za-z0-9]", "", raw_verts)) >= 3:
        chars = list(re.sub(r"[^A-Za-z0-9]", "", raw_verts)[:3])
        verts = chars
    else:
        verts = ["A", "B", "C"]

    right_angle = bool(spec.get("right_angle", True))
    if "right_angle" not in spec and re.search(r"\b(equilateral|isosceles|obtuse|acute)\b", title or "", re.I):
        if not re.search(r"\bright[\s-]*angled?\b", title or "", re.I):
            right_angle = False

    unit = str(spec.get("unit") or spec.get("units") or "").strip()[:12]
    sides: List[str] = []

    raw_sides = spec.get("sides")
    if isinstance(raw_sides, list) and len(raw_sides) >= 3:
        sides = [_fmt_measure(raw_sides[i], unit) for i in range(3)]
    elif isinstance(raw_sides, dict):
        s_low = {str(k).strip().lower(): v for k, v in raw_sides.items()}
        cand0 = next((s_low[k] for k in ("a", "side_a", "ab", "height", "opposite", "vertical", "leg1", "leg_1", "leg_a", "side1", "side_1") if k in s_low and s_low[k] not in (None, "")), None)
        cand1 = next((s_low[k] for k in ("b", "side_b", "bc", "base", "adjacent", "horizontal", "leg2", "leg_2", "leg_b", "side2", "side_2") if k in s_low and s_low[k] not in (None, "")), None)
        cand2 = next((s_low[k] for k in ("c", "side_c", "ac", "hypotenuse", "hyp", "diagonal", "slant", "side3", "side_3") if k in s_low and s_low[k] not in (None, "")), None)
        if cand0 is not None or cand1 is not None or cand2 is not None:
            sides = [
                _fmt_measure(cand0 if cand0 is not None else "a", unit),
                _fmt_measure(cand1 if cand1 is not None else "b", unit),
                _fmt_measure(cand2 if cand2 is not None else "c", unit),
            ]
        elif len(raw_sides) >= 3:
            vals = list(raw_sides.values())[:3]
            sides = [_fmt_measure(v, unit) for v in vals]

    if len(sides) < 3 or not all(sides):
        spec_low = {str(k).strip().lower(): v for k, v in spec.items()}
        cand0 = next((spec_low[k] for k in ("a", "side_a", "ab", "height", "opposite", "vertical", "leg1", "leg_1", "leg_a", "side1", "side_1") if k in spec_low and spec_low[k] not in (None, "")), None)
        cand1 = next((spec_low[k] for k in ("b", "side_b", "bc", "base", "adjacent", "horizontal", "leg2", "leg_2", "leg_b", "side2", "side_2") if k in spec_low and spec_low[k] not in (None, "")), None)
        cand2 = next((spec_low[k] for k in ("c", "side_c", "ac", "hypotenuse", "hyp", "diagonal", "slant", "side3", "side_3") if k in spec_low and spec_low[k] not in (None, "")), None)
        if cand0 is not None or cand1 is not None or cand2 is not None:
            sides = [
                _fmt_measure(cand0 if cand0 is not None else "a", unit),
                _fmt_measure(cand1 if cand1 is not None else "b", unit),
                _fmt_measure(cand2 if cand2 is not None else "c", unit),
            ]
        elif isinstance(spec.get("labels"), list) and len(spec.get("labels")) >= 3:
            sides = [_fmt_measure(spec["labels"][i], unit) for i in range(3)]

    if len(sides) < 3 or not all(sides):
        src_text = f"{title or ''} {spec.get('caption') or ''} {spec.get('description') or ''}"
        found = re.findall(r"\b(\d+(?:\.\d+)?\s*(?:cm|mm|m|km|in|ft|units?))\b", src_text, flags=re.I)
        if len(found) >= 3:
            picked = [re.sub(r"\s+", " ", f.strip()) for f in found[:3]]
            if right_angle:
                def _num_val(lbl: str) -> float:
                    m = re.match(r"(\d+(?:\.\d+)?)", lbl)
                    return float(m.group(1)) if m else 0.0
                picked.sort(key=_num_val)
            sides = picked

    if len(sides) < 3 or not all(sides):
        sides = ["a", "b", "c"]
    return verts, sides, right_angle


def _render_triangle_svg(title: str, spec: Dict[str, Any]) -> str:
    verts, sides, right_angle = _resolve_triangle_spec(title, spec)
    v0, v1, v2 = _esc(verts[0], 20), _esc(verts[1], 20), _esc(verts[2], 20)
    s0, s1, s2 = _esc(sides[0], 24), _esc(sides[1], 24), _esc(sides[2], 24)
    ax, ay = (210, 110) if right_angle else (360, 95)
    bx, by = (210, 355)
    cx, cy = (520, 355)
    parts = [
        f'<polygon points="{ax},{ay} {bx},{by} {cx},{cy}" fill="#fafafa" stroke="#111111" stroke-width="2.5" stroke-linejoin="round"/>',
        f'<text x="{ax - 16}" y="{ay - 10}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">{v0}</text>',
        f'<text x="{bx - 22}" y="{by + 20}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">{v1}</text>',
        f'<text x="{cx + 12}" y="{cy + 20}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">{v2}</text>',
        f'<text x="{(ax + bx) / 2 - 22:.1f}" y="{(ay + by) / 2 + 5:.1f}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">{s0}</text>',
        f'<text x="{(bx + cx) / 2:.1f}" y="{by + 28}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">{s1}</text>',
        f'<text x="{(ax + cx) / 2 + 18:.1f}" y="{(ay + cy) / 2 - 12:.1f}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">{s2}</text>',
    ]
    if right_angle:
        parts.append(f'<polyline points="{bx},{by - 22} {bx + 22},{by - 22} {bx + 22},{by}" fill="none" stroke="#111111" stroke-width="1.8"/>')
    angle_lbl = _esc(spec.get("angle_label") or "", 24)
    if angle_lbl:
        parts.append(f'<text x="{cx - 58}" y="{cy - 14}" font-family="Inter, Arial, sans-serif" font-size="13" fill="#444444">{angle_lbl}</text>')
    return _svg_wrap(title, "".join(parts))


def _render_circle_svg(title: str, spec: Dict[str, Any]) -> str:
    cx, cy, r = 360, 232, 138
    r_lbl = _esc(spec.get("radius_label") or "r", 28)
    ang_lbl = _esc(spec.get("angle_label") or "", 28)
    show_chord = bool(spec.get("show_chord", True))
    parts = [
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fafafa" stroke="#111111" stroke-width="2.5"/>',
        f'<circle cx="{cx}" cy="{cy}" r="4" fill="#111111"/>',
        f'<text x="{cx - 16}" y="{cy - 8}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">O</text>',
        f'<line x1="{cx}" y1="{cy}" x2="{cx + r}" y2="{cy}" stroke="#111111" stroke-width="2"/>',
        f'<text x="{cx + r / 2:.1f}" y="{cy - 10}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" fill="#111111">{r_lbl}</text>',
    ]
    if show_chord:
        x1, y1 = cx - int(r * 0.78), cy + int(r * 0.62)
        x2, y2 = cx + int(r * 0.78), cy + int(r * 0.62)
        parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#111111" stroke-width="2"/>')
        parts.append(f'<line x1="{cx}" y1="{cy}" x2="{x1}" y2="{y1}" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>')
        parts.append(f'<line x1="{cx}" y1="{cy}" x2="{x2}" y2="{y2}" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>')
        parts.append(f'<text x="{x1 - 18}" y="{y1 + 14}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">A</text>')
        parts.append(f'<text x="{x2 + 10}" y="{y2 + 14}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">B</text>')
    if ang_lbl:
        parts.append(f'<text x="{cx}" y="{cy + 44}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#444444">{ang_lbl}</text>')
    return _svg_wrap(title, "".join(parts))


def _render_venn_svg(title: str, spec: Dict[str, Any]) -> str:
    set_a = _esc(spec.get("set_a") or "Set A", 28)
    set_b = _esc(spec.get("set_b") or "Set B", 28)
    only_a = _esc(spec.get("only_a") if spec.get("only_a") is not None else "10", 20)
    both = _esc(spec.get("both") if spec.get("both") is not None else "6", 20)
    only_b = _esc(spec.get("only_b") if spec.get("only_b") is not None else "8", 20)
    outside = _esc(spec.get("outside") if spec.get("outside") is not None else "4", 20)
    parts = [
        '<rect x="108" y="64" width="504" height="332" rx="10" fill="#ffffff" stroke="#111111" stroke-width="2"/>',
        '<text x="124" y="88" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" fill="#111111">U</text>',
        '<circle cx="294" cy="238" r="112" fill="rgba(17,17,17,0.05)" stroke="#111111" stroke-width="2.2"/>',
        '<circle cx="426" cy="238" r="112" fill="rgba(17,17,17,0.05)" stroke="#111111" stroke-width="2.2"/>',
        f'<text x="242" y="114" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">{set_a}</text>',
        f'<text x="478" y="114" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">{set_b}</text>',
        f'<text x="242" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">{only_a}</text>',
        f'<text x="360" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">{both}</text>',
        f'<text x="478" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">{only_b}</text>',
        f'<text x="580" y="376" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="15" fill="#444444">{outside}</text>',
    ]
    return _svg_wrap(title, "".join(parts))


def _render_number_line_svg(title: str, spec: Dict[str, Any]) -> str:
    mn = int(_safe_float(spec.get("min"), -5))
    mx = int(_safe_float(spec.get("max"), 5))
    if mx <= mn:
        mn, mx = -5, 5
    span = mx - mn
    x_start, x_end, y_axis = 96, 624, 240
    parts = [
        f'<line x1="{x_start - 18}" y1="{y_axis}" x2="{x_end + 18}" y2="{y_axis}" stroke="#111111" stroke-width="2.2"/>',
        f'<polygon points="{x_end + 26},{y_axis} {x_end + 14},{y_axis - 5} {x_end + 14},{y_axis + 5}" fill="#111111"/>',
        f'<polygon points="{x_start - 26},{y_axis} {x_start - 14},{y_axis - 5} {x_start - 14},{y_axis + 5}" fill="#111111"/>',
    ]
    step = max(1, span // 12)
    for v in range(mn, mx + 1, step):
        px = x_start + ((v - mn) / span) * (x_end - x_start)
        parts.append(f'<line x1="{px:.1f}" y1="{y_axis - 9}" x2="{px:.1f}" y2="{y_axis + 9}" stroke="#111111" stroke-width="1.6"/>')
        parts.append(f'<text x="{px:.1f}" y="{y_axis + 30}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">{v}</text>')

    fr = _safe_float(spec.get("from"), -2.0)
    to = _safe_float(spec.get("to"), 3.0)
    fr_closed = bool(spec.get("from_closed", True))
    to_closed = bool(spec.get("to_closed", False))
    p_fr = max(x_start, min(x_end, x_start + ((fr - mn) / span) * (x_end - x_start)))
    p_to = max(x_start, min(x_end, x_start + ((to - mn) / span) * (x_end - x_start)))
    iy = y_axis - 44
    parts.append(f'<line x1="{p_fr:.1f}" y1="{iy}" x2="{p_to:.1f}" y2="{iy}" stroke="#111111" stroke-width="4"/>')
    parts.append(f'<line x1="{p_fr:.1f}" y1="{iy + 7}" x2="{p_fr:.1f}" y2="{y_axis}" stroke="#666666" stroke-width="1.2" stroke-dasharray="4,3"/>')
    parts.append(f'<line x1="{p_to:.1f}" y1="{iy + 7}" x2="{p_to:.1f}" y2="{y_axis}" stroke="#666666" stroke-width="1.2" stroke-dasharray="4,3"/>')
    parts.append(f'<circle cx="{p_fr:.1f}" cy="{iy}" r="6.5" fill="{"#111111" if fr_closed else "#ffffff"}" stroke="#111111" stroke-width="2.2"/>')
    parts.append(f'<circle cx="{p_to:.1f}" cy="{iy}" r="6.5" fill="{"#111111" if to_closed else "#ffffff"}" stroke="#111111" stroke-width="2.2"/>')
    return _svg_wrap(title, "".join(parts))


def _render_supply_demand_svg(title: str, spec: Dict[str, Any]) -> str:
    eq_p = _esc(spec.get("eq_price") or "P*", 24)
    eq_q = _esc(spec.get("eq_qty") or "Q*", 24)
    parts = [
        '<line x1="150" y1="365" x2="585" y2="365" stroke="#111111" stroke-width="2.2"/>',
        '<line x1="150" y1="365" x2="150" y2="78" stroke="#111111" stroke-width="2.2"/>',
        '<polygon points="592,365 581,360 581,370" fill="#111111"/>',
        '<polygon points="150,70 145,81 155,81" fill="#111111"/>',
        '<text x="580" y="392" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">Quantity (Q)</text>',
        '<text x="142" y="72" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">Price (P)</text>',
        # Demand curve (downward) & Supply curve (upward) intersecting at (360, 225)
        '<line x1="190" y1="108" x2="530" y2="342" stroke="#111111" stroke-width="2.6"/>',
        '<text x="536" y="346" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">D</text>',
        '<line x1="190" y1="342" x2="530" y2="108" stroke="#111111" stroke-width="2.6"/>',
        '<text x="536" y="112" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">S</text>',
        '<line x1="150" y1="225" x2="360" y2="225" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>',
        '<line x1="360" y1="225" x2="360" y2="365" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>',
        '<circle cx="360" cy="225" r="5.5" fill="#111111"/>',
        '<text x="372" y="218" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="700" fill="#111111">E</text>',
        f'<text x="140" y="230" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">{eq_p}</text>',
        f'<text x="360" y="388" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">{eq_q}</text>',
    ]
    return _svg_wrap(title, "".join(parts))


def _render_bar_histogram_svg(title: str, spec: Dict[str, Any]) -> str:
    raw_bars = spec.get("bars") if isinstance(spec.get("bars"), list) else [
        {"label": "A", "value": 8}, {"label": "B", "value": 14}, {"label": "C", "value": 11}, {"label": "D", "value": 6},
    ]
    bars = [
        (_esc(b.get("label") or f"#{i+1}", 16), max(0.0, _safe_float(b.get("value"), 0.0)))
        for i, b in enumerate(raw_bars[:8])
        if isinstance(b, dict)
    ] or [("A", 10.0), ("B", 20.0)]
    max_v = max([v for _, v in bars] + [1.0])
    parts = [
        '<line x1="110" y1="362" x2="620" y2="362" stroke="#111111" stroke-width="2"/>',
        '<line x1="110" y1="362" x2="110" y2="82" stroke="#111111" stroke-width="2"/>',
    ]
    slot = 480.0 / len(bars)
    bar_w = min(64.0, slot * 0.62)
    for idx, (lbl, val) in enumerate(bars):
        bh = (val / max_v) * 240.0
        bx = 125.0 + idx * slot + (slot - bar_w) / 2.0
        by = 362.0 - bh
        parts.append(f'<rect x="{bx:.1f}" y="{by:.1f}" width="{bar_w:.1f}" height="{bh:.1f}" fill="#18181b" rx="2"/>')
        parts.append(f'<text x="{bx + bar_w / 2:.1f}" y="{by - 8:.1f}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">{val:g}</text>')
        parts.append(f'<text x="{bx + bar_w / 2:.1f}" y="384" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">{lbl}</text>')
    return _svg_wrap(title, "".join(parts))


def _render_circuit_svg(title: str, spec: Dict[str, Any]) -> str:
    v_lbl = _esc(spec.get("voltage") or "12 V", 20)
    r1 = _esc(spec.get("r1") or "4 Ohm", 20)
    r2 = _esc(spec.get("r2") or "6 Ohm", 20)
    mode = str(spec.get("mode") or "series").strip().lower()
    parts = [
        # Left battery branch
        '<line x1="160" y1="120" x2="160" y2="210" stroke="#111111" stroke-width="2.2"/>',
        '<line x1="136" y1="210" x2="184" y2="210" stroke="#111111" stroke-width="2.8"/>',
        '<line x1="148" y1="228" x2="172" y2="228" stroke="#111111" stroke-width="4.2"/>',
        '<line x1="160" y1="228" x2="160" y2="330" stroke="#111111" stroke-width="2.2"/>',
        f'<text x="122" y="224" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">{v_lbl}</text>',
        '<line x1="160" y1="330" x2="560" y2="330" stroke="#111111" stroke-width="2.2"/>',
        '<line x1="560" y1="120" x2="560" y2="330" stroke="#111111" stroke-width="2.2"/>',
    ]
    if mode == "parallel":
        parts.extend([
            '<line x1="160" y1="120" x2="560" y2="120" stroke="#111111" stroke-width="2.2"/>',
            '<rect x="315" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>',
            f'<text x="360" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{r1}</text>',
            '<line x1="250" y1="120" x2="250" y2="225" stroke="#111111" stroke-width="2"/>',
            '<line x1="470" y1="120" x2="470" y2="225" stroke="#111111" stroke-width="2"/>',
            '<line x1="250" y1="225" x2="470" y2="225" stroke="#111111" stroke-width="2"/>',
            '<rect x="315" y="211" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>',
            f'<text x="360" y="230" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{r2}</text>',
        ])
    else:
        parts.extend([
            '<line x1="160" y1="120" x2="560" y2="120" stroke="#111111" stroke-width="2.2"/>',
            '<rect x="235" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>',
            f'<text x="280" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{r1}</text>',
            '<rect x="395" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>',
            f'<text x="440" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">{r2}</text>',
        ])
    return _svg_wrap(title, "".join(parts))


def render_stem_diagram_svg(
    diagram_type: str,
    title: str = "STEM Diagram",
    spec: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Render a deterministic, XSS-safe monochrome SVG diagram preview (720x440)."""
    dtype = normalize_diagram_type(diagram_type)
    clean_spec = spec if isinstance(spec, dict) else {}
    clean_title = _plain(title or dtype.replace("_", " ").title(), 90) or "STEM Diagram"

    renderers = {
        "coordinate_graph": _render_coordinate_graph_svg,
        "geometry_triangle": _render_triangle_svg,
        "geometry_circle": _render_circle_svg,
        "venn_diagram": _render_venn_svg,
        "number_line": _render_number_line_svg,
        "supply_demand": _render_supply_demand_svg,
        "bar_histogram": _render_bar_histogram_svg,
        "circuit_series_parallel": _render_circuit_svg,
    }
    svg = renderers[dtype](clean_title, clean_spec)
    return {
        "ok": True,
        "diagram_type": dtype,
        "title": clean_title,
        "caption": clean_title,
        "width": DIAGRAM_WIDTH,
        "height": DIAGRAM_HEIGHT,
        "svg": svg,
        "spec": clean_spec,
    }


def render_stem_diagram_png_data_uri(
    diagram_type: str,
    title: str = "STEM Diagram",
    spec: Optional[Dict[str, Any]] = None,
) -> str:
    """Headless Pillow 720x440 monochrome PNG renderer for Offline Studio storage & API fallback."""
    dtype = normalize_diagram_type(diagram_type)
    clean_spec = spec if isinstance(spec, dict) else {}
    clean_title = _plain(title or dtype.replace("_", " ").title(), 90) or "STEM Diagram"

    img = Image.new("RGB", (DIAGRAM_WIDTH, DIAGRAM_HEIGHT), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    ink = (17, 17, 17)
    muted = (110, 110, 110)
    grid = (228, 228, 231)

    draw.rectangle([1, 1, DIAGRAM_WIDTH - 2, DIAGRAM_HEIGHT - 2], outline=grid, width=2)
    draw.text((DIAGRAM_WIDTH // 2 - len(clean_title) * 3, 20), clean_title, fill=ink, font=font)

    if dtype == "geometry_triangle":
        verts, sides, right_angle = _resolve_triangle_spec(clean_title, clean_spec)
        a = (210, 110) if right_angle else (360, 95)
        b = (210, 355)
        c = (520, 355)
        draw.polygon([a, b, c], fill=(250, 250, 250), outline=ink)
        draw.line([a, b, c, a], fill=ink, width=3)
        if right_angle:
            draw.line([(b[0], b[1] - 22), (b[0] + 22, b[1] - 22), (b[0] + 22, b[1])], fill=ink, width=2)
        draw.text((a[0] - 18, a[1] - 16), _plain(verts[0], 16), fill=ink, font=font)
        draw.text((b[0] - 20, b[1] + 8), _plain(verts[1], 16), fill=ink, font=font)
        draw.text((c[0] + 10, c[1] + 8), _plain(verts[2], 16), fill=ink, font=font)
        draw.text(((a[0] + b[0]) // 2 - 48, (a[1] + b[1]) // 2), _plain(sides[0], 20), fill=ink, font=font)
        draw.text(((b[0] + c[0]) // 2 - 14, b[1] + 14), _plain(sides[1], 20), fill=ink, font=font)
        draw.text(((a[0] + c[0]) // 2 + 16, (a[1] + c[1]) // 2 - 14), _plain(sides[2], 20), fill=ink, font=font)
    elif dtype == "geometry_circle":
        cx, cy, r = 360, 232, 138
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(250, 250, 250), outline=ink, width=3)
        draw.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=ink)
        draw.line([(cx, cy), (cx + r, cy)], fill=ink, width=2)
        draw.text((cx - 14, cy - 16), "O", fill=ink, font=font)
        draw.text((cx + r // 2 - 12, cy - 18), _plain(clean_spec.get("radius_label") or "r", 24), fill=ink, font=font)
    elif dtype == "venn_diagram":
        draw.rectangle([108, 64, 612, 396], outline=ink, width=2)
        draw.text((120, 74), "U", fill=ink, font=font)
        draw.ellipse([182, 126, 406, 350], outline=ink, width=2)
        draw.ellipse([314, 126, 538, 350], outline=ink, width=2)
        draw.text((220, 102), _plain(clean_spec.get("set_a") or "Set A", 20), fill=ink, font=font)
        draw.text((456, 102), _plain(clean_spec.get("set_b") or "Set B", 20), fill=ink, font=font)
        draw.text((236, 232), _plain(clean_spec.get("only_a", "10"), 12), fill=ink, font=font)
        draw.text((354, 232), _plain(clean_spec.get("both", "6"), 12), fill=ink, font=font)
        draw.text((472, 232), _plain(clean_spec.get("only_b", "8"), 12), fill=ink, font=font)
    elif dtype == "number_line":
        mn = int(_safe_float(clean_spec.get("min"), -5))
        mx = int(_safe_float(clean_spec.get("max"), 5))
        if mx <= mn:
            mn, mx = -5, 5
        span = mx - mn
        x0, x1, ya = 96, 624, 240
        draw.line([(x0 - 18, ya), (x1 + 18, ya)], fill=ink, width=3)
        for v in range(mn, mx + 1, max(1, span // 10)):
            px = int(x0 + ((v - mn) / span) * (x1 - x0))
            draw.line([(px, ya - 8), (px, ya + 8)], fill=ink, width=2)
            draw.text((px - 6, ya + 16), str(v), fill=ink, font=font)
        p_fr = int(max(x0, min(x1, x0 + ((_safe_float(clean_spec.get("from"), -2) - mn) / span) * (x1 - x0))))
        p_to = int(max(x0, min(x1, x0 + ((_safe_float(clean_spec.get("to"), 3) - mn) / span) * (x1 - x0))))
        iy = ya - 44
        draw.line([(p_fr, iy), (p_to, iy)], fill=ink, width=4)
        draw.ellipse([p_fr - 6, iy - 6, p_fr + 6, iy + 6], fill=ink if clean_spec.get("from_closed", True) else (255, 255, 255), outline=ink, width=2)
        draw.ellipse([p_to - 6, iy - 6, p_to + 6, iy + 6], fill=ink if clean_spec.get("to_closed", False) else (255, 255, 255), outline=ink, width=2)
    elif dtype == "supply_demand":
        draw.line([(150, 365), (585, 365)], fill=ink, width=2)
        draw.line([(150, 365), (150, 78)], fill=ink, width=2)
        draw.line([(190, 108), (530, 342)], fill=ink, width=3)
        draw.line([(190, 342), (530, 108)], fill=ink, width=3)
        draw.ellipse([354, 219, 366, 231], fill=ink)
        draw.text((536, 336), "D", fill=ink, font=font)
        draw.text((536, 102), "S", fill=ink, font=font)
        draw.text((100, 220), _plain(clean_spec.get("eq_price") or "P*", 16), fill=muted, font=font)
        draw.text((352, 376), _plain(clean_spec.get("eq_qty") or "Q*", 16), fill=muted, font=font)
    elif dtype == "bar_histogram":
        raw_bars = clean_spec.get("bars") if isinstance(clean_spec.get("bars"), list) else [{"label": "A", "value": 4}, {"label": "B", "value": 7}, {"label": "C", "value": 5}]
        bars = [b for b in raw_bars[:10] if isinstance(b, dict)]
        if not bars:
            bars = [{"label": "A", "value": 4}, {"label": "B", "value": 7}]
        max_v = max([_safe_float(b.get("value"), 1) for b in bars] + [1.0])
        draw.line([(105, 360), (630, 360)], fill=ink, width=2)
        draw.line([(105, 360), (105, 85)], fill=ink, width=2)
        slot = max(36, int(490 / max(len(bars), 1)))
        bw = max(20, int(slot * 0.62))
        for idx, b in enumerate(bars):
            val = max(0.0, _safe_float(b.get("value"), 0.0))
            bh = int((val / max_v) * 245)
            bx = 122 + idx * slot
            draw.rectangle([bx, 360 - bh, bx + bw, 360], fill=(232, 232, 235), outline=ink, width=2)
            draw.text((bx + 2, max(66, 342 - bh)), _plain(f"{val:g}", 10), fill=ink, font=font)
            draw.text((bx, 370), _plain(b.get("label") or f"#{idx + 1}", 10), fill=muted, font=font)
    elif dtype == "circuit_series_parallel":
        # Clean monochrome rectangular circuit loop with battery + resistor blocks
        mode = str(clean_spec.get("mode") or "series").strip().lower()
        draw.rectangle([150, 120, 570, 330], outline=ink, width=3)
        # Battery gap on left vertical wire
        draw.rectangle([142, 200, 158, 250], fill=(255, 255, 255))
        draw.line([(128, 212), (172, 212)], fill=ink, width=4)
        draw.line([(138, 234), (162, 234)], fill=ink, width=2)
        draw.text((86, 214), _plain(clean_spec.get("voltage") or "12 V", 12), fill=ink, font=font)
        if mode == "parallel":
            draw.line([(250, 225), (470, 225)], fill=ink, width=2)
            draw.rectangle([315, 106, 405, 134], fill=(255, 255, 255), outline=ink, width=2)
            draw.text((346, 114), "R1", fill=ink, font=font)
            draw.rectangle([315, 211, 405, 239], fill=(255, 255, 255), outline=ink, width=2)
            draw.text((346, 219), "R2", fill=ink, font=font)
        else:
            draw.rectangle([235, 106, 325, 134], fill=(255, 255, 255), outline=ink, width=2)
            draw.text((266, 114), "R1", fill=ink, font=font)
            draw.rectangle([395, 106, 485, 134], fill=(255, 255, 255), outline=ink, width=2)
            draw.text((426, 114), "R2", fill=ink, font=font)
    else:
        # Coordinate graph crisp axes + curve
        ox, oy, sc = 360, 235, 34
        for gx in range(-6, 7):
            draw.line([(ox + gx * sc, 65), (ox + gx * sc, 405)], fill=grid, width=1)
        for gy in range(-4, 5):
            draw.line([(156, oy - gy * sc), (564, oy - gy * sc)], fill=grid, width=1)
        draw.line([(146, oy), (576, oy)], fill=ink, width=2)
        draw.line([(ox, 412), (ox, 58)], fill=ink, width=2)
        raw_pts = clean_spec.get("points") if isinstance(clean_spec.get("points"), list) else [(-3, -2), (0, 1), (3, 4)]
        pts = []
        for item in raw_pts[:20]:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                pts.append((int(max(150, min(570, ox + _safe_float(item[0]) * sc))), int(max(62, min(408, oy - _safe_float(item[1]) * sc)))))
        if len(pts) >= 2:
            draw.line(pts, fill=ink, width=3)
        for px, py in pts:
            draw.ellipse([px - 4, py - 4, px + 4, py + 4], fill=ink)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
