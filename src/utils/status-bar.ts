// The thin status bar under the header. Three counters and the caller's own
// membership tier, all read-only:
//
//   ⭐ Stars  - the total the caller has actually paid in Telegram Stars inside
//               this app, from the server's payment ledger. Telegram never
//               exposes a user's personal Stars balance to a Mini App, so this
//               is spend, not a wallet balance, and it is labelled as such.
//   🎟 Tickets - spendable spins, the same number the wheel shows.
//   💎 Gram   - the connected wallet's live TON balance, when a wallet is
//               connected. Read from the public TonAPI account endpoint.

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

/** Compact whole-number Stars display; large totals are grouped. */
export function formatStarsSpent(stars: number | null | undefined): string {
  const value = Number(stars);
  if (!Number.isFinite(value) || value <= 0) return '0';
  return Math.floor(value).toLocaleString('en-US');
}
