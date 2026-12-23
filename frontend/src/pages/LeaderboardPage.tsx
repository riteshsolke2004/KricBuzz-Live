import React, { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  Grid2,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { Award, Trophy } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { LeaderboardResponse, MatchSummary } from '../types';

export const LeaderboardPage: React.FC = () => {
  const [scope, setScope] = useState<'overall' | 'match'>('overall');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<MatchSummary[]>('/api/matches').then(({ data: m }) => {
      setMatches(m);
      if (m.length > 0) setSelectedMatchId(m[0].id);
    });
  }, []);

  useEffect(() => {
    if (scope === 'match' && !selectedMatchId) return;
    setLoading(true);
    setError(null);
    const url =
      scope === 'match'
        ? `/api/leaderboard?matchId=${encodeURIComponent(selectedMatchId)}`
        : '/api/leaderboard';
    api
      .get<LeaderboardResponse>(url)
      .then(({ data: lb }) => setData(lb))
      .catch((err) => setError(extractErrorMessage(err, 'Failed to load leaderboard.')))
      .finally(() => setLoading(false));
  }, [scope, selectedMatchId]);

  const entries = data?.entries ?? [];
  const top3 = entries.slice(0, 3);
  const medalColors = ['#F59E0B', '#94A3B8', '#CD7F32'];

  return (
    <Stack spacing={3.5}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Trophy size={26} color={BRAND_COLORS.gold} />
            <Typography variant="h4" fontWeight={800} color="secondary.main">
              Prediction Leaderboard
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Exact over bucket: +10 pts • Adjacent bucket: +3 pts • Tie-aware competition ranking
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <ToggleButtonGroup
            size="small"
            exclusive
            value={scope}
            onChange={(_, v) => v && setScope(v)}
            sx={{ bgcolor: '#FFFFFF' }}
          >
            <ToggleButton value="overall">Overall</ToggleButton>
            <ToggleButton value="match">By Match</ToggleButton>
          </ToggleButtonGroup>

          {scope === 'match' && (
            <TextField
              select
              size="small"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              sx={{ minWidth: 250, bgcolor: '#FFFFFF' }}
            >
              {matches.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {m.title}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Top 3 Podium Cards */}
      {!loading && top3.length > 0 && (
        <Grid2 container spacing={2.5} alignItems="flex-end">
          {top3.map((entry, idx) => (
            <Grid2 key={entry.userId} size={{ xs: 12, sm: 4 }}>
              <Paper
                elevation={0}
                sx={{
                  p: 3,
                  borderRadius: 4,
                  textAlign: 'center',
                  border: `2px solid ${medalColors[idx]}`,
                  background:
                    idx === 0
                      ? 'linear-gradient(145deg, #FFFBEB 0%, #FFFFFF 100%)'
                      : '#FFFFFF',
                  boxShadow: idx === 0 ? '0 10px 26px rgba(245,158,11,0.16)' : undefined,
                }}
              >
                <Chip
                  size="small"
                  icon={<Award size={14} />}
                  label={`Rank #${entry.rank}`}
                  sx={{
                    bgcolor: medalColors[idx],
                    color: '#FFFFFF',
                    fontWeight: 800,
                    mb: 1.5,
                    '& .MuiChip-icon': { color: '#FFFFFF' },
                  }}
                />
                <Avatar
                  sx={{
                    width: 58,
                    height: 58,
                    mx: 'auto',
                    mb: 1.25,
                    bgcolor: BRAND_COLORS.navy,
                    fontSize: '1.35rem',
                    fontWeight: 800,
                  }}
                >
                  {entry.username.charAt(0).toUpperCase()}
                </Avatar>
                <Typography variant="h6" fontWeight={800}>
                  {entry.username}
                </Typography>
                <Typography variant="h4" fontWeight={800} sx={{ color: BRAND_COLORS.green, my: 0.5 }}>
                  {entry.totalPoints} <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>pts</span>
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {entry.correctPredictions}/{entry.scoredPredictions} exact • {entry.accuracy}% accuracy
                </Typography>
              </Paper>
            </Grid2>
          ))}
        </Grid2>
      )}

      {/* Full Rankings Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ p: 3 }}>
            <Skeleton height={44} />
            <Skeleton height={44} />
            <Skeleton height={44} />
          </Box>
        ) : entries.length === 0 ? (
          <Box sx={{ p: 5, textAlign: 'center' }}>
            <Typography variant="subtitle1" fontWeight={700}>No leaderboard entries yet</Typography>
            <Typography variant="body2" color="text.secondary">
              Predict upcoming overs in any live match to earn points and appear here.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell width={80}>Rank</TableCell>
                  <TableCell>Username</TableCell>
                  <TableCell align="right">Total Points</TableCell>
                  <TableCell align="right">Predictions</TableCell>
                  <TableCell align="right">Exact Hits</TableCell>
                  <TableCell align="right">Accuracy</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entries.map((row) => (
                  <TableRow key={row.userId} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={800}>#{row.rank}</Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Avatar sx={{ width: 30, height: 30, bgcolor: BRAND_COLORS.navySoft, fontSize: '0.78rem' }}>
                          {row.username.charAt(0).toUpperCase()}
                        </Avatar>
                        <Typography variant="body2" fontWeight={600}>{row.username}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={800} color="primary.main">
                        {row.totalPoints}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">{row.totalPredictions}</TableCell>
                    <TableCell align="right">{row.correctPredictions}</TableCell>
                    <TableCell align="right">{row.accuracy.toFixed(1)}%</TableCell>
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
