// The thin status bar under the header. Counters plus the caller's own
// membership tier, all read-only:
//
//   🎟 Tickets - spendable spins, the same number the wheel shows.
//   🟢 Online  - profiles showing the green dot in the caller's grid, i.e.
//                seen within the last 15 minutes. Replaces the old total
//                nearby count, which said nothing about who is around.
//   💎 Gram    - the connected wallet's live TON balance, when a wallet is
//                connected. Read from the public TonAPI account endpoint.
//
// The old ⭐ Stars-spent total is gone: it only described money already spent.

export type StatusTier = 'vip' | 'unlocked' | 'free';

export interface StatusTierInput {
  isAdmin: boolean;
  isVip: boolean;
  temporaryVipActive: boolean;
  globalVipActive: boolean;
  paidUnlocked: boolean;
  filterSubscriptionActive: boolean;
}

/** Admin is shown as VIP: the badge names what the account can do. */
export function resolveStatusTier(input: StatusTierInput): StatusTier {
  if (input.isAdmin) return 'vip';
  if (input.isVip || input.temporaryVipActive || input.globalVipActive) return 'vip';
  if (input.paidUnlocked || input.filterSubscriptionActive) return 'unlocked';
  return 'free';
}

/** A wallet balance in nanoton as Gram, rounded to two decimals. */
export function formatGramBalance(nanoton: number | null | undefined): string | null {
  // null is "no wallet / balance unknown", not a zero balance: Number(null) is
  // 0, so an explicit nullish check has to come first or the bar would claim
  // 0.00 Gram for a wallet nobody connected.
  if (nanoton === null || nanoton === undefined) return null;
  const value = Number(nanoton);
  if (!Number.isFinite(value) || value < 0) return null;
  return (value / 1e9).toFixed(2);
}

/**
 * Pull the balance out of a TonAPI `/v2/accounts/{address}` response. The
 * endpoint answers `{ balance: "<nanoton string>" }`; anything else is treated
 * as "unknown" so the tile shows a dash instead of a wrong number.
 */
export function readTonapiBalance(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const balance = (payload as { balance?: unknown }).balance;
  if (typeof balance === 'number') return Number.isFinite(balance) && balance >= 0 ? balance : null;
  if (typeof balance === 'string' && /^\d+$/.test(balance)) return Number(balance);
  return null;
}

/**
 * How many of the given profiles are online now. A profile is online when its
 * last_seen is at most 15 minutes old, which is exactly what puts the green dot
 * on its grid card, so the bar and the grid can never disagree.
 */
export function countOnlineUsers(
  profiles: ReadonlyArray<{ last_seen?: string | null }> | null | undefined,
  now: number = Date.now(),
  windowMs: number = 15 * 60_000,
): number {
  if (!Array.isArray(profiles)) return 0;
  let online = 0;
  for (const profile of profiles) {
    const seen = Date.parse(String(profile?.last_seen || ''));
    if (!Number.isFinite(seen)) continue;
    const age = now - seen;
    if (age >= 0 && age <= windowMs) online += 1;
  }
  return online;
}
