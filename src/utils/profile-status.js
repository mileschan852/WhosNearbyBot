// Display-only status for non-M2M profiles. Stored in the legacy
// `non_man_mode` column; it must never gate chat, grid/map visibility,
// matching or any other feature — it is only shown and filterable.
export const PROFILE_STATUS_OPTIONS = Object.freeze([
  'Just browsing',
  'Looking to chat/cam online',
  'Looking to meet',
]);

export const DEFAULT_PROFILE_STATUS = PROFILE_STATUS_OPTIONS[0];

const LEGACY_STATUS_MAP = new Map([
  ['browsing only', 'Just browsing'],
  ['just browsing', 'Just browsing'],
  ['online only', 'Looking to chat/cam online'],
  ['looking to chat/cam online', 'Looking to chat/cam online'],
  ['meet up', 'Looking to meet'],
  ['looking to meet', 'Looking to meet'],
]);

export function normalizeProfileStatus(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (PROFILE_STATUS_OPTIONS.includes(trimmed)) return trimmed;
  // Legacy values stored the full descriptive sentence, e.g.
  // "Meet up - You are visible on grid and map".
  const head = trimmed.split(/\s+-\s+/)[0].trim().toLowerCase();
  return LEGACY_STATUS_MAP.get(head) ?? null;
}

export function isM2MProfile(profile) {
  return profile?.gender === 'man' && profile?.seeking === 'men';
}

export function profileStatusLabelKey(status) {
  switch (normalizeProfileStatus(status)) {
    case 'Just browsing': return 'justBrowsing';
    case 'Looking to chat/cam online': return 'lookingChatCam';
    case 'Looking to meet': return 'lookingToMeet';
    default: return null;
  }
}

export function matchesStatusFilter(filterValue, profileStatus) {
  const wanted = normalizeProfileStatus(filterValue);
  if (!wanted) return true;
  return normalizeProfileStatus(profileStatus) === wanted;
}

export function nextStatusFilterValue(current) {
  const normalized = normalizeProfileStatus(current);
  if (!normalized) return PROFILE_STATUS_OPTIONS[0];
  const index = PROFILE_STATUS_OPTIONS.indexOf(normalized);
  return index === PROFILE_STATUS_OPTIONS.length - 1
    ? null
    : PROFILE_STATUS_OPTIONS[index + 1];
}
