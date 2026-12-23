import { BRAND_COLORS } from '../theme/theme';

export function formatMatchDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export function getBallStyle(label: string, isWicket?: boolean): { bg: string; color: string; border: string } {
  const upper = (label || '').toUpperCase();
  if (isWicket || upper === 'W' || upper.includes('+W')) {
    return { bg: BRAND_COLORS.wicketRed, color: '#FFFFFF', border: '#B91C1C' };
  }
  if (upper === '6' || upper.includes('+6')) {
    return { bg: BRAND_COLORS.sixPurple, color: '#FFFFFF', border: '#6D28D9' };
  }
  if (upper === '4' || upper.includes('+4')) {
    return { bg: BRAND_COLORS.fourBlue, color: '#FFFFFF', border: '#1D4ED8' };
  }
  if (upper.startsWith('WD') || upper.startsWith('NB')) {
    return { bg: '#FEF3C7', color: '#92400E', border: '#F59E0B' };
  }
  if (upper.startsWith('B') || upper.startsWith('LB')) {
    return { bg: '#E0F2FE', color: '#0369A1', border: '#38BDF8' };
  }
  if (upper === '0') {
    return { bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1' };
  }
  return { bg: BRAND_COLORS.greenPale, color: BRAND_COLORS.green, border: BRAND_COLORS.greenLight };
}
