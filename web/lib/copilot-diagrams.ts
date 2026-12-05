/**
 * CogniTara Copilot v2.17.0 - Deterministic Monochrome STEM Diagram Generator (TypeScript Mirror).
 *
 * Security & visual invariants:
 * - Pure deterministic monochrome SVG preview (720x440, #ffffff canvas, #111111 ink, #666666 guides).
 * - Strict XML/attribute escaping on every text label; zero <script>, zero event handlers, zero external URLs.
 * - PNG-only storage validator (`validatePngDataUri`) rejects SVG/HTML/JPEG and enforces <= 350 KB (358,400 bytes).
 */

export const DIAGRAM_WIDTH = 720;
export const DIAGRAM_HEIGHT = 440;
export const MAX_PNG_BYTES = 358_400; // 350 KB

const PNG_DATA_URI_RE = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i;

const TYPE_ALIASES: Record<string, string> = {
  coordinate_graph: "coordinate_graph",
  cartesian_graph: "coordinate_graph",
  cartesian: "coordinate_graph",
  graph: "coordinate_graph",
  geometry_triangle: "geometry_triangle",
  right_triangle: "geometry_triangle",
  triangle: "geometry_triangle",
  geometry_circle: "geometry_circle",
  circle: "geometry_circle",
  circle_theorem: "geometry_circle",
  venn_diagram: "venn_diagram",
  venn_2set: "venn_diagram",
  venn: "venn_diagram",
  number_line: "number_line",
  inequality: "number_line",
  supply_demand: "supply_demand",
  economics: "supply_demand",
  bar_histogram: "bar_histogram",
  histogram: "bar_histogram",
  circuit_series_parallel: "circuit_series_parallel",
  circuit: "circuit_series_parallel",
};

export function normalizeDiagramType(raw: unknown): string {
  const key = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  return TYPE_ALIASES[key] || "coordinate_graph";
}

function escXml(val: unknown, maxLen = 80): string {
  return String(val ?? "")
    .trim()
    .slice(0, maxLen)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function safeNum(val: unknown, def = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : def;
}

export function validatePngDataUri(raw: unknown, maxBytes = MAX_PNG_BYTES): string {
  const s = String(raw || "").trim();
  if (!s) throw new Error("Diagram PNG image_data is required.");
  if (s.slice(0, 40).toLowerCase().includes("svg")) {
    throw new Error("Raw SVG storage is forbidden. Rasterize the diagram to PNG before saving.");
  }
  const m = PNG_DATA_URI_RE.exec(s);
  if (!m) {
    throw new Error("Only base64 PNG data URIs (data:image/png;base64,...) are allowed for diagram storage.");
  }
  const b64 = m[1].replace(/\s+/g, "");
  if (!b64 || b64.length % 4 === 1) throw new Error("Malformed PNG base64 payload.");
  const buf = Buffer.from(b64, "base64");
  if (
    buf.length < 24 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    throw new Error("Invalid PNG magic bytes. Only genuine PNG diagrams can be stored.");
  }
  if (buf.length > maxBytes) {
    throw new Error(`Diagram PNG exceeds the ${Math.floor(maxBytes / 1024)} KB storage limit.`);
  }
  return `data:image/png;base64,${b64}`;
}

function svgWrap(title: string, body: string): string {
  const safeTitle = escXml(title || "STEM Diagram", 90);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DIAGRAM_WIDTH} ${DIAGRAM_HEIGHT}" ` +
    `width="${DIAGRAM_WIDTH}" height="${DIAGRAM_HEIGHT}" role="img" aria-label="${safeTitle}">` +
    `<rect x="0" y="0" width="${DIAGRAM_WIDTH}" height="${DIAGRAM_HEIGHT}" fill="#ffffff" stroke="#e4e4e7" stroke-width="1"/>` +
    `<text x="360" y="34" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="700" fill="#111111">${safeTitle}</text>` +
    `${body}</svg>`
  );
}

