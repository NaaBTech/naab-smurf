import { describe, expect, it } from 'vitest';
import { DRAFT_DRAG_MIME, readDraftDrag, writeDraftDrag } from './draftDrag';

function fakeTransfer(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    effectAllowed: 'all',
    setData: (type: string, value: string) => store.set(type, value),
    getData: (type: string) => store.get(type) ?? '',
  } as unknown as DataTransfer & { store: Map<string, string> };
}

describe('draftDrag', () => {
  it('writes only the custom MIME type and reads it back', () => {
    const transfer = fakeTransfer();
    writeDraftDrag(transfer, { kind: 'hero', heroId: 7 });
    expect([...transfer.store.keys()]).toEqual([DRAFT_DRAG_MIME]);
    expect(readDraftDrag(transfer)).toEqual({ kind: 'hero', heroId: 7 });
  });

  it('ignores a text/plain payload masquerading as a draft drag', () => {
    const transfer = fakeTransfer({ 'text/plain': JSON.stringify({ kind: 'hero', heroId: 7 }) });
    expect(readDraftDrag(transfer)).toBeNull();
  });
});
