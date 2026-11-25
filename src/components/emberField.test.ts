import { describe, expect, it } from 'vitest';
import { sampleLogoParticles } from './dotaLogo';
import { EmberField } from './emberField';

const POINTS = sampleLogoParticles(null, null, {
  size: 420,
  centerX: 500,
  centerY: 486,
  edgeCount: 240,
  fillCount: 480,
});

function field(quality: 'high' | 'mid' | 'low' = 'high') {
  return new EmberField({ points: POINTS, dustCount: 40, quality, seed: 0x51a9b });
}

function run(instance: EmberField, frames: number, ms = 16.67) {
  for (let index = 0; index < frames; index += 1) instance.step(ms);
}

describe('EmberField', () => {
  it('builds emblem embers from the sampled vector geometry plus sparks', () => {
    const instance = field();
    expect(instance.logoCount).toBe(POINTS.length);
    expect(instance.dustCount).toBe(40);
    expect(instance.embers).toHaveLength(POINTS.length + 40);
    expect(instance.embers.filter((ember) => ember.kind === 'edge')).toHaveLength(240);
    expect(instance.embers.filter((ember) => ember.shard).length).toBeGreaterThan(30);
    // Tones are spread across the heat ramp rather than one flat colour.
    expect(new Set(instance.embers.map((ember) => ember.tone)).size).toBeGreaterThan(3);

    const bounds = instance.bounds();
    expect(bounds.width).toBeGreaterThan(300);
    expect(bounds.width).toBeLessThan(520);
    expect(bounds.height).toBeGreaterThan(300);
    expect(Math.abs(bounds.cx - 500)).toBeLessThan(30);
  });

  it('scatters the emblem on a burst and reforms it afterwards', () => {
    const instance = field();
    const before = instance.bounds();
    expect(instance.burst(500, 486, 10_000)).toBe(true);
    expect(instance.current).toBe('burst');

    run(instance, 18);
    expect(instance.bursting).toBe(true);
    const scattered = instance.bounds();
    expect(scattered.width).toBeGreaterThan(before.width + 20);

    // The pointer that triggered the burst is still hovering; move it away so
    // the field is judged on its own spring, as it is after pointerleave.
    instance.setPointer(500, 486, false);
    run(instance, 130);
    expect(instance.bursting).toBe(false);
    expect(instance.current).toBe('idle');
    const reformed = instance.bounds();
    expect(reformed.width).toBeLessThan(scattered.width);
    expect(Math.abs(reformed.width - before.width)).toBeLessThan(20);
  });

  it('refuses a second burst while the shockwave is cooling down', () => {
    const instance = field();
    expect(instance.burst(500, 486, 1000)).toBe(true);
    expect(instance.burst(500, 486, 1200)).toBe(false);
    expect(instance.burst(500, 486, 2600)).toBe(true);
  });

  it('pushes nearby embers around the pointer and recovers when it leaves', () => {
    const instance = field();
    const before = instance.bounds();
    const origin = instance.embers.map((ember) => ({ x: ember.x, y: ember.y }));
    const nearest = instance.embers.reduce(
      (best, ember, index) => {
        const distance = Math.hypot(ember.x - 880, ember.y - 486);
        return distance < best.distance ? { index, distance } : best;
      },
      { index: 0, distance: Infinity },
    );

    instance.setPointer(880, 486);
    run(instance, 24);
    expect(instance.current).toBe('pointer');

    const moved = instance.embers.filter(
      (ember, index) => Math.hypot(ember.x - origin[index].x, ember.y - origin[index].y) > 1.5,
    ).length;
    expect(moved).toBeGreaterThan(20);
    expect(
      Math.hypot(
        instance.embers[nearest.index].x - origin[nearest.index].x,
        instance.embers[nearest.index].y - origin[nearest.index].y,
      ),
    ).toBeGreaterThan(3);

    instance.setPointer(500, 486, false);
    run(instance, 180);
    expect(instance.current).toBe('idle');
    expect(Math.abs(instance.bounds().width - before.width)).toBeLessThan(20);
  });

  it('settles into a static pose for reduced motion', () => {
    const instance = field();
    instance.setPointer(700, 400);
    run(instance, 10);
    instance.settle();
    expect(instance.current).toBe('idle');
    expect(instance.embers.every((ember) => ember.vx === 0 && ember.vy === 0)).toBe(true);
    expect(instance.embers.every((ember) => ember.x === ember.px && ember.y === ember.py)).toBe(true);
  });

  it('can cull decorative sparks without touching the emblem', () => {
    const instance = field();
    instance.cullDust();
    expect(instance.embers.filter((ember) => ember.kind === 'dust').every((e) => !e.active)).toBe(
      true,
    );
    expect(instance.bounds().width).toBeGreaterThan(300);
  });
});