function renderCoordinateGraphSvg(title: string, spec: Record<string, unknown>): string {
  const ox = 360;
  const oy = 235;
  const scale = 34;
  const parts: string[] = [];
  for (let gx = -6; gx <= 6; gx++) {
    const px = ox + gx * scale;
    parts.push(`<line x1="${px}" y1="65" x2="${px}" y2="405" stroke="#e4e4e7" stroke-width="1"/>`);
    if (gx !== 0 && gx % 2 === 0) {
      parts.push(`<text x="${px}" y="${oy + 18}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">${gx}</text>`);
    }
  }
  for (let gy = -4; gy <= 4; gy++) {
    const py = oy - gy * scale;
    parts.push(`<line x1="156" y1="${py}" x2="564" y2="${py}" stroke="#e4e4e7" stroke-width="1"/>`);
    if (gy !== 0 && gy % 2 === 0) {
      parts.push(`<text x="${ox - 12}" y="${py + 4}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">${gy}</text>`);
    }
  }
  parts.push(`<line x1="146" y1="${oy}" x2="576" y2="${oy}" stroke="#111111" stroke-width="2"/>`);
  parts.push(`<line x1="${ox}" y1="412" x2="${ox}" y2="58" stroke="#111111" stroke-width="2"/>`);
  parts.push(`<polygon points="582,${oy} 572,${oy - 5} 572,${oy + 5}" fill="#111111"/>`);
  parts.push(`<polygon points="${ox},52 ${ox - 5},62 ${ox + 5},62" fill="#111111"/>`);
  parts.push(`<text x="588" y="${oy + 4}" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${escXml(spec.x_label || "x", 24)}</text>`);
  parts.push(`<text x="${ox + 12}" y="62" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${escXml(spec.y_label || "y", 24)}</text>`);
  parts.push(`<text x="${ox - 10}" y="${oy + 16}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="11" fill="#666666">O</text>`);

  const rawPts = Array.isArray(spec.points) ? spec.points : [[-3, -2], [0, 1], [3, 4]];
  const pts: Array<[number, number]> = [];
  for (const item of rawPts.slice(0, 20)) {
    if (Array.isArray(item) && item.length >= 2) pts.push([safeNum(item[0]), safeNum(item[1])]);
    else if (item && typeof item === "object") pts.push([safeNum((item as any).x), safeNum((item as any).y)]);
  }
  const usePts = pts.length ? pts : [[-3, -2], [0, 1], [3, 4]] as Array<[number, number]>;
  const mapped = usePts.map(([xv, yv]) => ({
    px: Math.max(150, Math.min(570, ox + xv * scale)),
    py: Math.max(62, Math.min(408, oy - yv * scale)),
    xv,
    yv,
  }));
  if (mapped.length >= 2) {
    parts.push(`<polyline points="${mapped.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(" ")}" fill="none" stroke="#111111" stroke-width="2.5"/>`);
  }
  for (const p of mapped) {
    parts.push(`<circle cx="${p.px.toFixed(1)}" cy="${p.py.toFixed(1)}" r="4.5" fill="#111111"/>`);
    parts.push(`<text x="${(p.px + 8).toFixed(1)}" y="${(p.py - 8).toFixed(1)}" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">${escXml(`(${p.xv}, ${p.yv})`, 24)}</text>`);
  }
  return svgWrap(title, parts.join(""));
}

function fmtMeasure(val: unknown, unit = ""): string {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (!s) return "";
  if (unit && /^-?\d+(?:\.\d+)?$/.test(s)) return `${s} ${unit}`;
  return s;
}

function pickByKeys(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      const v = obj[k];
      if (v !== null && v !== undefined && String(v).trim() !== "") return v;
    }
  }
  return undefined;
}

