import { parseAppModules } from './app-modules.js';
import type { AppModules } from './app-modules.js';
import { parseStarMenuItems } from './star-menu.js';
import type { StarMenuItemConfig } from './star-menu.js';
import { resolveAppEntry as resolveAppEntryImpl } from './resolve-app-entry.js';

export type AppEntryId = string;
export type AppBotKey = string;
export type AppProfileMode = 'nearby' | 'hkmodate';

export type ProfileSetupSection =
  | 'birthdate'
  | 'identity'
  | 'measurements'
  | 'preferences'
  | 'mode';

export interface AppEntryConfig {
  id: AppEntryId;
  label: string;
  botKey: AppBotKey;
  profileMode: AppProfileMode;
  chatUrl: string;
  starMenuItems: StarMenuItemConfig[];
  useConfiguredLabelForHeader?: boolean;
  modules: AppModules;
  profileSetup: {
    titleKey: string;
    warningKey: string;
    defaultGender: string;
    defaultSeeking: string;
    lockIdentity: boolean;
    sectionOrder: ProfileSetupSection[];
  };
}

export interface AppRuntimeConfig {
  version: 1;
  defaultEntryId: AppEntryId;
  defaultStartParam?: string;
  tonConnectManifestUrl: string;
  startParamEntries?: Record<string, AppEntryId>;
  queryEntries?: Record<string, Record<string, AppEntryId>>;
  entries: Record<AppEntryId, AppEntryConfig>;
}

export const DEFAULT_PROFILE_SETUP_ORDER: ProfileSetupSection[] = [
  'birthdate',
  'identity',
  'measurements',
  'preferences',
  'mode',
];

export const PROFILE_GENDER_OPTIONS = [
  { value: 'man', labelKey: 'man' },
  { value: 'woman', labelKey: 'woman' },
  { value: 'non-binary', labelKey: 'nonBinary' },
] as const;

export const PROFILE_SEEKING_OPTIONS = [
  { value: 'men', labelKey: 'men' },
  { value: 'women', labelKey: 'women' },
  { value: 'everyone', labelKey: 'everyone' },
] as const;

const allowedProfileSections = new Set<ProfileSetupSection>([
  'birthdate',
  'identity',
  'measurements',
  'preferences',
  'mode',
]);

