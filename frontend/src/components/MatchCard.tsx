import React from 'react';
import { Avatar, Box, Card, CardActionArea, CardContent, Chip, Stack, Typography } from '@mui/material';
import { ArrowRight, Calendar, Coins, MapPin, Trophy } from 'lucide-react';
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
  const isRealFeed = match.dataSource === 'LIVE_API';

  const inn1 = match.inningsSummary?.['1'];
  const inn2 = match.inningsSummary?.['2'];

  const getTeamScoreParts = (teamName: string): { main: string; overs: string | null } => {
    if (inn1 && inn1.battingTeam === teamName) {
      return { main: `${inn1.runs}/${inn1.wickets}`, overs: `${inn1.overs} ov` };
    }
    if (inn2 && inn2.battingTeam === teamName) {
      return { main: `${inn2.runs}/${inn2.wickets}`, overs: `${inn2.overs} ov` };
    }
    if (match.battingTeam === teamName && (isLive || isPaused) && match.currentScore?.legalBalls > 0) {
      return { main: `${match.currentScore.runs}/${match.currentScore.wickets}`, overs: `${match.currentScore.overs} ov` };
    }
    return { main: isUpcoming ? 'Yet to bat' : '—', overs: null };
  };

  const accentGradient = isLive
    ? `linear-gradient(90deg, ${BRAND_COLORS.wicketRed} 0%, ${BRAND_COLORS.greenLight} 100%)`
    : isRealFeed
    ? `linear-gradient(90deg, ${BRAND_COLORS.green} 0%, #38BDF8 100%)`
    : isCompleted
    ? 'linear-gradient(90deg, #64748B 0%, #94A3B8 100%)'
    : `linear-gradient(90deg, ${BRAND_COLORS.fourBlue} 0%, #6366F1 100%)`;

  return (
    <Card
      sx={{
        height: '100%',
        overflow: 'hidden',
        position: 'relative',
        transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, border-color 0.2s ease',
        borderColor: isLive ? 'rgba(225, 29, 72, 0.28)' : BRAND_COLORS.border,
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: '0 14px 32px rgba(10, 22, 40, 0.1)',
          borderColor: isLive ? BRAND_COLORS.green : BRAND_COLORS.borderStrong,
        },
      }}
    >
      {/* Top Broadcast Accent Ribbon */}
      <Box sx={{ height: 3.5, background: accentGradient }} />

      <CardActionArea
        onClick={() => navigate(`/matches/${match.id}`)}
        sx={{ height: 'calc(100% - 3.5px)', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
      >
        <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5, p: 2.25 }}>
          {/* Header Row */}
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={0.75} alignItems="center">
              {isLive && (
                <Chip
                  size="small"
                  icon={<span className="live-dot" style={{ marginLeft: 8 }} />}
                  label="LIVE"
                  sx={{
                    bgcolor: '#FFF1F2',
                    color: BRAND_COLORS.wicketDark,
                    border: '1px solid #FECDD3',
                    fontSize: '0.67rem',
                    height: 22,
                    letterSpacing: '0.04em',
                  }}
                />
              )}
              {isPaused && (
                <Chip size="small" label="PAUSED" sx={{ bgcolor: '#FEF3C7', color: '#92400E', fontSize: '0.67rem', height: 22 }} />
              )}
              {isUpcoming && (
                <Chip size="small" label="UPCOMING" sx={{ bgcolor: '#EFF6FF', color: '#1D4ED8', fontSize: '0.67rem', height: 22 }} />
              )}
              {isCompleted && (
                <Chip size="small" label="RESULT" sx={{ bgcolor: '#F1F5F9', color: '#475569', fontSize: '0.67rem', height: 22 }} />
              )}
              <Chip
                size="small"
                variant="outlined"
                label={`${match.matchFormat} • ${match.totalOvers} ov`}
                sx={{ fontSize: '0.67rem', height: 22, borderColor: BRAND_COLORS.border, color: 'text.secondary' }}
              />
            </Stack>

            <Chip
              size="small"
              label={isRealFeed ? 'LIVE API' : 'SIM'}
              sx={{
                height: 20,
                fontSize: '0.62rem',
                letterSpacing: '0.04em',
                bgcolor: isRealFeed ? BRAND_COLORS.greenPale : '#F1F5F9',
                color: isRealFeed ? BRAND_COLORS.green : '#64748B',
              }}
            />
          </Stack>

          {/* Match Title */}
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ fontWeight: 600, fontSize: '0.73rem', mt: -0.25 }}
          >
            {match.title}
          </Typography>

          {/* Teams & Bold Tabular Scores */}
          <Stack spacing={1.35} sx={{ my: 0.25 }}>
            {[match.teamA, match.teamB].map((team) => {
              const isBatting = (isLive || isPaused) && match.battingTeam === team.name;
              const isWinner = isCompleted && match.winner === team.name;
              const isLoser = isCompleted && Boolean(match.winner) && match.winner !== 'TIE' && !isWinner;
              const score = getTeamScoreParts(team.name);

              return (
                <Stack key={team.name} direction="row" justifyContent="space-between" alignItems="center" spacing={1.5}>
                  <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                    <Avatar
                      src={team.img || undefined}
                      alt={team.name}
                      sx={{
                        width: 36,
                        height: 36,
                        bgcolor: team.color || BRAND_COLORS.navy,
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        border: isBatting ? `2px solid ${BRAND_COLORS.greenLight}` : '2px solid #F1F5F9',
                        boxShadow: '0 2px 6px rgba(10, 22, 40, 0.08)',
                      }}
                    >
                      {team.shortName}
                    </Avatar>
                    <Box sx={{ minWidth: 0 }}>
                      <Stack direction="row" spacing={0.65} alignItems="center">
                        <Typography
                          variant="subtitle2"
                          noWrap
                          sx={{
                            fontWeight: isBatting || isWinner ? 800 : 600,
                            fontSize: '0.92rem',
                            color: isLoser ? 'text.secondary' : 'text.primary',
                          }}
                        >
                          {team.name}
                        </Typography>
                        {isBatting && (
                          <Box
                            sx={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              bgcolor: BRAND_COLORS.greenLight,
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </Stack>
                      <Typography variant="caption" sx={{ fontSize: '0.68rem', color: 'text.secondary' }}>
                        {isWinner ? 'Winner' : isBatting ? 'Batting' : team.shortName}
                      </Typography>
                    </Box>
                  </Stack>

                  <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                    <Typography
                      variant="subtitle1"
                      className="tabular-nums"
                      sx={{
                        fontWeight: isBatting || isWinner ? 800 : 700,
                        fontSize: isUpcoming ? '0.78rem' : '1.05rem',
                        lineHeight: 1.1,
                        color: isBatting
                          ? BRAND_COLORS.green
                          : isUpcoming
                          ? 'text.secondary'
                          : isLoser
                          ? 'text.secondary'
                          : 'text.primary',
                      }}
                    >
                      {score.main}
                    </Typography>
                    {score.overs && (
                      <Typography variant="caption" className="tabular-nums" sx={{ fontSize: '0.68rem', color: 'text.secondary' }}>
                        {score.overs}
                      </Typography>
                    )}
                  </Box>
                </Stack>
              );
            })}
          </Stack>

          {/* Status / Equation Bar */}
          <Box
            sx={{
              mt: 'auto',
              px: 1.35,
              py: 0.9,
              borderRadius: 2,
              bgcolor: isCompleted
                ? '#F0FDF4'
                : isLive
                ? '#F8FAFC'
                : '#F6F8FB',
              border: '1px solid',
              borderColor: isCompleted ? '#BBF7D0' : '#E6ECF3',
            }}
          >
            {isCompleted && match.result ? (
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Trophy size={13} color={BRAND_COLORS.green} />
                <Typography variant="caption" noWrap sx={{ fontWeight: 700, color: '#065F46' }}>
                  {match.result}
                </Typography>
              </Stack>
            ) : isLive || isPaused ? (
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Typography variant="caption" className="tabular-nums" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                  CRR <strong style={{ color: BRAND_COLORS.textPrimary }}>{match.currentScore?.runRate?.toFixed(2) ?? '0.00'}</strong>
                  {match.currentScore?.target ? ` • Target ${match.currentScore.target}` : ` • Inn ${match.currentInnings}`}
                </Typography>
                <Stack direction="row" spacing={0.35} alignItems="center" sx={{ color: BRAND_COLORS.green }}>
                  <Typography variant="caption" sx={{ fontWeight: 800, fontSize: '0.7rem' }}>Centre</Typography>
                  <ArrowRight size={13} />
                </Stack>
              </Stack>
            ) : (
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Calendar size={12} color="#475569" />
                <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                  {formatMatchDate(match.scheduledAt)}
                </Typography>
              </Stack>
            )}
          </Box>

          {/* Venue & Toss */}
          <Stack spacing={0.45}>
            {match.tossText && (
              <Stack direction="row" spacing={0.6} alignItems="center">
                <Coins size={12} color={BRAND_COLORS.gold} style={{ flexShrink: 0 }} />
                <Typography variant="caption" noWrap sx={{ fontSize: '0.7rem', fontWeight: 600, color: '#92400E' }}>
                  {match.tossText}
                </Typography>
              </Stack>
            )}
            <Stack direction="row" spacing={0.6} alignItems="center">
              <MapPin size={12} color="#94A3B8" />
              <Typography variant="caption" color="text.secondary" noWrap sx={{ fontSize: '0.71rem' }}>
                {match.venue}
              </Typography>
            </Stack>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
};