function resolveTriangleSpec(title: string, spec: Record<string, unknown>): { verts: string[]; sides: string[]; rightAngle: boolean } {
  let verts: string[] = ["A", "B", "C"];
  if (Array.isArray(spec.vertices) && spec.vertices.length >= 3) {
    verts = ["A", "B", "C"].map((d, i) => String(spec.vertices ? (spec.vertices as unknown[])[i] ?? d : d).trim().slice(0, 20) || d);
  } else if (typeof spec.vertices === "string") {
    const cleaned = spec.vertices.replace(/[^A-Za-z0-9]/g, "");
    if (cleaned.length >= 3) verts = [cleaned[0], cleaned[1], cleaned[2]];
  }

  let rightAngle = spec.right_angle !== false;
  if (spec.right_angle === undefined && /\b(equilateral|isosceles|obtuse|acute)\b/i.test(title || "")) {
    if (!/\bright[\s-]*angled?\b/i.test(title || "")) rightAngle = false;
  }

  const unit = String(spec.unit || spec.units || "").trim().slice(0, 12);
  let sides: string[] = [];

  const k0 = ["a", "side_a", "ab", "height", "opposite", "vertical", "leg1", "leg_1", "leg_a", "side1", "side_1"];
  const k1 = ["b", "side_b", "bc", "base", "adjacent", "horizontal", "leg2", "leg_2", "leg_b", "side2", "side_2"];
  const k2 = ["c", "side_c", "ac", "hypotenuse", "hyp", "diagonal", "slant", "side3", "side_3"];

  if (Array.isArray(spec.sides) && spec.sides.length >= 3) {
    sides = [0, 1, 2].map((i) => fmtMeasure((spec.sides as unknown[])[i], unit));
  } else if (spec.sides && typeof spec.sides === "object" && !Array.isArray(spec.sides)) {
    const low: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(spec.sides as Record<string, unknown>)) low[k.trim().toLowerCase()] = v;
    const c0 = pickByKeys(low, k0);
    const c1 = pickByKeys(low, k1);
    const c2 = pickByKeys(low, k2);
    if (c0 !== undefined || c1 !== undefined || c2 !== undefined) {
      sides = [fmtMeasure(c0 ?? "a", unit), fmtMeasure(c1 ?? "b", unit), fmtMeasure(c2 ?? "c", unit)];
    } else {
      const vals = Object.values(spec.sides as Record<string, unknown>);
      if (vals.length >= 3) sides = [0, 1, 2].map((i) => fmtMeasure(vals[i], unit));
    }
  }

  if (sides.length < 3 || sides.some((s) => !s)) {
    const low: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(spec)) low[k.trim().toLowerCase()] = v;
    const c0 = pickByKeys(low, k0);
    const c1 = pickByKeys(low, k1);
    const c2 = pickByKeys(low, k2);
    if (c0 !== undefined || c1 !== undefined || c2 !== undefined) {
      sides = [fmtMeasure(c0 ?? "a", unit), fmtMeasure(c1 ?? "b", unit), fmtMeasure(c2 ?? "c", unit)];
    } else if (Array.isArray(spec.labels) && spec.labels.length >= 3) {
      sides = [0, 1, 2].map((i) => fmtMeasure((spec.labels as unknown[])[i], unit));
    }
  }

  if (sides.length < 3 || sides.some((s) => !s)) {
    const srcText = `${title || ""} ${String(spec.caption || "")} ${String(spec.description || "")}`;
    const matches = Array.from(srcText.matchAll(/\b(\d+(?:\.\d+)?\s*(?:cm|mm|m|km|in|ft|units?))\b/gi)).map((m) =>
      m[1].trim().replace(/\s+/g, " ")
    );
    if (matches.length >= 3) {
      const picked = matches.slice(0, 3);
      if (rightAngle) {
        const numOf = (lbl: string) => {
          const m = lbl.match(/^(\d+(?:\.\d+)?)/);
          return m ? Number(m[1]) : 0;
        };
        picked.sort((x, y) => numOf(x) - numOf(y));
      }
      sides = picked;
    }
  }

  if (sides.length < 3 || sides.some((s) => !s)) {
    sides = ["a", "b", "c"];
  }
  return { verts, sides, rightAngle };
}

function renderTriangleSvg(title: string, spec: Record<string, unknown>): string {
  const { verts, sides, rightAngle } = resolveTriangleSpec(title, spec);
  const ax = rightAngle ? 210 : 360;
  const ay = rightAngle ? 110 : 95;
  const bx = 210;
  const by = 355;
  const cx = 520;
  const cy = 355;
  const parts = [
    `<polygon points="${ax},${ay} ${bx},${by} ${cx},${cy}" fill="#fafafa" stroke="#111111" stroke-width="2.5" stroke-linejoin="round"/>`,
    `<text x="${ax - 16}" y="${ay - 10}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">${escXml(verts[0], 20)}</text>`,
    `<text x="${bx - 22}" y="${by + 20}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">${escXml(verts[1], 20)}</text>`,
    `<text x="${cx + 12}" y="${cy + 20}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#111111">${escXml(verts[2], 20)}</text>`,
    `<text x="${((ax + bx) / 2 - 22).toFixed(1)}" y="${((ay + by) / 2 + 5).toFixed(1)}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">${escXml(sides[0], 24)}</text>`,
    `<text x="${((bx + cx) / 2).toFixed(1)}" y="${by + 28}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">${escXml(sides[1], 24)}</text>`,
    `<text x="${((ax + cx) / 2 + 18).toFixed(1)}" y="${((ay + cy) / 2 - 12).toFixed(1)}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">${escXml(sides[2], 24)}</text>`,
  ];
  if (rightAngle) {
    parts.push(`<polyline points="${bx},${by - 22} ${bx + 22},${by - 22} ${bx + 22},${by}" fill="none" stroke="#111111" stroke-width="1.8"/>`);
  }
  if (spec.angle_label) {
    parts.push(`<text x="${cx - 58}" y="${cy - 14}" font-family="Inter, Arial, sans-serif" font-size="13" fill="#444444">${escXml(spec.angle_label, 24)}</text>`);
  }
  return svgWrap(title, parts.join(""));
}

