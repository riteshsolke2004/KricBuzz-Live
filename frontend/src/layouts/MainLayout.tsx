import React, { useState } from 'react';
import {
  AppBar,
  Avatar,
  Box,
  Button,
  Chip,
  Container,
  Divider,
  Drawer,
  Grid2,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import {
  ArrowRight,
  ArrowUp,
  Bot,
  Calendar,
  CheckCircle2,
  Github,
  Globe,
  Home,
  LogOut,
  Menu as MenuIcon,
  Newspaper,
  Radio,
  ShieldCheck,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { LiveScoreTicker } from '../components/LiveScoreTicker';
import { useAuth } from '../context/AuthContext';
import { BRAND_COLORS } from '../theme/theme';

const NAV_ITEMS = [
  { label: 'Match Centre', path: '/home', icon: <Home size={18} /> },
  { label: 'Live', path: '/live', icon: <Radio size={18} /> },
  { label: 'Upcoming', path: '/upcoming', icon: <Calendar size={18} /> },
  { label: 'Results', path: '/completed', icon: <CheckCircle2 size={18} /> },
  { label: 'News', path: '/news', icon: <Newspaper size={18} /> },
  { label: 'Leaderboard', path: '/leaderboard', icon: <Trophy size={18} /> },
  { label: 'AI Assistant', path: '/assistant', icon: <Bot size={18} /> },
];

export const MainLayout: React.FC = () => {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const handleLogout = () => {
    setAnchorEl(null);
    logout();
    navigate('/');
  };

  const isLanding = location.pathname === '/';

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: BRAND_COLORS.navy,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <Container maxWidth="xl">
          <Toolbar disableGutters sx={{ minHeight: 62, gap: 1 }}>
            {/* Mobile Menu Button (only shown when authenticated) */}
            {isAuthenticated && (
              <IconButton
                color="inherit"
                edge="start"
                onClick={() => setDrawerOpen(true)}
                sx={{ display: { lg: 'none' }, mr: 0.5 }}
                aria-label="Open navigation menu"
              >
                <MenuIcon size={22} />
              </IconButton>
            )}

            {/* Brand Logo */}
            <Box
              component={RouterLink}
              to="/"
              sx={{ textDecoration: 'none', mr: isAuthenticated ? { xs: 'auto', lg: 3.5 } : 'auto' }}
            >
              <BrandLogo size={38} />
            </Box>

            {/* Desktop Nav — shown strictly after authentication */}
            <Stack
              direction="row"
              spacing={0.5}
              sx={{ display: { xs: 'none', lg: isAuthenticated ? 'flex' : 'none' }, mr: 'auto' }}
            >
              {NAV_ITEMS.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Button
                    key={item.path}
                    component={RouterLink}
                    to={item.path}
                    startIcon={item.path === '/live' ? <span className="live-dot-bright" style={{ width: 6, height: 6 }} /> : undefined}
                    sx={{
                      color: active ? '#FFF' : 'rgba(255,255,255,0.72)',
                      bgcolor: active ? 'rgba(0, 184, 141, 0.2)' : 'transparent',
                      borderRadius: 2,
                      px: 1.6,
                      py: 0.85,
                      fontSize: '0.86rem',
                      fontWeight: active ? 700 : 500,
                      position: 'relative',
                      '&::after': active
                        ? {
                          content: '""',
                          position: 'absolute',
                          bottom: 2,
                          left: 14,
                          right: 14,
                          height: 2,
                          borderRadius: 99,
                          bgcolor: BRAND_COLORS.greenGlow,
                        }
                        : undefined,
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', color: '#FFF' },
                    }}
                  >
                    {item.label}
                  </Button>
                );
              })}
              {isAdmin && (
                <Button
                  component={RouterLink}
                  to="/admin"
                  startIcon={<ShieldCheck size={15} />}
                  sx={{
                    color: location.pathname.startsWith('/admin') ? '#FFF' : '#FCD34D',
                    bgcolor: location.pathname.startsWith('/admin') ? 'rgba(245, 158, 11, 0.28)' : 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.28)',
                    borderRadius: 2,
                    px: 1.5,
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    ml: 1,
                    '&:hover': { bgcolor: 'rgba(245, 158, 11, 0.25)' },
                  }}
                >
                  Admin Console
                </Button>
              )}
            </Stack>

            {/* Auth Actions */}
            {isAuthenticated && user ? (
              <Stack direction="row" spacing={1.25} alignItems="center">
                <Chip
                  size="small"
                  label={`${user.totalPoints} pts`}
                  sx={{
                    display: { xs: 'none', sm: 'flex' },
                    bgcolor: 'rgba(16, 217, 168, 0.16)',
                    color: '#5EEAD4',
                    fontWeight: 800,
                    border: '1px solid rgba(16, 217, 168, 0.35)',
                  }}
                />
                <Button
                  onClick={(e) => setAnchorEl(e.currentTarget)}
                  sx={{
                    color: '#FFF',
                    bgcolor: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 3,
                    minWidth: 0,
                    pl: { xs: 0.5, sm: 0.75 },
                    pr: { xs: 0.5, sm: 1.5 },
                    py: 0.5,
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.14)' },
                  }}
                >
                  <Avatar
                    sx={{
                      width: 28,
                      height: 28,
                      bgcolor: isAdmin ? BRAND_COLORS.gold : BRAND_COLORS.greenLight,
                      color: BRAND_COLORS.navyDark,
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      mr: { xs: 0, sm: 1 },
                    }}
                  >
                    {user.username.charAt(0).toUpperCase()}
                  </Avatar>
                  <Typography variant="body2" sx={{ fontWeight: 600, display: { xs: 'none', sm: 'block' } }}>
                    {user.username}
                  </Typography>
                </Button>
                <Menu
                  anchorEl={anchorEl}
                  open={Boolean(anchorEl)}
                  onClose={() => setAnchorEl(null)}
                  transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                  anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                >
                  <Box sx={{ px: 2, py: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>{user.fullName}</Typography>
                    <Typography variant="caption" color="text.secondary">{user.email} • {user.role}</Typography>
                  </Box>
                  <Divider />
                  <MenuItem onClick={() => { setAnchorEl(null); navigate('/profile'); }}>
                    <ListItemIcon><UserIcon size={16} /></ListItemIcon>
                    Profile & Predictions
                  </MenuItem>
                  {isAdmin && (
                    <MenuItem onClick={() => { setAnchorEl(null); navigate('/admin'); }}>
                      <ListItemIcon><ShieldCheck size={16} /></ListItemIcon>
                      Admin Console
                    </MenuItem>
                  )}
                  <MenuItem onClick={handleLogout}>
                    <ListItemIcon><LogOut size={16} /></ListItemIcon>
                    Logout
                  </MenuItem>
                </Menu>
              </Stack>
            ) : (
              <Stack direction="row" spacing={{ xs: 0.75, sm: 1 }}>
                <Button
                  component={RouterLink}
                  to="/login"
                  size="small"
                  sx={{
                    color: 'rgba(255,255,255,0.92)',
                    minWidth: 0, px: { xs: 0.5, sm: 2 },
                    py: { xs: 0.65, sm: 0.8 },
                    fontSize: { xs: '0.8rem', sm: '0.875rem' },
                    whiteSpace: 'nowrap',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' },
                  }}
                >
                  Login
                </Button>
                <Button
                  component={RouterLink}
                  to="/signup"
                  variant="contained"
                  color="primary"
                  size="small"
                  sx={{
                    minWidth: 0, px: { xs: 1, sm: 2.2 },
                    py: { xs: 0.65, sm: 0.8 },
                    fontSize: { xs: '0.8rem', sm: '0.875rem' },
                    whiteSpace: 'nowrap',
                  }}
                >
                  Sign Up
                </Button>
              </Stack>
            )}
          </Toolbar>
        </Container>
      </AppBar>

      {/* Live Scores Ticker Strip */}
      <LiveScoreTicker />

      {/* Mobile Drawer (only for authenticated users) */}
      {isAuthenticated && (
        <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
          <Box sx={{ width: 280, maxWidth: '82vw', p: 2 }} role="presentation" onClick={() => setDrawerOpen(false)}>
            <Box sx={{ mb: 1.5 }}>
              <BrandLogo size={34} darkText showSubtitle={false} />
            </Box>
            <Divider sx={{ mb: 1 }} />
            <List>
              {NAV_ITEMS.map((item) => (
                <ListItemButton
                  key={item.path}
                  component={RouterLink}
                  to={item.path}
                  selected={location.pathname === item.path}
                  sx={{ borderRadius: 2, mb: 0.5 }}
                >
                  <ListItemIcon sx={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
                  <ListItemText primary={item.label} />
                </ListItemButton>
              ))}
              {isAdmin && (
                <ListItemButton component={RouterLink} to="/admin" selected={location.pathname.startsWith('/admin')} sx={{ borderRadius: 2 }}>
                  <ListItemIcon sx={{ minWidth: 36 }}><ShieldCheck size={18} /></ListItemIcon>
                  <ListItemText primary="Admin Console" />
                </ListItemButton>
              )}
            </List>
            {!isAuthenticated && (
              <>
                <Divider sx={{ my: 1.5 }} />
                <Stack spacing={1}>
                  <Button component={RouterLink} to="/login" variant="outlined" fullWidth>
                    Login
                  </Button>
                  <Button component={RouterLink} to="/signup" variant="contained" color="primary" fullWidth>
                    Sign Up
                  </Button>
                </Stack>
              </>
            )}
          </Box>
        </Drawer>
      )}

      {/* Main Content */}
      {isLanding ? (
        <Box component="main" sx={{ flex: 1 }}>
          <Outlet />
        </Box>
      ) : (
        <Box component="main" sx={{ flex: 1, py: { xs: 2.5, md: 3.5 } }}>
          <Container maxWidth="xl">
            <Outlet />
          </Container>
        </Box>
      )}

      {/* Rich Broadcast Footer — shown only on the landing page (/) */}
      {isLanding && (
        <Box
          component="footer"
          sx={{
            position: 'relative',
            bgcolor: BRAND_COLORS.navyDark,
            color: 'rgba(255,255,255,0.72)',
            overflow: 'hidden',
            mt: 4,
          }}
        >
          {/* Glowing Broadcast Top Accent Line */}
          <Box
            sx={{
              height: 3,
              background: `linear-gradient(90deg, transparent 0%, ${BRAND_COLORS.greenGlow} 35%, #3B82F6 65%, transparent 100%)`,
            }}
          />

          <Container maxWidth="xl" sx={{ pt: { xs: 5, md: 7 }, pb: 4 }}>
            <Grid2 container spacing={{ xs: 4, md: 5 }}>
              {/* Column 1: Brand & Stack Badges */}
              <Grid2 size={{ xs: 12, md: 4 }}>
                <Stack spacing={2}>
                  <BrandLogo size={42} />

                  <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.62)', lineHeight: 1.65, maxWidth: 340 }}>
                    A full-stack real-time cricket platform delivering WebSocket scoreboards with
                    sequence replay, accurate ball-by-ball scoring, over predictions, fan chat, and Groq AI analysis.
                  </Typography>

                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {['WebSockets', 'FastAPI', 'MongoDB', 'Groq AI', 'CricketData'].map((tech) => (
                      <Chip
                        key={tech}
                        size="small"
                        label={tech}
                        sx={{
                          height: 22,
                          fontSize: '0.67rem',
                          bgcolor: 'rgba(255,255,255,0.06)',
                          color: 'rgba(255,255,255,0.78)',
                          border: '1px solid rgba(255,255,255,0.1)',
                        }}
                      />
                    ))}
                  </Stack>

                  <Stack direction="row" spacing={1} sx={{ pt: 0.5 }}>
                    <IconButton
                      component="a"
                      href="https://github.com/riteshsolke2004/KricBuzz-Live"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="GitHub Repository"
                      size="small"
                      sx={{
                        color: 'rgba(255,255,255,0.72)',
                        bgcolor: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        '&:hover': { bgcolor: BRAND_COLORS.green, color: '#FFFFFF', borderColor: BRAND_COLORS.greenLight },
                      }}
                    >
                      <Github size={17} />
                    </IconButton>
                    <IconButton
                      component="a"
                      href="https://cricketdata.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="CricketData.org"
                      size="small"
                      sx={{
                        color: 'rgba(255,255,255,0.72)',
                        bgcolor: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        '&:hover': { bgcolor: BRAND_COLORS.green, color: '#FFFFFF', borderColor: BRAND_COLORS.greenLight },
                      }}
                    >
                      <Globe size={17} />
                    </IconButton>
                  </Stack>
                </Stack>
              </Grid2>

              {/* Column 2: Match Centre Links */}
              <Grid2 size={{ xs: 6, sm: 4, md: 2.5 }}>
                <Typography variant="overline" sx={{ color: '#FFFFFF', fontWeight: 800, letterSpacing: '0.1em', fontSize: '0.68rem', display: 'block', mb: 1.75 }}>
                  Match Centre
                </Typography>
                <Stack spacing={1.15}>
                  {[
                    { label: 'Portal Home', to: '/home' },
                    { label: 'Live Matches', to: '/live' },
                    { label: 'Upcoming Schedule', to: '/upcoming' },
                    { label: 'Completed Results', to: '/completed' },
                  ].map((item) => (
                    <Typography
                      key={item.to}
                      component={RouterLink}
                      to={item.to}
                      variant="body2"
                      sx={{
                        color: 'rgba(255,255,255,0.62)',
                        textDecoration: 'none',
                        width: 'fit-content',
                        transition: 'color 0.15s ease, transform 0.15s ease',
                        '&:hover': { color: BRAND_COLORS.greenGlow, transform: 'translateX(3px)' },
                      }}
                    >
                      {item.label}
                    </Typography>
                  ))}
                </Stack>
              </Grid2>

              {/* Column 3: Fan Zone Links */}
              <Grid2 size={{ xs: 6, sm: 4, md: 2.5 }}>
                <Typography variant="overline" sx={{ color: '#FFFFFF', fontWeight: 800, letterSpacing: '0.1em', fontSize: '0.68rem', display: 'block', mb: 1.75 }}>
                  Fan Zone
                </Typography>
                <Stack spacing={1.15}>
                  {[
                    { label: 'Latest News', to: '/news' },
                    { label: 'Leaderboard Podium', to: '/leaderboard' },
                    { label: 'AI Match Analyst', to: '/assistant' },
                    { label: 'My Profile', to: '/profile' },
                  ].map((item) => (
                    <Typography
                      key={item.label}
                      component={RouterLink}
                      to={item.to}
                      variant="body2"
                      sx={{
                        color: 'rgba(255,255,255,0.62)',
                        textDecoration: 'none',
                        width: 'fit-content',
                        transition: 'color 0.15s ease, transform 0.15s ease',
                        '&:hover': { color: BRAND_COLORS.greenGlow, transform: 'translateX(3px)' },
                      }}
                    >
                      {item.label}
                    </Typography>
                  ))}
                </Stack>
              </Grid2>

              {/* Column 4: Get Started / Status Card */}
              <Grid2 size={{ xs: 12, sm: 4, md: 3 }}>
                <Box
                  sx={{
                    p: 2.5,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1 }}>
                    <span className="live-dot-bright" style={{ width: 7, height: 7 }} />
                    <Typography variant="caption" sx={{ color: '#5EEAD4', fontWeight: 800, letterSpacing: '0.07em' }}>
                      {isAuthenticated ? 'WELCOME BACK' : 'JOIN THE ACTION'}
                    </Typography>
                  </Stack>
                  <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.75)', lineHeight: 1.55, mb: 2 }}>
                    {isAuthenticated
                      ? 'Your account is active. Jump into the Match Centre for live scores, predictions, and fan chat.'
                      : 'Sign in or create a free account to unlock live scores, over predictions, chat, and AI insights.'}
                  </Typography>
                  <Button
                    component={RouterLink}
                    to={isAuthenticated ? '/home' : '/signup'}
                    variant="contained"
                    size="small"
                    fullWidth
                    endIcon={<ArrowRight size={15} />}
                  >
                    {isAuthenticated ? 'Open Match Centre' : 'Create Free Account'}
                  </Button>
                </Box>
              </Grid2>
            </Grid2>

            {/* Bottom Legal & Meta Strip */}
            <Divider sx={{ my: 4, borderColor: 'rgba(255,255,255,0.09)' }} />
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1.5}
            >
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.48)' }}>
                © {new Date().getFullYear()} Krikbuzz Live Broadcast Centre. Built by Ritesh Solke.
              </Typography>
              <Stack direction="row" spacing={2} alignItems="center">
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)', display: { xs: 'none', md: 'block' } }}>
                  Hybrid Data Mode: Live CricketData.org API &amp; Simulated Matches
                </Typography>
                <Button
                  size="small"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  startIcon={<ArrowUp size={14} />}
                  sx={{
                    color: 'rgba(255,255,255,0.7)',
                    bgcolor: 'rgba(255,255,255,0.06)',
                    borderRadius: '8px',
                    px: 1.5,
                    fontSize: '0.74rem',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.12)', color: '#FFFFFF' },
                  }}
                >
                  Back to top
                </Button>
              </Stack>
            </Stack>
          </Container>
        </Box>
      )}
    </Box>
  );
};
