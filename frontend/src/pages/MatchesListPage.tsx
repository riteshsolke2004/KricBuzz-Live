import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Grid2,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Search } from 'lucide-react';
import { MatchCard } from '../components/MatchCard';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';

export const MatchesListPage: React.FC<{
  mode: 'live' | 'upcoming' | 'completed';
  title: string;
  subtitle: string;
}> = ({ mode, title, subtitle }) => {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('ALL');

  useEffect(() => {
    setLoading(true);
    setError(null);
    const fetchList = (showLoader = false) => {
      if (showLoader) setLoading(true);
      api
        .get<MatchSummary[]>(`/api/matches/${mode}`)
        .then(({ data }) => setMatches(data))
        .catch((err) => {
          if (showLoader) setError(extractErrorMessage(err, 'Failed to fetch matches.'));
        })
        .finally(() => {
          if (showLoader) setLoading(false);
        });
    };
    fetchList(true);
    // Quietly refresh Live list from MongoDB every 30s (0 external API hits!)
    if (mode === 'live') {
      const timer = window.setInterval(() => fetchList(false), 30000);
      return () => window.clearInterval(timer);
    }
  }, [mode]);

  const filtered = matches.filter((m) => {
    if (formatFilter !== 'ALL' && m.matchFormat !== formatFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.teamA.name.toLowerCase().includes(q) ||
        m.teamB.name.toLowerCase().includes(q) ||
        m.venue.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
        <Box>
          <Typography variant="h4" fontWeight={800} color="secondary.main">
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ width: { xs: '100%', sm: 'auto' } }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search team or venue..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} color="#64748B" />
                </InputAdornment>
              ),
            }}
            sx={{ bgcolor: '#FFFFFF', minWidth: { xs: 0, sm: 220 } }}
          />
          <TextField
            select
            size="small"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            sx={{ bgcolor: '#FFFFFF', minWidth: { xs: '100%', sm: 120 } }}
          >
            <MenuItem value="ALL">All Formats</MenuItem>
            <MenuItem value="T20">T20</MenuItem>
            <MenuItem value="ODI">ODI</MenuItem>
            <MenuItem value="T10">T10</MenuItem>
            <MenuItem value="TEST">TEST</MenuItem>
          </TextField>
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {loading ? (
        <Grid2 container spacing={2.5}>
          {[1, 2, 3].map((n) => (
            <Grid2 key={n} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={210} sx={{ borderRadius: 4 }} />
            </Grid2>
          ))}
        </Grid2>
      ) : filtered.length === 0 ? (
        <Box sx={{ p: 5, textAlign: 'center', bgcolor: '#FFFFFF', borderRadius: 3, border: `1px solid ${BRAND_COLORS.border}` }}>
          <Typography variant="subtitle1" fontWeight={700}>No matches found</Typography>
          <Typography variant="body2" color="text.secondary">
            Try adjusting your filter or check back when an admin schedules a match.
          </Typography>
        </Box>
      ) : (
        <Grid2 container spacing={2.5}>
          {filtered.map((m) => (
            <Grid2 key={m.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <MatchCard match={m} />
            </Grid2>
          ))}
        </Grid2>
      )}
    </Stack>
  );
};