function renderCircleSvg(title: string, spec: Record<string, unknown>): string {
  const cx = 360;
  const cy = 232;
  const r = 138;
  const parts = [
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fafafa" stroke="#111111" stroke-width="2.5"/>`,
    `<circle cx="${cx}" cy="${cy}" r="4" fill="#111111"/>`,
    `<text x="${cx - 16}" y="${cy - 8}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">O</text>`,
    `<line x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="#111111" stroke-width="2"/>`,
    `<text x="${(cx + r / 2).toFixed(1)}" y="${cy - 10}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" fill="#111111">${escXml(spec.radius_label || "r", 28)}</text>`,
  ];
  if (spec.show_chord !== false) {
    const x1 = cx - Math.round(r * 0.78);
    const y1 = cy + Math.round(r * 0.62);
    const x2 = cx + Math.round(r * 0.78);
    const y2 = cy + Math.round(r * 0.62);
    parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111111" stroke-width="2"/>`);
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${x1}" y2="${y1}" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>`);
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>`);
    parts.push(`<text x="${x1 - 18}" y="${y1 + 14}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">A</text>`);
    parts.push(`<text x="${x2 + 10}" y="${y2 + 14}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">B</text>`);
  }
  if (spec.angle_label) {
    parts.push(`<text x="${cx}" y="${cy + 44}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#444444">${escXml(spec.angle_label, 28)}</text>`);
  }
  return svgWrap(title, parts.join(""));
}

function renderVennSvg(title: string, spec: Record<string, unknown>): string {
  const parts = [
    `<rect x="108" y="64" width="504" height="332" rx="10" fill="#ffffff" stroke="#111111" stroke-width="2"/>`,
    `<text x="124" y="88" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" fill="#111111">U</text>`,
    `<circle cx="294" cy="238" r="112" fill="rgba(17,17,17,0.05)" stroke="#111111" stroke-width="2.2"/>`,
    `<circle cx="426" cy="238" r="112" fill="rgba(17,17,17,0.05)" stroke="#111111" stroke-width="2.2"/>`,
    `<text x="242" y="114" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">${escXml(spec.set_a || "Set A", 28)}</text>`,
    `<text x="478" y="114" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">${escXml(spec.set_b || "Set B", 28)}</text>`,
    `<text x="242" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">${escXml(spec.only_a ?? "10", 20)}</text>`,
    `<text x="360" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">${escXml(spec.both ?? "6", 20)}</text>`,
    `<text x="478" y="244" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="700" fill="#111111">${escXml(spec.only_b ?? "8", 20)}</text>`,
    `<text x="580" y="376" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="15" fill="#444444">${escXml(spec.outside ?? "4", 20)}</text>`,
  ];
  return svgWrap(title, parts.join(""));
}

