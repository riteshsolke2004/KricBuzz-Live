import React from 'react';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  Grid2,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { Users } from 'lucide-react';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary, Scorecard, TeamInfo } from '../types';

interface SquadsPanelProps {
  match: MatchSummary;
  scorecard: Scorecard;
}

function getDerivedPlayers(team: TeamInfo, scorecard: Scorecard): string[] {
  if (team.players && team.players.length > 0) {
    return team.players;
  }
  // Fallback for real LIVE_API matches whose /currentMatches summary didn't include squads:
  // gather every player who has appeared in the scorecard's batting/bowling tables.
  const seen = new Set<string>();
  const derived: string[] = [];
  for (const inn of scorecard.innings || []) {
    if (inn.battingTeam.toLowerCase() === team.name.toLowerCase()) {
      for (const b of inn.batting) {
        if (!seen.has(b.name)) {
          seen.add(b.name);
          derived.push(b.name);
        }
      }
    }
    if (inn.bowlingTeam.toLowerCase() === team.name.toLowerCase()) {
      for (const bw of inn.bowling) {
        if (!seen.has(bw.name)) {
          seen.add(bw.name);
          derived.push(bw.name);
        }
      }
    }
  }
  return derived;
}

export const SquadsPanel: React.FC<SquadsPanelProps> = ({ match, scorecard }) => {
  const activeInn = scorecard.innings?.[scorecard.innings.length - 1];
  const dismissedSet = new Set(
    (activeInn?.batting || []).filter((b) => b.isOut).map((b) => b.name)
  );
  const battingMap = new Map(
    (scorecard.innings || []).flatMap((inn) => inn.batting.map((b) => [b.name, b] as const))
  );
  const bowlingMap = new Map(
    (scorecard.innings || []).flatMap((inn) => inn.bowling.map((bw) => [bw.name, bw] as const))
  );

  const teams = [match.teamA, match.teamB];

  return (
    <Stack spacing={2.5}>
      <Paper variant="outlined" sx={{ px: 2.5, py: 1.5, borderRadius: '12px' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Users size={18} color={BRAND_COLORS.green} />
            <Typography variant="subtitle1" fontWeight={800}>
              Squads &amp; Playing XI
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            {match.status === 'UPCOMING'
              ? 'Announced squads for upcoming fixture'
              : 'Live status badges update as play progresses'}
          </Typography>
        </Stack>
      </Paper>

      {match.dataSource === 'LIVE_API' && match.hasSquad === false && (
        <Alert severity="info" sx={{ borderRadius: '10px' }}>
          CricketData.org does not publish pre-match squad lists for this fixture (<code>hasSquad: false</code>).
          Players will automatically appear here once the match scorecard is synced from Admin → Live Data Feed.
        </Alert>
      )}

      <Grid2 container spacing={2.5}>
        {teams.map((team) => {
          const players = getDerivedPlayers(team, scorecard);
          const isFromScorecardOnly = (!team.players || team.players.length === 0) && players.length > 0;
          const teamColor = team.color || BRAND_COLORS.navy;

          return (
            <Grid2 key={team.name} size={{ xs: 12, md: 6 }}>
              <Paper
                variant="outlined"
                sx={{
                  borderRadius: '14px',
                  overflow: 'hidden',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Team Header */}
                <Box
                  sx={{
                    px: 2.25,
                    py: 1.6,
                    bgcolor: BRAND_COLORS.navy,
                    color: '#FFFFFF',
                    borderTop: `4px solid ${teamColor}`,
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Avatar
                        src={team.img || undefined}
                        alt={team.name}
                        sx={{
                          width: 34,
                          height: 34,
                          bgcolor: teamColor,
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          border: '2px solid rgba(255,255,255,0.2)',
                        }}
                      >
                        {team.shortName}
                      </Avatar>
                      <Box>
                        <Typography variant="subtitle2" fontWeight={800} sx={{ lineHeight: 1.15 }}>
                          {team.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.68rem' }}>
                          {players.length > 0 ? `${players.length} Players` : 'Squad TBD'}
                          {isFromScorecardOnly ? ' (from scorecard)' : ''}
                        </Typography>
                      </Box>
                    </Stack>
                    <Chip
                      size="small"
                      label={team.shortName}
                      sx={{
                        height: 22,
                        fontSize: '0.68rem',
                        bgcolor: 'rgba(255,255,255,0.12)',
                        color: '#FFFFFF',
                      }}
                    />
                  </Stack>
                </Box>

                {/* Player List */}
                {players.length === 0 ? (
                  <Box sx={{ p: 4, textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <Typography variant="body2" fontWeight={600} color="text.secondary">
                      Squad not announced yet
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                      {match.dataSource === 'LIVE_API'
                        ? 'Use Admin → Live Data Feed → Sync Squads (if available) or wait for the match scorecard.'
                        : 'Admin can edit this match to add squad members.'}
                    </Typography>
                  </Box>
                ) : (
                  <Box>
                    {players.map((player, idx) => {
                      const isStriker = match.status === 'LIVE' && scorecard.striker === player;
                      const isNonStriker = match.status === 'LIVE' && scorecard.nonStriker === player;
                      const isBowler = match.status === 'LIVE' && scorecard.currentBowler === player;
                      const isOut = dismissedSet.has(player);
                      const bStat = battingMap.get(player);
                      const bwStat = bowlingMap.get(player);

                      return (
                        <Stack
                          key={player}
                          direction="row"
                          justifyContent="space-between"
                          alignItems="center"
                          spacing={1}
                          sx={{
                            px: 2.25,
                            py: 1.25,
                            borderBottom: idx < players.length - 1 ? '1px solid #EEF2F7' : 'none',
                            bgcolor: isStriker
                              ? 'rgba(0, 184, 141, 0.08)'
                              : isBowler
                              ? 'rgba(245, 158, 11, 0.07)'
                              : 'transparent',
                            transition: 'background-color 0.15s ease',
                            '&:hover': { bgcolor: '#F6F8FB' },
                          }}
                        >
                          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                            <Typography
                              variant="caption"
                              className="tabular-nums"
                              sx={{
                                width: 22,
                                height: 22,
                                borderRadius: '6px',
                                bgcolor: idx < 11 ? '#EEF2F7' : '#F8FAFC',
                                color: 'text.secondary',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {idx + 1}
                            </Typography>
                            <Box sx={{ minWidth: 0 }}>
                              <Stack direction="row" spacing={0.75} alignItems="center">
                                <Typography
                                  variant="body2"
                                  noWrap
                                  sx={{
                                    fontWeight: isStriker || isNonStriker || isBowler ? 800 : 600,
                                    color: isOut ? 'text.secondary' : 'text.primary',
                                  }}
                                >
                                  {player}
                                  {isStriker && (
                                    <Box component="span" sx={{ color: BRAND_COLORS.green, fontWeight: 900, ml: 0.35 }}>
                                      *
                                    </Box>
                                  )}
                                </Typography>
                              </Stack>
                              {(bStat || bwStat) && (
                                <Typography variant="caption" className="tabular-nums" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                                  {bStat ? `${bStat.runs}(${bStat.balls})` : ''}
                                  {bStat && bwStat ? ' • ' : ''}
                                  {bwStat ? `${bwStat.wickets}-${bwStat.runs} (${bwStat.overs})` : ''}
                                </Typography>
                              )}
                            </Box>
                          </Stack>

                          <Stack direction="row" spacing={0.5} flexShrink={0}>
                            {isStriker && (
                              <Chip size="small" label="Striker" sx={{ height: 20, fontSize: '0.62rem', bgcolor: BRAND_COLORS.greenPale, color: BRAND_COLORS.green }} />
                            )}
                            {isNonStriker && !isStriker && (
                              <Chip size="small" label="Batting" sx={{ height: 20, fontSize: '0.62rem', bgcolor: '#EFF6FF', color: '#1D4ED8' }} />
                            )}
                            {isBowler && (
                              <Chip size="small" label="Bowling" sx={{ height: 20, fontSize: '0.62rem', bgcolor: '#FEF3C7', color: '#92400E' }} />
                            )}
                            {isOut && (
                              <Chip size="small" label="Out" sx={{ height: 20, fontSize: '0.62rem', bgcolor: '#FFF1F2', color: BRAND_COLORS.wicketDark }} />
                            )}
                            {!isStriker && !isNonStriker && !isBowler && !isOut && idx < 11 && match.status === 'UPCOMING' && (
                              <Chip size="small" variant="outlined" label="XI" sx={{ height: 20, fontSize: '0.62rem', borderColor: BRAND_COLORS.border, color: 'text.secondary' }} />
                            )}
                          </Stack>
                        </Stack>
                      );
                    })}
                  </Box>
                )}
              </Paper>
            </Grid2>
          );
        })}
      </Grid2>
    </Stack>
  );
};
