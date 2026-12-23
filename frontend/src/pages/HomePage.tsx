import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Grid2,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { ArrowRight, Bot, Radio, Target, Trophy } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';

export const HomePage: React.FC = () => {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get<MatchSummary[]>('/api/matches');
        setMatches(data);
      } catch (err) {
        setError(extractErrorMessage(err, 'Unable to load matches.'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const live = matches.filter((m) => m.status === 'LIVE' || m.status === 'PAUSED');
  const upcoming = matches.filter((m) => m.status === 'UPCOMING');
  const completed = matches.filter((m) => m.status === 'COMPLETED');
  const featured = live[0];

  return (
    <Stack spacing={4}>
      {/* Hero Banner */}
      <Box
        sx={{
          borderRadius: 4,
          p: { xs: 3, md: 4.5 },
          background: `linear-gradient(125deg, ${BRAND_COLORS.navyDark} 0%, ${BRAND_COLORS.navy} 62%, #064E3B 100%)`,
          color: '#FFFFFF',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 14px 34px rgba(7, 17, 32, 0.18)',
        }}
      >
        <Grid2 container spacing={3} alignItems="center">
          <Grid2 size={{ xs: 12, md: 7 }}>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Radio size={16} color="#5EEAD4" />
                <Typography variant="caption" sx={{ color: '#5EEAD4', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  Real-Time WebSocket Match Centre
                </Typography>
              </Stack>
              <Typography variant="h3" sx={{ fontSize: { xs: '1.85rem', md: '2.55rem' }, lineHeight: 1.15 }}>
                Every Ball. Every Stat.{' '}
                <span style={{ color: BRAND_COLORS.greenLight }}>Live.</span>
              </Typography>
              <Typography variant="body1" sx={{ color: 'rgba(255,255,255,0.78)', maxWidth: 540 }}>
                Follow ball-by-ball simulated cricket matches with instant WebSocket updates,
                over run predictions, moderated fan chat, leaderboard rankings, and a data-grounded AI assistant.
              </Typography>
              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
                <Button
                  component={RouterLink}
                  to={featured ? `/matches/${featured.id}` : '/live'}
                  variant="contained"
                  size="large"
                  endIcon={<ArrowRight size={18} />}
                >
                  {featured ? 'Watch Live Match' : 'Browse Live Matches'}
                </Button>
                <Button
                  component={RouterLink}
                  to="/leaderboard"
                  variant="outlined"
                  size="large"
                  startIcon={<Trophy size={17} />}
                  sx={{
                    color: '#FFFFFF',
                    borderColor: 'rgba(255,255,255,0.32)',
                    '&:hover': { borderColor: '#FFFFFF', bgcolor: 'rgba(255,255,255,0.08)' },
                  }}
                >
                  Leaderboard
                </Button>
              </Stack>
            </Stack>
          </Grid2>

          <Grid2 size={{ xs: 12, md: 5 }}>
            <Grid2 container spacing={1.5}>
              {[
                { label: 'Live Matches', value: live.length, icon: <Radio size={18} color="#F87171" /> },
                { label: 'Upcoming', value: upcoming.length, icon: <Target size={18} color="#60A5FA" /> },
                { label: 'Completed', value: completed.length, icon: <Trophy size={18} color="#FBBF24" /> },
                { label: 'AI Assistant', value: 'Ready', icon: <Bot size={18} color="#5EEAD4" /> },
              ].map((stat) => (
                <Grid2 key={stat.label} size={{ xs: 6 }}>
                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 3,
                      bgcolor: 'rgba(255,255,255,0.07)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      backdropFilter: 'blur(6px)',
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                      {stat.icon}
                    </Stack>
                    <Typography variant="h5" fontWeight={800}>
                      {loading ? '–' : stat.value}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.72)' }}>
                      {stat.label}
                    </Typography>
                  </Box>
                </Grid2>
              ))}
            </Grid2>
          </Grid2>
        </Grid2>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Section Renderer */}
      {[
        { title: 'Live Matches', subtitle: 'Streaming live via WebSockets', items: live, link: '/live' },
        { title: 'Upcoming Matches', subtitle: 'Scheduled simulated fixtures', items: upcoming, link: '/upcoming' },
        { title: 'Completed Matches', subtitle: 'Final scorecards & results', items: completed, link: '/completed' },
      ].map((section) => (
        <Box key={section.title}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-end" sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h5" fontWeight={800} color="secondary.main">
                {section.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {section.subtitle}
              </Typography>
            </Box>
            <Button component={RouterLink} to={section.link} size="small" endIcon={<ArrowRight size={15} />}>
              View All
            </Button>
          </Stack>

          {loading ? (
            <Grid2 container spacing={2.5}>
              {[1, 2, 3].map((n) => (
                <Grid2 key={n} size={{ xs: 12, sm: 6, lg: 4 }}>
                  <Skeleton variant="rounded" height={210} sx={{ borderRadius: 4 }} />
                </Grid2>
              ))}
            </Grid2>
          ) : section.items.length === 0 ? (
            <Box sx={{ p: 3.5, bgcolor: '#FFFFFF', borderRadius: 3, border: `1px solid ${BRAND_COLORS.border}`, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                No {section.title.toLowerCase()} right now.
              </Typography>
            </Box>
          ) : (
            <Grid2 container spacing={2.5}>
              {section.items.map((m) => (
                <Grid2 key={m.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                  <MatchCard match={m} />
                </Grid2>
              ))}
            </Grid2>
          )}
        </Box>
      ))}
    </Stack>
  );
};