function renderNumberLineSvg(title: string, spec: Record<string, unknown>): string {
  let mn = Math.trunc(safeNum(spec.min, -5));
  let mx = Math.trunc(safeNum(spec.max, 5));
  if (mx <= mn) {
    mn = -5;
    mx = 5;
  }
  const span = mx - mn;
  const xStart = 96;
  const xEnd = 624;
  const yAxis = 240;
  const parts = [
    `<line x1="${xStart - 18}" y1="${yAxis}" x2="${xEnd + 18}" y2="${yAxis}" stroke="#111111" stroke-width="2.2"/>`,
    `<polygon points="${xEnd + 26},${yAxis} ${xEnd + 14},${yAxis - 5} ${xEnd + 14},${yAxis + 5}" fill="#111111"/>`,
    `<polygon points="${xStart - 26},${yAxis} ${xStart - 14},${yAxis - 5} ${xStart - 14},${yAxis + 5}" fill="#111111"/>`,
  ];
  const step = Math.max(1, Math.floor(span / 12));
  for (let v = mn; v <= mx; v += step) {
    const px = xStart + ((v - mn) / span) * (xEnd - xStart);
    parts.push(`<line x1="${px.toFixed(1)}" y1="${yAxis - 9}" x2="${px.toFixed(1)}" y2="${yAxis + 9}" stroke="#111111" stroke-width="1.6"/>`);
    parts.push(`<text x="${px.toFixed(1)}" y="${yAxis + 30}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">${v}</text>`);
  }
  const fr = safeNum(spec.from, -2);
  const to = safeNum(spec.to, 3);
  const frClosed = spec.from_closed !== false;
  const toClosed = Boolean(spec.to_closed);
  const pFr = Math.max(xStart, Math.min(xEnd, xStart + ((fr - mn) / span) * (xEnd - xStart)));
  const pTo = Math.max(xStart, Math.min(xEnd, xStart + ((to - mn) / span) * (xEnd - xStart)));
  const iy = yAxis - 44;
  parts.push(`<line x1="${pFr.toFixed(1)}" y1="${iy}" x2="${pTo.toFixed(1)}" y2="${iy}" stroke="#111111" stroke-width="4"/>`);
  parts.push(`<line x1="${pFr.toFixed(1)}" y1="${iy + 7}" x2="${pFr.toFixed(1)}" y2="${yAxis}" stroke="#666666" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  parts.push(`<line x1="${pTo.toFixed(1)}" y1="${iy + 7}" x2="${pTo.toFixed(1)}" y2="${yAxis}" stroke="#666666" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  parts.push(`<circle cx="${pFr.toFixed(1)}" cy="${iy}" r="6.5" fill="${frClosed ? "#111111" : "#ffffff"}" stroke="#111111" stroke-width="2.2"/>`);
  parts.push(`<circle cx="${pTo.toFixed(1)}" cy="${iy}" r="6.5" fill="${toClosed ? "#111111" : "#ffffff"}" stroke="#111111" stroke-width="2.2"/>`);
  return svgWrap(title, parts.join(""));
}

function renderSupplyDemandSvg(title: string, spec: Record<string, unknown>): string {
  const parts = [
    `<line x1="150" y1="365" x2="585" y2="365" stroke="#111111" stroke-width="2.2"/>`,
    `<line x1="150" y1="365" x2="150" y2="78" stroke="#111111" stroke-width="2.2"/>`,
    `<polygon points="592,365 581,360 581,370" fill="#111111"/>`,
    `<polygon points="150,70 145,81 155,81" fill="#111111"/>`,
    `<text x="580" y="392" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">Quantity (Q)</text>`,
    `<text x="142" y="72" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="#111111">Price (P)</text>`,
    `<line x1="190" y1="108" x2="530" y2="342" stroke="#111111" stroke-width="2.6"/>`,
    `<text x="536" y="346" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">D</text>`,
    `<line x1="190" y1="342" x2="530" y2="108" stroke="#111111" stroke-width="2.6"/>`,
    `<text x="536" y="112" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">S</text>`,
    `<line x1="150" y1="225" x2="360" y2="225" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>`,
    `<line x1="360" y1="225" x2="360" y2="365" stroke="#666666" stroke-width="1.5" stroke-dasharray="5,4"/>`,
    `<circle cx="360" cy="225" r="5.5" fill="#111111"/>`,
    `<text x="372" y="218" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="700" fill="#111111">E</text>`,
    `<text x="140" y="230" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">${escXml(spec.eq_price || "P*", 24)}</text>`,
    `<text x="360" y="388" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111111">${escXml(spec.eq_qty || "Q*", 24)}</text>`,
  ];
  return svgWrap(title, parts.join(""));
}

function renderBarHistogramSvg(title: string, spec: Record<string, unknown>): string {
  const rawBars = Array.isArray(spec.bars)
    ? spec.bars
    : [
        { label: "A", value: 8 },
        { label: "B", value: 14 },
        { label: "C", value: 11 },
        { label: "D", value: 6 },
      ];
  const bars = rawBars
    .slice(0, 8)
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
    .map((b, i) => ({ label: escXml(b.label || `#${i + 1}`, 16), value: Math.max(0, safeNum(b.value, 0)) }));
  const useBars = bars.length ? bars : [{ label: "A", value: 10 }, { label: "B", value: 20 }];
  const maxV = Math.max(1, ...useBars.map((b) => b.value));
  const parts = [
    `<line x1="110" y1="362" x2="620" y2="362" stroke="#111111" stroke-width="2"/>`,
    `<line x1="110" y1="362" x2="110" y2="82" stroke="#111111" stroke-width="2"/>`,
  ];
  const slot = 480 / useBars.length;
  const barW = Math.min(64, slot * 0.62);
  useBars.forEach((b, idx) => {
    const bh = (b.value / maxV) * 240;
    const bx = 125 + idx * slot + (slot - barW) / 2;
    const by = 362 - bh;
    parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="#18181b" rx="2"/>`);
    parts.push(`<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 8).toFixed(1)}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">${b.value}</text>`);
    parts.push(`<text x="${(bx + barW / 2).toFixed(1)}" y="384" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" fill="#111111">${b.label}</text>`);
  });
  return svgWrap(title, parts.join(""));
}

