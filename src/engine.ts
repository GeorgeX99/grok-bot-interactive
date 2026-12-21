import {
  BOT_COLORS,
  BOT_SHAPES,
  BOT_STATES,
  type BotColor,
  type BotColorInput,
  type BotShape,
  type BotState,
  type BotTheme,
  type GrokBotController,
  type GrokBotOptions,
} from './types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const N = 96;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const KAPPA = 0.55228475;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const hypot = Math.hypot;

type Sdf = (x: number, y: number) => number;

interface ShapeDef {
  id: string;
  label: string;
  sdf: Sdf;
  eye: [number, number, number];
}

interface ShapeData {
  pts: Float32Array;
  ax: number;
  ay: number;
  es: number;
  minInnerR: number;
}

interface PaletteEntry {
  id: string;
  label: string;
  hex: string;
}

interface OrbitDef {
  color: string;
  R: number;
  speed: number;
  phase: number;
  tiltX: number;
  tiltZ: number;
  prec: number;
  arc: number;
  w: number;
}

interface OrbitNodes {
  back: SVGPathElement;
  front: SVGPathElement;
  phase: number;
}

interface Tumble {
  phi: number;
  a: number;
  p: number;
  dir: number;
}

let instanceSeq = 0;

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

const sdCircle = (cx: number, cy: number, r: number): Sdf => (x, y) => hypot(x - cx, y - cy) - r;

const rotateSDF = (f: Sdf, deg: number): Sdf => {
  const c = Math.cos(-deg * DEG);
  const s = Math.sin(-deg * DEG);
  return (x, y) => f(x * c - y * s, x * s + y * c);
};

const roundSDF = (f: Sdf, r: number): Sdf => (x, y) => f(x, y) - r;

const sunion = (k: number, ...fs: Sdf[]): Sdf => (x, y) => {
  let d = fs[0](x, y);
  for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y), k);
  return d;
};

function polygonSDF(verts: Array<[number, number]>): Sdf {
  const n = verts.length;
  return (px, py) => {
    let d = (px - verts[0][0]) ** 2 + (py - verts[0][1]) ** 2;
    let sign = 1;
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const ex = verts[j][0] - verts[i][0];
      const ey = verts[j][1] - verts[i][1];
      const wx = px - verts[i][0];
      const wy = py - verts[i][1];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
      const bx = wx - ex * t;
      const by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = py >= verts[i][1];
      const c2 = py < verts[j][1];
      const c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) sign = -sign;
    }
    return sign * Math.sqrt(d);
  };
}

function ngonSDF(sides: number, rotDeg: number, rounding: number, inner?: number): Sdf {
  const pts: Array<[number, number]> = [];
  const steps = inner ? sides * 2 : sides;
  for (let i = 0; i < steps; i++) {
    const a = (rotDeg - 90) * DEG + (TAU * i) / steps;
    const r = inner && (i & 1) ? inner : 1;
    pts.push([Math.cos(a) * (r - rounding), Math.sin(a) * (r - rounding)]);
  }
  return roundSDF(polygonSDF(pts), rounding);
}

function segmentSDF(ax: number, ay: number, bx: number, by: number, r: number): Sdf {
  const bax = bx - ax;
  const bay = by - ay;
  const l2 = bax * bax + bay * bay;
  return (x, y) => {
    const h = clamp(((x - ax) * bax + (y - ay) * bay) / l2, 0, 1);
    return hypot(x - ax - bax * h, y - ay - bay * h) - r;
  };
}

function unevenCapsuleSDF(r1: number, r2: number, h: number): Sdf {
  const b = (r1 - r2) / h;
  const a = Math.sqrt(1 - b * b);
  return (x, y) => {
    x = Math.abs(x);
    y = -y;
    const k = -b * x + a * y;
    if (k < 0) return hypot(x, y) - r1;
    if (k > a * h) return hypot(x, y - h) - r2;
    return a * x + b * y - r1;
  };
}

const PICKER_SHAPE_DEFS: ShapeDef[] = [
  { id: 'circle', label: 'Circle', sdf: sdCircle(0, 0, 1), eye: [0.0, 0.0, 1.0] },
  {
    id: 'cloud',
    label: 'Cloud',
    sdf: sunion(
      0.10,
      sdCircle(-0.48, 0.12, 0.43),
      sdCircle(-0.08, -0.26, 0.50),
      sdCircle(0.44, -0.08, 0.45),
      sdCircle(0.36, 0.34, 0.41),
      sdCircle(-0.12, 0.36, 0.42),
      sdCircle(0, 0, 0.52),
    ),
    eye: [0.0, 0.0, 0.92],
  },
  { id: 'diamond', label: 'Tilted Square', sdf: rotateSDF(ngonSDF(4, 45, 0.32), 14), eye: [0.0, 0.0, 0.95] },
  { id: 'sparkle', label: 'Sparkle', sdf: ngonSDF(4, 0, 0.22, 0.54), eye: [0.0, 0.0, 0.72] },
  {
    id: 'clover',
    label: 'Clover',
    sdf: sunion(
      0.18,
      sdCircle(0, -0.48, 0.47),
      sdCircle(0.48, 0, 0.47),
      sdCircle(0, 0.48, 0.47),
      sdCircle(-0.48, 0, 0.47),
      sdCircle(0, 0, 0.50),
    ),
    eye: [0.0, 0.0, 0.86],
  },
  { id: 'pebble', label: 'Pebble', sdf: rotateSDF(unevenCapsuleSDF(0.66, 0.38, 0.48), -112), eye: [0.0, 0.0, 0.88] },
  {
    id: 'flower',
    label: 'Flower',
    sdf: sunion(
      0.06,
      sdCircle(0, 0, 0.64),
      ...Array.from({ length: 8 }, (_, i) =>
        sdCircle(Math.cos((i * TAU) / 8 + 0.2) * 0.62, Math.sin((i * TAU) / 8 + 0.2) * 0.62, 0.33),
      ),
    ),
    eye: [0.0, 0.0, 0.90],
  },
  { id: 'squircle', label: 'Squircle', sdf: ngonSDF(4, 45, 0.36), eye: [0.0, 0.0, 0.94] },
  { id: 'drop', label: 'Drop', sdf: sunion(0.56, sdCircle(0, 0.16, 0.72), sdCircle(0, -0.66, 0.17)), eye: [0.0, 0.04, 0.88] },
  { id: 'dome', label: 'Dome', sdf: (x, y) => smax(sdCircle(0, 0.24, 0.92)(x, y), y - 0.58, 0.14), eye: [0.0, 0.06, 0.86] },
  { id: 'pill', label: 'Pill', sdf: segmentSDF(-0.36, 0, 0.36, 0, 0.56), eye: [0.0, 0.0, 0.88] },
  { id: 'capsule', label: 'Capsule', sdf: rotateSDF(segmentSDF(0, -0.32, 0, 0.32, 0.56), -7), eye: [0.0, 0.0, 0.86] },
  { id: 'triangle', label: 'Triangle', sdf: rotateSDF(ngonSDF(3, 90, 0.30), -8), eye: [0.0, 0.04, 0.74] },
  { id: 'pentagon', label: 'Pentagon', sdf: rotateSDF(ngonSDF(5, 0, 0.26), -10), eye: [0.0, 0.0, 0.88] },
  { id: 'hexagon', label: 'Hexagon', sdf: rotateSDF(ngonSDF(6, 0, 0.26), 8), eye: [0.0, 0.0, 0.94] },
  { id: 'burst', label: 'Burst', sdf: ngonSDF(8, 0, 0.14, 0.75), eye: [0.0, 0.0, 0.88] },
];

const EXTRA_SHAPE_DEFS: ShapeDef[] = [
  { id: 'egg', label: 'Egg', sdf: sunion(0.60, sdCircle(0, 0.14, 0.80), sdCircle(0, -0.30, 0.56)), eye: [0.0, -0.04, 0.92] },
];

const ALERT_BAR_SDF = segmentSDF(0.08, -0.92, -0.01, 0.22, 0.20);

function buildShapeData(sdf: Sdf, eyeMeta: [number, number, number], normalizeArea = true): ShapeData {
  const pts = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const a = -Math.PI * 0.5 + (TAU * i) / N;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let lo = 0;
    let hi = 1.6;
    while (hi < 4.0 && sdf(dx * hi, dy * hi) < 0) hi *= 1.5;
    for (let k = 0; k < 18; k++) {
      const m = 0.5 * (lo + hi);
      if (sdf(dx * m, dy * m) < 0) lo = m;
      else hi = m;
    }
    const r = 0.5 * (lo + hi);
    pts[i * 2] = dx * r;
    pts[i * 2 + 1] = dy * r;
  }

  if (normalizeArea) {
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    for (let i = 0; i < N; i++) {
      const x = pts[i * 2];
      const y = pts[i * 2 + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const cx = 0.5 * (x0 + x1);
    const cy = 0.5 * (y0 + y1);
    for (let i = 0; i < N; i++) {
      pts[i * 2] -= cx;
      pts[i * 2 + 1] -= cy;
    }

    let area2 = 0;
    let maxR = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const xi = pts[i * 2];
      const yi = pts[i * 2 + 1];
      const xj = pts[j * 2];
      const yj = pts[j * 2 + 1];
      area2 += xi * yj - xj * yi;
      const r = hypot(xi, yi);
      if (r > maxR) maxR = r;
    }
    const area = Math.abs(area2) * 0.5;
    const targetArea = Math.PI * 0.94 * 0.94;
    let scale = Math.sqrt(targetArea / Math.max(0.01, area));
    if (maxR * scale > 1.04) scale = 1.04 / maxR;
    if (maxR * scale < 0.92) scale = 0.92 / maxR;

    for (let i = 0; i < N; i++) {
      pts[i * 2] *= scale;
      pts[i * 2 + 1] *= scale;
    }
  }

  const [ax, ay, es] = eyeMeta;
  let minInnerR = 1e9;
  for (let i = 0; i < N; i++) {
    const d = hypot(pts[i * 2] - ax, pts[i * 2 + 1] - ay);
    if (d < minInnerR) minInnerR = d;
  }

  return { pts, ax, ay, es, minInnerR };
}

