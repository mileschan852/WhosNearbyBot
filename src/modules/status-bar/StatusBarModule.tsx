import type { CSSProperties } from 'react';
import { type StatusTier } from '../../utils/status-bar.js';

export interface StatusBarCopy {
  tickets: string;
  online: string;
  gram: string;
  noWallet: string;
  tierVip: string;
  tierUnlocked: string;
  tierFree: string;
}

export interface StatusBarModuleProps {
  /** Spendable spins, the same number the wheel shows. */
  tickets: number;
  /** Users showing the green dot on the caller's grid right now. */
  onlineUsers: number;
  gramBalance: string | null;
  tier: StatusTier;
  copy: StatusBarCopy;
}

// A thin strip directly under the header: the counters on the left, the
// caller's own membership tier aligned right. Read-only, so nothing here is a
// button and nothing here can change a balance.
//
// There is no Stars-spent tile any more: it only described money already gone.
// In its place, and directly after the spins entry, the bar shows how many
// people are online right now.
const TILE_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
};

const TIER_COLORS: Record<StatusTier, string> = {
  vip: '#f5c518',
  unlocked: '#4ade80',
  free: '#9ca3af',
};

export default function StatusBarModule({
  tickets,
  onlineUsers,
  gramBalance,
  tier,
  copy,
}: StatusBarModuleProps) {
  const tierLabel = tier === 'vip' ? copy.tierVip : tier === 'unlocked' ? copy.tierUnlocked : copy.tierFree;
  return (
    <div
      data-testid="status-bar"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        padding: '0 16px',
        height: '28px',
        minHeight: '28px',
        backgroundColor: '#181818',
        borderBottom: '1px solid #2b2b2b',
        fontSize: '11px',
        color: '#d4d4d4',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, overflow: 'hidden' }}>
        <span style={TILE_STYLE} data-testid="status-tickets">
          <span aria-hidden="true">🎟</span>
          <span>{copy.tickets}</span>
          <strong style={{ color: '#fff', fontWeight: 700 }}>{tickets}</strong>
        </span>
        <span style={TILE_STYLE} data-testid="status-online">
          <span aria-hidden="true">🟢</span>
          <span>{copy.online}</span>
          <strong style={{ color: '#4ade80', fontWeight: 700 }}>{onlineUsers}</strong>
        </span>
        <span style={TILE_STYLE} data-testid="status-gram">
          <span aria-hidden="true">💎</span>
          <span>{copy.gram}</span>
          <strong style={{ color: gramBalance === null ? '#777' : '#fff', fontWeight: 700 }}>
            {gramBalance === null ? copy.noWallet : gramBalance}
          </strong>
        </span>
      </div>
      <span
        data-testid="status-tier"
        style={{
          flexShrink: 0,
          padding: '1px 7px',
          borderRadius: '999px',
          border: `1px solid ${TIER_COLORS[tier]}`,
          color: TIER_COLORS[tier],
          fontWeight: 700,
          fontSize: '10px',
          letterSpacing: '0.02em',
          textTransform: 'uppercase',
        }}
      >
        {tierLabel}
      </span>
    </div>
  );
}
