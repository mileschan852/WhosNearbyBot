export const FILTER_CYCLE_OPTIONS: {
  readonly role: readonly string[];
  readonly safety: readonly string[];
  readonly playstyle: readonly string[];
  readonly where: readonly string[];
};

export type GenderFilterValue = 'man' | 'woman';

export function normalizeGenderFilterValues(values: unknown): GenderFilterValue[];

export function isHkmoDateMenOnlyFilterLocked(
  profileModeOrBotKey: string | null | undefined,
  vipAccessActive: boolean,
): boolean;

export function getEffectiveGenderFilterValues(
  filterValues: readonly GenderFilterValue[] | null | undefined,
  profileModeOrBotKey: string | null | undefined,
  vipAccessActive: boolean,
): GenderFilterValue[];

export function matchesGenderFilter(
  filterValues: readonly GenderFilterValue[] | null | undefined,
  profileGender: string | null | undefined,
): boolean;

export function matchesDefaultSeekingGender(
  seeking: string | null | undefined,
  profileGender: string | null | undefined,
): boolean;

export function matchesMutualSeekingVisibility(
  viewerGender: string | null | undefined,
  viewerSeeking: string | null | undefined,
  profileGender: string | null | undefined,
  profileSeeking: string | null | undefined,
  viewerGenderFilterValues?: readonly string[] | null,
): boolean;

export function matchesEntryGenderAccess(
  profileModeOrBotKey: string | null | undefined,
  filterAccessActive: boolean,
  vipAccessActive: boolean,
  seeking: string | null | undefined,
  profileGender: string | null | undefined,
): boolean;

export function nextFilterCycleValue(
  current: string | null,
  options: readonly string[],
): string | null;

export function matchesRoleFilter(
  filterValue: string | null | undefined,
  profileRole: string | null | undefined,
): boolean;

export function normalizePlaystyleValue(
  value: string | null | undefined,
): string | null;

export function matchesPlaystyleFilter(
  filterValue: string | null | undefined,
  profileValue: string | null | undefined,
): boolean;

export function matchesOwnPlaystyleTag(
  ownValue: string | null | undefined,
  profileValue: string | null | undefined,
): boolean;
