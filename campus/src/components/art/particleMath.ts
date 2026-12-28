// Pure deterministic 3D math ported 1-to-1 from V11 prototype:
// motion.js, particles.js, campus.js, and principal.js.
// All helper functions carry the 'worklet' directive so Reanimated UI-thread
// Skia renderers and Web HTML5 Canvas renderers share identical math.

export const TAU = Math.PI * 2;

export type CopilotShape =
  | 'robot'
  | 'knot'
  | 'atom'
  | 'book'
  | 'chart'
  | 'page'
  | 'tick'
  | 'lens';

export const COPILOT_SERIES: readonly CopilotShape[] = [
  'robot',
  'knot',
  'atom',
  'book',
  'robot',
  'chart',
  'knot',
];

export const ONBOARDING_CHAPTERS = [
  {
    num: '01',
    tag: 'Online exams',
    line1: 'Your exams,',
    line2: 'anywhere.',
    body: 'Take school exams and JAMB practice papers on your phone.',
  },
  {
    num: '02',
    tag: 'Exam tools',
    line1: 'Read at',
    line2: 'your pace.',
    body: 'Expand a passage, zoom in on a diagram or flag a question to revisit before time runs out.',
  },
  {
    num: '03',
    tag: 'Results',
    line1: 'See your',
    line2: 'progress.',
    body: 'Track your term average and review your answers as soon as your school releases results.',
  },
  {
    num: '04',
    tag: 'Copilot',
    line1: 'Plan with',
    line2: 'Copilot.',
    body: 'Teachers can draft questions and check answer keys. Admins can review school activity in one place.',
  },
  {
    num: '05',
    tag: 'School cloud',
    line1: 'Keep work',
    line2: 'in sync.',
    body: 'Papers, scores and new registrations are ready to import when your school returns to its desktop.',
  },
  {
    num: '06',
    tag: 'Your account',
    line1: 'One school.',
    line2: 'One login.',
    body: 'Enter your School ID, then sign in with the same username and password you use in class.',
  },
] as const;