const SHAPES: Record<string, ShapeData> = {};
for (const def of [...PICKER_SHAPE_DEFS, ...EXTRA_SHAPE_DEFS]) {
  SHAPES[def.id] = buildShapeData(def.sdf, def.eye, true);
}
const ALERT_DATA = buildShapeData(ALERT_BAR_SDF, [0, 0, 1], false);
const DOT_DATA = buildShapeData(sdCircle(0, 0, 1), [0, 0, 1], false);

const PALETTE: PaletteEntry[] = [
  { id: 'black', label: 'Black', hex: '#111111' },
  { id: 'blue', label: 'Blue', hex: '#1084FE' },
  { id: 'purple', label: 'Purple', hex: '#9159FE' },
  { id: 'red', label: 'Red', hex: '#FF263C' },
  { id: 'tangerine', label: 'Tangerine', hex: '#FF6A00' },
  { id: 'orange', label: 'Orange', hex: '#FF9800' },
  { id: 'green', label: 'Green', hex: '#00C972' },
  { id: 'teal', label: 'Teal', hex: '#00B5A6' },
  { id: 'pink', label: 'Pink', hex: '#FF2F9A' },
  { id: 'brown', label: 'Brown', hex: '#8E5B34' },
  { id: 'gray', label: 'Gray', hex: '#7A7A7A' },
  { id: 'white', label: 'White', hex: '#FFFFFF' },
];

