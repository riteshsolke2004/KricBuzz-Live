import { createTheme } from '@mui/material/styles';

export const BRAND_COLORS = {
  navyDark: '#071120',
  navy: '#0B1A30',
  navySoft: '#132744',
  green: '#009270',
  greenLight: '#00B386',
  greenPale: '#E6F7F2',
  bgCanvas: '#F2F5F8',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  wicketRed: '#DC2626',
  fourBlue: '#2563EB',
  sixPurple: '#7C3AED',
  extraAmber: '#D97706',
  gold: '#F59E0B',
};

export const cricketTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: BRAND_COLORS.green,
      light: BRAND_COLORS.greenLight,
      dark: '#006F55',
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
    h1: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800 },
    h2: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800 },
    h3: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700 },
    h4: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700 },
    h5: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700 },
    h6: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  shape: {
    borderRadius: 12,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          boxShadow: 'none',
          paddingInline: 18,
          '&:hover': { boxShadow: 'none' },
        },
        containedPrimary: {
          background: `linear-gradient(135deg, ${BRAND_COLORS.green} 0%, ${BRAND_COLORS.greenLight} 100%)`,
          '&:hover': {
            background: `linear-gradient(135deg, #007D60 0%, ${BRAND_COLORS.green} 100%)`,
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 16,
          border: `1px solid ${BRAND_COLORS.border}`,
          boxShadow: '0 2px 10px rgba(11, 26, 48, 0.04)',
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 8,
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontWeight: 700,
          fontSize: '0.75rem',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: BRAND_COLORS.textSecondary,
          backgroundColor: '#F8FAFC',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.9rem',
          minHeight: 46,
        },
      },
    },
  },
});
