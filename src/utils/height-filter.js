/**
 * Height parsing for the profile filter.
 *
 * Profiles store height as a display string, either the picker format
 * "170cm (5ft 7in)" or a bare number. The filter stores its bounds in
 * centimetres (140..220), matching the slider. Comparing a metres value
 * (1.7) against a centimetres bound (140) silently hid every profile, so
 * parsing and comparison live here with one unit: centimetres.
 */

const CM_MIN = 30;
const CM_MAX = 300;

function toCentimetres(value) {
  if (!Number.isFinite(value)) return null;
  // Imperial math lands on fractions (5ft 7in is 170.18cm); the picker and the
  // filter both speak whole centimetres, so round to match.
  const cm = Math.round(value < 10 ? value * 100 : value);
  return cm >= CM_MIN && cm <= CM_MAX ? cm : null;
}

export function parseHeightCm(height) {
  if (height === null || height === undefined) return null;
  const text = String(height).trim();
  if (!text) return null;

  const metres = text.match(/(\d+(?:\.\d+)?)\s*m(?!m)/i);
  if (metres) return toCentimetres(parseFloat(metres[1]) * 100);

  const centimetres = text.match(/(\d+(?:\.\d+)?)\s*cm/i);
  if (centimetres) return toCentimetres(parseFloat(centimetres[1]));

  const feetInches = text.match(/(\d+)\s*(?:ft|')\s*(\d+(?:\.\d+)?)?/i);
  if (feetInches) {
    const inches = Number(feetInches[1]) * 12 + (feetInches[2] ? parseFloat(feetInches[2]) : 0);
    return toCentimetres(inches * 2.54);
  }

  // A bare number is the value the picker writes without a unit.
  const bare = text.match(/^(\d+(?:\.\d+)?)$/);
  if (bare) return toCentimetres(parseFloat(bare[1]));

  return null;
}

/**
 * A profile matches when its height parses and falls inside the inclusive
 * centimetre bounds. An unparseable height never matches an enabled filter,
 * which is the same choice the age filter makes for a missing age.
 */
export function matchesHeightFilter(height, minCm, maxCm) {
  const cm = parseHeightCm(height);
  if (cm === null) return false;
  const min = Number.isFinite(minCm) ? minCm : CM_MIN;
  const max = Number.isFinite(maxCm) ? maxCm : CM_MAX;
  return cm >= min && cm <= max;
}