function normalizeHex(input: string): string | null {
  const raw = input.trim();
  const hex = raw.startsWith('#') ? raw.slice(1) : raw;
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toUpperCase()}`;
  }
  return null;
}

function resolveColor(input: BotColorInput): PaletteEntry | null {
  const named = PALETTE.find((c) => c.id === input);
  if (named) return named;
  const hex = normalizeHex(input);
  if (!hex) return null;
  return { id: hex, label: hex, hex };
}

function hexLuminance(hex: string): number {
  const c = hex.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

class Spring {
  x: number;
  t: number;
  v: number;
  k: number;
  d: number;

  constructor(val: number, k: number, d: number) {
    this.x = val;
    this.t = val;
    this.v = 0;
    this.k = k;
    this.d = d;
  }

  step(dt: number): void {
    const a = -this.k * (this.x - this.t) - this.d * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }

  set(t: number): void {
    this.t = t;
  }

  snap(x: number): void {
    this.x = this.t = x;
    this.v = 0;
  }

  kick(v: number): void {
    this.v += v;
  }
}

const WORK_CYCLE = ['egg', 'hexagon', 'triangle', 'sparkle', 'circle'] as const;

const ORBIT_SEGMENTS = 24;
const ORBIT_DEFS: OrbitDef[] = [
  { color: '#00C2FF', R: 1.21, speed: 3.1, phase: 0.2, tiltX: 0.46, tiltZ: -0.34, prec: 0.22, arc: 1.45, w: 0.068 },
  { color: '#FF2F9A', R: 1.26, speed: -2.7, phase: 1.5, tiltX: -0.58, tiltZ: 0.42, prec: -0.18, arc: 1.35, w: 0.064 },
  { color: '#FF8A00', R: 1.18, speed: 3.5, phase: 2.8, tiltX: 0.70, tiltZ: 0.20, prec: 0.26, arc: 1.25, w: 0.060 },
  { color: '#1084FE', R: 1.28, speed: -3.0, phase: 4.1, tiltX: -0.34, tiltZ: -0.58, prec: -0.24, arc: 1.50, w: 0.066 },
  { color: '#FFD000', R: 1.22, speed: 2.8, phase: 5.3, tiltX: 0.26, tiltZ: 0.72, prec: 0.20, arc: 1.30, w: 0.058 },
];

function isBotShape(value: string): value is BotShape {
  return (BOT_SHAPES as readonly string[]).includes(value);
}

function isBotState(value: string): value is BotState {
  return (BOT_STATES as readonly string[]).includes(value);
}

function isBotColor(value: string): value is BotColor {
  return (BOT_COLORS as readonly string[]).includes(value);
}

function svgEl<K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, name);
}

function sizeToCss(size: number | string): string {
  return typeof size === 'number' ? `${size}px` : size;
}

export function createGrokBot(container: HTMLElement, options: GrokBotOptions = {}): GrokBotController {
  const uid = `grok-bot-${++instanceSeq}-${Math.random().toString(36).slice(2, 9)}`;
  const clipId = `${uid}-clip`;
  const interactive = options.interactive !== false;

  const initialShape: BotShape = options.shape && isBotShape(options.shape) ? options.shape : 'circle';
  const initialColor = resolveColor(options.color ?? 'black') ?? PALETTE[0];
  const initialState: BotState = options.state && isBotState(options.state) ? options.state : 'idle';
  const initialTheme: BotTheme = options.theme === 'dark' ? 'dark' : 'light';

  const svg = svgEl('svg');
  svg.setAttribute('viewBox', '-1.60 -1.60 3.20 3.20');
  svg.setAttribute('shape-rendering', 'geometricPrecision');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Grok Bot interactive logo');
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.display = 'block';
  svg.style.overflow = 'hidden';
  svg.style.touchAction = 'none';
  svg.style.userSelect = 'none';

  const defs = svgEl('defs');
  const clipPath = svgEl('clipPath');
  clipPath.setAttribute('id', clipId);
  const bodyClipPathEl = svgEl('path');
  clipPath.appendChild(bodyClipPathEl);
  defs.appendChild(clipPath);
  svg.appendChild(defs);

  const backOrbitsEl = svgEl('g');
  backOrbitsEl.setAttribute('fill', 'none');
  backOrbitsEl.setAttribute('stroke-linecap', 'round');
  svg.appendChild(backOrbitsEl);

  const typingGroup = svgEl('g');
  const typingDotLeftEl = svgEl('circle');
  typingDotLeftEl.setAttribute('cx', '-0.58');
  typingDotLeftEl.setAttribute('cy', '0');
  typingDotLeftEl.setAttribute('r', '0');
  const typingDotRightEl = svgEl('circle');
  typingDotRightEl.setAttribute('cx', '0.58');
  typingDotRightEl.setAttribute('cy', '0');
  typingDotRightEl.setAttribute('r', '0');
  typingGroup.appendChild(typingDotLeftEl);
  typingGroup.appendChild(typingDotRightEl);
  svg.appendChild(typingGroup);

  const alertGroup = svgEl('g');
  const alertDotEl = svgEl('circle');
  alertDotEl.setAttribute('cx', '-0.02');
  alertDotEl.setAttribute('cy', '0.72');
  alertDotEl.setAttribute('r', '0');
  alertGroup.appendChild(alertDotEl);
  svg.appendChild(alertGroup);

  const bodyGroupEl = svgEl('g');
  const bodyPathEl = svgEl('path');
  const eyesGroupEl = svgEl('g');
  eyesGroupEl.setAttribute('clip-path', `url(#${clipId})`);
  const eyeLeftEl = svgEl('path');
  const eyeRightEl = svgEl('path');
  eyesGroupEl.appendChild(eyeLeftEl);
  eyesGroupEl.appendChild(eyeRightEl);
  bodyGroupEl.appendChild(bodyPathEl);
  bodyGroupEl.appendChild(eyesGroupEl);
  svg.appendChild(bodyGroupEl);

  const notifyGroup = svgEl('g');
  const notifyRingEl = svgEl('circle');
  notifyRingEl.setAttribute('cx', '0.68');
  notifyRingEl.setAttribute('cy', '-0.68');
  notifyRingEl.setAttribute('r', '0');
  const notifyDotEl = svgEl('circle');
  notifyDotEl.setAttribute('cx', '0.68');
  notifyDotEl.setAttribute('cy', '-0.68');
  notifyDotEl.setAttribute('r', '0');
  notifyDotEl.setAttribute('fill', '#1E8BF0');
  notifyGroup.appendChild(notifyRingEl);
  notifyGroup.appendChild(notifyDotEl);
  svg.appendChild(notifyGroup);

  const sleepZsGroupEl = svgEl('g');
  sleepZsGroupEl.setAttribute('opacity', '0');
  sleepZsGroupEl.setAttribute('font-family', '-apple-system, BlinkMacSystemFont, Inter, sans-serif');
  sleepZsGroupEl.setAttribute('font-weight', '600');
  sleepZsGroupEl.setAttribute('text-anchor', 'middle');
  const sleepZNodes: SVGTextElement[] = [];
  const zSeeds: Array<[string, string, string]> = [
    ['0.6', '-0.6', '0.20'],
    ['0.8', '-0.8', '0.24'],
    ['1.0', '-1.0', '0.27'],
  ];
  for (const [x, y, fontSize] of zSeeds) {
    const node = svgEl('text');
    node.setAttribute('x', x);
    node.setAttribute('y', y);
    node.setAttribute('font-size', fontSize);
    node.setAttribute('opacity', '0');
    node.textContent = 'z';
    sleepZsGroupEl.appendChild(node);
    sleepZNodes.push(node);
  }
  svg.appendChild(sleepZsGroupEl);

  const frontOrbitsEl = svgEl('g');
  frontOrbitsEl.setAttribute('fill', 'none');
  frontOrbitsEl.setAttribute('stroke-linecap', 'round');
  svg.appendChild(frontOrbitsEl);

  const prevDisplay = container.style.display;
  const prevWidth = container.style.width;
  const prevHeight = container.style.height;
  const prevCursor = container.style.cursor;
  const prevTouchAction = container.style.touchAction;
  const prevUserSelect = container.style.userSelect;

  if (!container.style.display) container.style.display = 'inline-block';
  container.style.touchAction = 'none';
  container.style.userSelect = 'none';
  if (interactive) container.style.cursor = 'pointer';
  if (options.size != null) {
    const cssSize = sizeToCss(options.size);
    container.style.width = cssSize;
    container.style.height = cssSize;
  }
  container.appendChild(svg);

  const curPts = Float32Array.from(SHAPES.circle.pts);
  const velPts = new Float32Array(N * 2);
  const tgtPts = Float32Array.from(SHAPES.circle.pts);

  const S = {
    scale: new Spring(1.0, 260, 27),
    sx: new Spring(1.0, 320, 28),
    sy: new Spring(1.0, 320, 28),
    offY: new Spring(0.0, 280, 26),
    bodyX: new Spring(0.0, 95, 16),
    bodyY: new Spring(0.0, 95, 16),
    bodyRot: new Spring(0.0, 140, 19),
    lookX: new Spring(0.0, 260, 28),
    lookY: new Spring(-0.04, 260, 28),
    eyeW: new Spring(0.33, 280, 27),
    eyeH: new Spring(0.66, 280, 27),
    eyeGap: new Spring(0.55, 260, 26),
    eyeRot: new Spring(0, 240, 25),
    eyeOp: new Spring(1.0, 260, 26),
    openL: new Spring(1.0, 780, 44),
    openR: new Spring(1.0, 780, 44),
    happy: new Spring(0.0, 260, 26),
    curious: new Spring(0.0, 220, 24),
    sleep: new Spring(0.0, 160, 22),
    pet: new Spring(0.0, 140, 20),
    eyeAX: new Spring(SHAPES.circle.ax, 240, 26),
    eyeAY: new Spring(SHAPES.circle.ay, 240, 26),
    eyeSc: new Spring(SHAPES.circle.es, 240, 26),
    safeR: new Spring(SHAPES.circle.minInnerR, 240, 26),
    typing: new Spring(0.0, 240, 26),
    alertD: new Spring(0.0, 300, 24),
    notify: new Spring(0.0, 320, 24),
    orbits: new Spring(0.0, 120, 19),
  };

  const app = {
    state: 'idle' as BotState,
    baseShape: initialShape,
    activeShape: initialShape as string,
    color: initialColor,
    theme: initialTheme,
    time: 0,
    rafId: 0,
    destroyed: false,

    rectCX: 0,
    rectCY: 0,
    rectR: 150,

    pointerActive: false,
    pointerX: 0,
    pointerY: 0,
    lastPointerTime: -10,
    pointerRefX: 0,
    pointerRefY: 0,
    manualLookHold: 0,

    lagLookX: 0.0,
    lagLookY: -0.04,
    prevLookTargetX: 0.0,
    prevLookTargetY: -0.04,
    lastSaccadeBlink: -10,

    responseElapsed: 0,
    responsePhase: 0,

    clickBurstCount: 0,
    lastClickTime: -10,
    laughTimer: 0,
    laughElapsed: 0,

    petPrevX: 0,
    petPrevY: 0,
    petPrevTime: -10,
    petLastDir: 0,
    petReversals: 0,
    petRubDist: 0,
    petHoldTimer: 0,
    petWasActive: false,

    lastActivityTime: 0,
    boredSighTimer: 3.2,
    drowsyNodTimer: 2.2,
    sleepTime: 0,
    wakeShakeTimer: 0,

    nextBlink: 2.2,
    blinkTimerL: 0,
    blinkTimerR: 0,
    blinkDelayR: 0,
    doubleBlinkPending: false,
    nextGlance: 3.0,
    glanceX: 0.0,
    glanceY: -0.04,

    winkTimer: 0,
    winkSide: 'R' as 'L' | 'R',
    happyTimer: 0,

    spinActive: false,
    spinStart: 0,
    spinDur: 0.92,
    spinDir: 1,
    spinTilt: 0,

    workIdx: 0,
    workTimer: 0,
    orbitTime: 0,
    typingTime: 0,
  };

  const orbitNodes: OrbitNodes[] = ORBIT_DEFS.map((o) => {
    const back = svgEl('path');
    back.setAttribute('stroke', o.color);
    back.setAttribute('stroke-width', o.w.toFixed(3));
    backOrbitsEl.appendChild(back);

    const front = svgEl('path');
    front.setAttribute('stroke', o.color);
    front.setAttribute('stroke-width', o.w.toFixed(3));
    frontOrbitsEl.appendChild(front);

    return { back, front, phase: o.phase };
  });

  function syncMetrics(): void {
    const r = svg.getBoundingClientRect();
    app.rectCX = r.left + r.width * 0.5;
    app.rectCY = r.top + r.height * 0.5;
    app.rectR = Math.max(40, r.width * 0.5);
  }

  function markActivity(): void {
    app.lastActivityTime = app.time;
  }

  function applyColors(): void {
    const hex = app.color.hex;
    const lum = hexLuminance(hex);
    const eyeHex = lum > 0.55 ? '#111111' : '#FFFFFF';

    bodyPathEl.setAttribute('fill', hex);
    typingDotLeftEl.setAttribute('fill', hex);
    typingDotRightEl.setAttribute('fill', hex);
    alertDotEl.setAttribute('fill', hex);

    const zColor = app.theme === 'light' ? 'rgba(17,17,17,0.42)' : 'rgba(244,244,245,0.46)';
    sleepZsGroupEl.setAttribute('fill', zColor);

    const needsRim = (app.theme === 'light' && lum > 0.88) || (app.theme === 'dark' && lum < 0.025);
    if (needsRim) {
      bodyPathEl.setAttribute('stroke', app.theme === 'light' ? 'rgba(17,17,17,0.14)' : 'rgba(255,255,255,0.18)');
      bodyPathEl.setAttribute('stroke-width', '0.026');
    } else {
      bodyPathEl.removeAttribute('stroke');
      bodyPathEl.removeAttribute('stroke-width');
    }

    eyeLeftEl.setAttribute('fill', eyeHex);
    eyeRightEl.setAttribute('fill', eyeHex);
    notifyRingEl.setAttribute('fill', app.theme === 'light' ? '#f6f6f4' : '#0c0c0e');
  }

  function setColorInternal(col: PaletteEntry): void {
    app.color = col;
    applyColors();
    S.scale.kick(0.9);
  }

  function morphToData(data: ShapeData, shapeId: string | null, subtlePop: boolean): void {
    tgtPts.set(data.pts);
    if (shapeId) {
      app.activeShape = shapeId;
      S.eyeAX.set(data.ax);
      S.eyeAY.set(data.ay);
      S.eyeSc.set(data.es);
      S.safeR.set(data.minInnerR);
    }
    if (subtlePop) {
      S.sx.kick(1.2);
      S.sy.kick(-1.2);
    }
  }

  function selectShape(shapeId: string, userInitiated: boolean): void {
    const data = SHAPES[shapeId];
    if (!data) return;
    if (userInitiated) {
      if (isBotShape(shapeId)) app.baseShape = shapeId;
      if (app.state === 'alert' || app.state === 'wait' || app.state === 'sleep') {
        setStateInternal('idle');
      }
    }
    if (app.state !== 'alert' && app.state !== 'wait') {
      morphToData(data, shapeId, true);
    }
  }

  type EyePreset = 'normal' | 'aha' | 'notify' | 'focused' | 'happy' | 'laugh' | 'pet';

  function setEyePreset(preset: EyePreset): void {
    if (preset === 'normal') {
      S.eyeW.set(0.33);
      S.eyeH.set(0.66);
      S.eyeGap.set(0.55);
      S.eyeRot.set(0);
      S.happy.set(0);
    } else if (preset === 'aha') {
      S.eyeW.set(0.37);
      S.eyeH.set(0.74);
      S.eyeGap.set(0.59);
      S.eyeRot.set(0);
      S.happy.set(0);
    } else if (preset === 'notify') {
      S.eyeW.set(0.42);
      S.eyeH.set(0.46);
      S.eyeGap.set(0.62);
      S.eyeRot.set(0);
      S.happy.set(0);
    } else if (preset === 'focused') {
      S.eyeW.set(0.32);
      S.eyeH.set(0.54);
      S.eyeGap.set(0.52);
      S.eyeRot.set(0);
      S.happy.set(0);
    } else if (preset === 'happy') {
      S.eyeW.set(0.39);
      S.eyeH.set(0.44);
      S.eyeGap.set(0.58);
      S.eyeRot.set(0);
      S.happy.set(1);
    } else if (preset === 'laugh') {
      S.eyeW.set(0.41);
      S.eyeH.set(0.40);
      S.eyeGap.set(0.58);
      S.eyeRot.set(0);
      S.happy.set(1);
    } else if (preset === 'pet') {
      S.eyeW.set(0.40);
      S.eyeH.set(0.38);
      S.eyeGap.set(0.58);
      S.eyeRot.set(0);
      S.happy.set(1);
    }
  }

  function setStateInternal(newState: BotState): void {
    const prev = app.state;
    app.state = newState;

    S.typing.set(0);
    S.alertD.set(0);
    S.notify.set(0);
    S.orbits.set(0);
    S.sleep.set(0);
    S.scale.set(1.0);
    S.sx.set(1.0);
    S.sy.set(1.0);
    S.eyeOp.set(1.0);
    S.bodyRot.set(0);
    app.happyTimer = 0;
    app.laughTimer = 0;
    app.responsePhase = 0;
    app.responseElapsed = 0;

    if (prev === 'wait' && newState !== 'wait') {
      S.scale.kick(3.8);
      S.sx.kick(1.8);
      S.sy.kick(-1.6);
    }

    if (newState === 'idle') {
      setEyePreset('normal');
      morphToData(SHAPES[app.baseShape], app.baseShape, prev !== 'idle');
    } else if (newState === 'wait') {
      setEyePreset('normal');
      morphToData(DOT_DATA, null, false);
      S.scale.set(0.20);
      S.eyeOp.set(0);
      S.typing.set(1);
      app.typingTime = 0;
    } else if (newState === 'work') {
      setEyePreset('focused');
      S.orbits.set(1);
      app.workIdx = 0;
      app.workTimer = 0;
      morphToData(SHAPES[WORK_CYCLE[0]], WORK_CYCLE[0], true);
      triggerSpin(1, 0.92, -14);
    } else if (newState === 'response') {
      morphToData(SHAPES[app.baseShape], app.baseShape, false);
      setEyePreset('focused');
      app.responsePhase = 1;
      app.responseElapsed = 0;
      S.offY.kick(1.5);
      S.sx.kick(1.2);
      S.sy.kick(-1.3);
    } else if (newState === 'alert') {
      morphToData(ALERT_DATA, null, true);
      S.eyeOp.set(0);
      S.alertD.set(1);
      S.offY.kick(-2.2);
    } else if (newState === 'notify') {
      setEyePreset('notify');
      morphToData(SHAPES[app.baseShape], app.baseShape, true);
      S.notify.set(1);
      S.scale.kick(1.4);
    } else if (newState === 'sleep') {
      setEyePreset('normal');
      morphToData(SHAPES[app.baseShape], app.baseShape, false);
      S.sleep.set(1);
      app.sleepTime = 0;
      app.petHoldTimer = 0;
      S.pet.set(0);
    }
  }

  function wakeUp(): void {
    if (app.state !== 'sleep') return;
    markActivity();
    setStateInternal('idle');
    S.offY.kick(-2.9);
    S.sy.kick(1.9);
    S.sx.kick(-1.3);
    app.wakeShakeTimer = 0.42;
    triggerQuickBlink(true);
    options.onWake?.();
  }

  function triggerBounce(power = 1.0): void {
    S.offY.kick(-3.2 * power);
    S.sx.kick(2.2 * power);
    S.sy.kick(-2.4 * power);
  }

  function triggerWink(side: 'L' | 'R' = 'R'): void {
    app.winkSide = side;
    app.winkTimer = 0.36;
    S.bodyRot.kick(side === 'R' ? 28 : -28);
  }

  function triggerSpin(dir = 1, dur = 0.92, tilt = -12): void {
    app.spinActive = true;
    app.spinStart = app.time;
    app.spinDur = dur;
    app.spinDir = dir;
    app.spinTilt = tilt * DEG;
    S.offY.kick(-2.2);
    S.sy.kick(1.4);
    S.sx.kick(-1.2);
  }

  function triggerQuickBlink(doubleBlink = false): void {
    app.blinkTimerL = 0.105;
    app.blinkDelayR = 0.015;
    if (doubleBlink) {
      app.doubleBlinkPending = true;
      app.nextBlink = 0.24;
    }
  }

  function startFullLaugh(): void {
    app.laughTimer = 1.16;
    app.laughElapsed = 0;
    app.happyTimer = 0;
    setEyePreset('laugh');
    S.happy.snap(1);
    options.onLaugh?.();
  }

  function buildContourPath(p: Float32Array): string {
    const parts = new Array<string>(N + 1);
    parts[0] = `M${p[0].toFixed(3)} ${p[1].toFixed(3)}`;
    for (let i = 0; i < N; i++) {
      const im = ((i - 1 + N) % N) * 2;
      const i0 = i * 2;
      const i1 = ((i + 1) % N) * 2;
      const i2 = ((i + 2) % N) * 2;

      const x1 = p[i0];
      const y1 = p[i0 + 1];
      const x2 = p[i1];
      const y2 = p[i1 + 1];
      const c1x = x1 + (x2 - p[im]) / 6;
      const c1y = y1 + (y2 - p[im + 1]) / 6;
      const c2x = x2 - (p[i2] - x1) / 6;
      const c2y = y2 - (p[i2 + 1] - y1) / 6;

      parts[i + 1] =
        `C${c1x.toFixed(3)} ${c1y.toFixed(3)}` +
        ` ${c2x.toFixed(3)} ${c2y.toFixed(3)}` +
        ` ${x2.toFixed(3)} ${y2.toFixed(3)}`;
    }
    return `${parts.join('')}Z`;
  }

  function buildArcCrescentPath(hw: number, archHeight: number, thickness: number, invertDown: boolean): string {
    const dir = invertDown ? 1 : -1;
    const tipY = -dir * archHeight * 0.42;
    const midY = dir * archHeight * 0.78;
    const ht = thickness * 0.5;
    const ctrlX = hw * 0.56;
    const capX = hw + ht * 0.72;

    const topTipY = tipY - ht;
    const botTipY = tipY + ht;
    const topMidY = midY - ht;
    const botMidY = midY + ht;

    return (
      `M${(-hw).toFixed(4)} ${topTipY.toFixed(4)}` +
      `C${(-ctrlX).toFixed(4)} ${topMidY.toFixed(4)}` +
      ` ${ctrlX.toFixed(4)} ${topMidY.toFixed(4)}` +
      ` ${hw.toFixed(4)} ${topTipY.toFixed(4)}` +
      `C${capX.toFixed(4)} ${(tipY - ht * 0.35).toFixed(4)}` +
      ` ${capX.toFixed(4)} ${(tipY + ht * 0.35).toFixed(4)}` +
      ` ${hw.toFixed(4)} ${botTipY.toFixed(4)}` +
      `C${ctrlX.toFixed(4)} ${botMidY.toFixed(4)}` +
      ` ${(-ctrlX).toFixed(4)} ${botMidY.toFixed(4)}` +
      ` ${(-hw).toFixed(4)} ${botTipY.toFixed(4)}` +
      `C${(-capX).toFixed(4)} ${(tipY + ht * 0.35).toFixed(4)}` +
      ` ${(-capX).toFixed(4)} ${(tipY - ht * 0.35).toFixed(4)}` +
      ` ${(-hw).toFixed(4)} ${topTipY.toFixed(4)}` +
      'Z'
    );
  }

  function buildEyePath(w: number, h: number, ly: number, open: number, happyAmt: number, sleepAmt: number): string {
    const hw = Math.max(0.02, w * 0.5);
    const hh = Math.max(0.02, h * 0.5);

    if (sleepAmt > 0.55) {
      const sF = clamp((sleepAmt - 0.55) / 0.45, 0, 1);
      const arcW = hw * (1.06 + 0.08 * sF);
      const arcH = hw * (0.44 * sF + 0.14);
      const thick = 0.064 - 0.014 * sF;
      return buildArcCrescentPath(arcW, arcH, thick, true);
    }

    if (happyAmt > 0.35 && sleepAmt < 0.2) {
      const hF = clamp((happyAmt - 0.35) / 0.65, 0, 1);
      const rOut = hw * (1.16 + 0.10 * hF);
      const rIn = rOut * (0.28 + 0.06 * (1 - clamp(open, 0.2, 1.0)));
      const capR = (rOut - rIn) * 0.5;
      const y0 = rOut * 0.30;
      return (
        `M${(-rOut).toFixed(4)} ${y0.toFixed(4)}` +
        `A${rOut.toFixed(4)} ${rOut.toFixed(4)} 0 0 1 ${rOut.toFixed(4)} ${y0.toFixed(4)}` +
        `A${capR.toFixed(4)} ${capR.toFixed(4)} 0 0 1 ${rIn.toFixed(4)} ${y0.toFixed(4)}` +
        `A${rIn.toFixed(4)} ${rIn.toFixed(4)} 0 0 0 ${(-rIn).toFixed(4)} ${y0.toFixed(4)}` +
        `A${capR.toFixed(4)} ${capR.toFixed(4)} 0 0 1 ${(-rOut).toFixed(4)} ${y0.toFixed(4)}` +
        'Z'
      );
    }

    const down = clamp(ly, 0, 1);
    const up = clamp(-ly, 0, 1);

    let hTop = hh * (1 - 0.52 * down - 0.04 * up);
    let hBot = hh * (1 - 0.06 * down - 0.24 * up);

    const hwTop = hw;
    const hwBot = hw;

    const effOpen = open * (1 - sleepAmt * 0.85);
    const close = clamp(1 - effOpen, 0, 0.96);
    const topCloseScale = Math.max(0.06, 1 - close * 1.18);
    const botCloseScale = Math.max(0.06, 1 - close * 0.68);
    const yShift = close * hh * 0.14;

    hTop = Math.max(0.018, hTop * topCloseScale);
    hBot = Math.max(0.018, hBot * botCloseScale);

    const r = Math.min(hw, (hTop + hBot) * 0.5);
    const ktX = hwTop * KAPPA;
    const ktY = r * KAPPA;
    const kbX = hwBot * KAPPA;
    const kbY = r * KAPPA;

    const topY = -hTop + yShift;
    const topShoulderY = topY + r;
    const botY = hBot + yShift;
    const botShoulderY = botY - r;

    const archLift = happyAmt * (1 - sleepAmt) * Math.min(hBot * 0.55, hwBot * 0.35);
    const botMidY = botY - archLift;

    return (
      `M${(-hwTop).toFixed(4)} ${topShoulderY.toFixed(4)}` +
      `C${(-hwTop).toFixed(4)} ${(topShoulderY - ktY).toFixed(4)}` +
      ` ${(-ktX).toFixed(4)} ${topY.toFixed(4)}` +
      ` 0 ${topY.toFixed(4)}` +
      `C${ktX.toFixed(4)} ${topY.toFixed(4)}` +
      ` ${hwTop.toFixed(4)} ${(topShoulderY - ktY).toFixed(4)}` +
      ` ${hwTop.toFixed(4)} ${topShoulderY.toFixed(4)}` +
      `L${hwBot.toFixed(4)} ${botShoulderY.toFixed(4)}` +
      `C${hwBot.toFixed(4)} ${(botShoulderY + kbY - archLift * 0.5).toFixed(4)}` +
      ` ${kbX.toFixed(4)} ${botMidY.toFixed(4)}` +
      ` 0 ${botMidY.toFixed(4)}` +
      `C${(-kbX).toFixed(4)} ${botMidY.toFixed(4)}` +
      ` ${(-hwBot).toFixed(4)} ${(botShoulderY + kbY - archLift * 0.5).toFixed(4)}` +
      ` ${(-hwBot).toFixed(4)} ${botShoulderY.toFixed(4)}` +
      'Z'
    );
  }

  function getTumble(): Tumble | null {
    if (!app.spinActive) return null;
    const p = clamp((app.time - app.spinStart) / app.spinDur, 0, 1);
    if (p >= 1) {
      app.spinActive = false;
      return null;
    }
    const K = 0.34;
    const io = p < K ? (p * p) / K : 1 - ((1 - p) * (1 - p)) / (1 - K);
    const e = io + 0.032 * Math.sin(Math.PI * clamp((p - 0.55) / 0.45, 0, 1));
    return {
      phi: TAU * app.spinDir * e,
      a: app.spinTilt,
      p,
      dir: app.spinDir,
    };
  }

  let lastTs = performance.now();
  let orbitsCleared = true;
  let sleepZsCleared = true;

  function step(now: number): void {
    if (app.destroyed) return;
    app.rafId = 0;
    const dt = Math.min(0.04, Math.max(0.0001, (now - lastTs) / 1000));
    lastTs = now;
    app.time += dt;
    const t = app.time;

    if (app.state === 'response' && app.responsePhase > 0) {
      app.responseElapsed += dt;
      if (app.responsePhase === 1 && app.responseElapsed >= 0.09) {
        app.responsePhase = 2;
        setEyePreset('aha');
        S.offY.kick(-3.9);
        S.sy.kick(2.4);
        S.sx.kick(-1.7);
      } else if (app.responsePhase === 2 && app.responseElapsed >= 0.42) {
        app.responsePhase = 3;
        setEyePreset('normal');
        S.offY.kick(1.3);
        S.bodyRot.kick(14);
      } else if (app.responsePhase === 3 && app.responseElapsed >= 1.45) {
        app.responsePhase = 4;
        setEyePreset('normal');
      }
    }

    let laughOffsetX = 0;
    let laughOffsetY = 0;
    let laughRot = 0;
    let laughScaleAdd = 0;
    let laughSquashX = 1.0;
    let laughSquashY = 1.0;
    let laughOpenMod = 1.0;
    if (app.laughTimer > 0) {
      app.laughTimer -= dt;
      app.laughElapsed += dt;
      const beatDur = 0.56;
      const e = app.laughElapsed;
      if (e < beatDur) {
        const p = Math.sin(Math.PI * clamp(e / beatDur, 0, 1));
        const lift = Math.pow(p, 0.85);
        laughOffsetX = -0.105 * lift;
        laughOffsetY = -0.115 * lift;
        laughRot = -9.5 * lift;
        laughScaleAdd = 0.025 * lift;
        laughSquashX = 1 - 0.045 * lift;
        laughSquashY = 1 + 0.055 * lift;
        laughOpenMod = 0.85 + 0.15 * lift;
      } else if (e < beatDur * 2) {
        const p = Math.sin(Math.PI * clamp((e - beatDur) / beatDur, 0, 1));
        const lift = Math.pow(p, 0.85);
        laughOffsetX = 0.105 * lift;
        laughOffsetY = -0.115 * lift;
        laughRot = 9.5 * lift;
        laughScaleAdd = 0.025 * lift;
        laughSquashX = 1 - 0.045 * lift;
        laughSquashY = 1 + 0.055 * lift;
        laughOpenMod = 0.85 + 0.15 * lift;
      }
      if (app.laughTimer <= 0) {
        S.scale.kick(0.5);
        triggerQuickBlink(false);
        if (app.state === 'idle') setEyePreset('normal');
      }
    }

    if (app.petHoldTimer > 0) {
      app.petHoldTimer = Math.max(0, app.petHoldTimer - dt);
      S.pet.set(1.0);
      if (app.state === 'idle' && app.laughTimer <= 0) setEyePreset('pet');
    } else {
      S.pet.set(0.0);
      if (app.petWasActive && S.pet.x < 0.18) {
        app.petWasActive = false;
        triggerQuickBlink(false);
        if (app.state === 'idle' && app.laughTimer <= 0 && app.happyTimer <= 0) {
          setEyePreset('normal');
        }
      }
      app.petRubDist = Math.max(0, app.petRubDist - 90 * dt);
      if (app.petRubDist <= 1) app.petReversals = 0;
    }

    if (app.happyTimer > 0) {
      app.happyTimer -= dt;
      if (app.happyTimer <= 0 && app.state === 'idle' && app.laughTimer <= 0 && app.petHoldTimer <= 0) {
        setEyePreset('normal');
      }
    }

    let wakeShakeRot = 0;
    if (app.wakeShakeTimer > 0) {
      app.wakeShakeTimer = Math.max(0, app.wakeShakeTimer - dt);
      wakeShakeRot = Math.sin(app.wakeShakeTimer * 28) * 10 * (app.wakeShakeTimer / 0.42);
    }

    let idleDroop = 1.0;
    let drowsyLevel = 0;
    const trueIdle = app.state === 'idle' && app.laughTimer <= 0 && app.petHoldTimer <= 0;
    if (trueIdle) {
      const idleAge = t - app.lastActivityTime;
      if (idleAge >= 25.0) {
        setStateInternal('sleep');
      } else if (idleAge >= 18.0) {
        drowsyLevel = clamp((idleAge - 18.0) / 7.0, 0, 1);
        idleDroop = 0.44 - 0.14 * drowsyLevel;
        app.drowsyNodTimer -= dt;
        if (app.drowsyNodTimer <= 0) {
          app.drowsyNodTimer = 2.4 + Math.random() * 1.4;
          S.offY.kick(1.2);
          S.bodyRot.kick((Math.random() < 0.5 ? -1 : 1) * 14);
        }
      } else if (idleAge >= 10.0) {
        const boredF = clamp((idleAge - 10.0) / 4.0, 0, 1);
        idleDroop = 1.0 - 0.18 * boredF;
        app.boredSighTimer -= dt;
        if (app.boredSighTimer <= 0) {
          app.boredSighTimer = 4.2 + Math.random() * 2.5;
          S.sx.kick(0.9);
          S.sy.kick(-0.9);
        }
      }
    }

    if (app.state === 'work') {
      app.workTimer += dt;
      app.orbitTime += dt;
      if (app.workTimer >= 1.85) {
        app.workTimer = 0;
        app.workIdx = (app.workIdx + 1) % WORK_CYCLE.length;
        const nextId = WORK_CYCLE[app.workIdx];
        morphToData(SHAPES[nextId], nextId, true);
        if (app.workIdx % 2 === 1) {
          triggerSpin(1, 0.92, (Math.random() - 0.5) * 28);
        } else {
          S.bodyRot.kick((Math.random() < 0.5 ? -1 : 1) * 55);
        }
      }
    } else if (S.orbits.x > 0.005) {
      app.orbitTime += dt;
    }

    const canLook = app.state !== 'wait' && app.state !== 'alert' && app.state !== 'sleep';
    const pointerFresh = app.pointerActive && t - app.lastPointerTime < 3.6;
    let hoverClose = false;
    let closeEyeL = false;
    let closeEyeR = false;

    if (app.state === 'sleep') {
      S.lookX.set(0.0);
      S.lookY.set(0.28);
    } else if (app.state === 'response' && app.responsePhase === 2) {
      S.lookX.set(0.0);
      S.lookY.set(-0.20);
    } else if (canLook && !(app.manualLookHold > t)) {
      if (pointerFresh) {
        const dx = app.pointerX - app.rectCX;
        const dy = app.pointerY - app.rectCY;
        const dist = hypot(dx, dy);
        const normR = app.rectR * 1.15;
        const mag = Math.min(1, dist / normR);
        const ang = Math.atan2(dy, dx);
        S.lookX.set(Math.cos(ang) * mag);
        S.lookY.set(Math.sin(ang) * mag);

        hoverClose = dist < app.rectR * 1.35 && dist > app.rectR * 0.28;

        if (S.pet.x < 0.25 && app.laughTimer <= 0) {
          const svgX = (dx / app.rectR) * 1.60;
          const svgY = (dy / app.rectR) * 1.60;
          const exL = S.bodyX.x + S.lookX.x * 0.30 - S.eyeGap.x * 0.5;
          const exR = S.bodyX.x + S.lookX.x * 0.30 + S.eyeGap.x * 0.5;
          const eyC = S.bodyY.x + S.lookY.x * 0.28;
          if (hypot(svgX - exL, svgY - eyC) < 0.22) closeEyeL = true;
          else if (hypot(svgX - exR, svgY - eyC) < 0.22) closeEyeR = true;
        }
      } else {
        app.nextGlance -= dt;
        if (app.nextGlance <= 0) {
          const idleAge = t - app.lastActivityTime;
          app.nextGlance = idleAge > 10 ? 3.8 + Math.random() * 2.5 : 2.0 + Math.random() * 2.8;
          if (idleAge > 16 || Math.random() < 0.34) {
            app.glanceX = (Math.random() - 0.5) * 0.20;
            app.glanceY = idleAge > 16 ? 0.18 : (Math.random() - 0.5) * 0.18;
          } else {
            app.glanceX = (Math.random() - 0.5) * 1.5;
            app.glanceY = (Math.random() - 0.5) * 1.2;
          }
        }
        S.lookX.set(app.glanceX);
        S.lookY.set(app.glanceY);
      }
    }

    if (canLook && app.laughTimer <= 0 && S.pet.x < 0.2) {
      const jump = hypot(S.lookX.t - app.prevLookTargetX, S.lookY.t - app.prevLookTargetY);
      if (jump > 0.78 && t - app.lastSaccadeBlink > 1.2 && Math.random() < 0.45) {
        app.lastSaccadeBlink = t;
        triggerQuickBlink(false);
      }
    }
    app.prevLookTargetX = S.lookX.t;
    app.prevLookTargetY = S.lookY.t;

    const lagAlpha = 1 - Math.exp(-dt / 0.08);
    app.lagLookX += (S.lookX.t - app.lagLookX) * lagAlpha;
    app.lagLookY += (S.lookY.t - app.lagLookY) * lagAlpha;

    const curiousTarget =
      app.state === 'idle' && S.pet.x < 0.2 && app.laughTimer <= 0 && hoverClose ? 1 : 0;
    S.curious.set(curiousTarget);

    const petAmt = clamp(S.pet.x, 0, 1);
    const sleepAmt = clamp(S.sleep.x, 0, 1);
    if (app.state === 'sleep') {
      const sleepBreath = Math.sin(t * 0.36 * TAU);
      S.bodyX.set(0);
      S.bodyY.set(0.085 - sleepBreath * 0.022);
      S.bodyRot.set(-3.8 + sleepBreath * 1.4);
    } else if (app.state === 'idle' || app.state === 'notify' || app.state === 'response') {
      const floatX = Math.sin(t * 1.15) * 0.025;
      const floatY = Math.cos(t * 1.45) * 0.028;
      const petAttract = 1 + 0.35 * petAmt;
      const petLean = petAmt * app.lagLookX * 4.5;
      S.bodyX.set(app.lagLookX * 0.22 * petAttract + floatX);
      S.bodyY.set(app.lagLookY * 0.16 * petAttract + floatY + drowsyLevel * 0.045);
      S.bodyRot.set(app.lagLookX * 6.5 + petLean + Math.sin(t * 0.9) * 1.2 + laughRot + wakeShakeRot);
    } else {
      S.bodyX.set(0);
      S.bodyY.set(0);
    }

    if (canLook && app.laughTimer <= 0 && petAmt < 0.3) {
      app.nextBlink -= dt;
      if (app.nextBlink <= 0) {
        app.blinkTimerL = 0.115;
        app.blinkDelayR = 0.015;
        app.doubleBlinkPending = Math.random() < 0.18;
        app.nextBlink = app.doubleBlinkPending ? 0.26 : 2.6 + Math.random() * 3.2;
      }
    }
    if (app.blinkDelayR > 0) {
      app.blinkDelayR -= dt;
      if (app.blinkDelayR <= 0) app.blinkTimerR = 0.115;
    }
    if (app.blinkTimerL > 0) app.blinkTimerL = Math.max(0, app.blinkTimerL - dt);
    if (app.blinkTimerR > 0) app.blinkTimerR = Math.max(0, app.blinkTimerR - dt);
    if (app.winkTimer > 0) app.winkTimer = Math.max(0, app.winkTimer - dt);

    const winkL = app.winkTimer > 0 && app.winkSide === 'L';
    const winkR = app.winkTimer > 0 && app.winkSide === 'R';
    const baseOpen = app.laughTimer > 0 ? laughOpenMod : petAmt > 0.05 ? 1 - 0.74 * petAmt : idleDroop;

    S.openL.set(app.blinkTimerL > 0 || winkL || closeEyeL ? 0.04 : baseOpen);
    S.openR.set(app.blinkTimerR > 0 || winkR || closeEyeR ? 0.04 : baseOpen);

    const subSteps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / subSteps;
    const morphK = 240;
    const morphD = 26;

    for (let st = 0; st < subSteps; st++) {
      S.scale.step(h);
      S.sx.step(h);
      S.sy.step(h);
      S.offY.step(h);
      S.bodyX.step(h);
      S.bodyY.step(h);
      S.bodyRot.step(h);
      S.lookX.step(h);
      S.lookY.step(h);
      S.eyeW.step(h);
      S.eyeH.step(h);
      S.eyeGap.step(h);
      S.eyeRot.step(h);
      S.eyeOp.step(h);
      S.openL.step(h);
      S.openR.step(h);
      S.happy.step(h);
      S.curious.step(h);
      S.sleep.step(h);
      S.pet.step(h);
      S.eyeAX.step(h);
      S.eyeAY.step(h);
      S.eyeSc.step(h);
      S.safeR.step(h);
      S.typing.step(h);
      S.alertD.step(h);
      S.notify.step(h);
      S.orbits.step(h);
      for (let i = 0; i < N * 2; i++) {
        const a = -morphK * (curPts[i] - tgtPts[i]) - morphD * velPts[i];
        velPts[i] += a * h;
        curPts[i] += velPts[i] * h;
      }
    }

    let breathe = 1.0;
    if (app.state === 'sleep') {
      app.sleepTime += dt;
      breathe = 1.0 + Math.sin(app.sleepTime * 2.2) * 0.022;
    } else if (app.state !== 'wait') {
      const purr = petAmt * Math.sin(t * 7.5 * TAU * 0.16) * 0.010;
      breathe = 1.0 + Math.sin(t * (2.1 - drowsyLevel * 0.7)) * (0.010 + drowsyLevel * 0.008) + purr;
    }

    let sc = Math.max(0.05, S.scale.x + laughScaleAdd) * breathe;
    if (app.state === 'wait') {
      app.typingTime += dt;
      sc *= 1 + 0.18 * Math.sin(app.typingTime * 6.8 - 1.4);
    }

    const sleepBreathWave = Math.sin(t * 0.36 * TAU);
    const cozySX = (1 + (0.048 + 0.024 * sleepBreathWave) * sleepAmt + 0.052 * petAmt) * laughSquashX;
    const cozySY = (1 - (0.058 - 0.028 * sleepBreathWave) * sleepAmt - 0.058 * petAmt) * laughSquashY;

    const tx = clamp(S.bodyX.x + laughOffsetX, -0.34, 0.34);
    const ty = clamp(S.bodyY.x + S.offY.x * 0.05 + laughOffsetY, -0.24, 0.24) + (1 - S.sy.x) * 0.28 * sc;
    const tb = getTumble();
    let rollStr = '';
    if (tb) {
      const sn = Math.sin(tb.phi);
      const ad = tb.a / DEG;
      sc *= 1 + 0.05 * Math.sin(Math.PI * tb.p);
      rollStr =
        ` rotate(${(tb.dir * 12 * sn).toFixed(2)})` +
        ` rotate(${ad.toFixed(2)})` +
        ` scale(1 ${(1 - 0.14 * Math.abs(sn)).toFixed(4)})` +
        ` rotate(${(-ad).toFixed(2)})`;
    }

    const sx = clamp(sc * S.sx.x * cozySX, 0.04, 1.15);
    const sy = clamp(sc * S.sy.x * cozySY, 0.04, 1.15);
    const contourD = buildContourPath(curPts);
    bodyPathEl.setAttribute('d', contourD);
    bodyClipPathEl.setAttribute('d', contourD);
    bodyGroupEl.setAttribute(
      'transform',
      `translate(${tx.toFixed(4)} ${ty.toFixed(4)}) rotate(${S.bodyRot.x.toFixed(2)})${rollStr}` +
        ` scale(${sx.toFixed(4)} ${sy.toFixed(4)})`,
    );

    const eyeOp = clamp(S.eyeOp.x, 0, 1);
    eyesGroupEl.setAttribute('opacity', eyeOp.toFixed(3));

    if (eyeOp > 0.01) {
      const es = S.eyeSc.x * (1 + 0.05 * S.curious.x);
      const lx = clamp(S.lookX.x, -1, 1);
      const ly = clamp(S.lookY.x, -1, 1);

      const baseW = S.eyeW.x * es;
      const baseH = S.eyeH.x * es;
      const gap = S.eyeGap.x * es * Math.cos(lx * 0.42);

      const eyeHalfSpanX = gap * 0.5 + baseW * 0.52;
      const eyeHalfSpanY = baseH * 0.52;
      const safeR = Math.max(0.45, S.safeR.x - 0.09);
      const maxTravelX = Math.max(0.06, safeR - eyeHalfSpanX);
      const maxTravelY = Math.max(0.08, safeR - eyeHalfSpanY);

      const cx = lx * Math.min(0.30 * es, maxTravelX);
      const cy = S.eyeAY.x + ly * Math.min(0.28 * es, maxTravelY);

      const renderOneEye = (node: SVGPathElement, side: number, openVal: number): void => {
        let ex = cx + side * gap * 0.5;
        let ey = cy;

        const sphereR = Math.max(0.85, S.safeR.x * 1.15);
        const normX = clamp(ex / sphereR, -0.82, 0.82);
        const cosTheta = Math.sqrt(Math.max(0.28, 1 - normX * normX));
        const farFactor = Math.max(0, side * lx);
        const perspScale = 1 - 0.09 * farFactor;

        const w = baseW * (0.42 + 0.58 * cosTheta) * perspScale;
        const hEye = baseH * perspScale;

        let pre = '';
        let vis = 1;
        if (tb) {
          const ca = Math.cos(tb.a);
          const sa = Math.sin(tb.a);
          const cp = Math.cos(tb.phi);
          const sp = Math.sin(tb.phi);
          const r2 = Math.min(0.92, ex * ex + ey * ey);
          const z = Math.sqrt(Math.max(0.04, 1 - r2));
          const u = ex * ca + ey * sa;
          const v = -ex * sa + ey * ca;
          const v2 = v * cp + z * sp;
          const z2 = -v * sp + z * cp;
          const nl = hypot(v, z) || 1;
          const nz0 = z / nl;
          const nz = z2 / nl;
          const face = clamp(nz / Math.max(nz0, 0.2), 0.05, 1.25);
          const swell = 1 + 0.35 * clamp(Math.sin(tb.phi * tb.dir) * 1.4, 0, 1) * clamp(nz * 2, 0, 1);
          vis = clamp(nz * 5.0, 0, 1);
          ex = u * ca - v2 * sa;
          ey = u * sa + v2 * ca;
          pre =
            `rotate(${(tb.a / DEG).toFixed(2)}) ` +
            `scale(${swell.toFixed(3)} ${(swell * face).toFixed(3)}) ` +
            `rotate(${(-tb.a / DEG).toFixed(2)}) `;
        }

        const tilt = S.eyeRot.x;
        node.setAttribute('opacity', vis.toFixed(3));
        node.setAttribute('d', buildEyePath(w, hEye, ly, openVal, S.happy.x, sleepAmt));
        node.setAttribute(
          'transform',
          `translate(${ex.toFixed(4)} ${ey.toFixed(4)}) ${pre}rotate(${tilt.toFixed(2)})`,
        );
      };

      renderOneEye(eyeLeftEl, -1, S.openL.x);
      renderOneEye(eyeRightEl, 1, S.openR.x);
    }

    const typ = clamp(S.typing.x, 0, 1.1);
    if (typ > 0.005) {
      const waveL = 0.5 + 0.5 * Math.sin(app.typingTime * 6.8);
      const waveR = 0.5 + 0.5 * Math.sin(app.typingTime * 6.8 - 2.8);
      const spread = 0.58 * Math.min(1, typ);

      typingDotLeftEl.setAttribute('cx', (-spread).toFixed(4));
      typingDotLeftEl.setAttribute('cy', (-waveL * 0.05).toFixed(4));
      typingDotLeftEl.setAttribute('r', (0.185 * Math.min(1, typ) * (0.86 + 0.22 * waveL)).toFixed(4));
      typingDotLeftEl.setAttribute('opacity', (0.45 + 0.55 * waveL).toFixed(3));

      typingDotRightEl.setAttribute('cx', spread.toFixed(4));
      typingDotRightEl.setAttribute('cy', (-waveR * 0.05).toFixed(4));
      typingDotRightEl.setAttribute('r', (0.185 * Math.min(1, typ) * (0.86 + 0.22 * waveR)).toFixed(4));
      typingDotRightEl.setAttribute('opacity', (0.45 + 0.55 * waveR).toFixed(3));
    } else {
      typingDotLeftEl.setAttribute('r', '0');
      typingDotRightEl.setAttribute('r', '0');
    }

    const ad = Math.max(0, S.alertD.x);
    alertDotEl.setAttribute('cx', (-0.02 + tx * 0.4).toFixed(4));
    alertDotEl.setAttribute('r', (0.195 * ad).toFixed(4));
    alertDotEl.setAttribute('cy', (0.64 + 0.08 * ad + ty * 0.5).toFixed(4));

    const nb = Math.max(0, S.notify.x);
    const nbR = 0.20 * nb;
    const nbRingR = nbR > 0.005 ? nbR + 0.065 : 0;
    const nbPos = 0.68 * Math.min(1.06, sc);
    notifyRingEl.setAttribute('cx', (nbPos + tx).toFixed(4));
    notifyRingEl.setAttribute('cy', (-nbPos + ty).toFixed(4));
    notifyRingEl.setAttribute('r', nbRingR.toFixed(4));
    notifyDotEl.setAttribute('cx', (nbPos + tx).toFixed(4));
    notifyDotEl.setAttribute('cy', (-nbPos + ty).toFixed(4));
    notifyDotEl.setAttribute('r', nbR.toFixed(4));

    if (sleepAmt > 0.02) {
      sleepZsCleared = false;
      sleepZsGroupEl.setAttribute('opacity', sleepAmt.toFixed(3));
      const cycleDur = 3.2;
      for (let i = 0; i < 3; i++) {
        const phase = (app.sleepTime / cycleDur + i / 3) % 1;
        const zx = 0.56 + phase * 0.56 + Math.sin(phase * TAU) * 0.05;
        const zy = -0.50 - phase * 0.72;
        const zOp = Math.sin(phase * Math.PI);
        const zSize = 0.16 + phase * 0.12;
        const node = sleepZNodes[i];
        node.setAttribute('x', zx.toFixed(3));
        node.setAttribute('y', zy.toFixed(3));
        node.setAttribute('font-size', zSize.toFixed(3));
        node.setAttribute('opacity', (zOp * sleepAmt).toFixed(3));
      }
    } else if (!sleepZsCleared) {
      sleepZsCleared = true;
      sleepZsGroupEl.setAttribute('opacity', '0');
      for (let i = 0; i < 3; i++) sleepZNodes[i].setAttribute('opacity', '0');
    }

    const orb = clamp(S.orbits.x, 0, 1);
    if (orb > 0.005) {
      orbitsCleared = false;
      backOrbitsEl.setAttribute('opacity', orb.toFixed(3));
      frontOrbitsEl.setAttribute('opacity', orb.toFixed(3));

      for (let oi = 0; oi < ORBIT_DEFS.length; oi++) {
        const def = ORBIT_DEFS[oi];
        const node = orbitNodes[oi];
        const baseAng = def.phase + app.orbitTime * def.speed;
        const arc = def.arc * orb;
        const cxo = Math.cos(def.tiltX);
        const sxT = Math.sin(def.tiltX);
        const cz = Math.cos(def.tiltZ);
        const szT = Math.sin(def.tiltZ);
        const pa = def.prec * app.orbitTime;
        const cpa = Math.cos(pa);
        const spa = Math.sin(pa);

        let backD = '';
        let frontD = '';
        let prevFront = -1;

        for (let s = 0; s <= ORBIT_SEGMENTS; s++) {
          const a = baseAng - arc + (arc * s) / ORBIT_SEGMENTS;
          const px = Math.cos(a) * def.R;
          const pz = Math.sin(a) * def.R;
          const y1 = -pz * sxT;
          const z1 = pz * cxo;
          const x2 = px * cz - y1 * szT;
          const y2 = px * szT + y1 * cz;
          const x3 = x2 * cpa + z1 * spa;
          const z3 = -x2 * spa + z1 * cpa;

          const isFront = z3 >= 0 ? 1 : 0;
          const cmd = `${prevFront === isFront ? 'L' : 'M'}${(x3 + tx * 0.35).toFixed(3)} ${(y2 + ty * 0.4).toFixed(3)}`;
          if (isFront) frontD += cmd;
          else backD += cmd;
          prevFront = isFront;
        }

        const sw = (def.w * orb).toFixed(3);
        node.back.setAttribute('d', backD);
        node.front.setAttribute('d', frontD);
        node.back.setAttribute('stroke-width', sw);
        node.front.setAttribute('stroke-width', sw);
      }
    } else if (!orbitsCleared) {
      orbitsCleared = true;
      backOrbitsEl.setAttribute('opacity', '0');
      frontOrbitsEl.setAttribute('opacity', '0');
      for (let oi = 0; oi < orbitNodes.length; oi++) {
        orbitNodes[oi].back.setAttribute('d', '');
        orbitNodes[oi].front.setAttribute('d', '');
      }
    }

    if (!document.hidden && !app.destroyed) {
      app.rafId = requestAnimationFrame(step);
    }
  }

  const onPointerMove = (e: PointerEvent): void => {
    const prevX = app.pointerX;
    const prevY = app.pointerY;
    const prevT = app.lastPointerTime;

    app.pointerActive = true;
    app.pointerX = e.clientX;
    app.pointerY = e.clientY;
    app.lastPointerTime = app.time;

    const moveDist = hypot(e.clientX - prevX, e.clientY - prevY);
    if (moveDist > 6) {
      markActivity();
    }

    if (app.state === 'sleep') {
      const dtMove = Math.max(0.016, app.time - prevT);
      const speed = moveDist / dtMove;
      if (speed > 420 || moveDist > 85) {
        wakeUp();
      }
      return;
    }

    if (
      e.buttons === 0 &&
      (app.state === 'idle' || app.state === 'notify' || app.state === 'response') &&
      app.laughTimer <= 0
    ) {
      const dxC = e.clientX - app.rectCX;
      const dyC = e.clientY - app.rectCY;
      const distC = hypot(dxC, dyC);
      if (distC < app.rectR * 0.88) {
        const mdx = e.clientX - app.petPrevX;
        const absDx = Math.abs(mdx);
        if (app.petPrevTime > 0 && app.time - app.petPrevTime < 0.35 && absDx >= 1.5 && absDx < 90) {
          app.petRubDist += absDx;
          const dir = mdx > 0 ? 1 : -1;
          if (app.petLastDir !== 0 && dir !== app.petLastDir) {
            app.petReversals++;
          }
          app.petLastDir = dir;

          if (app.petReversals >= 2 && app.petRubDist >= 55) {
            app.petHoldTimer = 0.55;
            app.petWasActive = true;
          }
        }
        app.petPrevX = e.clientX;
        app.petPrevY = e.clientY;
        app.petPrevTime = app.time;
      }
    }
  };

  const onPointerLeave = (): void => {
    app.pointerActive = false;
  };

  const onPointerDown = (e: PointerEvent): void => {
    markActivity();
    app.pointerActive = true;
    app.pointerX = e.clientX;
    app.pointerY = e.clientY;
    app.lastPointerTime = app.time;
    app.petHoldTimer = 0;
    S.pet.set(0);

    if (app.state === 'sleep') {
      wakeUp();
      return;
    }

    if (app.state === 'alert') {
      S.offY.kick(-2.2);
      S.bodyRot.kick((Math.random() < 0.5 ? -1 : 1) * 45);
      return;
    }

    if (app.state === 'idle' || app.state === 'notify' || app.state === 'response') {
      if (app.time - app.lastClickTime < 0.85) {
        app.clickBurstCount++;
      } else {
        app.clickBurstCount = 1;
      }
      app.lastClickTime = app.time;

      if (app.clickBurstCount >= 4) {
        app.clickBurstCount = 0;
        startFullLaugh();
      } else if (app.clickBurstCount >= 2) {
        const dir = app.clickBurstCount % 2 === 0 ? 1 : -1;
        S.offY.kick(-2.4);
        S.sx.kick(1.8);
        S.sy.kick(-1.9);
        S.bodyRot.kick(dir * 34);
      } else {
        triggerBounce(0.78);
        if (Math.random() < 0.45) {
          triggerWink('R');
        }
      }
    }
  };

  const onVisibility = (): void => {
    if (app.destroyed) return;
    if (document.hidden) {
      if (app.rafId) {
        cancelAnimationFrame(app.rafId);
        app.rafId = 0;
      }
    } else {
      lastTs = performance.now();
      if (!app.rafId) app.rafId = requestAnimationFrame(step);
    }
  };

  const onResize = (): void => {
    syncMetrics();
  };

  syncMetrics();
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('scroll', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  if (interactive) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);
    svg.addEventListener('pointerdown', onPointerDown);
  }

  applyColors();
  if (initialShape !== 'circle') {
    selectShape(initialShape, true);
  }
  if (initialState !== 'idle') {
    setStateInternal(initialState);
  }
  app.rafId = requestAnimationFrame(step);

  const controller: GrokBotController & { setTheme(theme: BotTheme): void } = {
    setShape(shape: BotShape): void {
      if (app.destroyed || !isBotShape(shape)) return;
      markActivity();
      selectShape(shape, true);
    },
    setColor(color: BotColorInput): void {
      if (app.destroyed) return;
      const resolved = resolveColor(color);
      if (!resolved) return;
      markActivity();
      setColorInternal(resolved);
    },
    setState(state: BotState): void {
      if (app.destroyed || !isBotState(state)) return;
      markActivity();
      setStateInternal(state);
    },
    laugh(): void {
      if (app.destroyed) return;
      markActivity();
      if (app.state === 'sleep') wakeUp();
      startFullLaugh();
    },
    sleep(): void {
      if (app.destroyed) return;
      markActivity();
      setStateInternal('sleep');
    },
    wake(): void {
      if (app.destroyed) return;
      if (app.state === 'sleep') wakeUp();
      else markActivity();
    },
    spin(): void {
      if (app.destroyed) return;
      markActivity();
      if (app.state === 'sleep') wakeUp();
      triggerSpin(1, 0.92, (Math.random() - 0.5) * 26);
    },
    bounce(): void {
      if (app.destroyed) return;
      markActivity();
      if (app.state === 'sleep') wakeUp();
      triggerBounce(1.0);
    },
    wink(): void {
      if (app.destroyed) return;
      markActivity();
      if (app.state === 'sleep') wakeUp();
      triggerWink(Math.random() > 0.3 ? 'R' : 'L');
    },
    lookAt(x: number, y: number, holdSec = 5): void {
      if (app.destroyed) return;
      markActivity();
      app.manualLookHold = app.time + holdSec;
      S.lookX.set(clamp(x, -1, 1));
      S.lookY.set(clamp(y, -1, 1));
    },
    setTheme(theme: BotTheme): void {
      if (app.destroyed) return;
      app.theme = theme === 'dark' ? 'dark' : 'light';
      applyColors();
    },
    destroy(): void {
      if (app.destroyed) return;
      app.destroyed = true;
      if (app.rafId) {
        cancelAnimationFrame(app.rafId);
        app.rafId = 0;
      }
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (interactive) {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerleave', onPointerLeave);
        svg.removeEventListener('pointerdown', onPointerDown);
      }
      svg.remove();
      container.style.display = prevDisplay;
      container.style.width = prevWidth;
      container.style.height = prevHeight;
      container.style.cursor = prevCursor;
      container.style.touchAction = prevTouchAction;
      container.style.userSelect = prevUserSelect;
    },
  };

  return controller;
}

export { isBotColor, isBotShape, isBotState };
