import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  Grid2,
  InputAdornment,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  ArrowRight,
  Bot,
  Flame,
  MapPin,
  Newspaper,
  Radio,
  Search,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { formatRelativeTime, NewsBriefDialog } from '../components/NewsBriefDialog';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { LeaderboardEntry, MatchSummary, NewsArticle, NewsListResponse } from '../types';

const FILTER_CHIPS = [
  { id: 'ALL', label: 'All Matches' },
  { id: 'LIVE', label: 'Live Now' },
  { id: 'LIVE_API', label: 'Real API Feed' },
  { id: 'T20', label: 'T20' },
  { id: 'ODI', label: 'ODI' },
  { id: 'T10', label: 'T10' },
  { id: 'TEST', label: 'Test' },
];

export const HomePage: React.FC = () => {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [topUsers, setTopUsers] = useState<LeaderboardEntry[]>([]);
  const [latestNews, setLatestNews] = useState<NewsArticle[]>([]);
  const [activeNews, setActiveNews] = useState<NewsArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [mRes, lbRes, newsRes] = await Promise.all([
          api.get<MatchSummary[]>('/api/matches'),
          api.get<{ entries: LeaderboardEntry[] }>('/api/leaderboard?limit=5').catch(() => ({ data: { entries: [] } })),
          api.get<NewsListResponse>('/api/news?limit=4').catch(() => ({ data: { articles: [] } })),
        ]);
        setMatches(mRes.data);
        setTopUsers(lbRes.data.entries || []);
        setLatestNews(newsRes.data.articles || []);
      } catch (err) {
        setError(extractErrorMessage(err, 'Unable to load matches.'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (filter === 'LIVE' && m.status !== 'LIVE' && m.status !== 'PAUSED') return false;
      if (filter === 'LIVE_API' && m.dataSource !== 'LIVE_API') return false;
      if (['T20', 'ODI', 'T10', 'TEST'].includes(filter) && m.matchFormat !== filter) return false;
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
  }, [matches, filter, search]);

  const live = filteredMatches.filter((m) => m.status === 'LIVE' || m.status === 'PAUSED');
  const upcoming = filteredMatches.filter((m) => m.status === 'UPCOMING');
  const completed = filteredMatches.filter((m) => m.status === 'COMPLETED');

  // Prefer a LIVE match (preferring one with active balls/score) for the hero showcase
  const featured = useMemo(() => {
    const allLive = matches.filter((m) => m.status === 'LIVE');
    return (
      allLive.find((m) => m.dataSource === 'SIMULATED' && (m.currentScore?.runs ?? 0) > 0) ||
      allLive[0] ||
      matches[0] ||
      null
    );
  }, [matches]);

  const totalLiveApi = matches.filter((m) => m.dataSource === 'LIVE_API').length;
  const totalLiveNow = matches.filter((m) => m.status === 'LIVE').length;

  return (
    <Stack spacing={3.5}>
      {/* Broadcast Featured Match Hero */}
      <Box
        className="stadium-hero"
        sx={{
          borderRadius: 4,
          p: { xs: 2.75, md: 4 },
          color: '#FFFFFF',
          boxShadow: '0 20px 44px rgba(6, 14, 26, 0.22)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <Grid2 container spacing={3.5} alignItems="center">
          <Grid2 size={{ xs: 12, lg: 7 }}>
            {featured ? (
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  {featured.status === 'LIVE' ? (
                    <Chip
                      size="small"
                      icon={<span className="live-dot-bright" style={{ marginLeft: 8 }} />}
                      label="FEATURED LIVE"
                      sx={{
                        bgcolor: 'rgba(225, 29, 72, 0.22)',
                        color: '#FECDD3',
                        border: '1px solid rgba(251, 113, 133, 0.4)',
                        fontSize: '0.68rem',
                        letterSpacing: '0.06em',
                        height: 24,
                      }}
                    />
                  ) : (
                    <Chip
                      size="small"
                      label={featured.status}
                      sx={{ bgcolor: 'rgba(255,255,255,0.12)', color: '#E2E8F0', height: 24 }}
                    />
                  )}
                  <Chip
                    size="small"
                    label={`${featured.matchFormat} • ${featured.totalOvers} Overs`}
                    sx={{ bgcolor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.9)', height: 24 }}
                  />
                  <Chip
                    size="small"
                    label={featured.dataSource === 'LIVE_API' ? 'CricketData.org' : 'Simulated Match'}
                    sx={{
                      bgcolor: featured.dataSource === 'LIVE_API' ? 'rgba(16, 217, 168, 0.2)' : 'rgba(255,255,255,0.08)',
                      color: featured.dataSource === 'LIVE_API' ? '#5EEAD4' : 'rgba(255,255,255,0.72)',
                      height: 24,
                    }}
                  />
                </Stack>

                <Box>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', fontWeight: 600 }}>
                    {featured.title}
                  </Typography>
                  <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" sx={{ mt: 1 }}>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Avatar
                        src={featured.teamA.img || undefined}
                        sx={{
                          width: 44,
                          height: 44,
                          bgcolor: featured.teamA.color || BRAND_COLORS.navySoft,
                          fontWeight: 800,
                          fontSize: '0.85rem',
                          border: '2px solid rgba(255,255,255,0.2)',
                        }}
                      >
                        {featured.teamA.shortName}
                      </Avatar>
                      <Typography variant="h4" sx={{ fontSize: { xs: '1.35rem', md: '1.75rem' }, fontWeight: 800 }}>
                        {featured.teamA.name}
                      </Typography>
                    </Stack>

                    <Typography variant="h6" sx={{ color: 'rgba(255,255,255,0.38)', fontWeight: 800 }}>
                      vs
                    </Typography>

                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Avatar
                        src={featured.teamB.img || undefined}
                        sx={{
                          width: 44,
                          height: 44,
                          bgcolor: featured.teamB.color || BRAND_COLORS.navySoft,
                          fontWeight: 800,
                          fontSize: '0.85rem',
                          border: '2px solid rgba(255,255,255,0.2)',
                        }}
                      >
                        {featured.teamB.shortName}
                      </Avatar>
                      <Typography variant="h4" sx={{ fontSize: { xs: '1.35rem', md: '1.75rem' }, fontWeight: 800 }}>
                        {featured.teamB.name}
                      </Typography>
                    </Stack>
                  </Stack>
                </Box>

                {/* Live Score Display */}
                <Stack direction="row" spacing={2} alignItems="baseline" flexWrap="wrap">
                  <Typography
                    variant="h2"
                    className="tabular-nums"
                    sx={{
                      fontSize: { xs: '2.2rem', md: '3rem' },
                      fontWeight: 800,
                      lineHeight: 1,
                      color: BRAND_COLORS.greenGlow,
                    }}
                  >
                    {featured.currentScore?.runs ?? 0}/{featured.currentScore?.wickets ?? 0}
                  </Typography>
                  <Typography variant="h6" className="tabular-nums" sx={{ color: 'rgba(255,255,255,0.8)', fontWeight: 600 }}>
                    ({featured.currentScore?.overs ?? '0.0'} ov)
                  </Typography>
                  <Chip
                    size="small"
                    label={`CRR ${featured.currentScore?.runRate?.toFixed(2) ?? '0.00'}`}
                    sx={{ bgcolor: 'rgba(255,255,255,0.12)', color: '#FFFFFF', fontWeight: 700 }}
                  />
                  {featured.currentScore?.target && (
                    <Chip
                      size="small"
                      label={`Target ${featured.currentScore.target}`}
                      sx={{ bgcolor: 'rgba(245, 158, 11, 0.22)', color: '#FDE68A', fontWeight: 700 }}
                    />
                  )}
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center" sx={{ color: 'rgba(255,255,255,0.68)' }}>
                  <MapPin size={14} />
                  <Typography variant="caption" sx={{ fontWeight: 500 }}>
                    {featured.venue}
                    {featured.striker ? ` • Batting: ${featured.striker}*` : ''}
                    {featured.currentBowler ? ` • Bowling: ${featured.currentBowler}` : ''}
                  </Typography>
                </Stack>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
                  <Button
                    component={RouterLink}
                    to={`/matches/${featured.id}`}
                    variant="contained"
                    size="large"
                    endIcon={<ArrowRight size={18} />}
                    sx={{ width: { xs: '100%', sm: 'auto' } }}
                  >
                    Open Match Centre
                  </Button>
                  <Button
                    component={RouterLink}
                    to="/assistant"
                    variant="outlined"
                    size="large"
                    startIcon={<Sparkles size={17} />}
                    sx={{
                      width: { xs: '100%', sm: 'auto' },
                      color: '#FFFFFF',
                      borderColor: 'rgba(255,255,255,0.28)',
                      '&:hover': { borderColor: '#5EEAD4', bgcolor: 'rgba(255,255,255,0.08)' },
                    }}
                  >
                    Ask AI Assistant
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Stack spacing={1.5}>
                <Typography variant="h3">Krikbuzz Live Broadcast Centre</Typography>
                <Typography variant="body1" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                  Real-time cricket scores, ball-by-ball commentary, over predictions, fan chat, and Groq AI assistance.
                </Typography>
              </Stack>
            )}
          </Grid2>

          {/* Right Quick Broadcast KPI Tiles */}
          <Grid2 size={{ xs: 12, lg: 5 }}>
            <Grid2 container spacing={1.5}>
              {[
                { label: 'Live Now', value: totalLiveNow, sub: 'Streaming via WS', icon: <Radio size={18} color="#FB7185" />, color: 'rgba(225,29,72,0.16)' },
                { label: 'Real API Matches', value: totalLiveApi, sub: 'CricketData.org', icon: <Zap size={18} color="#5EEAD4" />, color: 'rgba(16,217,168,0.15)' },
                { label: 'Upcoming', value: matches.filter((m) => m.status === 'UPCOMING').length, sub: 'Ready to play', icon: <Target size={18} color="#60A5FA" />, color: 'rgba(59,130,246,0.16)' },
                { label: 'Completed', value: matches.filter((m) => m.status === 'COMPLETED').length, sub: 'Full scorecards', icon: <Trophy size={18} color="#FBBF24" />, color: 'rgba(245,158,11,0.16)' },
              ].map((stat) => (
                <Grid2 key={stat.label} size={{ xs: 6 }}>
                  <Box
                    sx={{
                      p: 2.25,
                      borderRadius: 3,
                      bgcolor: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.11)',
                      backdropFilter: 'blur(8px)',
                      transition: 'transform 0.16s ease, background-color 0.16s ease',
                      '&:hover': { transform: 'translateY(-2px)', bgcolor: 'rgba(255,255,255,0.09)' },
                    }}
                  >
                    <Box
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: 2,
                        bgcolor: stat.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mb: 1.25,
                      }}
                    >
                      {stat.icon}
                    </Box>
                    <Typography variant="h4" className="tabular-nums" sx={{ fontWeight: 800, lineHeight: 1 }}>
                      {loading ? '–' : stat.value}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#FFFFFF', fontWeight: 700, display: 'block', mt: 0.5 }}>
                      {stat.label}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.67rem' }}>
                      {stat.sub}
                    </Typography>
                  </Box>
                </Grid2>
              ))}
            </Grid2>
          </Grid2>
        </Grid2>
      </Box>

      {/* Filter Toolbar */}
      <Paper
        variant="outlined"
        sx={{
          px: 2,
          py: 1.5,
          borderRadius: 3,
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { md: 'center' },
          gap: 1.5,
        }}
      >
        <Stack direction="row" spacing={0.85} sx={{ overflowX: 'auto', pb: { xs: 0.5, md: 0 } }}>
          {FILTER_CHIPS.map((c) => {
            const active = filter === c.id;
            return (
              <Chip
                key={c.id}
                label={c.label}
                clickable
                onClick={() => setFilter(c.id)}
                sx={{
                  flexShrink: 0,
                  bgcolor: active ? BRAND_COLORS.navy : '#F3F6FA',
                  color: active ? '#FFFFFF' : BRAND_COLORS.textSecondary,
                  border: active ? '1px solid transparent' : `1px solid ${BRAND_COLORS.border}`,
                  '&:hover': { bgcolor: active ? BRAND_COLORS.navyMid : '#E6ECF3' },
                }}
              />
            );
          })}
        </Stack>

        <TextField
          size="small"
          placeholder="Search teams, series, venue..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color="#64748B" />
              </InputAdornment>
            ),
          }}
          sx={{ minWidth: { xs: 0, md: 250 }, width: { xs: '100%', md: 'auto' }, bgcolor: '#F8FAFC' }}
        />
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Portal Grid: Main Match Centre Feeds + Right Insights Sidebar */}
      <Grid2 container spacing={3}>
        <Grid2 size={{ xs: 12, xl: 9 }}>
          <Stack spacing={4}>
            {[
              { title: 'Live Matches', subtitle: 'Real-time updates & ball-by-ball centres', items: live, link: '/live', hot: true },
              { title: 'Upcoming Fixtures', subtitle: 'Scheduled international & simulated matches', items: upcoming, link: '/upcoming', hot: false },
              { title: 'Recent Results', subtitle: 'Completed scorecards & match summaries', items: completed, link: '/completed', hot: false },
            ].map((section) => (
              <Box key={section.title}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    {section.hot && <Flame size={20} color={BRAND_COLORS.wicketRed} />}
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="h5" fontWeight={800} color="secondary.main">
                          {section.title}
                        </Typography>
                        <Chip
                          size="small"
                          label={section.items.length}
                          sx={{ height: 21, fontSize: '0.7rem', bgcolor: '#E2E8F0', color: BRAND_COLORS.navy }}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {section.subtitle}
                      </Typography>
                    </Box>
                  </Stack>
                  <Button component={RouterLink} to={section.link} size="small" endIcon={<ArrowRight size={15} />}>
                    See All
                  </Button>
                </Stack>

                {loading ? (
                  <Grid2 container spacing={2.25}>
                    {[1, 2, 3].map((n) => (
                      <Grid2 key={n} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <Skeleton variant="rounded" height={235} sx={{ borderRadius: 4 }} />
                      </Grid2>
                    ))}
                  </Grid2>
                ) : section.items.length === 0 ? (
                  <Paper variant="outlined" sx={{ p: 3.5, borderRadius: 3, textAlign: 'center', bgcolor: '#FFFFFF' }}>
                    <Typography variant="body2" color="text.secondary">
                      No matches match the current filter in {section.title.toLowerCase()}.
                    </Typography>
                  </Paper>
                ) : (
                  <Grid2 container spacing={2.25}>
                    {section.items.slice(0, 6).map((m) => (
                      <Grid2 key={m.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <MatchCard match={m} />
                      </Grid2>
                    ))}
                  </Grid2>
                )}
              </Box>
            ))}
          </Stack>
        </Grid2>

        {/* Right Sidebar Widgets */}
        <Grid2 size={{ xs: 12, xl: 3 }}>
          <Stack spacing={2.5} sx={{ position: { xl: 'sticky' }, top: { xl: 84 } }}>
            {/* Top Predictors Mini Leaderboard */}
            <Paper variant="outlined" sx={{ borderRadius: 3.5, overflow: 'hidden' }}>
              <Box sx={{ px: 2.25, py: 1.6, bgcolor: BRAND_COLORS.navy, color: '#FFF' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Trophy size={16} color={BRAND_COLORS.gold} />
                    <Typography variant="subtitle2" fontWeight={700}>Top Predictors</Typography>
                  </Stack>
                  <Button
                    component={RouterLink}
                    to="/leaderboard"
                    size="small"
                    sx={{ color: '#5EEAD4', fontSize: '0.72rem', p: 0, minWidth: 0 }}
                  >
                    Full Board
                  </Button>
                </Stack>
              </Box>

              <Stack divider={<Divider />} sx={{ p: 1.5 }}>
                {topUsers.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 1.5, textAlign: 'center' }}>
                    Predict upcoming overs to claim the #1 spot!
                  </Typography>
                ) : (
                  topUsers.map((u, idx) => (
                    <Stack key={u.userId} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 1.1, px: 0.75 }}>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Typography
                          variant="caption"
                          sx={{
                            fontWeight: 800,
                            width: 22,
                            color: idx === 0 ? BRAND_COLORS.gold : idx === 1 ? '#64748B' : idx === 2 ? BRAND_COLORS.bronze : 'text.secondary',
                          }}
                        >
                          #{u.rank}
                        </Typography>
                        <Avatar sx={{ width: 28, height: 28, bgcolor: BRAND_COLORS.navyMid, fontSize: '0.72rem', fontWeight: 700 }}>
                          {u.username.charAt(0).toUpperCase()}
                        </Avatar>
                        <Box>
                          <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.15 }}>
                            {u.username}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem' }}>
                            {u.accuracy.toFixed(0)}% exact accuracy
                          </Typography>
                        </Box>
                      </Stack>
                      <Chip
                        size="small"
                        label={`${u.totalPoints} pts`}
                        sx={{ height: 22, fontSize: '0.7rem', bgcolor: BRAND_COLORS.greenPale, color: BRAND_COLORS.green }}
                      />
                    </Stack>
                  ))
                )}
              </Stack>
            </Paper>

            {/* Latest Cricket News Widget */}
            <Paper variant="outlined" sx={{ borderRadius: 3.5, overflow: 'hidden' }}>
              <Box sx={{ px: 2.25, py: 1.6, bgcolor: BRAND_COLORS.navy, color: '#FFF' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Newspaper size={16} color="#5EEAD4" />
                    <Typography variant="subtitle2" fontWeight={700}>Latest Cricket News</Typography>
                  </Stack>
                  <Button
                    component={RouterLink}
                    to="/news"
                    size="small"
                    sx={{ color: '#5EEAD4', fontSize: '0.72rem', p: 0, minWidth: 0 }}
                  >
                    All News
                  </Button>
                </Stack>
              </Box>
              <Stack divider={<Divider />} sx={{ p: 1.5 }}>
                {latestNews.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 1.5, textAlign: 'center' }}>
                    Fresh sports headlines loading...
                  </Typography>
                ) : (
                  latestNews.map((art) => (
                    <Box
                      key={art.id}
                      onClick={() => setActiveNews(art)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setActiveNews(art);
                      }}
                      sx={{
                        py: 1.15,
                        px: 0.75,
                        cursor: 'pointer',
                        borderRadius: '8px',
                        transition: 'background-color 0.15s ease',
                        '&:hover': { bgcolor: '#F3F6FA' },
                      }}
                    >
                      <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.3, mb: 0.35 }}>
                        {art.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem' }}>
                        {art.source} • {formatRelativeTime(art.publishedAt)}
                      </Typography>
                    </Box>
                  ))
                )}
              </Stack>
            </Paper>

            {/* AI Cricket Analyst Promo Card */}
            <Paper
              sx={{
                p: 2.5,
                borderRadius: 3.5,
                background: 'linear-gradient(145deg, #064E3B 0%, #0A1628 100%)',
                color: '#FFFFFF',
                border: '1px solid rgba(16, 217, 168, 0.25)',
              }}
            >
              <Stack spacing={1.5}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(16, 217, 168, 0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Bot size={22} color="#5EEAD4" />
                </Box>
                <Typography variant="h6" fontSize="1.05rem" fontWeight={800}>
                  Groq AI Match Analyst
                </Typography>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>
                  Ask live questions about current score, run rate, top scorer, or last over — strictly grounded in stored MongoDB stats.
                </Typography>
                <Button
                  component={RouterLink}
                  to="/assistant"
                  variant="contained"
                  size="small"
                  endIcon={<ArrowRight size={15} />}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  Start Asking
                </Button>
              </Stack>
            </Paper>

            {/* How Over Predictions Work */}
            <Paper variant="outlined" sx={{ p: 2.25, borderRadius: 3.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
                <Target size={17} color={BRAND_COLORS.green} />
                <Typography variant="subtitle2" fontWeight={700}>Over Prediction Scoring</Typography>
              </Stack>
              <Stack spacing={1}>
                {[
                  { label: '0–5 / 6–10 / 11+ Exact', pts: '+10 pts', color: BRAND_COLORS.green },
                  { label: 'Adjacent Bucket', pts: '+3 pts', color: BRAND_COLORS.extraAmber },
                  { label: 'Non-Adjacent Bucket', pts: '0 pts', color: '#94A3B8' },
                ].map((r) => (
                  <Stack key={r.label} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" color="text.secondary" fontWeight={500}>{r.label}</Typography>
                    <Typography variant="caption" fontWeight={800} sx={{ color: r.color }}>{r.pts}</Typography>
                  </Stack>
                ))}
              </Stack>
            </Paper>
          </Stack>
        </Grid2>
      </Grid2>

      {/* Brief News Reader Modal */}
      <NewsBriefDialog article={activeNews} onClose={() => setActiveNews(null)} />
    </Stack>
  );
};
