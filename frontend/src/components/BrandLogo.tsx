import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { BRAND_COLORS } from '../theme/theme';

interface BrandMarkProps {
  size?: number;
}

/**
 * Custom Krikbuzz Live geometric emblem:
 * Rounded dark-navy broadcast badge featuring stumps, glowing emerald bails,
 * motion trail, stitched crimson cricket ball, and live pulse indicator.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 38 }) => (
  <Box
    component="svg"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    fill="none"
    sx={{
      width: size,
      height: size,
      flexShrink: 0,
      display: 'block',
      filter: 'drop-shadow(0 4px 12px rgba(0, 184, 141, 0.28))',
    }}
  >
    <defs>
      <linearGradient id="cl-mark-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0D2537" />
        <stop offset="55%" stopColor="#0A1628" />
        <stop offset="100%" stopColor="#060E1A" />
      </linearGradient>
      <linearGradient id="cl-mark-emerald" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#10D9A8" />
        <stop offset="100%" stopColor="#008767" />
      </linearGradient>
      <linearGradient id="cl-mark-ball" x1="32" y1="12" x2="54" y2="34" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FB7185" />
        <stop offset="55%" stopColor="#E11D48" />
        <stop offset="100%" stopColor="#9F1239" />
      </linearGradient>
    </defs>

    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#cl-mark-bg)" stroke="url(#cl-mark-emerald)" strokeWidth="2.5" />
    <path d="M12 45C19 29 30 22 46 19" stroke="url(#cl-mark-emerald)" strokeWidth="3" strokeLinecap="round" opacity="0.7" />

    <rect x="18" y="26" width="4" height="25" rx="2" fill="#E2E8F0" />
    <rect x="25" y="23" width="4" height="28" rx="2" fill="#FFFFFF" />
    <rect x="32" y="26" width="4" height="25" rx="2" fill="#E2E8F0" />

    <rect x="18.5" y="21.5" width="7.5" height="2.8" rx="1.4" transform="rotate(-12 18.5 21.5)" fill="#10D9A8" />
    <rect x="28" y="19.5" width="7.5" height="2.8" rx="1.4" transform="rotate(14 28 19.5)" fill="#10D9A8" />

    <circle cx="44" cy="23" r="10.5" fill="url(#cl-mark-ball)" stroke="#FFF1F2" strokeWidth="1" />
    <path d="M36.8 16.5C40.5 20.5 42.5 26 44 33" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="2 2.2" />
    <ellipse cx="40.5" cy="18.5" rx="2.6" ry="1.4" transform="rotate(-30 40.5 18.5)" fill="#FFFFFF" opacity="0.55" />

    <circle cx="50" cy="48" r="5" fill="#10D9A8" stroke="#060E1A" strokeWidth="2" />
  </Box>
);

interface BrandLogoProps {
  size?: number;
  darkText?: boolean;
  showSubtitle?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 38,
  darkText = false,
  showSubtitle = true,
}) => (
  <Stack direction="row" spacing={1.25} alignItems="center">
    <BrandMark size={size} />
    <Box>
      <Typography
        variant="h6"
        sx={{
          lineHeight: 1.0,
          fontSize: { xs: '0.98rem', sm: size >= 40 ? '1.22rem' : '1.12rem' },
          whiteSpace: 'nowrap',
          fontWeight: 800,
          color: darkText ? BRAND_COLORS.navy : '#FFFFFF',
          letterSpacing: '-0.03em',
        }}
      >
        Krikbuzz{' '}
        <Box component="span" sx={{ color: darkText ? BRAND_COLORS.green : BRAND_COLORS.greenGlow }}>
          Live
        </Box>
      </Typography>
      {showSubtitle && (
        <Typography
          variant="caption"
          sx={{
            fontSize: '0.58rem',
            color: darkText ? BRAND_COLORS.textSecondary : 'rgba(255,255,255,0.58)',
            letterSpacing: '0.11em',
            fontWeight: 700,
            display: { xs: 'none', sm: 'block' },
            mt: 0.3,
          }}
        >
          BROADCAST CENTRE
        </Typography>
      )}
    </Box>
  </Stack>
);
