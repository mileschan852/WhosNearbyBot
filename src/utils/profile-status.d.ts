export declare const PROFILE_STATUS_OPTIONS: readonly string[];
export declare const DEFAULT_PROFILE_STATUS: string;
export declare function normalizeProfileStatus(value: unknown): string | null;
export declare function isM2MProfile(profile: { gender?: string | null; seeking?: string | null } | null | undefined): boolean;
export declare function profileStatusLabelKey(status: unknown): string | null;
export declare function matchesStatusFilter(filterValue: unknown, profileStatus: unknown): boolean;
export declare function nextStatusFilterValue(current: unknown): string | null;
