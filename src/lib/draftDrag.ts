import type { Position, Side } from '../domain/types';

export type DraftDragPayload =
  | { kind: 'hero'; heroId: number }
  | { kind: 'pick'; side: Side; position: Position; heroId: number };

export const DRAFT_DRAG_MIME = 'application/x-naab-draft';

export function writeDraftDrag(dataTransfer: DataTransfer | null, payload: DraftDragPayload): void {
  if (!dataTransfer) return;
  const serialized = JSON.stringify(payload);
  // Custom MIME only: a text/plain payload would let foreign text drops
  // (or drops into text fields) masquerade as draft drags.
  dataTransfer.setData(DRAFT_DRAG_MIME, serialized);
  dataTransfer.effectAllowed = payload.kind === 'pick' ? 'move' : 'copyMove';
}

export function readDraftDrag(dataTransfer: DataTransfer | null): DraftDragPayload | null {
  if (!dataTransfer) return null;
  const raw = dataTransfer.getData(DRAFT_DRAG_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DraftDragPayload> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.kind === 'hero' && typeof parsed.heroId === 'number' && Number.isInteger(parsed.heroId)) {
      return { kind: 'hero', heroId: parsed.heroId };
    }
    if (
      parsed.kind === 'pick' &&
      (parsed.side === 'radiant' || parsed.side === 'dire') &&
      typeof parsed.heroId === 'number' &&
      Number.isInteger(parsed.heroId) &&
      typeof parsed.position === 'number' &&
      [1, 2, 3, 4, 5].includes(parsed.position)
    ) {
      return {
        kind: 'pick',
        side: parsed.side,
        position: parsed.position as Position,
        heroId: parsed.heroId,
      };
    }
  } catch {
    return null;
  }
  return null;
}
