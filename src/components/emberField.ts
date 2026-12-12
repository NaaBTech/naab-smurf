import type { LogoPoint } from './dotaLogo';

/**
 * Ember field: the physics behind the hero emblem.
 *
 * Deliberately framework-free and DOM-free so it can be stepped in a unit test
 * without canvas, timers or React. `HeroScene` owns the canvas renderer; this
 * module only decides where each ember, spark and ember shard is.
 *
 * The look is built from three particle populations that share one spring/flame
 * field:
 *  - edge embers: dense, bright, sit on the emblem outline, longest life
 *  - fill embers: dimmer, form the mass of the tile
 *  - rising sparks: a few per second detach upward and fade, never affecting
 *    the silhouette because they are recoloured as they leave
 */

export interface EmberPoint extends LogoPoint {
  /** Which part of the emblem the point belongs to. */
  edge: boolean;
}

export type EmberQuality = 'high' | 'mid' | 'low';
export type EmberKind = 'edge' | 'fill' | 'dust';
export type FieldEnergy = 'idle' | 'pointer' | 'burst';

export interface Ember {
  kind: EmberKind;
  x: number;
  y: number;
  px: number;
  py: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  z: number;
  size: number;
  alpha: number;
  /** Index into EMBER_TONES. */
  tone: number;
  phase: number;
  flicker: number;
  waveX: number;
  waveY: number;
  wavePhase: number;
  waveAmp: number;
  flowAmp: number;
  lift: number;
  spring: number;
  damping: number;
  baseAngle: number;
  baseRadius: number;
  orbit: number;
  eccX: number;
  eccY: number;
  angle: number;
  spin: number;
  /** Elongated fragment rather than a round ember. */
  shard: boolean;
  burstStrength: number;
  burstDelay: number;
  reformAt: number;
  active: boolean;
}

export interface EmberFieldOptions {
  points: EmberPoint[];
  dustCount: number;
  quality: EmberQuality;
  seed?: number;
}

/** Crimson-dominant heat ramp. Gold is a highlight, never the base colour. */
export const EMBER_TONES = [
  '255, 231, 196',
  '255, 169, 96',
  '255, 110, 72',
  '238, 60, 64',
  '199, 36, 54',
  '126, 18, 32',
] as const;

export const EMBER_CENTER_X = 500;
export const EMBER_CENTER_Y = 486;

const BURST_RADIUS = 330;
const BURST_DURATION = 1600;
const BURST_COOLDOWN = 1500;
const BURST_HOLD = 540;
const POINTER_RADIUS_LOGO = 205;
const POINTER_RADIUS_DUST = 250;
const MAX_SPEED = 30;

const SIN_SIZE = 1024;
const SIN_MASK = SIN_SIZE - 1;
const SIN_SCALE = SIN_SIZE / (Math.PI * 2);
const SIN_TABLE = new Float32Array(SIN_SIZE);
for (let index = 0; index < SIN_SIZE; index += 1) {
  SIN_TABLE[index] = Math.sin((index / SIN_SIZE) * Math.PI * 2);
}
const fastSin = (value: number) => SIN_TABLE[((value * SIN_SCALE) | 0) & SIN_MASK];

const FLOW_N = 7;
const FLOW_SPAN = FLOW_N - 1;
const FLOW_INV = FLOW_SPAN / 1000;

/** Coherent drift field: neighbours share a direction, so the mass flows. */
class FlowField {
  private readonly x = new Float32Array(FLOW_N * FLOW_N);
  private readonly y = new Float32Array(FLOW_N * FLOW_N);
  sampleX = 0;
  sampleY = 0;

  update(time: number) {
    for (let gy = 0; gy < FLOW_N; gy += 1) {
      const ny = gy / FLOW_SPAN;
      for (let gx = 0; gx < FLOW_N; gx += 1) {
        const nx = gx / FLOW_SPAN;
        const index = gy * FLOW_N + gx;
        this.x[index] =
          Math.sin(ny * 4.4 + time * 0.00052) +
          0.55 * Math.sin(nx * 3.4 - ny * 2.1 + time * 0.00081);
        this.y[index] =
          Math.cos(nx * 4.1 - time * 0.00043) +
          0.55 * Math.cos(ny * 3.0 + nx * 2.2 - time * 0.00067);
      }
    }
  }

