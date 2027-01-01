export const DEFAULT_APP_MODULES = Object.freeze({
  gridFilter: true,
  map: true,
  // The star menu holds the spin wheel; tickets are the single currency.
  starWheel: true,
  flyingMessage: true,
});

const appModuleIds = Object.freeze(Object.keys(DEFAULT_APP_MODULES));
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseAppModules(value) {
  if (value === undefined) return { ...DEFAULT_APP_MODULES };
  if (!isRecord(value)) {
    throw new Error('Module settings must be an object of boolean values.');
  }

  const normalized = {};
  for (const [rawId, enabled] of Object.entries(value)) {
    const id = rawId;
    if (!appModuleIds.includes(id)) {
      throw new Error(`Unknown app module "${rawId}".`);
    }
    if (typeof enabled !== 'boolean') {
      throw new Error(`The "${rawId}" module setting must be true or false.`);
    }
    normalized[id] = enabled;
  }

  return { ...DEFAULT_APP_MODULES, ...normalized };
}

export function getDefaultDiscoveryView(modules) {
  if (modules.gridFilter) return 'grid';
  if (modules.map) return 'map';
  return null;
}