function renderCircuitSvg(title: string, spec: Record<string, unknown>): string {
  const vLbl = escXml(spec.voltage || "12 V", 20);
  const r1 = escXml(spec.r1 || "4 Ohm", 20);
  const r2 = escXml(spec.r2 || "6 Ohm", 20);
  const mode = String(spec.mode || "series").trim().toLowerCase();
  const parts = [
    `<line x1="160" y1="120" x2="160" y2="210" stroke="#111111" stroke-width="2.2"/>`,
    `<line x1="136" y1="210" x2="184" y2="210" stroke="#111111" stroke-width="2.8"/>`,
    `<line x1="148" y1="228" x2="172" y2="228" stroke="#111111" stroke-width="4.2"/>`,
    `<line x1="160" y1="228" x2="160" y2="330" stroke="#111111" stroke-width="2.2"/>`,
    `<text x="122" y="224" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111111">${vLbl}</text>`,
    `<line x1="160" y1="330" x2="560" y2="330" stroke="#111111" stroke-width="2.2"/>`,
    `<line x1="560" y1="120" x2="560" y2="330" stroke="#111111" stroke-width="2.2"/>`,
    `<line x1="160" y1="120" x2="560" y2="120" stroke="#111111" stroke-width="2.2"/>`,
  ];
  if (mode === "parallel") {
    parts.push(
      `<rect x="315" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>`,
      `<text x="360" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${r1}</text>`,
      `<line x1="250" y1="120" x2="250" y2="225" stroke="#111111" stroke-width="2"/>`,
      `<line x1="470" y1="120" x2="470" y2="225" stroke="#111111" stroke-width="2"/>`,
      `<line x1="250" y1="225" x2="470" y2="225" stroke="#111111" stroke-width="2"/>`,
      `<rect x="315" y="211" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>`,
      `<text x="360" y="230" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${r2}</text>`
    );
  } else {
    parts.push(
      `<rect x="235" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>`,
      `<text x="280" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${r1}</text>`,
      `<rect x="395" y="106" width="90" height="28" fill="#ffffff" stroke="#111111" stroke-width="2.2"/>`,
      `<text x="440" y="125" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" fill="#111111">${r2}</text>`
    );
  }
  return svgWrap(title, parts.join(""));
}

export function renderStemDiagramSvg(
  diagramType: string,
  title = "STEM Diagram",
  spec: Record<string, unknown> = {}
): {
  ok: true;
  diagram_type: string;
  title: string;
  caption: string;
  width: number;
  height: number;
  svg: string;
  spec: Record<string, unknown>;
} {
  const dtype = normalizeDiagramType(diagramType);
  const cleanSpec = spec && typeof spec === "object" ? spec : {};
  const cleanTitle = String(title || dtype.replace(/_/g, " ")).trim().slice(0, 90) || "STEM Diagram";

  let svg: string;
  switch (dtype) {
    case "geometry_triangle":
      svg = renderTriangleSvg(cleanTitle, cleanSpec);
      break;
    case "geometry_circle":
      svg = renderCircleSvg(cleanTitle, cleanSpec);
      break;
    case "venn_diagram":
      svg = renderVennSvg(cleanTitle, cleanSpec);
      break;
    case "number_line":
      svg = renderNumberLineSvg(cleanTitle, cleanSpec);
      break;
    case "supply_demand":
      svg = renderSupplyDemandSvg(cleanTitle, cleanSpec);
      break;
    case "bar_histogram":
      svg = renderBarHistogramSvg(cleanTitle, cleanSpec);
      break;
    case "circuit_series_parallel":
      svg = renderCircuitSvg(cleanTitle, cleanSpec);
      break;
    default:
      svg = renderCoordinateGraphSvg(cleanTitle, cleanSpec);
      break;
  }

  return {
    ok: true,
    diagram_type: dtype,
    title: cleanTitle,
    caption: cleanTitle,
    width: DIAGRAM_WIDTH,
    height: DIAGRAM_HEIGHT,
    svg,
    spec: cleanSpec,
  };
}