  sample(px: number, py: number) {
    const fx = Math.min(FLOW_SPAN - 0.001, Math.max(0, px * FLOW_INV));
    const fy = Math.min(FLOW_SPAN - 0.001, Math.max(0, py * FLOW_INV));
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const top = iy * FLOW_N + ix;
    const bottom = top + FLOW_N;
    const tx1 = 1 - tx;
    const ty1 = 1 - ty;
    this.sampleX =
      (this.x[top] * tx1 + this.x[top + 1] * tx) * ty1 +
      (this.x[bottom] * tx1 + this.x[bottom + 1] * tx) * ty;
    this.sampleY =
      (this.y[top] * tx1 + this.y[top + 1] * tx) * ty1 +
      (this.y[bottom] * tx1 + this.y[bottom + 1] * tx) * ty;
  }
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickTone(edge: boolean, random: () => number): number {
  const roll = random();
  if (edge) {
    if (roll < 0.035) return 0;
    if (roll < 0.3) return 1;
    if (roll < 0.66) return 2;
    if (roll < 0.9) return 3;
    return 4;
  }
  if (roll < 0.012) return 0;
  if (roll < 0.16) return 1;
  if (roll < 0.46) return 2;
  if (roll < 0.8) return 3;
  if (roll < 0.96) return 4;
  return 5;
}

function dustTone(random: () => number): number {
  const roll = random();
  if (roll < 0.22) return 1;
  if (roll < 0.6) return 2;
  if (roll < 0.92) return 3;
  return 4;
}

function createLogoEmber(point: EmberPoint, random: () => number, haloEvery: number, index: number): Ember {
  const z = point.edge ? 0.62 + random() * 0.38 : 0.16 + random() * 0.84;
  const anchor = index % haloEvery === 0 || (point.edge && index % 31 === 0);
  // Edge embers are brighter and larger; fill embers carry the mass. Sizes are
  // tuned so the tile reads as solid heat rather than scattered dust while the
  // lane cutouts keep their width.
  // Sizes are scene units (the emblem box is 1000 wide, the sampled tile is
  // 420). Fill points sit ~14 scene units apart, so a 2–6 unit ember plus its
  // bloom is what makes the tile read as one molten mass instead of dust.
  const size = point.edge
    ? 2.6 + random() * 3.2 + z * 0.8
    : 2.0 + random() * 2.6 + z * 0.6;
  const offsetX = (random() - 0.5) * (point.edge ? 1.4 : 2.8);
  const offsetY = (random() - 0.5) * (point.edge ? 1.4 : 2.8);
  const targetX = point.x + offsetX;
  const targetY = point.y + offsetY;
  const radial = Math.hypot(targetX - EMBER_CENTER_X, targetY - EMBER_CENTER_Y);
  const tangent = Math.atan2(targetY - EMBER_CENTER_Y, targetX - EMBER_CENTER_X) + 0.82;
  return {
    kind: point.edge ? 'edge' : 'fill',
    x: targetX,
    y: targetY,
    px: targetX,
    py: targetY,
    tx: targetX,
    ty: targetY,
    vx: 0,
    vy: 0,
    z,
    size: anchor ? size * 1.35 : size,
    alpha: Math.min(1, (point.edge ? 0.66 : 0.44) + z * 0.3),
    tone: pickTone(point.edge, random),
    phase: random() * Math.PI * 2,
    flicker: 0.55 + random() * 1.5,
    waveX: Math.cos(tangent),
    waveY: Math.sin(tangent),
    wavePhase: radial * 0.019 + random() * 0.9,
    waveAmp: (point.edge ? 2.4 : 3.2) + random() * (point.edge ? 2.2 : 3.6),
    flowAmp: 2.4 + random() * (point.edge ? 2 : 4.2),
    lift: random() < 0.16 ? 0.5 + random() * 1.5 : 0,
    spring: 0.012 + z * 0.0045,
    damping: 0.917 + z * 0.012,
    baseAngle: 0,
    baseRadius: 0,
    orbit: 0,
    eccX: 1,
    eccY: 1,
    angle: random() * Math.PI,
    spin: (random() - 0.5) * 0.0022,
    // ~14% of embers are irregular fragments instead of round dots.
    shard: random() < 0.14,
    burstStrength: 0,
    burstDelay: 0,
    reformAt: 0,
    active: true,
  };
}

function createDustEmber(random: () => number): Ember {
  const z = 0.2 + random() * 0.8;
  const radius = 268 + Math.pow(random(), 0.72) * 224;
  const baseAngle = random() * Math.PI * 2;
  const size = 0.9 + random() * 1.9;
  return {
    kind: 'dust',
    x: EMBER_CENTER_X + Math.cos(baseAngle) * radius,
    y: EMBER_CENTER_Y + Math.sin(baseAngle) * radius,
    px: 0,
    py: 0,
    tx: 0,
    ty: 0,
    vx: 0,
    vy: 0,
    z,
    size,
    alpha: 0.28 + z * 0.5,
    tone: dustTone(random),
    phase: random() * Math.PI * 2,
    flicker: 0.4 + random() * 1.1,
    waveX: Math.cos(baseAngle + 1.15),
    waveY: Math.sin(baseAngle + 1.15),
    wavePhase: radius * 0.012 + random() * 1.4,
    waveAmp: 4 + random() * 7,
    flowAmp: 4 + random() * 5,
    lift: 0.6 + random() * 2.2,
    spring: 0.0032,
    damping: 0.95,
    baseAngle,
    baseRadius: radius,
    orbit: (random() > 0.2 ? 1 : -1) * (0.000025 + random() * 0.00009),
    eccX: 0.88 + random() * 0.2,
    eccY: 0.84 + random() * 0.24,
    angle: random() * Math.PI,
    spin: (random() - 0.5) * 0.003,
    shard: random() < 0.3,
    burstStrength: 0,
    burstDelay: 0,
    reformAt: 0,
    active: true,
  };
}

export class EmberField {
  readonly embers: Ember[];
  readonly logoCount: number;
  readonly dustCount: number;
  readonly energy: FieldEnergy = 'idle';

