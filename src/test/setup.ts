import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});

Object.defineProperty(window, 'scrollTo', { writable: true, value: vi.fn() });
// jsdom has no canvas backend. The ember renderer already treats a null 2D
// context as "nothing to paint", so stub it here instead of letting jsdom log a
// not-implemented error for every scene mount.
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  writable: true,
  value: () => null,
});
Object.defineProperty(window, 'requestAnimationFrame', {
  writable: true,
  value: vi.fn(() => 0),
});
Object.defineProperty(window, 'cancelAnimationFrame', { writable: true, value: vi.fn() });
Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
  writable: true,
  value: vi.fn(),
});
