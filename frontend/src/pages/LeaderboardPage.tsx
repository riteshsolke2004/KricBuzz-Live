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
import { Award, Crown, Trophy } from 'lucide-react';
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
  // Display in Olympic podium order on desktop: #2 left, #1 center, #3 right
  const podiumSlots =
    top3.length === 3
      ? [
          { entry: top3[1], color: BRAND_COLORS.silver, height: 240, order: { xs: 2, sm: 1 }, isChamp: false },
          { entry: top3[0], color: BRAND_COLORS.gold, height: 278, order: { xs: 1, sm: 2 }, isChamp: true },
          { entry: top3[2], color: BRAND_COLORS.bronze, height: 222, order: { xs: 3, sm: 3 }, isChamp: false },
        ]
      : top3.map((entry, i) => ({
          entry,
          color: i === 0 ? BRAND_COLORS.gold : i === 1 ? BRAND_COLORS.silver : BRAND_COLORS.bronze,
          height: i === 0 ? 270 : 235,
          order: { xs: i + 1, sm: i + 1 },
          isChamp: i === 0,
        }));

  return (
    <Stack spacing={3.5}>
      <Box
        className="stadium-hero"
        sx={{ borderRadius: 4, p: { xs: 2.5, md: 3.5 }, color: '#FFFFFF' }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Trophy size={28} color={BRAND_COLORS.gold} />
              <Typography variant="h4" fontWeight={800}>
                Prediction Leaderboard
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.72)', mt: 0.5 }}>
              Exact over bucket: +10 pts • Adjacent bucket: +3 pts • Tie-aware competition ranking
            </Typography>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }} sx={{ width: { xs: '100%', md: 'auto' } }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              fullWidth
              value={scope}
              onChange={(_, v) => v && setScope(v)}
              sx={{
                width: { xs: '100%', sm: 'auto' },
                bgcolor: 'rgba(255,255,255,0.1)',
                borderRadius: 2.5,
                '& .MuiToggleButton-root': {
                  color: 'rgba(255,255,255,0.78)',
                  borderColor: 'rgba(255,255,255,0.18)',
                  px: 2,
                  whiteSpace: 'nowrap',
                  '&.Mui-selected': {
                    bgcolor: BRAND_COLORS.greenLight,
                    color: BRAND_COLORS.navyDark,
                    fontWeight: 800,
                  },
                },
              }}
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
                sx={{ minWidth: { xs: 0, sm: 250 }, width: { xs: '100%', sm: 'auto' }, bgcolor: '#FFFFFF', borderRadius: 2 }}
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
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Tiered Olympic Podium */}
      {!loading && podiumSlots.length > 0 && (
        <Grid2 container spacing={2.5} alignItems="flex-end" justifyContent="center">
          {podiumSlots.map(({ entry, color, height, order, isChamp }) => (
            <Grid2 key={entry.userId} size={{ xs: 12, sm: 4 }} sx={{ order }}>
              <Paper
                elevation={0}
                sx={{
                  minHeight: { sm: height },
                  p: 3,
                  borderRadius: 4,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  border: `${isChamp ? 2.5 : 1.5}px solid ${color}`,
                  background: isChamp
                    ? 'linear-gradient(160deg, #FFFBEB 0%, #FFFFFF 55%, #FEF3C7 100%)'
                    : '#FFFFFF',
                  boxShadow: isChamp
                    ? '0 16px 36px rgba(245, 158, 11, 0.22)'
                    : '0 8px 22px rgba(10, 22, 40, 0.06)',
                }}
              >
                {isChamp && (
                  <Crown size={28} color={BRAND_COLORS.gold} style={{ marginBottom: 4 }} />
                )}
                <Chip
                  size="small"
                  icon={<Award size={13} />}
                  label={`Rank #${entry.rank}`}
                  sx={{
                    bgcolor: color,
                    color: '#FFFFFF',
                    fontWeight: 800,
                    mb: 1.5,
                    '& .MuiChip-icon': { color: '#FFFFFF' },
                  }}
                />
                <Avatar
                  sx={{
                    width: isChamp ? 68 : 54,
                    height: isChamp ? 68 : 54,
                    mb: 1.25,
                    bgcolor: BRAND_COLORS.navy,
                    border: `3px solid ${color}`,
                    fontSize: isChamp ? '1.5rem' : '1.2rem',
                    fontWeight: 800,
                  }}
                >
                  {entry.username.charAt(0).toUpperCase()}
                </Avatar>
                <Typography variant="h6" fontWeight={800}>
                  {entry.username}
                </Typography>
                <Typography
                  variant="h3"
                  className="tabular-nums"
                  sx={{ color: BRAND_COLORS.green, fontWeight: 800, my: 0.4, fontSize: isChamp ? '2.4rem' : '1.9rem' }}
                >
                  {entry.totalPoints}
                  <Typography component="span" variant="caption" sx={{ ml: 0.5, fontWeight: 700, color: 'text.secondary' }}>
                    pts
                  </Typography>
                </Typography>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  {entry.correctPredictions}/{entry.scoredPredictions} exact • {entry.accuracy}% accuracy
                </Typography>
              </Paper>
            </Grid2>
          ))}
        </Grid2>
      )}

      {/* Full Rankings Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3.5, overflow: 'hidden' }}>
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
                  <TableCell width={70} sx={{ whiteSpace: 'nowrap' }}>Rank</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Predictor</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Total Points</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Predictions</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Exact Hits</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Accuracy</TableCell>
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
                        <Avatar sx={{ width: 32, height: 32, bgcolor: BRAND_COLORS.navyMid, fontSize: '0.78rem', fontWeight: 700 }}>
                          {row.username.charAt(0).toUpperCase()}
                        </Avatar>
                        <Typography variant="body2" fontWeight={700}>{row.username}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Chip
                        size="small"
                        label={`${row.totalPoints} pts`}
                        sx={{ bgcolor: BRAND_COLORS.greenPale, color: BRAND_COLORS.green, fontWeight: 800 }}
                      />
                    </TableCell>
                    <TableCell align="right">{row.totalPredictions}</TableCell>
                    <TableCell align="right">{row.correctPredictions}</TableCell>
                    <TableCell align="right"><strong>{row.accuracy.toFixed(1)}%</strong></TableCell>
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
