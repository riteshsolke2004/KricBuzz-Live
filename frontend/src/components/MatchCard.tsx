import React from 'react';
import { Avatar, Box, Card, CardActionArea, CardContent, Chip, Divider, Stack, Typography } from '@mui/material';
import { Calendar, MapPin, Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';
import { formatMatchDate } from '../utils/formatters';

export const MatchCard: React.FC<{ match: MatchSummary }> = ({ match }) => {
  const navigate = useNavigate();
  const isLive = match.status === 'LIVE';
  const isPaused = match.status === 'PAUSED';
  const isCompleted = match.status === 'COMPLETED';
  const isUpcoming = match.status === 'UPCOMING';

  const inn1 = match.inningsSummary?.['1'];
  const inn2 = match.inningsSummary?.['2'];

  const getTeamScoreText = (teamName: string) => {
    if (inn1 && inn1.battingTeam === teamName) {
      return `${inn1.runs}/${inn1.wickets} (${inn1.overs})`;
    }
    if (inn2 && inn2.battingTeam === teamName) {
      return `${inn2.runs}/${inn2.wickets} (${inn2.overs})`;
    }
    if (match.battingTeam === teamName && (isLive || isPaused) && match.currentScore?.legalBalls > 0) {
      return `${match.currentScore.runs}/${match.currentScore.wickets} (${match.currentScore.overs})`;
    }
    return isUpcoming ? 'Yet to bat' : '—';
  };

  return (
    <Card
      sx={{
        height: '100%',
        transition: 'transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease',
        borderColor: isLive ? 'rgba(0, 146, 112, 0.4)' : BRAND_COLORS.border,
        '&:hover': {
          transform: 'translateY(-3px)',
          boxShadow: '0 10px 26px rgba(11, 26, 48, 0.09)',
          borderColor: isLive ? BRAND_COLORS.green : '#CBD5E1',
        },
      }}
    >
      <CardActionArea onClick={() => navigate(`/matches/${match.id}`)} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.75, p: 2.25 }}>
          {/* Header Row */}
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={1} alignItems="center">
              {isLive && (
                <Chip
                  size="small"
                  icon={<span className="live-dot" style={{ marginLeft: 8 }} />}
                  label="LIVE"
                  sx={{
                    bgcolor: '#FEE2E2',
                    color: '#B91C1C',
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    height: 22,
                  }}
                />
              )}
              {isPaused && (
                <Chip size="small" label="PAUSED" sx={{ bgcolor: '#FEF3C7', color: '#92400E', fontSize: '0.7rem', height: 22 }} />
              )}
              {isUpcoming && (
                <Chip size="small" label="UPCOMING" sx={{ bgcolor: '#E0F2FE', color: '#0369A1', fontSize: '0.7rem', height: 22 }} />
              )}
              {isCompleted && (
                <Chip size="small" label="COMPLETED" sx={{ bgcolor: '#F1F5F9', color: '#475569', fontSize: '0.7rem', height: 22 }} />
              )}
              <Chip
                size="small"
                variant="outlined"
                label={`${match.matchFormat} • ${match.totalOvers} ov`}
                sx={{ fontSize: '0.7rem', height: 22, borderColor: '#CBD5E1', color: 'text.secondary' }}
              />
            </Stack>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                color: match.dataSource === 'LIVE_API' ? BRAND_COLORS.green : 'text.secondary',
              }}
            >
              {match.dataSource === 'LIVE_API'
                ? 'API'
                : isLive
                ? `Inn ${match.currentInnings}`
                : 'SIM'}
            </Typography>
          </Stack>

          {/* Teams & Scores */}
          <Stack spacing={1.25}>
            {[match.teamA, match.teamB].map((team) => {
              const isBatting = (isLive || isPaused) && match.battingTeam === team.name;
              const isWinner = isCompleted && match.winner === team.name;
              return (
                <Stack key={team.name} direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    <Avatar
                      src={team.img || undefined}
                      alt={team.name}
                      sx={{
                        width: 34,
                        height: 34,
                        bgcolor: team.color || BRAND_COLORS.navy,
                        fontSize: '0.72rem',
                        fontWeight: 800,
                      }}
                    >
                      {team.shortName}
                    </Avatar>
                    <Box>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Typography variant="subtitle2" sx={{ fontWeight: isBatting || isWinner ? 800 : 600, color: 'text.primary' }}>
                          {team.name}
                        </Typography>
                        {isBatting && (
                          <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: BRAND_COLORS.greenLight }} />
                        )}
                      </Stack>
                    </Box>
                  </Stack>
                  <Typography
                    variant="subtitle2"
                    sx={{
                      fontWeight: isBatting || isWinner ? 800 : 600,
                      color: isBatting ? BRAND_COLORS.green : 'text.primary',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {getTeamScoreText(team.name)}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>

          <Divider sx={{ mt: 'auto' }} />

          {/* Footer info */}
          {isCompleted && match.result ? (
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Trophy size={14} color={BRAND_COLORS.green} />
              <Typography variant="caption" sx={{ fontWeight: 700, color: BRAND_COLORS.green }}>
                {match.result}
              </Typography>
            </Stack>
          ) : isLive || isPaused ? (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                CRR: <strong style={{ color: BRAND_COLORS.textPrimary }}>{match.currentScore?.runRate?.toFixed(2) ?? '0.00'}</strong>
                {match.currentScore?.target ? ` • Target: ${match.currentScore.target}` : ''}
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 700, color: BRAND_COLORS.green }}>
                Match Centre →
              </Typography>
            </Stack>
          ) : (
            <Stack spacing={0.5}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Calendar size={13} color="#64748B" />
                <Typography variant="caption" color="text.secondary">
                  {formatMatchDate(match.scheduledAt)}
                </Typography>
              </Stack>
            </Stack>
          )}

          <Stack direction="row" spacing={0.75} alignItems="center">
            <MapPin size={13} color="#94A3B8" />
            <Typography variant="caption" color="text.secondary" noWrap>
              {match.venue}
            </Typography>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
};
