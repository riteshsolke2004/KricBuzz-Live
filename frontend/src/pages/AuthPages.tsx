import React, { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Grid2,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Bot, Eye, EyeOff, MessageSquare, Radio, ShieldCheck, Target, Trophy } from 'lucide-react';
import { Link as RouterLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { PredictionItem } from '../types';

const AuthBrandPanel: React.FC<{ heading: string; subheading: string }> = ({ heading, subheading }) => (
  <Box
    className="stadium-hero"
    sx={{
      height: '100%',
      p: { xs: 3, md: 4.5 },
      color: '#FFFFFF',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
    }}
  >
    <Box>
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 4 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: '10px',
            background: `linear-gradient(135deg, ${BRAND_COLORS.green} 0%, ${BRAND_COLORS.greenGlow} 100%)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 900,
            color: BRAND_COLORS.navyDark,
          }}
        >
          CL
        </Box>
        <Typography variant="h6" fontWeight={800}>
          Cricket<span style={{ color: BRAND_COLORS.greenGlow }}>Live</span>
        </Typography>
      </Stack>

      <Typography variant="h4" fontWeight={800} sx={{ mb: 1.5, lineHeight: 1.2 }}>
        {heading}
      </Typography>
      <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.75)', lineHeight: 1.6, mb: 4 }}>
        {subheading}
      </Typography>

      <Stack spacing={2}>
        {[
          { icon: <Radio size={17} color="#FB7185" />, text: 'Instant WebSocket live scores & ball-by-ball replay' },
          { icon: <Target size={17} color="#5EEAD4" />, text: 'Predict over runs (0–5, 6–10, 11+) & climb the leaderboard' },
          { icon: <MessageSquare size={17} color="#60A5FA" />, text: 'Moderated live fan chat during every match' },
          { icon: <Bot size={17} color="#FDE68A" />, text: 'Groq AI assistant grounded in real match stats' },
        ].map((item) => (
          <Stack key={item.text} direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                bgcolor: 'rgba(255,255,255,0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {item.icon}
            </Box>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.88)', fontWeight: 500 }}>
              {item.text}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Box>

    <Stack direction="row" spacing={1} alignItems="center" sx={{ pt: 4, color: 'rgba(255,255,255,0.55)' }}>
      <ShieldCheck size={15} />
      <Typography variant="caption">
        Secured with bcrypt password hashing &amp; JWT authentication
      </Typography>
    </Stack>
  </Box>
);

export const LoginPage: React.FC = () => {
  const { login, isAuthenticated, isAdmin, loading } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Redirect already signed-in users away from Login
  if (!loading && isAuthenticated) {
    return <Navigate to={isAdmin && from === '/' ? '/admin' : from} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      notify(`Welcome back, ${user.username}!`, 'success');
      navigate(user.role === 'ADMIN' && from === '/' ? '/admin' : from, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 960, mx: 'auto', py: { xs: 2, md: 5 } }}>
      <Paper
        variant="outlined"
        sx={{
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(10, 22, 40, 0.1)',
        }}
      >
        <Grid2 container>
          <Grid2 size={{ xs: 12, md: 5 }} sx={{ display: { xs: 'none', md: 'block' } }}>
            <AuthBrandPanel
              heading="Welcome back to the pavilion."
              subheading="Sign in to join live match chatter, lock your over predictions before the first ball, and track your leaderboard rank."
            />
          </Grid2>

          <Grid2 size={{ xs: 12, md: 7 }}>
            <Box sx={{ p: { xs: 3.5, md: 5 }, bgcolor: '#FFFFFF' }}>
              <Typography variant="h4" fontWeight={800} color="secondary.main" gutterBottom>
                Sign In
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Access your CricketLive account to predict overs and chat live.
              </Typography>

              {error && (
                <Alert severity="error" sx={{ mb: 2.5, borderRadius: '10px' }}>
                  {error}
                </Alert>
              )}

              <Stack component="form" onSubmit={handleSubmit} spacing={2.25}>
                <TextField
                  label="Email Address"
                  type="email"
                  required
                  fullWidth
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
                <TextField
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  fullWidth
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          onClick={() => setShowPassword((v) => !v)}
                          edge="end"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={submitting}
                  fullWidth
                  sx={{ py: 1.35, fontSize: '0.95rem' }}
                >
                  {submitting ? 'Signing in...' : 'Login'}
                </Button>
              </Stack>

              <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
                New to CricketLive?{' '}
                <RouterLink to="/signup" style={{ color: BRAND_COLORS.green, fontWeight: 700, textDecoration: 'none' }}>
                  Create an account
                </RouterLink>
              </Typography>
            </Box>
          </Grid2>
        </Grid2>
      </Paper>
    </Box>
  );
};

export const SignupPage: React.FC = () => {
  const { register, isAuthenticated, loading } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.username.trim().length < 3) {
      setError('Username must be at least 3 characters long.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await register({
        ...form,
        fullName: form.fullName.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
      });
      notify(`Account created! Welcome, ${user.username}.`, 'success');
      navigate('/');
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 1000, mx: 'auto', py: { xs: 2, md: 4 } }}>
      <Paper
        variant="outlined"
        sx={{
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(10, 22, 40, 0.1)',
        }}
      >
        <Grid2 container>
          <Grid2 size={{ xs: 12, md: 5 }} sx={{ display: { xs: 'none', md: 'block' } }}>
            <AuthBrandPanel
              heading="Join the live cricket community."
              subheading="Create your free account in seconds to predict every over, earn leaderboard points, and chat with fans around the world."
            />
          </Grid2>

          <Grid2 size={{ xs: 12, md: 7 }}>
            <Box sx={{ p: { xs: 3.5, md: 4.5 }, bgcolor: '#FFFFFF' }}>
              <Typography variant="h4" fontWeight={800} color="secondary.main" gutterBottom>
                Create Account
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
                Start predicting overs and climbing the CricketLive leaderboard.
              </Typography>

              {error && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: '10px' }}>
                  {error}
                </Alert>
              )}

              <Stack component="form" onSubmit={handleSubmit} spacing={1.85}>
                <Grid2 container spacing={1.85}>
                  <Grid2 size={{ xs: 12, sm: 6 }}>
                    <TextField
                      label="Full Name"
                      required
                      fullWidth
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      autoComplete="name"
                    />
                  </Grid2>
                  <Grid2 size={{ xs: 12, sm: 6 }}>
                    <TextField
                      label="Username"
                      required
                      fullWidth
                      helperText="3–30 chars (letters, numbers, _ . -)"
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      autoComplete="username"
                    />
                  </Grid2>
                </Grid2>

                <TextField
                  label="Email Address"
                  type="email"
                  required
                  fullWidth
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  autoComplete="email"
                />

                <Grid2 container spacing={1.85}>
                  <Grid2 size={{ xs: 12, sm: 6 }}>
                    <TextField
                      label="Password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      fullWidth
                      helperText="Minimum 8 characters"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      autoComplete="new-password"
                      InputProps={{
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton
                              size="small"
                              onClick={() => setShowPassword((v) => !v)}
                              edge="end"
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                            </IconButton>
                          </InputAdornment>
                        ),
                      }}
                    />
                  </Grid2>
                  <Grid2 size={{ xs: 12, sm: 6 }}>
                    <TextField
                      label="Confirm Password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      fullWidth
                      error={Boolean(form.confirmPassword && form.password !== form.confirmPassword)}
                      helperText={
                        form.confirmPassword && form.password !== form.confirmPassword
                          ? 'Passwords do not match'
                          : ' '
                      }
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                      autoComplete="new-password"
                    />
                  </Grid2>
                </Grid2>

                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={submitting}
                  fullWidth
                  sx={{ py: 1.35, fontSize: '0.95rem' }}
                >
                  {submitting ? 'Creating account...' : 'Sign Up'}
                </Button>
              </Stack>

              <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 2.5 }}>
                Already have an account?{' '}
                <RouterLink to="/login" style={{ color: BRAND_COLORS.green, fontWeight: 700, textDecoration: 'none' }}>
                  Sign in
                </RouterLink>
              </Typography>
            </Box>
          </Grid2>
        </Grid2>
      </Paper>
    </Box>
  );
};

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);

  useEffect(() => {
    refreshUser();
    api.get<PredictionItem[]>('/api/predictions/me').then(({ data }) => setPredictions(data));
  }, [refreshUser]);

  if (!user) return null;

  const scored = predictions.filter((p) => p.status === 'SCORED');
  const exactHits = scored.filter((p) => p.pointsAwarded === 10).length;

  return (
    <Stack spacing={3}>
      <Paper variant="outlined" sx={{ p: 3, borderRadius: '16px' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems="center" justifyContent="space-between">
          <Stack direction="row" spacing={2} alignItems="center">
            <Avatar sx={{ width: 64, height: 64, bgcolor: BRAND_COLORS.navy, fontSize: '1.5rem', fontWeight: 800 }}>
              {user.username.charAt(0).toUpperCase()}
            </Avatar>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h5" fontWeight={800}>{user.fullName}</Typography>
                <Chip size="small" label={user.role} color={user.role === 'ADMIN' ? 'warning' : 'primary'} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                @{user.username} • {user.email}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={2}>
            <Box sx={{ textAlign: 'center', px: 2.5, py: 1.5, bgcolor: BRAND_COLORS.greenPale, borderRadius: '12px' }}>
              <Trophy size={18} color={BRAND_COLORS.green} />
              <Typography variant="h5" fontWeight={800} color="primary.main">{user.totalPoints}</Typography>
              <Typography variant="caption" color="text.secondary">Total Points</Typography>
            </Box>
            <Box sx={{ textAlign: 'center', px: 2.5, py: 1.5, bgcolor: '#F8FAFC', borderRadius: '12px', border: `1px solid ${BRAND_COLORS.border}` }}>
              <Typography variant="h5" fontWeight={800}>{exactHits}/{scored.length}</Typography>
              <Typography variant="caption" color="text.secondary">Exact Hits</Typography>
            </Box>
          </Stack>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: '14px', overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 1.75, borderBottom: `1px solid ${BRAND_COLORS.border}` }}>
          <Typography variant="h6" fontSize="1rem">All Prediction History</Typography>
        </Box>
        {predictions.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              You haven&apos;t made any predictions yet.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Match</TableCell>
                  <TableCell>Innings / Over</TableCell>
                  <TableCell>Predicted</TableCell>
                  <TableCell>Actual</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Points</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {predictions.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <RouterLink to={`/matches/${p.matchId}`} style={{ color: BRAND_COLORS.green, fontWeight: 600, textDecoration: 'none' }}>
                        {p.matchId}
                      </RouterLink>
                    </TableCell>
                    <TableCell>Inn {p.innings}, Over {p.overNumber}</TableCell>
                    <TableCell><strong>{p.predictedBucket}</strong></TableCell>
                    <TableCell>{p.actualRuns !== null ? `${p.actualRuns} runs` : '—'}</TableCell>
                    <TableCell><Chip size="small" label={p.status} /></TableCell>
                    <TableCell align="right"><strong>{p.pointsAwarded !== null ? `+${p.pointsAwarded}` : '—'}</strong></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </Stack>
  );
};
