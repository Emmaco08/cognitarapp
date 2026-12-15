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
