const EXTENDED_DIGITS: Record<string, number> = {
  '۱': 1,
  '۲': 2,
  '۳': 3,
  '۴': 4,
  '١': 1,
  '٢': 2,
  '٣': 3,
  '٤': 4,
};

/**
 * Resolve an ASCII shortcut letter (`a`-`z`) regardless of active OS keyboard layout.
 * Uses `event.key` for Latin layouts (preserving Dvorak/QWERTZ swaps) and falls back
 * to physical `event.code` (`KeyA`–`KeyZ`) on non-Latin layouts such as Persian.
 */
export function shortcutLetter(event: Pick<KeyboardEvent, 'key' | 'code'>): string {
  const key = event.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3).toLowerCase();
  return key;
}

/** True when the `/` search focus shortcut is pressed on Latin, numpad, or non-Latin layouts. */
export function isSlashShortcut(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey'>,
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (event.key === '/' || event.code === 'NumpadDivide') return true;
  return event.code === 'Slash' && !/^[\x20-\x7e]$/.test(event.key);
}

/** Resolve option index `1`–`4` across Latin digits, Persian/Arabic numerals, and physical digit keys. */
export function optionDigit(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey'>,
): number | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.key >= '1' && event.key <= '4') return Number(event.key);
  if (Object.hasOwn(EXTENDED_DIGITS, event.key)) return EXTENDED_DIGITS[event.key];
  const codeMatch = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
  return codeMatch ? Number(codeMatch[1]) : null;
}
