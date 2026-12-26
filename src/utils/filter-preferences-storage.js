import { DEFAULT_HOW_MANY_FILTER } from './how-many-filter.js';

export const DEFAULT_FILTER_PREFERENCES = Object.freeze({
  hideNonMatching: false,
  ageOn: false,
  ageMin: 18,
  ageMax: 60,
  heightOn: false,
  heightMin: 140,
  heightMax: 200,
  genderVals: Object.freeze([]),
  prefMatcherOn: true,
  roleVal: null,
  safetyVal: null,
  playstyleVal: null,
  howManyVal: DEFAULT_HOW_MANY_FILTER,
  whereVal: null,
  statusVal: null,
});

export function getFilterPreferencesKey(accountId) {
  if (typeof accountId !== 'string' || !accountId.trim()) return null;
  return `whos_nearby_filter_prefs:${accountId}`;
}

export function loadFilterPreferences(storage, accountId, hasAccess) {
  const key = getFilterPreferencesKey(accountId);
  if (!key) return null;
  if (!hasAccess) {
    storage.removeItem(key);
    return { ...DEFAULT_FILTER_PREFERENCES };
  }

  const raw = storage.getItem(key);
  if (!raw) return { ...DEFAULT_FILTER_PREFERENCES };

  // A single corrupted or legacy value must not throw out of app start-up; drop
  // it and fall back to the defaults instead of leaving the screen broken.
  let stored;
  try {
    stored = JSON.parse(raw);
  } catch {
    storage.removeItem(key);
    return { ...DEFAULT_FILTER_PREFERENCES };
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    storage.removeItem(key);
    return { ...DEFAULT_FILTER_PREFERENCES };
  }
  return { ...DEFAULT_FILTER_PREFERENCES, ...stored };
}

export function saveFilterPreferences(storage, accountId, preferences) {
  const key = getFilterPreferencesKey(accountId);
  if (!key) return false;
  storage.setItem(key, JSON.stringify(preferences));
  return true;
}

export function removeFilterPreferences(storage, accountId) {
  const key = getFilterPreferencesKey(accountId);
  if (!key) return false;
  storage.removeItem(key);
  return true;
}
