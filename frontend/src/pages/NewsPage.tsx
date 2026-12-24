import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Grid2,
  InputAdornment,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { ArrowRight, Clock, Newspaper, Radio, RefreshCw, Search, Wifi } from 'lucide-react';
import { formatRelativeTime, getCategoryColor, NewsBriefDialog } from '../components/NewsBriefDialog';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage, getWebSocketBaseUrl } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { NewsArticle, NewsListResponse } from '../types';

const SOURCES = [
  { id: 'ALL', label: 'All Cricket' },
  { id: 'ESPNcricinfo', label: 'ESPNcricinfo' },
  { id: 'BBC Sport', label: 'BBC Sport' },
  { id: 'Wisden', label: 'Wisden' },
  { id: 'NDTV Sports', label: 'NDTV Sports' },
  { id: 'CricTracker', label: 'CricTracker' },
];

const NewsThumbnail: React.FC<{ article: NewsArticle; height: number }> = ({ article, height }) => {
  const [failed, setFailed] = useState(false);
  const catStyle = getCategoryColor('CRICKET');

  return (
    <Box
      sx={{
        position: 'relative',
        height,
        width: '100%',
        overflow: 'hidden',
        background: catStyle.gradient,
      }}
    >
      {article.imageUrl && !failed ? (
        <Box
          component="img"
          src={article.imageUrl}
          alt={article.title}
          loading="lazy"
          onError={() => setFailed(true)}
          sx={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transition: 'transform 0.35s ease',
          }}
        />
      ) : (
        <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', opacity: 0.45 }}>
          <Newspaper size={38} color="#FFFFFF" />
        </Stack>
      )}
      <Chip
        size="small"
        label={article.source}
        sx={{
          position: 'absolute',
          top: 12,
          left: 12,
          height: 22,
          fontSize: '0.66rem',
          fontWeight: 800,
          bgcolor: BRAND_COLORS.green,
          color: '#FFFFFF',
          boxShadow: '0 4px 10px rgba(0,0,0,0.25)',
        }}
      />
    </Box>
  );
};