export function cap01(v: number): number {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(v: number): number {
  'worklet';
  const c = v < 0 ? 0 : v > 1 ? 1 : v;
  return c * c * (3 - 2 * c);
}

// Returning launch only. Both renderers use elapsed seconds. The first-run
// six-chapter intro deliberately retains its longer independent clock.
export function replayTravel(age: number): number {
  'worklet';
  return smoothstep((age - 0.9) / 0.88);
}

export function replayDissolve(age: number, u: number): number {
  'worklet';
  return smoothstep((age - 0.91 - u * 0.18) / 0.82);
}

export function replayFormation(age: number, u: number): number {
  'worklet';
  return smoothstep((age - u * 0.14) / 0.62);
}

export function signatureSeed(name: string): number {
  'worklet';
  let key = 0;
  for (let i = 0; i < name.length; i++) {
    key = (Math.imul(key, 31) + name.charCodeAt(i)) >>> 0;
  }
  return (key + name.length + 2) % 5;
}

export interface SceneTables {
  N: number;
  noise: Float32Array; // 4 floats per particle: u, v, w, r
  globe: Float32Array; // 3 floats per particle
  book: Float32Array; // 3 floats per particle: xx, g, level
  lock: Float32Array; // 3 floats per particle: x, y, z
}

// Lightweight noise-only table for LaunchOverlay #ct-mark replay (avoids building unused globe/book/lock)
export function buildReplayNoise(N: number): Float32Array {
  'worklet';
  let seed = 115;
  const noise = new Float32Array(N * 4);
  for (let j = 0; j < N; j++) {
    const n4 = j * 4;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[n4] = seed / 4294967296;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[n4 + 1] = seed / 4294967296;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[n4 + 2] = seed / 4294967296;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[n4 + 3] = seed / 4294967296;
  }
  return noise;
}

// Exact port of motion.js lines 42-72 with isotropic density scaling for native counts
export function buildSceneTables(N: number): SceneTables {
  'worklet';
  let seed = 115;
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const noise = new Float32Array(N * 4);
  const globe = new Float32Array(N * 3);
  const book = new Float32Array(N * 3);
  const lock = new Float32Array(N * 3);

  const densityScale = Math.sqrt(N / 5100);
  const globeBody = Math.round((4200 / 5100) * N);
  const bookBase = Math.round((3200 / 5100) * N);
  const bookSpan = Math.max(1, Math.round((380 / 5100) * N));
  const lockShackle = Math.round((1550 / 5100) * N);
  const lockEdge = Math.round((2080 / 5100) * N);
  const globeCols = Math.max(32, Math.round(100 * densityScale));
  const globeRows = Math.max(1, Math.floor(globeBody / globeCols) - 1);
  const globeStep = TAU / globeCols;
  const bookCols = Math.max(16, Math.round(40 * densityScale));
  const bookRowSpan = bookCols * 2;
  const bookMaxRow = Math.max(1, Math.floor(bookBase / bookRowSpan) - 1);

  for (let j = 0; j < N; j++) {
    const u = rnd();
    const v = rnd();
    const w = rnd();
    const r = rnd();

    const n4 = j * 4;
    noise[n4] = u;
    noise[n4 + 1] = v;
    noise[n4 + 2] = w;
    noise[n4 + 3] = r;

    const n3 = j * 3;
    // Globe curved parallels
    const k = j % globeCols;
    const lat = (Math.floor(j / globeCols) / globeRows - 0.5) * Math.PI;
    const theta = k * globeStep + Math.sin(lat * 3) * 0.26;
    const cl = Math.cos(lat);
    globe[n3] = cl * Math.cos(theta);
    globe[n3 + 1] = Math.sin(lat);
    globe[n3 + 2] = cl * Math.sin(theta);

    // Open book with central binding + independently flexing upper leaves
    const leaf = j % 2 ? 1 : -1;
    const level = j < bookBase ? 0 : 1 + Math.floor((j - bookBase) / bookSpan);
    const f = j < bookBase ? (Math.floor(j / 2) % bookCols) / (bookCols - 1) : u;
    const g = j < bookBase ? Math.floor(j / bookRowSpan) / bookMaxRow : v;
    book[n3] = leaf * (0.012 + f);
    book[n3 + 1] = g - 0.5;
    book[n3 + 2] = level;

    // Padlock body carved around keyhole + rounded corners + shackle
    let x = 0;
    let y = 0;
    let guard = 0;
    do {
      x = rnd() * 1.6 - 0.8;
      y = rnd() * 1.15 - 0.23;
      guard++;
    } while (
      guard < 40 &&
      (x * x + (y - 0.21) * (y - 0.21) < 0.027 ||
        (Math.abs(x) < 0.07 + (y - 0.3) * 0.08 && y > 0.21 && y < 0.64) ||
        Math.max(0, Math.abs(x) - 0.62) ** 2 + Math.max(0, Math.abs(y - 0.345) - 0.395) ** 2 >
          0.0324)
    );
    let z = (j % 6 === 0 ? -1 : 1) * 0.19;
    if (j < lockShackle) {
      const h = u * 2.45 - 0.44;
      const d = 0.49 + 0.091 * Math.cos(v * TAU);
      const a = Math.min(1.57, Math.max(0, h));
      x = h < 0 ? -d : h > 1.57 ? d : -d * Math.cos(2 * a);
      y = -0.61 - d * Math.sin(2 * a) + Math.max(-h, h - 1.57, 0);
      z = 0.092 * Math.sin(v * TAU);
    } else if (j < lockEdge) {
      x = (u > 0.5 ? 1 : -1) * 0.8;
      z = (w - 0.5) * 0.38;
    }
    lock[n3] = x;
    lock[n3 + 1] = y;
    lock[n3 + 2] = z;
  }

  return { N, noise, globe, book, lock };
}

// Exact port of particles.js lines 3-53 -> flat Float32Array [x, y, z, b, ...]
export function buildCopilotPointField(name: CopilotShape, N: number): Float32Array {
  'worklet';
  const out = new Float32Array(N * 4);
  let seed = 62717;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const sp = (v: number, p: number) => (v < 0 ? -1 : v > 0 ? 1 : 0) * Math.pow(Math.abs(v), p);

  for (let j = 0; j < N; j++) {
    const u = rnd();
    const v = rnd();
    const w = rnd();
    const a = TAU * u;
    const d = j / N;
    const L = d < 0.5 ? -1 : 1;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    let x = 0;
    let y = 0;
    let z = 0;
    let b = 1;

    if (name === 'robot') {
      const f = (d * 2) % 1;
      if (f < 0.64) {
        const h = 0.78 + 0.22 * v;
        x = 0.8 * h * sp(ca, 0.57);
        y = 0.06 + 0.6 * h * sp(sa, 0.57);
        z = 0.32 * Math.cos(v * 2.8);
        b = 1.15 - v * 0.26;
      } else if (f < 0.77) {
        const sv = Math.sqrt(v);
        x = L * 0.865 + 0.072 * sv * sp(ca, 0.65);
        y = 0.07 + 0.22 * sv * sp(sa, 0.65);
        z = 0.1 * w;
      } else if (f < 0.86) {
        const sv = Math.sqrt(v);
        x = L * 0.252 + 0.057 * sv * sp(ca, 0.8);
        y = -0.005 + 0.124 * sv * sp(sa, 0.8);
        z = 0.375;
      } else if (f < 0.92) {
        x = (u - 0.5) * 0.38;
        y = 0.255 - x * x * 1.55 + 0.04 * v;
        z = 0.387;
      } else if (f < 0.955) {
        x = 0.036 * (u - 0.5);
        y = -0.5 - v * 0.25;
        z = 0;
      } else {
        const sv = Math.sqrt(v);
        x = sv * 0.085 * sp(ca, 1);
        y = -0.78 + sv * 0.085 * sp(sa, 1);
        z = 0.03 * w;
      }
    } else if (name === 'atom') {
      const k = ((j % 3) * TAU) / 3;
      if (d < 0.15) {
        const r = 0.18 * Math.sqrt(v);
        x = r * ca;
        y = r * sa;
        z = w * 0.15;
      } else {
        const cc = ca * 0.96;
        const ss = 0.31 * sa + 0.061 * (v - 0.5);
        const ck = Math.cos(k);
        const sk = Math.sin(k);
        x = cc * ck - ss * sk;
        y = cc * sk + ss * ck;
        z = 0.4 * sa;
      }
    } else if (name === 'book') {
      x = L * u * 0.86;
      y = ((j % 9) / 8) * 0.94 - 0.49 + 0.13 * Math.cos(u * 4.1) - v * 0.055;
      z = (0.5 - u) * 0.26;
      if ((d * 2) % 1 < 0.18) {
        x = j % 2 === 0 ? 0 : L * 0.86;
        y = w * 0.98 - 0.49 + (x === 0 ? 0.11 : -0.09);
        z = (0.5 - Math.abs(x)) * 0.26;
      }
    } else if (name === 'chart') {
      const k = j % 4;
      const hs = k === 0 ? 0.32 : k === 1 ? 0.61 : k === 2 ? 0.49 : 0.85;
      x = (k - 1.5) * 0.44 + (u - 0.5) * 0.3;
      y = 0.7 - v * hs * 1.7;
      z = 0.23 * w;
      if (d < 0.16) {
        x = (v - 0.5) * 1.8;
        y = 0.74 + w * 0.03;
      }
    } else if (name === 'page') {
      if (d < 0.52) {
        x = 0.61 * sp(ca, 0.26);
        y = 0.8 * sp(sa, 0.26);
        z = 0.08 * v;
      } else {
        x = -0.39 + u * (j % 5 === 0 ? 0.42 : 0.79);
        y = ((j % 5) - 2) * 0.24 + v * 0.062;
        z = 0.15;
      }
    } else if (name === 'tick') {
      x = -0.78 + u * 1.56;
      y = 0.56 - Math.abs(x + 0.24) * 1.14 + (v - 0.5) * 0.16;
      z = w * 0.12;
    } else if (name === 'lens') {
      if (d < 0.74) {
        const r = 0.55 + v * 0.1;
        x = -0.18 + ca * r;
        y = -0.18 + sa * r;
        z = w * 0.14;
      } else {
        x = 0.26 + u * 0.55;
        y = x + (v - 0.5) * 0.2;
        z = 0.15;
      }
    } else {
      // knot
      const r = 0.62 + 0.25 * Math.cos(3 * a);
      const t = v * TAU;
      const rr = r + 0.13 * Math.cos(t);
      x = rr * Math.cos(a * 2);
      y = rr * Math.sin(a * 2);
      z = 0.45 * Math.sin(3 * a) + 0.135 * Math.sin(t);
    }

    const idx = j * 4;
    out[idx] = x;
    out[idx + 1] = y;
    out[idx + 2] = z;
    out[idx + 3] = b;
  }

  return out;
}

// Exact port of campus.js lines 8-39: 36 loops x 89 vertices x 3 coords
export const WEAVE_LOOPS = 36;
export const WEAVE_SEGS = 88;
export const WEAVE_STRIDE = (WEAVE_SEGS + 1) * 3;

export function buildWeaveMesh(shape: number): Float32Array {
  'worklet';
  const out = new Float32Array(WEAVE_LOOPS * WEAVE_STRIDE);
  let ptr = 0;
  for (let j = 0; j < WEAVE_LOOPS; j++) {
    const u = j / WEAVE_LOOPS;
    const b = TAU * u;
    const c = Math.cos(b);
    const s = Math.sin(b);
    const q = u * 2 - 1;
    for (let i = 0; i <= WEAVE_SEGS; i++) {
      const t = (TAU * i) / WEAVE_SEGS;
      const X = Math.cos(t);
      const Y = Math.sin(t);
      let x = 0;
      let y = 0;
      let z = 0;
      if (shape === 0) {
        const a = 1.45 * q;
        const v = 0.52 + 0.34 * Math.cos(q * 3.1);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        x = 0.84 * X * ca - v * 0.45 * Y * sa;
        y = 0.84 * X * sa + v * 0.45 * Y * ca;
        z = q * 0.38 + Y * 0.45;
      } else if (shape === 1) {
        const r = 0.64 + 0.255 * Math.cos(t);
        x = r * c;
        y = r * s;
        z = 0.26 * Y + 0.32 * Math.sin(3 * b);
      } else if (shape === 2) {
        const v = 0.5 + 0.27 * Math.cos(q * 3.7);
        x = v * X;
        y = q * 0.78;
        z = v * Y;
      } else if (shape === 3) {
        const r = 0.67 + 0.18 * Math.cos(5 * t + b);
        x = X * r;
        y = Y * r;
        z = 0.23 * s + 0.19 * Math.sin(5 * t);
      } else {
        const pow3 = (val: number) =>
          (val < 0 ? -1 : val > 0 ? 1 : 0) * Math.pow(Math.abs(val), 0.28);
        x = 0.63 * pow3(X);
        z = 0.63 * pow3(Y);
        y = 0.62 * q;
      }
      out[ptr++] = x;
      out[ptr++] = y;
      out[ptr++] = z;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// V12 Copilot 13-Form + 15-Glyph Particle Engine (Exact port of copilot/app/particles.js)
// Seed = 714, LCG (Math.imul(1664525, seed) + 1013904223) >>> 0
// ---------------------------------------------------------------------------

export const V12_PARTICLE_SEED = 714;

export const V12_ART_NAMES = [
  'robot',
  'lotus',
  'mobius',
  'shell',
  'saturn',
  'waves',
  'bloom',
  'helix',
  'torus',
  'prism',
  'butterfly',
  'lantern',
  'trefoil',
] as const;

export type V12ArtName = (typeof V12_ART_NAMES)[number];

export const V12_WORK_GLYPHS = [
  'robot',
  'read',
  'draft',
  'verify',
  'search',
  'analyse',
  'learn',
  'writing',
  'people',
  'saving',
  'help',
  'scan',
  'time',
  'plan',
  'school',
] as const;

export type V12WorkGlyph = (typeof V12_WORK_GLYPHS)[number];
export type V12ParticleKey = V12ArtName | V12WorkGlyph;

const LEGACY_SHAPE_MAP: Record<string, V12ParticleKey> = {
  knot: 'trefoil',
  atom: 'saturn',
  book: 'read',
  chart: 'analyse',
  page: 'draft',
  tick: 'verify',
  lens: 'search',
  check: 'verify',
  document: 'draft',
  pen: 'writing',
  server: 'saving',
  question: 'help',
  clock: 'time',
  controls: 'plan',
  layers: 'learn',
};

export function normalizeV12ParticleKey(raw?: string | null): V12ParticleKey {
  'worklet';
  const k = String(raw || '').trim().toLowerCase();
  if ((V12_ART_NAMES as readonly string[]).includes(k)) return k as V12ArtName;
  if ((V12_WORK_GLYPHS as readonly string[]).includes(k)) return k as V12WorkGlyph;
  if (LEGACY_SHAPE_MAP[k]) return LEGACY_SHAPE_MAP[k];
  return 'robot';
}

export function createShuffledV12Bag(exclude: V12ArtName, seed = 714): V12ArtName[] {
  'worklet';
  const arr: V12ArtName[] = [];
  for (let i = 0; i < V12_ART_NAMES.length; i++) {
    if (V12_ART_NAMES[i] !== exclude) arr.push(V12_ART_NAMES[i]);
  }
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Pure worklet-safe 24x24 SVG stroke sampler for the 15 V12 glyph keys.
 * Samples exact stroke geometry from copilot/index.html SVG symbols into
 * flat [x0, y0, x1, y1, ...] micro-segments so both Web Canvas and Native Skia
 * render identical crisp glyph point clouds with zero DOM dependency.
 */
function buildGlyphStrokeSegments(key: V12WorkGlyph): Float32Array {
  'worklet';
  const segs: number[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    segs.push(x0, y0, x1, y1);
  };
  const quad = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, steps = 8) => {
    let px = x0;
    let py = y0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const nx = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const ny = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      segs.push(px, py, nx, ny);
      px = nx;
      py = ny;
    }
  };
  const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, steps = 20) => {
    let px = cx + Math.cos(a0) * rx;
    let py = cy + Math.sin(a0) * ry;
    for (let i = 1; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const nx = cx + Math.cos(a) * rx;
      const ny = cy + Math.sin(a) * ry;
      segs.push(px, py, nx, ny);
      px = nx;
      py = ny;
    }
  };
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    line(x + rr, y, x + w - rr, y);
    quad(x + w - rr, y, x + w, y, x + w, y + rr, 5);
    line(x + w, y + rr, x + w, y + h - rr);
    quad(x + w, y + h - rr, x + w, y + h, x + w - rr, y + h, 5);
    line(x + w - rr, y + h, x + rr, y + h);
    quad(x + rr, y + h, x, y + h, x, y + h - rr, 5);
    line(x, y + h - rr, x, y + rr);
    quad(x, y + rr, x, y, x + rr, y, 5);
  };

  if (key === 'robot') {
    // #i-robot: M6 6h12q3 0 3 3v8q0 3-3 3H6q-3 0-3-3V9q0-3 3-3M12 6V2M10 2h4M8 11v2M16 11v2M9 16q3 2 6 0M1 11v4M23 11v4
    roundRect(3, 6, 18, 14, 3);
    line(12, 6, 12, 2);
    line(10, 2, 14, 2);
    // Eyes (slightly weighted for immediate recognition)
    line(8, 10.6, 8, 13.4);
    line(8.2, 10.6, 8.2, 13.4);
    line(16, 10.6, 16, 13.4);
    line(15.8, 10.6, 15.8, 13.4);
    // Smile
    quad(9, 16, 12, 18, 15, 16, 8);
    // Ears
    line(1, 11, 1, 15);
    line(23, 11, 23, 15);
  } else if (key === 'read') {
    // #i-pages open book
    quad(12, 7, 7, 3, 2, 5, 8);
    line(2, 5, 2, 19);
    quad(2, 19, 7, 17, 12, 20, 8);
    quad(12, 20, 17, 17, 22, 19, 8);
    line(22, 19, 22, 5);
    quad(22, 5, 17, 3, 12, 7, 8);
    line(12, 7, 12, 20);
    line(5, 9, 9, 10);
    line(15, 10, 19, 9);
    line(5, 13, 9, 14);
    line(15, 14, 19, 13);
  } else if (key === 'draft') {
    // #i-doc
    line(6, 3, 14, 3);
    line(14, 3, 19, 8);
    line(19, 8, 19, 20);
    line(19, 20, 6, 20);
    line(6, 20, 6, 3);
    line(14, 3, 14, 8);
    line(14, 8, 19, 8);
    line(8.5, 13, 15.5, 13);
    line(8.5, 17, 13.5, 17);
  } else if (key === 'verify') {
    // #i-check-circle
    arc(12, 12, 8.5, 8.5, 0, TAU, 28);
    line(8.5, 12.2, 10.9, 14.6);
    line(10.9, 14.6, 15.5, 9.8);
  } else if (key === 'search') {
    // #i-search
    arc(11, 11, 6.5, 6.5, 0, TAU, 24);
    line(16, 16, 20.5, 20.5);
  } else if (key === 'analyse') {
    // #i-chart
    line(4, 19, 20, 19);
    line(7, 16, 7, 9);
    line(12, 16, 12, 5);
    line(17, 16, 17, 12);
  } else if (key === 'learn') {
    // #i-layers
    line(12, 3, 21, 8);
    line(21, 8, 12, 13);
    line(12, 13, 3, 8);
    line(3, 8, 12, 3);
    line(3, 13, 12, 18);
    line(12, 18, 21, 13);
  } else if (key === 'writing') {
    // #i-edit
    line(12, 20, 21, 20);
    line(16.5, 3.5, 19.5, 6.5);
    line(19.5, 6.5, 7, 19);
    line(7, 19, 3, 20);
    line(3, 20, 4, 16);
    line(4, 16, 16.5, 3.5);
  } else if (key === 'people') {
    // #i-users
    arc(9, 8, 3.5, 3.5, 0, TAU, 16);
    quad(2.5, 20, 9, 11.5, 15.5, 20, 10);
    arc(16, 8, 3.3, 3.3, -1.2, 1.2, 10);
    quad(18, 14.8, 20.8, 16.2, 21.5, 20, 6);
  } else if (key === 'saving') {
    // #i-server
    roundRect(3.5, 4, 17, 7, 1.5);
    roundRect(3.5, 13, 17, 7, 1.5);
    arc(7.5, 7.5, 0.9, 0.9, 0, TAU, 6);
    arc(7.5, 16.5, 0.9, 0.9, 0, TAU, 6);
  } else if (key === 'help') {
    // #i-help
    arc(12, 12, 8.5, 8.5, 0, TAU, 26);
    arc(12, 9.6, 2.4, 2.2, Math.PI, TAU + 0.5, 12);
    line(13.6, 11.1, 12, 13.8);
    arc(12, 17, 0.8, 0.8, 0, TAU, 6);
  } else if (key === 'scan') {
    // #i-scan
    line(3, 8, 3, 4);
    line(3, 4, 8, 4);
    line(16, 4, 21, 4);
    line(21, 4, 21, 8);
    line(3, 16, 3, 20);
    line(3, 20, 8, 20);
    line(16, 20, 21, 20);
    line(21, 20, 21, 16);
    line(2, 12, 22, 12);
  } else if (key === 'time') {
    // #i-clock
    arc(12, 12, 8.5, 8.5, 0, TAU, 26);
    line(12, 7.5, 12, 12);
    line(12, 12, 15, 14);
  } else if (key === 'plan') {
    // #i-sliders
    line(4, 7, 14, 7);
    line(18, 7, 20, 7);
    arc(16, 7, 2, 2, 0, TAU, 12);
    line(4, 17, 8, 17);
    line(12, 17, 20, 17);
    arc(10, 17, 2, 2, 0, TAU, 12);
  } else {
    // school -> #i-grad
    line(2.5, 9.5, 12, 5);
    line(12, 5, 21.5, 9.5);
    line(21.5, 9.5, 12, 14);
    line(12, 14, 2.5, 9.5);
    line(6.5, 11.6, 6.5, 16);
    quad(6.5, 16, 12, 20.5, 17.5, 16, 10);
    line(17.5, 16, 17.5, 11.6);
    line(21.5, 9.5, 21.5, 14.5);
  }

  return new Float32Array(segs);
}

/**
 * Exact V12 point-field builder matching copilot/app/particles.js (`seed = 714`).
 * Returns a packed Float32Array of length `count * 6`: [x, y, z, q, r, s] per particle.
 */
export function buildV12PointField(rawKey: string, count: number): Float32Array {
  'worklet';
  const key = normalizeV12ParticleKey(rawKey);
  const out = new Float32Array(count * 6);
  let seed = V12_PARTICLE_SEED;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (key === 'robot') {
    const {pow,cos,sin,sqrt}=Math;
    const sp=(x:number,p:number)=>Math.sign(x)*pow(Math.abs(x),p);
 for(let j=0;j<count;j++){
  const u=rand()*TAU,v=rand(),w=rand(),f=j/count,side=j%2?1:-1
  let x,y,z
  if(f<.53){
   const r=pow(v,.86),b=.605+.178*r,h=.425+.165*r
   x=b*sp(cos(u),.59);y=.06+h*sp(sin(u),.65)
   z=.18-.36*r*r-.05*w
  }else if(f<.675){
   const a=side*.259
   x=a+cos(u)*sqrt(v)*.067;y=.018+sin(u)*sqrt(v)*.125;z=.25
  }else if(f<.719){
   x=(v-.5)*.245;y=.244-.062*pow(2*v-1,2)+(w-.5)*.045;z=.27
  }else if(f<.844){
   x=side*(.849+.076*sp(cos(u),.79)*sqrt(v));y=.105+.217*sp(sin(u),.72)*sqrt(v);z=-.12+w*.17
  }else if(f<.895){
   x=(w-.5)*.054;y=-.52-.179*v;z=-.05
  }else if(f<.947){
   x=.086*cos(u)*sqrt(v);y=-.771+.086*sin(u)*sqrt(v);z=.08*cos(w*TAU)
  }else{
   x=sp(cos(u),.59)*(.97+.23*v);y=.08+(.74+.18*v)*sp(sin(u),.68);z=w-.5
  }
    const i=j*6;
    out[i]=x;out[i+1]=y;out[i+2]=z;
    out[i+3]=rand();out[i+4]=w;out[i+5]=v;
   }
   return out;
  }
  const isGlyph =
    key === 'read' ||
    key === 'draft' ||
    key === 'verify' ||
    key === 'search' ||
    key === 'analyse' ||
    key === 'learn' ||
    key === 'writing' ||
    key === 'people' ||
    key === 'saving' ||
    key === 'help' ||
    key === 'scan' ||
    key === 'time' ||
    key === 'plan' ||
    key === 'school';

  let segs: Float32Array | null = null;
  let cumLen: Float32Array | null = null;
  let totalLen = 0;

  if (isGlyph) {
    segs = buildGlyphStrokeSegments(key as V12WorkGlyph);
    const numSegs = segs.length >> 2;
    cumLen = new Float32Array(numSegs);
    for (let i = 0; i < numSegs; i++) {
      const idx = i * 4;
      const dx = segs[idx + 2] - segs[idx];
      const dy = segs[idx + 3] - segs[idx + 1];
      totalLen += Math.sqrt(dx * dx + dy * dy);
      cumLen[i] = totalLen;
    }
  }

  const invRows = 1 / Math.max(1, count / 100);

  for (let j = 0; j < count; j++) {
    const u = ((j % 100) / 100) * TAU;
    const v = Math.floor(j / 100) * invRows * TAU;
    const w = v / TAU - 0.5;
    const q = rand();
    const r = rand();
    const s = rand();

    let x = 0;
    let y = 0;
    let z = 0;

    if (key === 'trefoil') {
      const b = 0.61 + 0.225 * Math.cos(3 * u) + 0.145 * Math.cos(v);
      x = b * Math.cos(2 * u);
      y = b * Math.sin(2 * u);
      z = 0.42 * Math.sin(3 * u) + 0.215 * Math.sin(v);
    } else if (key === 'lotus') {
      const b = 0.7 + 0.21 * Math.sin(v) * Math.sin(5 * u);
      x = b * Math.cos(u);
      y = b * Math.sin(u) * 0.88;
      z = 0.49 * Math.cos(5 * u + v) + 0.13 * Math.sin(v);
    } else if (key === 'mobius') {
      const b = 0.68 + w * 0.64 * Math.cos(1.5 * u);
      x = b * Math.cos(u);
      y = b * Math.sin(u);
      z = 0.28 * Math.sin(3 * u) + w * 0.85 * Math.sin(1.5 * u);
    } else if (key === 'shell') {
      const b = 0.71 + 0.191 * Math.cos(7 * u + v) + 0.078 * Math.cos(4 * v);
      x = b * Math.cos(u);
      y = b * Math.sin(u);
      z = 0.52 * Math.sin(v) + 0.22 * Math.cos(7 * u);
    } else if (key === 'saturn') {
      if (j % 4) {
        const rad = Math.sqrt(Math.max(0, 1 - 4 * w * w));
        x = 0.69 * rad * Math.cos(u);
        y = 0.69 * w * 2;
        z = 0.69 * rad * Math.sin(u);
      } else {
        x = (1 + w * 0.25) * Math.cos(u + v);
        y = 0.32 * Math.sin(u + v);
        z = 0.7 * Math.sin(u + v);
      }
    } else if (key === 'waves') {
      x = 0.99 * Math.cos(u);
      y = 0.5 * Math.sin(2 * u + v * 0.65) + 0.26 * w;
      z = 0.48 * Math.sin(u) + w * 0.64;
    } else if (key === 'bloom') {
      const b = 0.62 + 0.32 * Math.cos(4 * u + v);
      x = b * Math.cos(u);
      y = b * Math.sin(u);
      z = 0.36 * Math.sin(4 * u + v) + 0.22 * Math.sin(v * 2);
    } else if (key === 'helix') {
      const parity = (j % 2) * Math.PI;
      x = 0.89 * (u / Math.PI - 1);
      y = (0.44 + 0.16 * Math.cos(v)) * Math.sin(u * 2 + parity) + 0.15 * Math.sin(v);
      z = 0.48 * Math.cos(u * 2 + parity);
    } else if (key === 'torus') {
      const rr = 0.61 + 0.31 * Math.cos(v);
      x = rr * Math.cos(u);
      y = rr * Math.sin(u);
      z = 0.33 * Math.sin(v) + 0.25 * Math.sin(3 * u);
    } else if (key === 'prism') {
      const b = 0.64 + 0.17 * Math.cos(3 * u + v);
      x = b * Math.cos(u);
      y = w * 1.35;
      z = b * Math.sin(u);
    } else if (key === 'butterfly') {
      x = 0.94 * Math.sin(u) * (0.86 + 0.15 * Math.cos(v));
      y = 0.62 * Math.sin(2 * u) * Math.cos(v) + 0.18 * Math.sin(3 * u);
      z = 0.51 * Math.sin(v) * Math.cos(u);
    } else if (key === 'lantern') {
      x = 0.62 * Math.cos(u) * (0.83 + 0.24 * Math.cos(v * 2));
      y = 0.88 * Math.sin(v);
      z = 0.65 * Math.sin(u) * Math.cos(v);
    } else if (segs && cumLen && totalLen > 0) {
      // Uniform arc-length sampling along stroke segments with 1.8px stroke thickness
      const targetDist = q * totalLen;
      let lo = 0;
      let hi = cumLen.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumLen[mid] < targetDist) lo = mid + 1;
        else hi = mid;
      }
      const prevLen = lo > 0 ? cumLen[lo - 1] : 0;
      const segLen = Math.max(0.0001, cumLen[lo] - prevLen);
      const frac = (targetDist - prevLen) / segLen;
      const sidx = lo * 4;
      const x0 = segs[sidx];
      const y0 = segs[sidx + 1];
      const dx = segs[sidx + 2] - x0;
      const dy = segs[sidx + 3] - y0;
      const invL = 1 / Math.max(0.0001, Math.sqrt(dx * dx + dy * dy));
      const nx = -dy * invL;
      const ny = dx * invL;
      // Stroke thickness jitter (+/- 0.85 viewBox units matching lineWidth=1.8 in particles.js)
      const jitter = (r - 0.5) * 1.65;
      const px = x0 + dx * frac + nx * jitter;
      const py = y0 + dy * frac + ny * jitter;
      // Exact scale(5,5) translate(2,2) in 140x140 -> (coord*5 + 10 - 70)/62 = (coord - 12)/12.4
      x = (px - 12) / 12.4;
      y = (py - 12) / 12.4;
      z = 0.18 * s;
    } else {
      x = 0.8 * Math.cos(TAU * q);
      y = 0.8 * Math.sin(TAU * q);
      z = 0.4;
    }

    const o = j * 6;
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = z;
    out[o + 3] = q;
    out[o + 4] = r;
    out[o + 5] = s;
  }

  return out;
}