const supportedLockedGenders = new Set<string>(
  PROFILE_GENDER_OPTIONS.map(({ value }) => value),
);
const supportedLockedSeekingValues = new Set<string>(
  PROFILE_SEEKING_OPTIONS.map(({ value }) => value),
);
const appBotKeyPattern = /^(?:botA|botB|[a-z][a-z0-9_-]{0,31})$/;
const profileModes = new Set<AppProfileMode>(['nearby', 'hkmodate']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function parseAppRuntimeConfig(value: unknown): AppRuntimeConfig {
  if (
    !isRecord(value)
    || value.version !== 1
    || typeof value.defaultEntryId !== 'string'
    || !isRecord(value.entries)
    || !isHttpsUrl(value.tonConnectManifestUrl)
  ) {
    throw new Error('The app configuration is missing required settings.');
  }

  const entries: Record<AppEntryId, AppEntryConfig> = {};
  const configuredBotKeys = new Set<string>();
  for (const [id, rawEntry] of Object.entries(value.entries)) {
    if (!isRecord(rawEntry) || !isRecord(rawEntry.profileSetup)) {
      throw new Error(`The app configuration entry "${id}" is invalid.`);
    }
    const profileSetup = rawEntry.profileSetup;
    const sectionOrder = profileSetup.sectionOrder;
    const chatUrl = rawEntry.chatUrl;
    const profileMode = rawEntry.profileMode
      ?? (rawEntry.botKey === 'botA' ? 'hkmodate' : 'nearby');
    if (profileSetup.lockIdentity === true) {
      if (
        typeof profileSetup.defaultGender !== 'string'
        || !supportedLockedGenders.has(profileSetup.defaultGender)
      ) {
        throw new Error(
          `The app configuration entry "${id}" locks identity, so defaultGender must be one of: ${[...supportedLockedGenders].join(', ')}.`,
        );
      }
      if (
        typeof profileSetup.defaultSeeking !== 'string'
        || !supportedLockedSeekingValues.has(profileSetup.defaultSeeking)
      ) {
        throw new Error(
          `The app configuration entry "${id}" locks identity, so defaultSeeking must be one of: ${[...supportedLockedSeekingValues].join(', ')}.`,
        );
      }
    }
    if (
      rawEntry.id !== id
      || typeof rawEntry.label !== 'string'
      || !rawEntry.label.trim()
      || typeof rawEntry.botKey !== 'string'
      || !appBotKeyPattern.test(rawEntry.botKey)
      || configuredBotKeys.has(rawEntry.botKey)
      || typeof profileMode !== 'string'
      || !profileModes.has(profileMode as AppProfileMode)
      || !isHttpsUrl(chatUrl)
      || typeof profileSetup.titleKey !== 'string'
      || typeof profileSetup.warningKey !== 'string'
      || typeof profileSetup.defaultGender !== 'string'
      || typeof profileSetup.defaultSeeking !== 'string'
      || typeof profileSetup.lockIdentity !== 'boolean'
      || !Array.isArray(sectionOrder)
      || !sectionOrder.every((section) => allowedProfileSections.has(section as ProfileSetupSection))
      || (rawEntry.useConfiguredLabelForHeader !== undefined
        && typeof rawEntry.useConfiguredLabelForHeader !== 'boolean')
    ) {
      throw new Error(`The app configuration entry "${id}" has invalid values.`);
    }
    configuredBotKeys.add(rawEntry.botKey);
    entries[id] = {
      ...rawEntry,
      profileMode,
      modules: parseAppModules(rawEntry.modules),
      starMenuItems: parseStarMenuItems(rawEntry.starMenuItems, id),
    } as unknown as AppEntryConfig;
  }

  if (!entries[value.defaultEntryId]) {
    throw new Error('The app configuration default entry does not exist.');
  }

  let startParamEntries: Record<string, AppEntryId> | undefined;
  if (value.startParamEntries !== undefined) {
    if (!isRecord(value.startParamEntries)) {
      throw new Error('The app configuration start parameter mapping is invalid.');
    }
    startParamEntries = {};
    for (const [parameter, entryId] of Object.entries(value.startParamEntries)) {
      if (typeof entryId !== 'string' || !entries[entryId]) {
        throw new Error('The app configuration contains an entry mapping that does not exist.');
      }
      startParamEntries[parameter] = entryId;
    }
  }

  let queryEntries: Record<string, Record<string, AppEntryId>> | undefined;
  if (value.queryEntries !== undefined) {
    if (!isRecord(value.queryEntries)) {
      throw new Error('The app configuration query mapping is invalid.');
    }
    queryEntries = {};
    for (const [parameter, rawMapping] of Object.entries(value.queryEntries)) {
      if (!isRecord(rawMapping)) {
        throw new Error(`The app configuration query mapping "${parameter}" is invalid.`);
      }
      const mapping: Record<string, AppEntryId> = {};
      for (const [queryValue, entryId] of Object.entries(rawMapping)) {
        if (typeof entryId !== 'string' || !entries[entryId]) {
          throw new Error('The app configuration contains an entry mapping that does not exist.');
        }
        mapping[queryValue] = entryId;
      }
      queryEntries[parameter] = mapping;
    }
  }

  if (value.defaultStartParam !== undefined && typeof value.defaultStartParam !== 'string') {
    throw new Error('The app configuration default start parameter is invalid.');
  }

  return {
    version: 1,
    defaultEntryId: value.defaultEntryId,
    ...(typeof value.defaultStartParam === 'string' ? { defaultStartParam: value.defaultStartParam } : {}),
    tonConnectManifestUrl: value.tonConnectManifestUrl,
    ...(startParamEntries ? { startParamEntries } : {}),
    ...(queryEntries ? { queryEntries } : {}),
    entries,
  };
}

type ConfigResponseLike = { ok: boolean; status: number; json: () => Promise<unknown> };
type PendingConfigResponse = Promise<ConfigResponseLike>;

/**
 * index.html starts the configuration request while the HTML is still parsing,
 * so the round trip overlaps with the module download. Read that promise when it
 * is present and well-formed; otherwise fall back to requesting the file here.
 */
function takePreloadedConfig(): PendingConfigResponse | null {
  const scope = globalThis as { __WHOSNEARBY_CONFIG_PROMISE__?: unknown };
  const pending = scope.__WHOSNEARBY_CONFIG_PROMISE__;
  if (!pending || typeof (pending as Promise<unknown>).then !== 'function') return null;
  // One-shot: a stale or already-settled promise must not be reused on retry.
  delete scope.__WHOSNEARBY_CONFIG_PROMISE__;
  return pending as PendingConfigResponse;
}

export async function loadAppRuntimeConfig(): Promise<AppRuntimeConfig> {
  const preloaded = takePreloadedConfig();
  const response: ConfigResponseLike = preloaded
    ? await preloaded
    : await fetch(new URL('config.json', document.baseURI), {
      cache: 'default',
      credentials: 'omit',
    });
  if (!response.ok) {
    throw new Error(`Configuration request failed (${response.status}).`);
  }
  return parseAppRuntimeConfig(await response.json());
}

export function resolveAppEntry(
  config: AppRuntimeConfig,
  startParam?: string | null,
  search = '',
): AppEntryConfig {
  return resolveAppEntryImpl(config, startParam, search) as AppEntryConfig;
}

export function resolveInitialProfileIdentity(
  savedProfile: { gender?: string | null; seeking?: string | null } | null | undefined,
  entry: Pick<AppEntryConfig, 'profileSetup'>,
): { gender: string; seeking: string } {
  return {
    gender: savedProfile?.gender || entry.profileSetup.defaultGender,
    seeking: savedProfile?.seeking || entry.profileSetup.defaultSeeking,
  };
}