export const NewsPage: React.FC = () => {
  const { notify } = useNotification();
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [source, setSource] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);
  const [wsLive, setWsLive] = useState(false);

  const loadNews = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          source,
          limit: '40',
          refresh: forceRefresh ? 'true' : 'false',
        });
        if (search.trim()) params.set('search', search.trim());
        const { data } = await api.get<NewsListResponse>(`/api/news?${params.toString()}`);
        setArticles(data.articles);
        setLastFetchedAt(data.lastFetchedAt);
        if (forceRefresh) {
          const added = data.newCount ?? 0;
          notify(
            added > 0
              ? `${added} new cricket stor${added === 1 ? 'y' : 'ies'} loaded!`
              : 'Cricket news is already up to date.',
            'success'
          );
        }
      } catch (err) {
        setError(extractErrorMessage(err, 'Unable to load cricket news right now.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [source, search, notify]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      loadNews(false);
    }, search ? 280 : 0);
    return () => window.clearTimeout(t);
  }, [source, search, loadNews]);

  // Real-time WebSocket stream (`/ws/news`) — automatically prepends brand-new cricket stories!
  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(`${getWebSocketBaseUrl()}/ws/news`);

      socket.onopen = () => {
        setWsLive(true);
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'news_update' && Array.isArray(msg.articles) && msg.articles.length > 0) {
            const incoming: NewsArticle[] = msg.articles;
            setLastFetchedAt(msg.lastFetchedAt || new Date().toISOString());
            setArticles((prev) => {
              const existingIds = new Set(prev.map((a) => a.id));
              const matchesFilter = incoming.filter(
                (a) =>
                  !existingIds.has(a.id) &&
                  (source === 'ALL' || a.source === source) &&
                  (!search.trim() ||
                    a.title.toLowerCase().includes(search.toLowerCase()) ||
                    a.summary.toLowerCase().includes(search.toLowerCase()))
              );
              if (matchesFilter.length === 0) return prev;
              return [...matchesFilter, ...prev].sort(
                (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
              );
            });
            notify(
              `${msg.newCount || incoming.length} new cricket stor${(msg.newCount || incoming.length) === 1 ? 'y' : 'ies'} just arrived!`,
              'info'
            );
          }
        } catch {
          // Ignore malformed frames
        }
      };

      socket.onclose = () => {
        setWsLive(false);
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, [source, search, notify]);

  const featured = articles[0] || null;
  const rest = articles.slice(1);

  return (
    <Stack spacing={3}>
      {/* Broadcast Cricket News Header */}
      <Box
        className="stadium-hero"
        sx={{
          borderRadius: '16px',
          p: { xs: 2.5, md: 3.5 },
          color: '#FFFFFF',
          boxShadow: '0 14px 32px rgba(6, 14, 26, 0.16)',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
              <Newspaper size={28} color="#5EEAD4" />
              <Typography variant="h4" fontWeight={800}>
                Live Cricket News
              </Typography>
              <Chip
                size="small"
                icon={wsLive ? <Wifi size={12} /> : <Radio size={12} />}
                label={wsLive ? 'AUTO-REFRESH LIVE' : 'CONNECTING...'}
                sx={{
                  height: 23,
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  bgcolor: wsLive ? 'rgba(16, 217, 168, 0.2)' : 'rgba(255,255,255,0.12)',
                  color: wsLive ? '#5EEAD4' : 'rgba(255,255,255,0.75)',
                  '& .MuiChip-icon': { color: wsLive ? '#5EEAD4' : 'rgba(255,255,255,0.75)' },
                }}
              />
            </Stack>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.75)', mt: 0.5 }}>
              100% real-time cricket stories from ESPNcricinfo, BBC Sport, Wisden, NDTV Sports &amp; CricTracker.
              {lastFetchedAt ? ` • Last checked ${formatRelativeTime(lastFetchedAt)}` : ''}
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<RefreshCw size={16} />}
            disabled={refreshing}
            onClick={() => loadNews(true)}
            sx={{ alignSelf: { xs: 'stretch', sm: 'auto' }, flexShrink: 0 }}
          >
            {refreshing ? 'Checking...' : 'Check Now'}
          </Button>
        </Stack>
      </Box>

      {/* Cricket Publisher Filters & Search */}
      <Paper
        variant="outlined"
        sx={{
          px: 2,
          py: 1.5,
          borderRadius: '12px',
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { md: 'center' },
          gap: 1.5,
        }}
      >
        <Stack direction="row" spacing={0.85} sx={{ overflowX: 'auto', pb: { xs: 0.5, md: 0 } }}>
          {SOURCES.map((src) => {
            const active = source === src.id;
            return (
              <Chip
                key={src.id}
                label={src.label}
                clickable
                onClick={() => setSource(src.id)}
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
          placeholder="Search cricket headlines, players..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color="#64748B" />
              </InputAdornment>
            ),
          }}
          sx={{ minWidth: { xs: 0, md: 260 }, width: { xs: '100%', md: 'auto' }, bgcolor: '#F8FAFC' }}
        />
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}

      {loading ? (
        <Stack spacing={2.5}>
          <Skeleton variant="rounded" height={280} sx={{ borderRadius: '16px' }} />
          <Grid2 container spacing={2.5}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Grid2 key={n} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Skeleton variant="rounded" height={310} sx={{ borderRadius: '16px' }} />
              </Grid2>
            ))}
          </Grid2>
        </Stack>
      ) : articles.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 5, textAlign: 'center', borderRadius: '16px' }}>
          <Newspaper size={34} color="#94A3B8" />
          <Typography variant="subtitle1" fontWeight={700} sx={{ mt: 1 }}>
            No cricket stories found
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try switching publishers, clearing your search, or clicking Check Now.
          </Typography>
        </Paper>
      ) : (
        <Stack spacing={3}>
          {/* Lead Featured Story */}
          {featured && (
            <Card
              className="animate-in"
              sx={{
                borderRadius: '16px',
                overflow: 'hidden',
                transition: 'box-shadow 0.2s ease, border-color 0.2s ease',
                '&:hover': {
                  boxShadow: '0 16px 36px rgba(10, 22, 40, 0.12)',
                  borderColor: BRAND_COLORS.greenLight,
                },
              }}
            >
              <CardActionArea onClick={() => setActiveArticle(featured)}>
                <Grid2 container>
                  <Grid2 size={{ xs: 12, md: 6 }}>
                    <NewsThumbnail article={featured} height={290} />
                  </Grid2>
                  <Grid2 size={{ xs: 12, md: 6 }}>
                    <CardContent
                      sx={{
                        p: { xs: 2.5, md: 3.5 },
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: 1.5,
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Chip
                          size="small"
                          label="TOP CRICKET STORY"
                          sx={{ height: 22, fontSize: '0.66rem', bgcolor: '#FFF1F2', color: BRAND_COLORS.wicketDark, fontWeight: 800 }}
                        />
                        <Typography variant="caption" color="text.secondary" fontWeight={600}>
                          {featured.source} • {formatRelativeTime(featured.publishedAt)}
                        </Typography>
                      </Stack>
                      <Typography variant="h4" fontWeight={800} color="secondary.main" sx={{ lineHeight: 1.2, fontSize: { xs: '1.35rem', md: '1.75rem' } }}>
                        {featured.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                        {featured.summary}
                      </Typography>
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: BRAND_COLORS.green, mt: 0.5 }}>
                        <Typography variant="subtitle2" fontWeight={800}>Read Quick Brief</Typography>
                        <ArrowRight size={16} />
                      </Stack>
                    </CardContent>
                  </Grid2>
                </Grid2>
              </CardActionArea>
            </Card>
          )}

          {/* Cricket Story Cards Grid */}
          <Grid2 container spacing={2.5}>
            {rest.map((art) => (
              <Grid2 key={art.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card
                  className="animate-in"
                  sx={{
                    height: '100%',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease',
                    '&:hover': {
                      transform: 'translateY(-3px)',
                      boxShadow: '0 12px 28px rgba(10, 22, 40, 0.09)',
                      borderColor: BRAND_COLORS.borderStrong,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => setActiveArticle(art)}
                    sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
                  >
                    <NewsThumbnail article={art} height={175} />
                    <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1, p: 2.25 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: BRAND_COLORS.green }}>
                          CRICKET
                        </Typography>
                        <Stack direction="row" spacing={0.4} alignItems="center" sx={{ color: 'text.secondary' }}>
                          <Clock size={11} />
                          <Typography variant="caption" sx={{ fontSize: '0.68rem' }}>
                            {formatRelativeTime(art.publishedAt)}
                          </Typography>
                        </Stack>
                      </Stack>
                      <Typography variant="subtitle1" fontWeight={800} color="secondary.main" sx={{ lineHeight: 1.3 }}>
                        {art.title}
                      </Typography>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          fontSize: '0.82rem',
                          lineHeight: 1.5,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {art.summary}
                      </Typography>
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 'auto', pt: 1, color: BRAND_COLORS.green }}>
                        <Typography variant="caption" fontWeight={800}>Open Brief</Typography>
                        <ArrowRight size={13} />
                      </Stack>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid2>
            ))}
          </Grid2>
        </Stack>
      )}

      {/* Brief News Reader Dialog */}
      <NewsBriefDialog article={activeArticle} onClose={() => setActiveArticle(null)} />
    </Stack>
  );
};
