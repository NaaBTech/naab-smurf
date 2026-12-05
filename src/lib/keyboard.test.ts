import { describe, expect, it } from 'vitest';
import { isSlashShortcut, optionDigit, shortcutLetter } from './keyboard';

describe('keyboard shortcut helpers', () => {
  it('resolves Latin and non-Latin keyboard layouts consistently via code fallback', () => {
    expect(shortcutLetter({ key: 'z', code: 'KeyZ' })).toBe('z');
    expect(shortcutLetter({ key: 'ض', code: 'KeyZ' })).toBe('z');
    expect(shortcutLetter({ key: 'غ', code: 'KeyY' })).toBe('y');
    expect(shortcutLetter({ key: 'Z', code: 'KeyY' })).toBe('z');
  });

  it('matches slash search shortcut across ASCII slash, numpad, and non-Latin layouts', () => {
    expect(isSlashShortcut({ key: '/', code: 'Slash', metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isSlashShortcut({ key: '؟', code: 'Slash', metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isSlashShortcut({ key: '/', code: 'NumpadDivide', metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isSlashShortcut({ key: '-', code: 'Slash', metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
    expect(isSlashShortcut({ key: '/', code: 'Slash', metaKey: false, ctrlKey: true, altKey: false })).toBe(false);
  });

  it('parses option digits 1-4 across Latin, Persian/Arabic numerals, and physical codes', () => {
    expect(optionDigit({ key: '2', code: 'Digit2', metaKey: false, ctrlKey: false, altKey: false })).toBe(2);
    expect(optionDigit({ key: '۳', code: 'Digit3', metaKey: false, ctrlKey: false, altKey: false })).toBe(3);
    expect(optionDigit({ key: 'غ', code: 'Digit4', metaKey: false, ctrlKey: false, altKey: false })).toBe(4);
    expect(optionDigit({ key: '1', code: 'Numpad1', metaKey: false, ctrlKey: false, altKey: false })).toBe(1);
    expect(optionDigit({ key: '5', code: 'Digit5', metaKey: false, ctrlKey: false, altKey: false })).toBeNull();
  });
});
