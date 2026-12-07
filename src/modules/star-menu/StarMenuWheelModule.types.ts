export type SpinPrizeKey = 'vip' | 'hide_name' | 'filter' | 'invisible';

export interface SpinOddsSlice {
  prize: SpinPrizeKey;
  durationDays: number;
  percent: number;
}

export interface SpinResult {
  prizeKey: SpinPrizeKey | null;
  durationDays: number | null;
  expiresAt: string | null;
}

export interface SpinState {
  chances: number;
  chancesExpireAt: string | null;
  odds: SpinOddsSlice[];
  starsPrice: number;
  tonAmount: number;
  canSpin: boolean;
  canPurchase: boolean;
  usernameRequired: boolean;
  recentWins: { username: string; prizeKey: SpinPrizeKey; durationDays: number; createdAt: string }[];
}

export interface SpinWheelCopy {
  menu: string;
  title: string;
  subtitle: string;
  spinButton: string;
  spinning: string;
  idle: string;
  won: string;
  lost: string;
  chancesLeft: string;
  expiresOn: string;
  buyStars: string;
  buyTon: string;
  oddsTitle: string;
  noPrize: string;
  noPrizeOdds: string;
  daysShort: string;
  prizes: Record<SpinPrizeKey, string>;
}
