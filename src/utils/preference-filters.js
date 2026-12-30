export const FILTER_CYCLE_OPTIONS = Object.freeze({
  // The role filter has no separate "Off" entry: the Slut value *is* the
  // unfiltered state, so the button reads "Slut(off)" and cycling past Sid
  // clears the filter instead of landing on a redundant Off chip.
  role: Object.freeze(['Top', 'VT', 'Versatile', 'VB', 'Bottom', 'Side', null]),
  safety: Object.freeze(['Safe', 'Raw']),
  playstyle: Object.freeze(['Clean', 'Party', 'Party✓']),
  where: Object.freeze(['Host', 'Travel']),
});

export function normalizeGenderFilterValues(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value) => value === 'man' || value === 'woman'))];
}

function resolveProfileMode(profileModeOrBotKey) {
  if (profileModeOrBotKey === 'hkmodate' || profileModeOrBotKey === 'botA') return 'hkmodate';
  return 'nearby';
}

export function isHkmoDateMenOnlyFilterLocked(profileModeOrBotKey, vipAccessActive) {
  return resolveProfileMode(profileModeOrBotKey) === 'hkmodate' && vipAccessActive !== true;
}

export function getEffectiveGenderFilterValues(filterValues, profileModeOrBotKey, vipAccessActive) {
  return isHkmoDateMenOnlyFilterLocked(profileModeOrBotKey, vipAccessActive)
    ? ['man']
    : normalizeGenderFilterValues(filterValues);
}

export function matchesGenderFilter(filterValues, profileGender) {
  const selectedGenders = normalizeGenderFilterValues(filterValues);
  return selectedGenders.length === 0 || selectedGenders.includes(profileGender);
}

export function matchesDefaultSeekingGender(seeking, profileGender) {
  if (seeking === 'men') return profileGender === 'man';
  if (seeking === 'women') return profileGender === 'woman';
  return true;
}

export function matchesMutualSeekingVisibility(
  viewerGender,
  viewerSeeking,
  profileGender,
  profileSeeking,
  viewerGenderFilterValues = null,
) {
  const validGenders = new Set(['man', 'woman', 'non-binary']);
  const validSeekingValues = new Set(['men', 'women', 'everyone']);
  const normalizedViewerGender = typeof viewerGender === 'string' ? viewerGender.trim().toLowerCase() : '';
  const normalizedProfileGender = typeof profileGender === 'string' ? profileGender.trim().toLowerCase() : '';
  const normalizedViewerSeeking = typeof viewerSeeking === 'string' ? viewerSeeking.trim().toLowerCase() : '';
  const normalizedProfileSeeking = typeof profileSeeking === 'string' ? profileSeeking.trim().toLowerCase() : '';

  if (!validGenders.has(normalizedViewerGender) || !validGenders.has(normalizedProfileGender)) return false;
  if (!validSeekingValues.has(normalizedProfileSeeking)) return false;
  if (!Array.isArray(viewerGenderFilterValues) && !validSeekingValues.has(normalizedViewerSeeking)) return false;

  const viewerCanSeeProfile = Array.isArray(viewerGenderFilterValues)
    ? matchesGenderFilter(viewerGenderFilterValues, normalizedProfileGender)
    : matchesDefaultSeekingGender(normalizedViewerSeeking, normalizedProfileGender);
  const profileCanSeeViewer = matchesDefaultSeekingGender(normalizedProfileSeeking, normalizedViewerGender);
  return viewerCanSeeProfile && profileCanSeeViewer;
}

export function matchesEntryGenderAccess(
  profileModeOrBotKey,
  filterAccessActive,
  vipAccessActive,
  seeking,
  profileGender,
) {
  const profileMode = resolveProfileMode(profileModeOrBotKey);
  if (isHkmoDateMenOnlyFilterLocked(profileMode, vipAccessActive)) {
    return profileGender === 'man';
  }
  if (profileMode === 'nearby' && filterAccessActive !== true) {
    return matchesDefaultSeekingGender(seeking, profileGender);
  }
  return true;
}

export function nextFilterCycleValue(current, options) {
  if (!current) return options[0] ?? null;
  const index = options.indexOf(current);
  return index < 0 || index === options.length - 1 ? null : options[index + 1];
}

/**
 * Role matching, shared by the grid filter and the role pill on a profile card.
 *
 * A profile whose own role is Versatile matches every role filter, because it
 * is willing to play either part. VT/VB mean "Top or Versatile" and "Bottom or
 * Versatile". The pill used to apply a different rule, so with filter "Top" a
 * Versatile profile passed the filter but its pill rendered dimmed, and with
 * filter "Versatile" every non-Versatile pill lit up on profiles the filter had
 * already removed. This is the rule the filter has always used; the pill now
 * follows it.
 */
export function matchesRoleFilter(filterValue, profileRole) {
  if (!filterValue || filterValue === 'Off') return true;
  if (profileRole === 'Versatile') return true;
  if (filterValue === 'VT') return profileRole === 'Top';
  if (filterValue === 'VB') return profileRole === 'Bottom';
  return filterValue === profileRole;
}

/**
 * Canonical playstyle value. Stored values have arrived in more than one
 * form ("party", "Party ✓"), and exact string comparison made a Party
 * profile fail to match another Party profile, so every comparison goes
 * through here first.
 */
export function normalizePlaystyleValue(value) {
  if (typeof value !== 'string') return null;
  const compact = value.trim().toLowerCase().replace(/\s+/g, '');
  if (!compact) return null;
  if (compact === 'party') return 'Party';
  if (compact === 'party\u2713' || compact === 'party\u2714' || compact === 'party\u2714\ufe0f') return 'Party\u2713';
  if (compact === 'clean') return 'Clean';
  if (compact === 'off') return 'Off';
  return value.trim();
}

export function matchesPlaystyleFilter(filterValue, profileValue) {
  const filter = normalizePlaystyleValue(filterValue);
  const profile = normalizePlaystyleValue(profileValue);
  if (!filter || filter === 'Off') return true;
  if (filter === 'Party') return profile === 'Party' || profile === 'Party\u2713';
  return filter === profile;
}

/**
 * Whether another profile's playstyle tag matches the viewer's own tag,
 * which is what lights the pill on their card. Party and Party\u2713 are the
 * same family in both directions: a Party viewer matches a Party\u2713
 * profile and vice versa. This deliberately does not use the playstyle
 * filter value, which can be saved/reset independently of the viewer's
 * own tag and left matching Party pills dimmed.
 */
export function matchesOwnPlaystyleTag(ownValue, profileValue) {
  const own = normalizePlaystyleValue(ownValue);
  const profile = normalizePlaystyleValue(profileValue);
  if (!own || !profile || own === 'Off' || profile === 'Off') return false;
  const ownIsParty = own === 'Party' || own === 'Party\u2713';
  const profileIsParty = profile === 'Party' || profile === 'Party\u2713';
  if (ownIsParty || profileIsParty) return ownIsParty && profileIsParty;
  return own === profile;
}
