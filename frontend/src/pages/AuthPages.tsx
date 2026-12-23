import React, { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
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
import { Trophy } from 'lucide-react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { PredictionItem } from '../types';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      notify(`Welcome back, ${user.username}!`, 'success');
      navigate(user.role === 'ADMIN' && from === '/' ? '/admin' : from, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 440, mx: 'auto', py: 3 }}>
      <Paper variant="outlined" sx={{ p: 4, borderRadius: 4 }}>
        <Typography variant="h4" fontWeight={800} color="secondary.main" gutterBottom>
          Sign In
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Access live fan chat, over predictions, and leaderboard rankings.
        </Typography>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Stack component="form" onSubmit={handleSubmit} spacing={2}>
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
            type="password"
            required
            fullWidth
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <Button type="submit" variant="contained" size="large" disabled={submitting} fullWidth sx={{ py: 1.25 }}>
            {submitting ? 'Signing in...' : 'Login'}
          </Button>
        </Stack>

        <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
          New to CricketLive?{' '}
          <RouterLink to="/signup" style={{ color: BRAND_COLORS.green, fontWeight: 700, textDecoration: 'none' }}>
            Create an account
          </RouterLink>
        </Typography>
      </Paper>
    </Box>
  );
};

export const SignupPage: React.FC = () => {
  const { register } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await register(form);
      notify(`Account created! Welcome, ${user.username}.`, 'success');
      navigate('/');
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 480, mx: 'auto', py: 2 }}>
      <Paper variant="outlined" sx={{ p: 4, borderRadius: 4 }}>
        <Typography variant="h4" fontWeight={800} color="secondary.main" gutterBottom>
          Create Account
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Join CricketLive to predict overs, earn points, and chat with fans live.
        </Typography>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Stack component="form" onSubmit={handleSubmit} spacing={2}>
          <TextField
            label="Full Name"
            required
            fullWidth
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <TextField
            label="Username"
            required
            fullWidth
            helperText="3–30 chars (letters, numbers, _ . -)"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
          <TextField
            label="Email Address"
            type="email"
            required
            fullWidth
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <TextField
            label="Password"
            type="password"
            required
            fullWidth
            helperText="Minimum 8 characters"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <TextField
            label="Confirm Password"
            type="password"
            required
            fullWidth
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
          />
          <Button type="submit" variant="contained" size="large" disabled={submitting} fullWidth sx={{ py: 1.25 }}>
            {submitting ? 'Creating account...' : 'Sign Up'}
          </Button>
        </Stack>

        <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
          Already have an account?{' '}
          <RouterLink to="/login" style={{ color: BRAND_COLORS.green, fontWeight: 700, textDecoration: 'none' }}>
            Sign in
          </RouterLink>
        </Typography>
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
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 4 }}>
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
            <Box sx={{ textAlign: 'center', px: 2.5, py: 1.5, bgcolor: BRAND_COLORS.greenPale, borderRadius: 3 }}>
              <Trophy size={18} color={BRAND_COLORS.green} />
              <Typography variant="h5" fontWeight={800} color="primary.main">{user.totalPoints}</Typography>
              <Typography variant="caption" color="text.secondary">Total Points</Typography>
            </Box>
            <Box sx={{ textAlign: 'center', px: 2.5, py: 1.5, bgcolor: '#F8FAFC', borderRadius: 3, border: `1px solid ${BRAND_COLORS.border}` }}>
              <Typography variant="h5" fontWeight={800}>{exactHits}/{scored.length}</Typography>
              <Typography variant="caption" color="text.secondary">Exact Hits</Typography>
            </Box>
          </Stack>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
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
