import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeroScene } from './HeroScene';

const originalMatchMedia = window.matchMedia;
const originalRaf = window.requestAnimationFrame;

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  window.requestAnimationFrame = originalRaf;
  // Restore the shared setup's null-context stub.
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
});

// The scene bails to a static frame without a 2d context, so animation tests
// provide a no-op context with every method draw() touches.
function mockCanvasContext() {
  const gradient = { addColorStop: () => {} };
  const ctx = {
    setTransform: () => {},
    clearRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fill: () => {},
    fillRect: () => {},
    ellipse: () => {},
    drawImage: () => {},
    createRadialGradient: () => gradient,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    lineCap: 'butt',
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
  };
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  return ctx;
}

function environment({ reduced = false, narrow = false }: { reduced?: boolean; narrow?: boolean } = {}) {
  const listeners = new Map<string, Set<() => void>>();
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduced : query.includes('max-width') ? narrow : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (type: string, listener: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function mockFrames() {
  let frame: FrameRequestCallback | undefined;
  window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  return () => frame;
}

function mockRect(element: Element) {
  Object.defineProperty(element, 'getBoundingClientRect', {
    value: () => ({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
    }),
  });
}

describe('HeroScene', () => {
  it('renders the Dota 2 emblem as a canvas ember field and reacts to the pointer', () => {
    environment();
    mockCanvasContext();
    const nextFrame = mockFrames();

    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    const canvas = container.querySelector('.hero-scene__embers') as HTMLCanvasElement;

    expect(scene.className).toContain('is-interactive');
    expect(scene.dataset.logo).toBe('particles');
    expect(scene.dataset.field).toBe('canvas');
    expect(canvas).toBeInTheDocument();
    // The emblem is embers on a canvas, not hundreds of SVG circles.
    expect(container.querySelectorAll('.scene-particle')).toHaveLength(0);
    expect(Number(scene.dataset.logoParticles)).toBe(1000);
    expect(Number(scene.dataset.particles)).toBe(1090);
    expect(container.querySelector('.hero-scene .brand-lockup__mark')).toBeNull();
    expect(container.querySelector('.hero-scene .dota-mark')).toBeNull();
    expect(container.querySelector('.hero-scene__wordmark')?.textContent).toContain('NaaB Smurf');
    expect(container.querySelector('.hero-scene__frame path')).not.toBeNull();
    expect(scene.textContent).toContain('CLICK TO SCATTER');
    expect(scene.style.getPropertyValue('--scene-px-2')).toBe('0px');

    mockRect(canvas);
    scene.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 500, bubbles: true }));

    const frame = nextFrame();
    expect(frame).toBeDefined();
    act(() => {
      frame?.(16);
    });
    expect(scene.style.getPropertyValue('--scene-px-2')).not.toBe('');
    expect(parseFloat(scene.style.getPropertyValue('--scene-px-2'))).toBeLessThan(0);
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('1');
    expect(scene.dataset.energy).toBe('pointer');
  });

  it('flashes and disperses on click, then returns to ambient energy', () => {
    // Dispersion and reform magnitude are asserted on EmberField directly;
    // here we check that the scene wires the pointer to that field.
    environment();
    mockCanvasContext();
    const nextFrame = mockFrames();
    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    const canvas = container.querySelector('.hero-scene__embers') as HTMLCanvasElement;
    const shock = container.querySelector('.scene-shockwave') as SVGCircleElement;

    mockRect(canvas);
    scene.dispatchEvent(new MouseEvent('pointerdown', { clientX: 500, clientY: 500, bubbles: true }));
    expect(scene.dataset.energy).toBe('burst');

    let frame = nextFrame();
    for (let step = 0; step < 18; step += 1) {
      act(() => {
        frame?.(16 + step * 16);
      });
      frame = nextFrame();
    }
    expect(shock.getAttribute('opacity')).not.toBe('0');
    expect(Number(shock.getAttribute('r'))).toBeGreaterThan(10);

    scene.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }));
    for (let step = 0; step < 130; step += 1) {
      act(() => {
        frame?.(500 + step * 20);
      });
      frame = nextFrame();
    }
    expect(scene.dataset.energy).toBe('idle');
    expect(shock.getAttribute('opacity')).toBe('0');
  });

  it('scales the ember field to the device instead of a fixed count', () => {
    environment({ narrow: true });
    mockCanvasContext();
    mockFrames();
    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    const logo = Number(scene.dataset.logoParticles);
    expect(scene.className).not.toContain('is-interactive');
    expect(scene.className).not.toContain('is-static');
    expect(['high', 'mid', 'low']).toContain(scene.dataset.quality);
    expect(logo).toBeGreaterThanOrEqual(420);
    expect(logo).toBeLessThanOrEqual(600);
    expect(Number(scene.dataset.particles) - logo).toBeLessThanOrEqual(30);
    expect(scene.textContent).toContain('AMBIENT EMBER EMBLEM');
    expect(scene.textContent).not.toContain('CLICK TO SCATTER');
  });

  it('culls dust when a later frame window stays slow, not only at startup', () => {
    environment();
    mockCanvasContext();
    const nextFrame = mockFrames();
    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    expect(scene.dataset.quality).not.toBe('reduced');

    let now = 1000;
    const drive = (count: number, step: number) => {
      for (let i = 0; i < count; i += 1) {
        now += step;
        const frame = nextFrame();
        act(() => {
          frame?.(now);
        });
      }
    };

    drive(200, 16);
    expect(scene.dataset.quality).not.toBe('reduced');
    // 399 slow frames: window not yet full (599/600), still unculled.
    drive(399, 40);
    expect(scene.dataset.quality).not.toBe('reduced');
    // 400th slow frame completes a 600-frame window with >50% slow frames.
    drive(1, 40);
    expect(scene.dataset.quality).toBe('reduced');
  });

  it('renders a static ember emblem when reduced motion is requested', () => {
    environment({ reduced: true });
    mockFrames();
    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    expect(scene.className).toContain('is-static');
    expect(scene.className).not.toContain('is-interactive');
    expect(Number(scene.dataset.logoParticles)).toBe(1000);
    expect(scene.dataset.particles).toBe('1000');
    expect(scene.textContent).toContain('STATIC EMBER EMBLEM');
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    expect(container.querySelector('.hero-scene__wordmark')?.textContent).toContain('NaaB Smurf');
  });
});

