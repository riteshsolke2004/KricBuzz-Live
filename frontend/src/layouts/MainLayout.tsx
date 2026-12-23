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
import { useAuth } from '../context/AuthContext';
import { BRAND_COLORS } from '../theme/theme';

const NAV_ITEMS = [
  { label: 'Home', path: '/', icon: <Home size={18} /> },
  { label: 'Live Matches', path: '/live', icon: <Radio size={18} /> },
  { label: 'Upcoming', path: '/upcoming', icon: <Calendar size={18} /> },
  { label: 'Completed', path: '/completed', icon: <CheckCircle2 size={18} /> },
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
          <Toolbar disableGutters sx={{ minHeight: 64, gap: 1 }}>
            {/* Mobile Menu Button */}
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
              sx={{ textDecoration: 'none', color: '#FFF', mr: { xs: 'auto', lg: 3 } }}
            >
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 2.2,
                  background: `linear-gradient(135deg, ${BRAND_COLORS.green} 0%, ${BRAND_COLORS.greenLight} 100%)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: '0.95rem',
                  color: '#FFF',
                  boxShadow: '0 4px 12px rgba(0, 179, 134, 0.35)',
                }}
              >
                CL
              </Box>
              <Box>
                <Typography variant="h6" sx={{ lineHeight: 1.05, fontSize: '1.08rem', fontWeight: 800, color: '#FFF' }}>
                  Cricket<span style={{ color: BRAND_COLORS.greenLight }}>Live</span>
                </Typography>
                <Typography variant="caption" sx={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.62)', letterSpacing: '0.06em', display: { xs: 'none', sm: 'block' } }}>
                  MATCH CENTRE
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
                    sx={{
                      color: active ? '#FFF' : 'rgba(255,255,255,0.75)',
                      bgcolor: active ? 'rgba(0, 179, 134, 0.2)' : 'transparent',
                      borderBottom: active ? `2px solid ${BRAND_COLORS.greenLight}` : '2px solid transparent',
                      borderRadius: 2,
                      px: 1.5,
                      py: 0.9,
                      fontSize: '0.86rem',
                      fontWeight: active ? 700 : 500,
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
                  startIcon={<ShieldCheck size={16} />}
                  sx={{
                    color: location.pathname.startsWith('/admin') ? '#FFF' : '#FCD34D',
                    bgcolor: location.pathname.startsWith('/admin') ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.1)',
                    borderRadius: 2,
                    px: 1.5,
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    ml: 0.5,
                    '&:hover': { bgcolor: 'rgba(245, 158, 11, 0.22)' },
                  }}
                >
                  Admin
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
                    bgcolor: 'rgba(0, 179, 134, 0.18)',
                    color: '#5EEAD4',
                    fontWeight: 700,
                    border: '1px solid rgba(0, 179, 134, 0.35)',
                  }}
                />
                <Button
                  onClick={(e) => setAnchorEl(e.currentTarget)}
                  sx={{
                    color: '#FFF',
                    bgcolor: 'rgba(255,255,255,0.08)',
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
                      Admin Dashboard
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
                  sx={{ color: '#FFF', '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' } }}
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

      {/* Transparent notice strip for simulated data */}
      <Box sx={{ bgcolor: '#E6F7F2', borderBottom: '1px solid #BCEAD9', py: 0.55 }}>
        <Container maxWidth="xl">
          <Typography variant="caption" sx={{ color: '#065F46', fontWeight: 600, display: 'block', textAlign: 'center' }}>
            Hybrid Data Mode: Sync real matches from CricketData.org (free-tier quota safe) or simulate deliveries live with the Admin Ball Simulator.
          </Typography>
        </Container>
      </Box>

      {/* Mobile Drawer */}
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Box sx={{ width: 270, p: 2 }} role="presentation" onClick={() => setDrawerOpen(false)}>
          <Typography variant="h6" fontWeight={800} sx={{ mb: 1, color: BRAND_COLORS.navy }}>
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
                <ListItemText primary="Admin Dashboard" />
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

      {/* Footer */}
      <Box component="footer" sx={{ bgcolor: BRAND_COLORS.navy, color: 'rgba(255,255,255,0.65)', py: 2.5, mt: 4 }}>
        <Container maxWidth="xl">
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems="center" spacing={1}>
            <Typography variant="caption">
              © {new Date().getFullYear()} CricketLive – Real-Time Cricket Match Centre
            </Typography>
            <Typography variant="caption">
              Built with React, MUI, FastAPI, MongoDB &amp; Standard WebSockets (Simulated Data)
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
};
