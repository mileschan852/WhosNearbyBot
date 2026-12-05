export const PRIVATE_NOTE_PREFIX: string;
export function buildPrivateNoteKey(viewerId: string, targetId: string): string | null;
export function parsePrivateNoteTargetId(key: string, viewerId: string): string | null;