describe('HeroScene pointer and context guards', () => {
  it('clears the pointer on pointercancel and pointerup', () => {
    environment();
    mockCanvasContext();
    const nextFrame = mockFrames();
    const { container } = render(<HeroScene />);
    const scene = container.querySelector('.hero-scene') as HTMLElement;
    const canvas = container.querySelector('.hero-scene__embers') as HTMLCanvasElement;
    mockRect(canvas);

    scene.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 500, bubbles: true }));
    act(() => nextFrame()?.(16));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('1');

    scene.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true }));
    act(() => nextFrame()?.(32));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('0');

    scene.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 500, bubbles: true }));
    act(() => nextFrame()?.(48));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('1');
    scene.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    act(() => nextFrame()?.(64));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('0');

    // Desktop mouse clicks stay hovering over the scene until pointerleave.
    scene.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 500, bubbles: true }));
    act(() => nextFrame()?.(80));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('1');
    const mouseUp = new MouseEvent('pointerup', { bubbles: true });
    Object.defineProperty(mouseUp, 'pointerType', { value: 'mouse' });
    scene.dispatchEvent(mouseUp);
    act(() => nextFrame()?.(96));
    expect(scene.style.getPropertyValue('--cursor-o')).toBe('1');
  });

  it('bails to a static frame when the canvas has no 2d context', () => {
    environment();
    // Shared setup stubs getContext to null.
    mockFrames();
    const { container } = render(<HeroScene />);
    expect(container.querySelector('.hero-scene')).not.toBeNull();
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });
});