  readonly pointer = { x: EMBER_CENTER_X, y: EMBER_CENTER_Y, tx: EMBER_CENTER_X, ty: EMBER_CENTER_Y, active: false };

  private readonly flow = new FlowField();
  private readonly shock = { active: false, x: EMBER_CENTER_X, y: EMBER_CENTER_Y, age: 0 };
  private lastBurst = -Infinity;
  private wake = { x: 0, y: 0 };
  private prevPointer = { x: EMBER_CENTER_X, y: EMBER_CENTER_Y };
  private currentEnergy: FieldEnergy = 'idle';

  time = 0;

  constructor(options: EmberFieldOptions) {
    const random = mulberry32(options.seed ?? 0x51a9b);
    const haloEvery = options.quality === 'low' ? 47 : 23;
    const embers: Ember[] = [];
    options.points.forEach((point, index) => {
      embers.push(createLogoEmber(point, random, haloEvery, index));
    });
    for (let index = 0; index < options.dustCount; index += 1) {
      embers.push(createDustEmber(random));
    }
    this.embers = embers;
    this.logoCount = options.points.length;
    this.dustCount = options.dustCount;
    this.flow.update(0);
    for (const ember of this.embers) {
      const target = this.targetFor(ember);
      ember.x = target.x;
      ember.y = target.y;
      ember.px = target.x;
      ember.py = target.y;
    }
  }

  get current(): FieldEnergy {
    return this.currentEnergy;
  }

  get bursting(): boolean {
    return this.shock.active;
  }

  /** Milliseconds since the current shockwave started. */
  get burstAge(): number {
    return this.shock.age;
  }

  get burstCenter(): { x: number; y: number } {
    return { x: this.shock.x, y: this.shock.y };
  }

  setPointer(x: number, y: number, active = true) {
    this.pointer.tx = x;
    this.pointer.ty = y;
    this.pointer.active = active;
  }

