import React, { useEffect, useRef, useState } from 'react';
import { Avatar, Box, Container, IconButton, Stack, Typography } from '@mui/material';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';

/**
 * Routes where the live score ticker is contextually relevant.
 * Hidden on Login, Signup, Profile, Admin, Leaderboard, and AI Assistant
 * so focused workflows stay clean and distraction-free.
 */
const TICKER_VISIBLE_PREFIXES = ['/home', '/live', '/upcoming', '/completed', '/matches/'];

export function shouldShowTicker(pathname: string): boolean {
  return TICKER_VISIBLE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export const LiveScoreTicker: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const visible = isAuthenticated && shouldShowTicker(location.pathname);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const fetchTicker = () => {
      api
        .get<MatchSummary[]>('/api/matches')
        .then(({ data }) => {
          if (!active) return;
          const rank: Record<string, number> = { LIVE: 0, PAUSED: 1, UPCOMING: 2, COMPLETED: 3 };
          const sorted = [...data].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
          setMatches(sorted.slice(0, 12));
        })
        .catch(() => {});
    };
    fetchTicker();
    const timer = window.setInterval(fetchTicker, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [visible, location.pathname]);

  if (!visible || matches.length === 0) return null;

  const scrollByAmount = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const getScoreLine = (m: MatchSummary, teamName: string) => {
    const inn1 = m.inningsSummary?.['1'];
    const inn2 = m.inningsSummary?.['2'];
    if (inn1?.battingTeam?.toLowerCase() === teamName.toLowerCase()) return `${inn1.runs}/${inn1.wickets}`;
    if (inn2?.battingTeam?.toLowerCase() === teamName.toLowerCase()) return `${inn2.runs}/${inn2.wickets}`;
    if (m.battingTeam === teamName && m.status === 'LIVE' && m.currentScore?.legalBalls > 0) {
      return `${m.currentScore.runs}/${m.currentScore.wickets}`;
    }
    return '';
  };

  return (
    <Box
      sx={{
        bgcolor: BRAND_COLORS.navyDark,
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        py: 1,
      }}
    >
      <Container maxWidth="xl">
        <Stack direction="row" spacing={0.75} alignItems="center">
          <IconButton
            size="small"
            onClick={() => scrollByAmount(-260)}
            aria-label="Scroll matches left"
            sx={{
              display: { xs: 'none', sm: 'inline-flex' },
              color: 'rgba(255,255,255,0.7)',
              bgcolor: 'rgba(255,255,255,0.06)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.14)', color: '#FFF' },
            }}
          >
            <ChevronLeft size={16} />
          </IconButton>

          <Stack
            ref={scrollRef}
            direction="row"
            spacing={1.25}
            className="ticker-scroll"
            sx={{ flex: 1, minWidth: 0 }}
          >
            {matches.map((m) => {
              const isLive = m.status === 'LIVE';
              const activeRoute = location.pathname === `/matches/${m.id}`;
              return (
                <Box
                  key={m.id}
                  component={RouterLink}
                  to={`/matches/${m.id}`}
                  sx={{
                    flexShrink: 0,
                    minWidth: { xs: 172, sm: 205 },
                    px: { xs: 1.25, sm: 1.5 },
                    py: 0.85,
                    borderRadius: '10px',
                    textDecoration: 'none',
                    color: '#FFFFFF',
                    bgcolor: activeRoute ? 'rgba(0, 184, 141, 0.16)' : 'rgba(255,255,255,0.05)',
                    border: activeRoute
                      ? `1px solid ${BRAND_COLORS.greenLight}`
                      : '1px solid rgba(255,255,255,0.09)',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      bgcolor: 'rgba(255,255,255,0.1)',
                      borderColor: isLive ? 'rgba(251, 113, 133, 0.55)' : 'rgba(255,255,255,0.22)',
                    },
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
                    <Stack direction="row" spacing={0.6} alignItems="center">
                      {isLive && <span className="live-dot-bright" style={{ width: 6, height: 6 }} />}
                      <Typography
                        variant="caption"
                        sx={{
                          fontSize: '0.64rem',
                          fontWeight: 800,
                          letterSpacing: '0.06em',
                          color: isLive ? '#FB7185' : m.status === 'COMPLETED' ? '#94A3B8' : '#7DD3FC',
                        }}
                      >
                        {m.status}
                      </Typography>
                    </Stack>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.62rem',
                        fontWeight: 700,
                        color: m.dataSource === 'LIVE_API' ? '#5EEAD4' : 'rgba(255,255,255,0.45)',
                      }}
                    >
                      {m.matchFormat} • {m.dataSource === 'LIVE_API' ? 'LIVE API' : 'SIM'}
                    </Typography>
                  </Stack>

                  <Stack spacing={0.3}>
                    {[m.teamA, m.teamB].map((team) => {
                      const score = getScoreLine(m, team.name);
                      const isBatting = isLive && m.battingTeam === team.name;
                      return (
                        <Stack key={team.name} direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
                            <Avatar
                              src={team.img || undefined}
                              sx={{
                                width: 17,
                                height: 17,
                                bgcolor: team.color || BRAND_COLORS.navySoft,
                                fontSize: '0.5rem',
                                fontWeight: 800,
                              }}
                            >
                              {team.shortName.slice(0, 2)}
                            </Avatar>
                            <Typography
                              variant="caption"
                              noWrap
                              sx={{
                                fontSize: '0.73rem',
                                fontWeight: isBatting ? 800 : 500,
                                color: isBatting ? '#FFFFFF' : 'rgba(255,255,255,0.78)',
                              }}
                            >
                              {team.shortName}
                            </Typography>
                          </Stack>
                          <Typography
                            variant="caption"
                            className="tabular-nums"
                            sx={{
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              color: isBatting ? '#5EEAD4' : 'rgba(255,255,255,0.85)',
                            }}
                          >
                            {score || '—'}
                          </Typography>
                        </Stack>
                      );
                    })}
                  </Stack>
                </Box>
              );
            })}
          </Stack>

          <IconButton
            size="small"
            onClick={() => scrollByAmount(260)}
            aria-label="Scroll matches right"
            sx={{
              display: { xs: 'none', sm: 'inline-flex' },
              color: 'rgba(255,255,255,0.7)',
              bgcolor: 'rgba(255,255,255,0.06)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.14)', color: '#FFF' },
            }}
          >
            <ChevronRight size={16} />
          </IconButton>
        </Stack>
      </Container>
    </Box>
  );
};
