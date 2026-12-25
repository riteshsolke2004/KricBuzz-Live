import React, { useEffect, useState } from 'react';
import { Avatar, Box, Chip, Grid2, Paper, Stack, Typography } from '@mui/material';
import { Calendar, Clock, Coins, Database, Info, MapPin, Shield, Trophy } from 'lucide-react';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary, Scorecard } from '../types';
import { formatMatchDate } from '../utils/formatters';

function getCountdownLabel(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return 'Starting soon';
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export const MatchInfoPanel: React.FC<{ match: MatchSummary; scorecard: Scorecard }> = ({
  match,
  scorecard,
}) => {
  const [countdown, setCountdown] = useState(() => getCountdownLabel(match.scheduledAt));

  useEffect(() => {
    if (match.status !== 'UPCOMING') return;
    const t = window.setInterval(() => {
      setCountdown(getCountdownLabel(match.scheduledAt));
    }, 30000);
    return () => window.clearInterval(t);
  }, [match.scheduledAt, match.status]);

  const rows = [
    { icon: <Info size={16} color={BRAND_COLORS.green} />, label: 'Match', value: match.title },
    { icon: <Shield size={16} color={BRAND_COLORS.fourBlue} />, label: 'Format', value: `${match.matchFormat} • ${match.totalOvers} overs per side` },
    { icon: <Calendar size={16} color={BRAND_COLORS.navy} />, label: 'Date & Time', value: formatMatchDate(match.scheduledAt) },
    { icon: <MapPin size={16} color={BRAND_COLORS.wicketRed} />, label: 'Venue', value: match.venue },
    {
      icon: <Coins size={16} color={BRAND_COLORS.gold} />,
      label: 'Toss',
      value: scorecard.tossText || match.tossText || 'Toss not yet decided',
    },
    {
      icon: <Trophy size={16} color={BRAND_COLORS.green} />,
      label: 'Status',
      value: match.result ? `${match.status} — ${match.result}` : match.status,
    },
    {
      icon: <Database size={16} color={BRAND_COLORS.textSecondary} />,
      label: 'Data Source',
      value:
        match.dataSource === 'LIVE_API'
          ? 'Real-world match synced from CricketData.org'
          : 'Simulated match (Admin Ball Simulator)',
    },
  ];

  return (
    <Stack spacing={2.5}>
      {match.status === 'UPCOMING' && (
        <Paper
          className="stadium-hero"
          sx={{
            p: 2.5,
            borderRadius: '14px',
            color: '#FFFFFF',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Clock size={22} color="#5EEAD4" />
            <Box>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                Match Countdown
              </Typography>
              <Typography variant="h5" className="tabular-nums" fontWeight={800} sx={{ color: '#5EEAD4' }}>
                Starts in {countdown}
              </Typography>
            </Box>
          </Stack>
          <Chip
            label={`${match.matchFormat} • ${match.totalOvers} Overs`}
            sx={{ bgcolor: 'rgba(255,255,255,0.12)', color: '#FFFFFF', fontWeight: 700 }}
          />
        </Paper>
      )}

      {/* Teams Head-to-Head Card */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: '14px' }}>
        <Grid2 container spacing={2} alignItems="center">
          <Grid2 size={{ xs: 5 }}>
            <Stack spacing={1} alignItems="center" sx={{ textAlign: 'center' }}>
              <Avatar
                src={match.teamA.img || undefined}
                sx={{ width: 52, height: 52, bgcolor: match.teamA.color || BRAND_COLORS.navy, fontWeight: 800 }}
              >
                {match.teamA.shortName}
              </Avatar>
              <Typography variant="subtitle1" fontWeight={800} sx={{ fontSize: { xs: '0.88rem', sm: '1rem' }, wordBreak: 'break-word' }}>{match.teamA.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {match.teamA.players?.length || 0} squad players
              </Typography>
            </Stack>
          </Grid2>
          <Grid2 size={{ xs: 2 }} sx={{ textAlign: 'center' }}>
            <Typography variant="h6" fontWeight={800} color="text.secondary">VS</Typography>
          </Grid2>
          <Grid2 size={{ xs: 5 }}>
            <Stack spacing={1} alignItems="center" sx={{ textAlign: 'center' }}>
              <Avatar
                src={match.teamB.img || undefined}
                sx={{ width: 52, height: 52, bgcolor: match.teamB.color || BRAND_COLORS.navy, fontWeight: 800 }}
              >
                {match.teamB.shortName}
              </Avatar>
              <Typography variant="subtitle1" fontWeight={800} sx={{ fontSize: { xs: '0.88rem', sm: '1rem' }, wordBreak: 'break-word' }}>{match.teamB.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {match.teamB.players?.length || 0} squad players
              </Typography>
            </Stack>
          </Grid2>
        </Grid2>
      </Paper>

      {/* Key Match Details Table */}
      <Paper variant="outlined" sx={{ borderRadius: '14px', overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 1.4, bgcolor: BRAND_COLORS.navy, color: '#FFFFFF' }}>
          <Typography variant="subtitle2" fontWeight={700}>Match Information</Typography>
        </Box>
        {rows.map((r, idx) => (
          <Stack
            key={r.label}
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            justifyContent="space-between"
            alignItems={{ sm: 'center' }}
            sx={{
              px: 2.5,
              py: 1.4,
              borderBottom: idx < rows.length - 1 ? '1px solid #EEF2F7' : 'none',
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 160 }}>
              {r.icon}
              <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {r.label}
              </Typography>
            </Stack>
            <Typography variant="body2" fontWeight={600} sx={{ textAlign: { sm: 'right' } }}>
              {r.value}
            </Typography>
          </Stack>
        ))}

        {match.dataSource === 'LIVE_API' && (match.hasSquad !== undefined && match.hasSquad !== null || match.bbbEnabled !== undefined && match.bbbEnabled !== null) && (
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ px: 2.5, py: 1.5, borderTop: '1px solid #EEF2F7', bgcolor: '#F8FAFC' }}
          >
            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mr: 0.5, alignSelf: 'center' }}>
              CricketData.org Feeds:
            </Typography>
            <Chip
              size="small"
              label={match.hasSquad ? 'Squads: Available' : 'Squads: Unavailable'}
              sx={{
                height: 22,
                fontSize: '0.68rem',
                bgcolor: match.hasSquad ? BRAND_COLORS.greenPale : '#F1F5F9',
                color: match.hasSquad ? BRAND_COLORS.green : '#64748B',
              }}
            />
            <Chip
              size="small"
              label={match.bbbEnabled ? 'Ball-by-Ball: Available' : 'Ball-by-Ball: Unavailable'}
              sx={{
                height: 22,
                fontSize: '0.68rem',
                bgcolor: match.bbbEnabled ? BRAND_COLORS.greenPale : '#F1F5F9',
                color: match.bbbEnabled ? BRAND_COLORS.green : '#64748B',
              }}
            />
            <Chip
              size="small"
              label={match.fantasyEnabled ? 'Scorecard/Fantasy: Available' : 'Scorecard/Fantasy: Unavailable'}
              sx={{
                height: 22,
                fontSize: '0.68rem',
                bgcolor: match.fantasyEnabled ? BRAND_COLORS.greenPale : '#F1F5F9',
                color: match.fantasyEnabled ? BRAND_COLORS.green : '#64748B',
              }}
            />
          </Stack>
        )}
      </Paper>
    </Stack>
  );
};
