/**
 * Private notes are stored per viewer and per target as
 * `whos_nearby_private_note_<viewerId>_<targetId>`. Both ids are Telegram
 * account ids such as `tg_6942431919`, so they contain underscores and the
 * target cannot be recovered by splitting on `_` and dropping the first part:
 * that returned `6942431919_tg_999` for the key of target `tg_999`, so no card
 * ever matched its saved note. Strip the known viewer prefix instead.
 */

export const PRIVATE_NOTE_PREFIX = 'whos_nearby_private_note_';

export function buildPrivateNoteKey(viewerId, targetId) {
  if (typeof viewerId !== 'string' || !viewerId || typeof targetId !== 'string' || !targetId) {
    return null;
  }
  return `${PRIVATE_NOTE_PREFIX}${viewerId}_${targetId}`;
}

/**
 * Return the target id encoded in a note key, or null when the key does not
 * belong to this viewer. Keys written by another viewer are ignored so a
 * target seen by one account never shows the note another account wrote.
 */
export function parsePrivateNoteTargetId(key, viewerId) {
  if (typeof key !== 'string' || !key.startsWith(PRIVATE_NOTE_PREFIX)) return null;
  if (typeof viewerId !== 'string' || !viewerId) return null;
  const rest = key.slice(PRIVATE_NOTE_PREFIX.length);
  const expectedPrefix = `${viewerId}_`;
  if (!rest.startsWith(expectedPrefix)) return null;
  const targetId = rest.slice(expectedPrefix.length);
  return targetId || null;
}
