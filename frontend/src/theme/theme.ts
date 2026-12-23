import { createTheme } from '@mui/material/styles';

export const BRAND_COLORS = {
  navyDark: '#060E1A',
  navy: '#0A1628',
  navyMid: '#0F223D',
  navySoft: '#162E52',
  green: '#008767',
  greenLight: '#00B88D',
  greenGlow: '#10D9A8',
  greenPale: '#E5F7F2',
  bgCanvas: '#EDF1F6',
  surface: '#FFFFFF',
  surfaceMuted: '#F6F8FB',
  border: '#DCE3EC',
  borderStrong: '#C5D0DE',
  textPrimary: '#0B1220',
  textSecondary: '#4B5B73',
  textMuted: '#6D7E96',
  wicketRed: '#E11D48',
  wicketDark: '#9F1239',
  fourBlue: '#2563EB',
  sixPurple: '#7C3AED',
  extraAmber: '#D97706',
  gold: '#F59E0B',
  silver: '#94A3B8',
  bronze: '#C2743B',
};

export const cricketTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: BRAND_COLORS.green,
      light: BRAND_COLORS.greenLight,
      dark: '#006850',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: BRAND_COLORS.navy,
      light: BRAND_COLORS.navySoft,
      dark: BRAND_COLORS.navyDark,
      contrastText: '#FFFFFF',
    },
    background: {
      default: BRAND_COLORS.bgCanvas,
      paper: BRAND_COLORS.surface,
    },
    text: {
      primary: BRAND_COLORS.textPrimary,
      secondary: BRAND_COLORS.textSecondary,
    },
    error: {
      main: BRAND_COLORS.wicketRed,
    },
    warning: {
      main: BRAND_COLORS.extraAmber,
    },
    success: {
      main: BRAND_COLORS.greenLight,
    },
    divider: BRAND_COLORS.border,
  },
  typography: {
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800, letterSpacing: '-0.03em' },
    h2: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800, letterSpacing: '-0.025em' },
    h3: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800, letterSpacing: '-0.025em' },
    h4: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800, letterSpacing: '-0.02em' },
    h5: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, letterSpacing: '-0.015em' },
    h6: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, letterSpacing: '-0.01em' },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: '-0.01em' },
  },
  shape: {
    borderRadius: 4,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: BRAND_COLORS.bgCanvas,
          color: BRAND_COLORS.textPrimary,
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          boxShadow: 'none',
          paddingInline: 18,
          transition: 'all 0.16s ease',
          '&:hover': { boxShadow: '0 4px 12px rgba(10, 22, 40, 0.08)' },
        },
        containedPrimary: {
          background: `linear-gradient(135deg, ${BRAND_COLORS.green} 0%, ${BRAND_COLORS.greenLight} 100%)`,
          '&:hover': {
            background: `linear-gradient(135deg, #007559 0%, ${BRAND_COLORS.green} 100%)`,
            boxShadow: '0 6px 16px rgba(0, 135, 103, 0.28)',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 16,
          border: `1px solid ${BRAND_COLORS.border}`,
          boxShadow: '0 1px 3px rgba(10, 22, 40, 0.04), 0 6px 18px rgba(10, 22, 40, 0.035)',
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
        outlined: {
          borderColor: BRAND_COLORS.border,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 700,
          borderRadius: 8,
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontWeight: 700,
          fontSize: '0.72rem',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: BRAND_COLORS.textSecondary,
          backgroundColor: '#F3F6FA',
          borderBottom: `1px solid ${BRAND_COLORS.border}`,
        },
        body: {
          borderBottom: '1px solid #EEF2F7',
          fontVariantNumeric: 'tabular-nums',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.88rem',
          minHeight: 48,
        },
      },
    },
  },
});