  /** Returns false while the previous shockwave is still cooling down. */
  burst(x: number, y: number, stamp = performance.now()): boolean {
    if (stamp - this.lastBurst < BURST_COOLDOWN) return false;
    this.lastBurst = stamp;
    this.setPointer(x, y, true);
    this.shock.active = true;
    this.shock.x = x;
    this.shock.y = y;
    this.shock.age = 0;
    this.currentEnergy = 'burst';
    for (const ember of this.embers) {
      if (!ember.active) continue;
      const dx = ember.x - x;
      const dy = ember.y - y;
      const distance = Math.hypot(dx, dy);
      const influence = Math.max(0, 1 - distance / BURST_RADIUS);
      ember.burstStrength =
        Math.pow(influence, 1.35) * (ember.kind === 'dust' ? 0.5 : 0.72 + ember.z * 0.5);
      ember.burstDelay = Math.min(120, distance * 0.36);
      ember.reformAt = BURST_HOLD + ember.burstDelay + 40 + Math.abs(fastSin(ember.phase)) * 170;
      if (influence > 0.001 && distance > 0.001) {
        const kick = influence * (ember.kind === 'dust' ? 2 : 3.4);
        ember.vx += (dx / distance) * kick - (dy / distance) * kick * 0.34;
        ember.vy += (dy / distance) * kick + (dx / distance) * kick * 0.34;
      }
    }
    return true;
  }

  /** Freeze every ember in its idle pose (reduced-motion fallback). */
  settle() {
    this.currentEnergy = 'idle';
    this.pointer.active = false;
    for (const ember of this.embers) {
      const target = this.targetFor(ember);
      ember.x = target.x;
      ember.y = target.y;
      ember.px = target.x;
      ember.py = target.y;
      ember.vx = 0;
      ember.vy = 0;
    }
  }

  /** Steps the simulation. `ms` is a real frame delta, clamped for stability. */
  step(ms: number) {
    const delta = Math.min(2.4, Math.max(0.4, ms / 16.67));
    this.time += ms;
    this.flow.update(this.time);

    const pointer = this.pointer;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, 0.085 * delta);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, 0.085 * delta);
    // The wake force tracks pointer *velocity* (smoothed per-frame delta),
    // decaying to zero when the pointer rests. Lerping toward the absolute
    // pointer position instead would saturate at a constant (+5, +5) push
    // near most of the scene, unrelated to how the pointer actually moved.
    const clampWake = (value: number) => Math.max(-5, Math.min(5, value));
    this.wake.x = this.wake.x * 0.86 + clampWake(pointer.x - this.prevPointer.x) * 0.14;
    this.wake.y = this.wake.y * 0.86 + clampWake(pointer.y - this.prevPointer.y) * 0.14;
    this.prevPointer.x = pointer.x;
    this.prevPointer.y = pointer.y;
    const wakeX = this.wake.x;
    const wakeY = this.wake.y;

    if (this.shock.active) {
      this.shock.age += ms;
      if (this.shock.age >= BURST_DURATION) this.shock.active = false;
    }
    this.currentEnergy = this.shock.active ? 'burst' : pointer.active ? 'pointer' : 'idle';

    const pointerActive = pointer.active;

