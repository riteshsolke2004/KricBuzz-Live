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
  Bot,
  Calendar,
  CheckCircle2,
  Home,
  LogOut,
  Menu as MenuIcon,
  Radio,
  ShieldCheck,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LiveScoreTicker } from '../components/LiveScoreTicker';
import { useAuth } from '../context/AuthContext';
import { BRAND_COLORS } from '../theme/theme';

const NAV_ITEMS = [
  { label: 'Home', path: '/', icon: <Home size={18} /> },
  { label: 'Live', path: '/live', icon: <Radio size={18} /> },
  { label: 'Upcoming', path: '/upcoming', icon: <Calendar size={18} /> },
  { label: 'Results', path: '/completed', icon: <CheckCircle2 size={18} /> },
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
            <IconButton
              color="inherit"
              edge="start"
              onClick={() => setDrawerOpen(true)}
              sx={{ display: { lg: 'none' }, mr: 0.5 }}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={22} />
            </IconButton>

            {/* Brand Logo */}
            <Stack
              component={RouterLink}
              to="/"
              direction="row"
              spacing={1.25}
              alignItems="center"
              sx={{ textDecoration: 'none', color: '#FFF', mr: { xs: 'auto', lg: 3.5 } }}
            >
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: 2.5,
                  background: `linear-gradient(135deg, ${BRAND_COLORS.green} 0%, ${BRAND_COLORS.greenGlow} 100%)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 6px 16px rgba(0, 184, 141, 0.35)',
                }}
              >
                <Typography sx={{ fontWeight: 900, fontSize: '0.95rem', color: BRAND_COLORS.navyDark, letterSpacing: '-0.04em' }}>
                  CL
                </Typography>
              </Box>
              <Box>
                <Typography variant="h6" sx={{ lineHeight: 1.0, fontSize: '1.14rem', fontWeight: 800, color: '#FFF', letterSpacing: '-0.03em' }}>
                  Cricket<span style={{ color: BRAND_COLORS.greenGlow }}>Live</span>
                </Typography>
                <Typography variant="caption" sx={{ fontSize: '0.6rem', color: 'rgba(255,255,255,0.58)', letterSpacing: '0.1em', fontWeight: 700, display: { xs: 'none', sm: 'block' }, mt: 0.25 }}>
                  BROADCAST CENTRE
                </Typography>
              </Box>
            </Stack>

            {/* Desktop Nav */}
            <Stack direction="row" spacing={0.5} sx={{ display: { xs: 'none', lg: 'flex' }, mr: 'auto' }}>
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
                    pl: 0.75,
                    pr: 1.5,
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
                      mr: 1,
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
              <Stack direction="row" spacing={1}>
                <Button
                  component={RouterLink}
                  to="/login"
                  sx={{ color: 'rgba(255,255,255,0.9)', '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' } }}
                >
                  Login
                </Button>
                <Button
                  component={RouterLink}
                  to="/signup"
                  variant="contained"
                  color="primary"
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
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

      {/* Mobile Drawer */}
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Box sx={{ width: 280, p: 2 }} role="presentation" onClick={() => setDrawerOpen(false)}>
          <Typography variant="h6" fontWeight={800} sx={{ mb: 1.5, color: BRAND_COLORS.navy }}>
            Cricket<span style={{ color: BRAND_COLORS.green }}>Live</span>
          </Typography>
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
        </Box>
      </Drawer>

      {/* Main Content */}
      <Box component="main" sx={{ flex: 1, py: { xs: 2.5, md: 3.5 } }}>
        <Container maxWidth="xl">
          <Outlet />
        </Container>
      </Box>

      {/* Rich Broadcast Footer */}
      <Box
        component="footer"
        sx={{
          bgcolor: BRAND_COLORS.navyDark,
          color: 'rgba(255,255,255,0.68)',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          py: 3.5,
          mt: 5,
        }}
      >
        <Container maxWidth="xl">
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#FFF', letterSpacing: '-0.02em' }}>
                Cricket<span style={{ color: BRAND_COLORS.greenGlow }}>Live</span> Broadcast Centre
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.52)' }}>
                Hybrid real-time cricket platform — CricketData.org live API + Admin Ball Simulator + Groq AI
              </Typography>
            </Box>
            <Stack direction="row" spacing={2.5} flexWrap="wrap">
              <Typography component={RouterLink} to="/live" variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', textDecoration: 'none', '&:hover': { color: '#FFF' } }}>
                Live Scores
              </Typography>
              <Typography component={RouterLink} to="/upcoming" variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', textDecoration: 'none', '&:hover': { color: '#FFF' } }}>
                Schedule
              </Typography>
              <Typography component={RouterLink} to="/leaderboard" variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', textDecoration: 'none', '&:hover': { color: '#FFF' } }}>
                Leaderboard
              </Typography>
              <Typography component={RouterLink} to="/assistant" variant="caption" sx={{ color: 'rgba(255,255,255,0.7)', textDecoration: 'none', '&:hover': { color: '#FFF' } }}>
                AI Assistant
              </Typography>
            </Stack>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
};