    for (const ember of this.embers) {
      if (!ember.active) continue;
      const target = this.targetFor(ember);
      this.flow.sample(ember.x, ember.y);
      const anchorX = target.x + this.flow.sampleX * ember.flowAmp;
      const anchorY = target.y + this.flow.sampleY * ember.flowAmp;

      const holding = this.shock.active && this.shock.age < ember.reformAt;
      const springScale = this.shock.active ? (holding ? 0.16 : 1.55) : 1;
      let fx = (anchorX - ember.x) * ember.spring * springScale * delta;
      let fy = (anchorY - ember.y) * ember.spring * springScale * delta;

      // Rising heat: a light upward bias gives the field a flame lean without
      // letting the emblem drift away from its silhouette.
      if (ember.lift > 0) fy -= ember.lift * delta;

      if (pointerActive) {
        const dx = ember.x - pointer.x;
        const dy = ember.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        const influenceRadius = ember.kind === 'dust' ? POINTER_RADIUS_DUST : POINTER_RADIUS_LOGO;
        if (distance < influenceRadius && distance > 0.001) {
          const influence = 1 - distance / influenceRadius;
          const soft = influence * influence * (3 - 2 * influence);
          const strength =
            soft * (ember.kind === 'dust' ? 0.75 : 1.25) * (0.55 + ember.z * 0.75);
          const nx = dx / distance;
          const ny = dy / distance;
          // Mostly tangential: embers slide around the cursor instead of being
          // punched into a hard hole.
          const swirl = 0.72 + 0.4 * fastSin(ember.phase + this.time * 0.0012);
          fx += (nx * 0.34 - ny * swirl) * strength * delta;
          fy += (ny * 0.34 + nx * swirl) * strength * delta;
          fx += wakeX * soft * 0.42 * delta;
          fy += wakeY * soft * 0.42 * delta;
          const ripple =
            fastSin((distance - 30) * 0.045 - this.time * 0.0038) *
            soft *
            (ember.kind === 'dust' ? 0.3 : 0.55);
          fx += nx * ripple * delta;
          fy += ny * ripple * delta;
        }
      }

      if (this.shock.active && ember.burstStrength > 0) {
        const local = this.shock.age - ember.burstDelay;
        if (local > 0 && local < 250) {
          const dx = ember.x - this.shock.x;
          const dy = ember.y - this.shock.y;
          const distance = Math.max(1, Math.hypot(dx, dy));
          const nx = dx / distance;
          const ny = dy / distance;
          const envelope = Math.sin((local / 250) * Math.PI);
          const push = envelope * ember.burstStrength * 0.62 * delta;
          fx += (nx * 0.92 - ny * 0.4) * push;
          fy += (ny * 0.92 + nx * 0.4) * push;
        }
      }

      ember.vx += fx;
      ember.vy += fy;

      const speed = Math.hypot(ember.vx, ember.vy);
      if (speed > MAX_SPEED) {
        ember.vx = (ember.vx / speed) * MAX_SPEED;
        ember.vy = (ember.vy / speed) * MAX_SPEED;
      }

      const baseDamping = holding ? 0.949 : ember.damping;
      const damping = Math.pow(baseDamping, delta);
      ember.vx *= damping;
      ember.vy *= damping;

      ember.px = ember.x;
      ember.py = ember.y;
      ember.x += ember.vx * delta;
      ember.y += ember.vy * delta;
      ember.angle += ember.spin * delta;
    }
  }

  /** Bounding box of the emblem embers, used by tests and layout guards. */
  bounds(): { width: number; height: number; cx: number; cy: number } {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ember of this.embers) {
      if (ember.kind === 'dust' || !ember.active) continue;
      if (ember.x < minX) minX = ember.x;
      if (ember.x > maxX) maxX = ember.x;
      if (ember.y < minY) minY = ember.y;
      if (ember.y > maxY) maxY = ember.y;
    }
    if (!Number.isFinite(minX)) return { width: 0, height: 0, cx: EMBER_CENTER_X, cy: EMBER_CENTER_Y };
    return {
      width: maxX - minX,
      height: maxY - minY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }

  /** Drop decorative dust and stop spending frames on it. */
  cullDust() {
    for (const ember of this.embers) {
      if (ember.kind === 'dust') ember.active = false;
    }
  }

  private targetFor(ember: Ember): { x: number; y: number } {
    const time = this.time;
    if (ember.kind !== 'dust') {
      const wave = fastSin(time * 0.00105 + ember.wavePhase) * ember.waveAmp;
      return {
        x: ember.tx + ember.waveX * wave,
        y: ember.ty + ember.waveY * wave,
      };
    }
    const angle = ember.baseAngle + time * ember.orbit;
    const radial = ember.baseRadius * (1 + Math.sin(time * 0.00016 + ember.phase) * 0.018);
    const wave = fastSin(time * 0.00082 + ember.wavePhase) * ember.waveAmp;
    return {
      x: EMBER_CENTER_X + Math.cos(angle) * radial * ember.eccX + ember.waveX * wave,
      y: EMBER_CENTER_Y + Math.sin(angle) * radial * ember.eccY + ember.waveY * wave,
    };
  }
}
