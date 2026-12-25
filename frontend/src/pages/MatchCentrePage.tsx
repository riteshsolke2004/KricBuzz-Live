import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Chip,
  Drawer,
  Fab,
  Grid2,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import {
  BarChart3,
  Bell,
  BellOff,
  Bot,
  Calendar,
  ClipboardList,
  Coins,
  Info,
  Layers,
  MapPin,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useParams } from 'react-router-dom';
import { AskAIPanel } from '../components/AskAIPanel';
import { BallPill, CurrentOverBar } from '../components/BallIndicator';
import { FanChatPanel } from '../components/FanChatPanel';
import { MatchInfoPanel } from '../components/MatchInfoPanel';
import { OverCharts } from '../components/OverCharts';
import { OverPredictionPanel } from '../components/OverPredictionPanel';
import { OversBreakdownPanel } from '../components/OversBreakdownPanel';
import { ScorecardTables } from '../components/ScorecardTables';
import { SquadsPanel } from '../components/SquadsPanel';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { useMatchWebSocket } from '../hooks/useMatchWebSocket';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type {
  BallRecord,
  ChatMessage,
  CommentaryItem,
  InningsHighlight,
  MatchSummary,
  LeaderboardEntry,
  PredictionItem,
  Scorecard,
} from '../types';
import { formatMatchDate, formatTime } from '../utils/formatters';

type MatchTabKey = 'leaders' | 'info' | 'live' | 'scorecard' | 'squads' | 'overs' | 'charts' | 'predictions' | 'ai' | 'chat';

export const MatchCentrePage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const { isAuthenticated, refreshUser } = useAuth();
  const { notify } = useNotification();

  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [commentary, setCommentary] = useState<CommentaryItem[]>([]);
  const [chats, setChats] = useState<ChatMessage[]>([]);
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);
  const [inningsHighlights, setInningsHighlights] = useState<Record<string, InningsHighlight>>({});
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<MatchTabKey>('live');
  const [inningsTab, setInningsTab] = useState(0);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);

  const [leaders, setLeaders] = useState<LeaderboardEntry[] | null>(null);
  const [leaderError, setLeaderError] = useState(false);
  const [cached, setCached] = useState(false);
  const loadLeaders = useCallback(async () => {
    if (tab !== 'leaders') return;
    try {
      const { data } = await api.get('/api/matches/' + matchId + '/leaderboard');
      setLeaders(data.entries);
      setLeaderError(false);
    } catch {
      setLeaderError(true);
    }
  }, [matchId, tab]);

  useEffect(() => { loadLeaders(); }, [loadLeaders]);
  useEffect(() => {
    if (!scorecard || cached) return;
    try {
      localStorage.setItem('score:' + scorecard.matchId, JSON.stringify(scorecard));
    } catch { /* Private browsers can disable persistent storage. */ }
  }, [scorecard, cached]);

  const loadPredictions = useCallback(async () => {
    if (!matchId || !isAuthenticated) { setPredictions([]); return; }
    try {
      const { data } = await api.get<PredictionItem[]>(`/api/matches/${matchId}/predictions`);
      setPredictions(data);
    } catch {
      // Soft fail
    }
  }, [matchId, isAuthenticated]);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    const loadAll = async () => {
      setLoading(true);
      setError(null);
      setMatch(null);
      setScorecard(null);
      setBalls([]);
      setChats([]);
      setCommentary([]);
      setInningsHighlights({});
      try {
        const [mRes, scRes, bRes, cRes, chRes] = await Promise.all([
          api.get<MatchSummary>(`/api/matches/${matchId}`),
          api.get<Scorecard>(`/api/matches/${matchId}/scorecard`),
          api.get<BallRecord[] | { balls: BallRecord[] }>(`/api/matches/${matchId}/balls?active=true`),
          api.get<CommentaryItem[]>(`/api/matches/${matchId}/commentary?limit=120`),
          api.get<ChatMessage[]>(`/api/matches/${matchId}/chat`),
        ]);
        if (!active) return;
        setCached(false);
        setMatch(mRes.data);
        setScorecard(scRes.data);
        setInningsHighlights(scRes.data.inningsHighlights || {});
        setInningsTab(Math.max(0, scRes.data.innings.length - 1));
        const loadedBalls = Array.isArray(bRes.data) ? bRes.data : bRes.data?.balls || [];
        setBalls(loadedBalls);
        setCommentary(cRes.data);
        setChats(chRes.data);
        // Smart Cricbuzz-style default tab based on match status
        if (mRes.data.status === 'UPCOMING') {
          setTab('squads');
        } else if (mRes.data.status === 'COMPLETED') {
          setTab('scorecard');
        } else {
          setTab('live');
        }
      } catch (err) {
        if (!active) return;
        const saved = localStorage.getItem('score:' + matchId);
        if (saved) {
          const snapshot: Scorecard = JSON.parse(saved);
          setScorecard(snapshot);
          setCached(true);
          setTab('scorecard');
          setInningsTab(Math.max(0, snapshot.innings.length - 1));
          return;
        }
        setError(extractErrorMessage(err, 'Unable to load match centre.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAll();
    return () => {
      active = false;
    };
  }, [matchId]);

  const toggleWicketAlerts = async () => {
    if (!('Notification' in window)) {
      notify('Browser notifications are not supported in this browser.', 'warning');
      return;
    }
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      notify('Wicket alerts paused.', 'info');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setWicketAlertsEnabled(true);
      notify('Wicket push notifications enabled!', 'success');
    } else {
      notify('Please allow browser notifications to receive wicket alerts.', 'warning');
    }
  };

  useEffect(() => {
    loadPredictions();
  }, [loadPredictions, scorecard?.demoCycle]);

  const { status: wsStatus, lastSequence } = useMatchWebSocket({
    matchId,
    initialSequence: scorecard?.lastSequenceNumber ?? 0,
    enabled: Boolean(matchId && !loading && scorecard),
    onBall: (payload, replayed) => {
      setCached(false);
      setBalls((prev) => {
        if (prev.some((b) => b.sequenceNumber === payload.ball.sequenceNumber)) return prev;
        return [...prev.filter(b => b.cycle === payload.ball.cycle), payload.ball].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      });
      if (payload.scorecard) {
        setScorecard(payload.scorecard);
        if (payload.scorecard.inningsHighlights) {
          setInningsHighlights(payload.scorecard.inningsHighlights);
        }
        if (scorecard?.currentInnings !== payload.scorecard.currentInnings) setInningsTab(Math.max(0, payload.scorecard.innings.length - 1));
      }
      if (payload.predictionsScored && payload.predictionsScored.scoredCount > 0) {
        loadPredictions();
        refreshUser();
      }
      if (!replayed && payload.ball.wicket?.isWicket) {
        const wicketMsg = `WICKET! ${payload.ball.wicket.playerOut} dismissed!`;
        notify(wicketMsg, 'error');
        if (wicketAlertsEnabled && 'Notification' in window && Notification.permission === 'granted') {
          void navigator.serviceWorker?.getRegistration().then(reg => {
            const title = scorecard?.title || 'Krikbuzz Live';
            const options = { body: wicketMsg, icon: '/favicon.svg' };
            if (reg) return reg.showNotification(title, options);
            new Notification(title, options);
          }).catch(() => notify('Browser alerts unavailable.', 'warning'));
        }
      } else if (!replayed && payload.ball.deliveryType === 'SIX') {
        notify(`SIX! ${payload.ball.batsman} clears the ropes!`, 'info');
      }
    },
    onInningsSummary: (summary) => {
      setInningsHighlights((prev) => ({ ...prev, [String(summary.innings)]: summary }));
      notify(`Innings ${summary.innings} AI summary is ready!`, 'info');
    },
    onCommentary: (item) => {
      setCommentary((prev) => {
        if (prev.some((c) => c.sequenceNumber === item.sequenceNumber)) return prev;
        return [item, ...prev].sort((a, b) => b.sequenceNumber - a.sequenceNumber).slice(0, 150);
      });
    },
    onChat: (msg) => {
      setChats((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-100)));
    },
    onMatchStatus: (summary, updatedScorecard) => {
      setMatch(summary);
      if (updatedScorecard) {
        if (updatedScorecard.demoCycle !== scorecard?.demoCycle) {
          setBalls([]);
          setCommentary([]);
          setPredictions([]);
          setInningsHighlights({});
        }
        setInningsTab(Math.max(0, updatedScorecard.innings.length - 1));
        setScorecard(updatedScorecard);
      } else {
        api.get<Scorecard>(`/api/matches/${matchId}/scorecard`).then(({ data }) => setScorecard(data));
      }
    },
    onPredictionScored: (data) => {
      loadLeaders();
      loadPredictions();
      refreshUser();
      notify(`Over ${data.overNumber} finished (${data.actualRuns} runs) — predictions scored!`, 'success');
    },
  });

  useEffect(() => {
    if (wsStatus !== 'LIVE' || !matchId) return;
    loadPredictions();
    loadLeaders();
    api.get<CommentaryItem[]>('/api/matches/' + matchId + '/commentary?limit=120')
      .then(({ data }) => setCommentary(prev => [...prev, ...data.filter(c => !prev.some(x => x.id === c.id))]))
      .catch(() => {});
    api.get<ChatMessage[]>('/api/matches/' + matchId + '/chat')
      .then(({ data }) => setChats(prev => [...data, ...prev.filter(c => !data.some(x => x.id === c.id))].slice(-100)))
      .catch(() => {});
  }, [wsStatus, matchId]);

  if (loading) {
    return (
      <Stack spacing={2.5}>
        <Skeleton variant="rounded" height={230} sx={{ borderRadius: 4 }} />
        <Skeleton variant="rounded" height={420} sx={{ borderRadius: 4 }} />
      </Stack>
    );
  }

  if (error || !scorecard) {
    return <Alert severity="error">{error || 'Match not found.'}</Alert>;
  }

  const cs = scorecard.currentScore;
  const activeInn = scorecard.innings[scorecard.innings.length - 1];
  const selectedInn = scorecard.innings[Math.min(inningsTab, scorecard.innings.length - 1)] || activeInn;
  const commentaryMap = new Map(commentary.map((c) => [c.sequenceNumber, c]));
  const ballsNewestFirst = [...balls].sort((a, b) => b.sequenceNumber - a.sequenceNumber).slice(0, 150);

  // Lookup live stats for active striker, non-striker, and bowler
  const strikerStat = activeInn?.batting.find((b) => b.name === scorecard.striker);
  const nonStrikerStat = activeInn?.batting.find((b) => b.name === scorecard.nonStriker);
  const bowlerStat = activeInn?.bowling.find((b) => b.name === scorecard.currentBowler);

  // Over summaries lookup for Cricbuzz-style End-of-Over divider banners
  const overSummaryMap = new Map<string, typeof activeInn.overSummaries[number]>();
  for (const inn of scorecard.innings) {
    for (const ov of inn.overSummaries) {
      overSummaryMap.set(`${inn.innings}-${ov.overNumber}`, ov);
    }
  }

  // Projected score for 1st innings
  const projectedScore =
    scorecard.currentInnings === 1 && cs.runRate > 0 && cs.legalBalls >= 6
      ? Math.round(cs.runRate * scorecard.totalOvers)
      : null;

  const wsBadgeProps = {
    LIVE: { label: 'Connected', color: '#065F46', bg: '#D1FAE5', icon: <Wifi size={13} /> },
    REPLAYING: { label: 'SYNCING...', color: '#1E40AF', bg: '#DBEAFE', icon: <Radio size={13} /> },
    RECONNECTING: { label: 'RECONNECTING', color: '#92400E', bg: '#FEF3C7', icon: <WifiOff size={13} /> },
    CONNECTING: { label: 'CONNECTING', color: '#334155', bg: '#E2E8F0', icon: <Radio size={13} /> },
    OFFLINE: { label: 'OFFLINE', color: '#991B1B', bg: '#FEE2E2', icon: <WifiOff size={13} /> },
  }[wsStatus];

  return (
    <Stack spacing={3} sx={{ pb: { xs: 9, lg: 0 } }}>
      {cached && <Alert severity="warning">Offline scorecard from your last visit. Reconnecting…</Alert>}
      <Box role="status" sx={{ position: 'absolute', width: '1px', height: '1px', clipPath: 'inset(50%)', overflow: 'hidden' }}>
        {scorecard.battingTeam} {cs.runs} for {cs.wickets} after {cs.overs} overs
      </Box>
      {/* Stadium Broadcast Scoreboard Header */}
      <Box
        className="stadium-hero"
        sx={{
          borderRadius: 4,
          p: { xs: 1.5, md: 3.5 },
          color: '#FFFFFF',
          boxShadow: '0 18px 40px rgba(6, 14, 26, 0.2)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {/* Top Metadata Row */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            {scorecard.status === 'LIVE' ? (
              <Chip
                size="small"
                icon={<span className="live-dot-bright" style={{ marginLeft: 8 }} />}
                label="LIVE"
                sx={{
                  bgcolor: 'rgba(225, 29, 72, 0.25)',
                  color: '#FECDD3',
                  border: '1px solid rgba(251, 113, 133, 0.45)',
                  fontWeight: 800,
                  height: 24,
                }}
              />
            ) : (
              <Chip size="small" label={scorecard.status} sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#FFF', height: 24 }} />
            )}
            <Chip
              size="small"
              label={`${scorecard.matchId === 'demo' ? 'Demo' : scorecard.matchFormat} • ${scorecard.totalOvers} Overs • ${
                scorecard.dataSource === 'LIVE_API' ? 'CricketData.org' : 'Simulated'
              }`}
              sx={{
                bgcolor: scorecard.dataSource === 'LIVE_API' ? 'rgba(16, 217, 168, 0.2)' : 'rgba(255,255,255,0.1)',
                color: scorecard.dataSource === 'LIVE_API' ? '#5EEAD4' : 'rgba(255,255,255,0.88)',
                height: 24,
              }}
            />
            {scorecard.lastSyncedAt && (
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.68)' }}>
                Synced {formatTime(scorecard.lastSyncedAt)}
              </Typography>
            )}
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Chip
              size="small"
              clickable
              onClick={toggleWicketAlerts}
              icon={wicketAlertsEnabled ? <Bell size={13} /> : <BellOff size={13} />}
              label={wicketAlertsEnabled ? 'Wicket Alerts ON' : 'Wicket Alerts'}
              aria-label="Toggle wicket push notifications"
              sx={{
                bgcolor: wicketAlertsEnabled ? 'rgba(16, 217, 168, 0.25)' : 'rgba(255,255,255,0.12)',
                color: wicketAlertsEnabled ? '#5EEAD4' : 'rgba(255,255,255,0.85)',
                border: wicketAlertsEnabled ? '1px solid rgba(16, 217, 168, 0.45)' : '1px solid rgba(255,255,255,0.16)',
                fontWeight: 700,
                fontSize: '0.7rem',
                height: 24,
                '& .MuiChip-icon': { color: wicketAlertsEnabled ? '#5EEAD4' : 'rgba(255,255,255,0.75)' },
              }}
            />
            <Chip
              size="small"
              icon={wsBadgeProps.icon}
              label={`${wsBadgeProps.label} • Seq #${lastSequence}`}
              sx={{
                bgcolor: wsBadgeProps.bg,
                color: wsBadgeProps.color,
                fontWeight: 800,
                fontSize: '0.7rem',
                height: 24,
                '& .MuiChip-icon': { color: wsBadgeProps.color },
              }}
            />
          </Stack>
        </Stack>

        <Typography variant="subtitle1" sx={{ color: 'rgba(255,255,255,0.78)', fontWeight: 600, mb: 0.5 }}>
          {scorecard.title}
        </Typography>
        <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}>
          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ color: 'rgba(255,255,255,0.6)' }}>
            <MapPin size={13} />
            <Typography variant="caption">{scorecard.venue}</Typography>
          </Stack>
          {scorecard.tossText && (
            <Chip
              size="small"
              icon={<Coins size={13} />}
              label={scorecard.tossText}
              sx={{
                height: 23,
                bgcolor: 'rgba(245, 158, 11, 0.18)',
                color: '#FDE68A',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                fontSize: '0.72rem',
                fontWeight: 700,
                '& .MuiChip-icon': { color: '#FDE68A' },
              }}
            />
          )}
        </Stack>

        {/* Main Score Row (or Team vs Team header for Upcoming matches) */}
        {scorecard.status === 'UPCOMING' && match ? (
          <Stack spacing={2}>
            <Stack direction="row" spacing={2.5} alignItems="center" flexWrap="wrap">
              {[match.teamA, match.teamB].map((team, idx) => (
                <React.Fragment key={team.name}>
                  {idx === 1 && (
                    <Typography variant="h6" sx={{ color: 'rgba(255,255,255,0.4)', fontWeight: 800 }}>
                      vs
                    </Typography>
                  )}
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar
                      src={team.img || undefined}
                      sx={{
                        width: 48,
                        height: 48,
                        bgcolor: team.color || BRAND_COLORS.navySoft,
                        fontWeight: 800,
                        border: '2px solid rgba(255,255,255,0.2)',
                      }}
                    >
                      {team.shortName}
                    </Avatar>
                    <Box>
                      <Typography variant="h4" sx={{ fontWeight: 800, fontSize: { xs: '1.35rem', md: '1.85rem' }, lineHeight: 1.1 }}>
                        {team.name}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)' }}>
                        {team.players?.length || 0} players in squad
                      </Typography>
                    </Box>
                  </Stack>
                </React.Fragment>
              ))}
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ color: '#5EEAD4' }}>
              <Calendar size={15} />
              <Typography variant="body2" fontWeight={700}>
                Scheduled: {formatMatchDate(match.scheduledAt)} — Match yet to start
              </Typography>
            </Stack>
          </Stack>
        ) : (
        <Grid2 container spacing={2.5} alignItems="center">
          <Grid2 size={{ xs: 12, md: 7 }}>
            <Stack direction="row" spacing={2} alignItems="baseline" flexWrap="wrap">
              <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: '-0.02em' }}>
                {scorecard.battingTeam}
              </Typography>
              <Typography
                variant="h2"
                className="tabular-nums"
                sx={{ fontWeight: 800, color: BRAND_COLORS.greenGlow, fontSize: { xs: '2rem', sm: '2.6rem', md: '3.2rem' }, lineHeight: 1 }}
              >
                {cs.runs}/{cs.wickets}
              </Typography>
              <Typography variant="h6" className="tabular-nums" sx={{ color: 'rgba(255,255,255,0.78)', fontWeight: 600 }}>
                ({cs.overs} ov)
              </Typography>
            </Stack>

            {scorecard.inningsSummary['1'] && scorecard.currentInnings === 2 && (
              <Typography variant="body2" className="tabular-nums" sx={{ color: 'rgba(255,255,255,0.75)', mt: 0.75 }}>
                1st Inn: <strong>{scorecard.inningsSummary['1'].battingTeam}</strong>{' '}
                {scorecard.inningsSummary['1'].runs}/{scorecard.inningsSummary['1'].wickets} (
                {scorecard.inningsSummary['1'].overs}) • Target: <strong style={{ color: '#FDE68A' }}>{scorecard.target}</strong>
              </Typography>
            )}

            {scorecard.result && (
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 1 }}>
                <Trophy size={16} color="#FCD34D" />
                <Typography variant="subtitle2" sx={{ color: '#FCD34D', fontWeight: 800 }}>
                  {scorecard.result}
                </Typography>
              </Stack>
            )}
          </Grid2>

          {/* Broadcast Stat Tiles */}
          <Grid2 size={{ xs: 12, md: 5 }}>
            <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap justifyContent={{ md: 'flex-end' }}>
              {[
                { label: 'CRR', value: cs.runRate.toFixed(2) },
                ...(cs.requiredRunRate !== null && cs.target
                  ? [
                      { label: 'RRR', value: cs.requiredRunRate.toFixed(2) },
                      { label: 'Need', value: `${cs.runsRequired ?? 0} (${cs.ballsRemaining ?? 0}b)` },
                    ]
                  : projectedScore !== null
                  ? [{ label: 'Proj. Score', value: `${projectedScore}` }]
                  : []),
                { label: 'Innings', value: `${scorecard.currentInnings} / 2` },
              ].map((stat) => (
                <Box
                  key={stat.label}
                  sx={{
                    px: 2,
                    py: 1.15,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    backdropFilter: 'blur(6px)',
                    minWidth: { xs: 0, sm: 84 },
                    flex: { xs: 1, sm: "initial" },
                    paddingInline: { xs: 0.8, sm: 2 },
                  }}
                >
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block' }}>
                    {stat.label}
                  </Typography>
                  <Typography variant="h6" className="tabular-nums" sx={{ fontWeight: 800, fontSize: {xs: '0.9rem', sm: '1.2rem'}, lineHeight: 1.2 }}>
                    {stat.value}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Grid2>
        </Grid2>
        )}

        {/* Side-by-Side Live Batters vs Bowler Panel */}
        {(scorecard.striker || scorecard.nonStriker || scorecard.currentBowler) && (
          <Grid2 container spacing={2} sx={{ mt: 2.5, pt: 2.25, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
            {/* Left: Batters at the crease (score, balls, 4s, 6s, SR, striker *) */}
            <Grid2 size={{ xs: 12, md: 7 }}>
              <Box
                sx={{
                  borderRadius: '12px',
                  overflow: 'hidden',
                  bgcolor: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  height: '100%',
                }}
              >
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ px: 2, py: 0.8, bgcolor: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
                >
                  <Typography variant="caption" sx={{ color: '#5EEAD4', fontWeight: 800, letterSpacing: '0.07em', fontSize: '0.67rem' }}>
                    BATTERS
                  </Typography>
                  <Stack direction="row" spacing={{ xs: 1.25, sm: 2.5 }} sx={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.67rem', fontWeight: 700 }}>
                    <Typography variant="caption" sx={{ minWidth: 52, textAlign: 'right', fontSize: '0.67rem', fontWeight: 700 }}>R (B)</Typography>
                    <Typography variant="caption" sx={{ minWidth: 22, textAlign: 'right', fontSize: '0.67rem', fontWeight: 700, display: { xs: 'none', sm: 'block' } }}>4s</Typography>
                    <Typography variant="caption" sx={{ minWidth: 22, textAlign: 'right', fontSize: '0.67rem', fontWeight: 700, display: { xs: 'none', sm: 'block' } }}>6s</Typography>
                    <Typography variant="caption" sx={{ minWidth: 42, textAlign: 'right', fontSize: '0.67rem', fontWeight: 700 }}>SR</Typography>
                  </Stack>
                </Stack>

                {[
                  { name: scorecard.striker, stat: strikerStat, isStriker: true },
                  { name: scorecard.nonStriker, stat: nonStrikerStat, isStriker: false },
                ]
                  .filter((p) => Boolean(p.name))
                  .map((p, idx) => (
                    <Stack
                      key={`${p.name}-${idx}`}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{
                        px: 2,
                        py: 1.05,
                        bgcolor: p.isStriker ? 'rgba(16, 217, 168, 0.12)' : 'transparent',
                        borderTop: idx > 0 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0, pr: 1 }}>
                        <Box
                          sx={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            bgcolor: p.isStriker ? BRAND_COLORS.greenGlow : 'rgba(255,255,255,0.22)',
                            flexShrink: 0,
                          }}
                        />
                        <Typography variant="body2" noWrap sx={{ fontWeight: p.isStriker ? 800 : 600, color: p.isStriker ? '#FFFFFF' : 'rgba(255,255,255,0.82)' }}>
                          {p.name}
                          {p.isStriker && (
                            <Box component="span" sx={{ color: BRAND_COLORS.greenGlow, fontWeight: 900, ml: 0.4 }}>
                              *
                            </Box>
                          )}
                        </Typography>
                      </Stack>
                      <Stack direction="row" spacing={{ xs: 1.25, sm: 2.5 }} alignItems="baseline" className="tabular-nums" sx={{ flexShrink: 0 }}>
                        <Typography variant="body2" sx={{ minWidth: 52, textAlign: 'right', fontWeight: 800, color: p.isStriker ? BRAND_COLORS.greenGlow : '#FFFFFF' }}>
                          {p.stat ? `${p.stat.runs} (${p.stat.balls})` : '0 (0)'}
                        </Typography>
                        <Typography variant="caption" sx={{ minWidth: 22, textAlign: 'right', color: 'rgba(255,255,255,0.75)', display: { xs: 'none', sm: 'block' } }}>
                          {p.stat ? p.stat.fours : 0}
                        </Typography>
                        <Typography variant="caption" sx={{ minWidth: 22, textAlign: 'right', color: 'rgba(255,255,255,0.75)', display: { xs: 'none', sm: 'block' } }}>
                          {p.stat ? p.stat.sixes : 0}
                        </Typography>
                        <Typography variant="caption" sx={{ minWidth: 42, textAlign: 'right', color: 'rgba(255,255,255,0.82)', fontWeight: 600 }}>
                          {p.stat ? p.stat.strikeRate.toFixed(1) : '0.0'}
                        </Typography>
                      </Stack>
                    </Stack>
                  ))}
              </Box>
            </Grid2>

            {/* Right: Current Bowler & Bowling Figures side-by-side */}
            <Grid2 size={{ xs: 12, md: 5 }}>
              <Box
                sx={{
                  borderRadius: '12px',
                  overflow: 'hidden',
                  bgcolor: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ px: 2, py: 0.8, bgcolor: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
                >
                  <Typography variant="caption" sx={{ color: '#FDE68A', fontWeight: 800, letterSpacing: '0.07em', fontSize: '0.67rem' }}>
                    BOWLER
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.67rem', fontWeight: 700 }}>
                    O • M • R • W • ECON
                  </Typography>
                </Stack>

                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.25} sx={{ px: 2, py: 1.5, flex: 1 }}>
                  <Box sx={{ minWidth: 0, pr: 1 }}>
                    <Typography variant="body1" fontWeight={800} noWrap sx={{ color: '#FFFFFF' }}>
                      {scorecard.currentBowler || 'Not set'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.62)' }}>
                      Current Spell
                    </Typography>
                  </Box>
                  {bowlerStat ? (
                    <Stack direction="row" spacing={1.5} className="tabular-nums" alignItems="center" sx={{ flexShrink: 0 }}>
                      {[
                        { label: 'O', value: bowlerStat.overs },
                        { label: 'M', value: bowlerStat.maidens },
                        { label: 'R', value: bowlerStat.runs },
                        { label: 'W', value: bowlerStat.wickets, accent: '#FB7185' },
                        { label: 'EC', value: bowlerStat.economy.toFixed(1) },
                      ].map((s) => (
                        <Box key={s.label} sx={{ textAlign: 'center', minWidth: 26 }}>
                          <Typography variant="body2" fontWeight={800} sx={{ color: s.accent || '#FFFFFF', lineHeight: 1.1 }}>
                            {s.value}
                          </Typography>
                          <Typography variant="caption" sx={{ fontSize: '0.58rem', color: 'rgba(255,255,255,0.5)' }}>
                            {s.label}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>
                      0.0 ov • 0/0
                    </Typography>
                  )}
                </Stack>
              </Box>
            </Grid2>
          </Grid2>
        )}
      </Box>

      {/* Current Over Bar */}
      {scorecard.lastSixDeliveries.length > 0 && (
        <Paper variant="outlined" sx={{ px: 2.5, py: 1.6, borderRadius: 3, bgcolor: '#FFFFFF' }}>
          <CurrentOverBar balls={scorecard.lastSixDeliveries} title="Recent deliveries" />
        </Paper>
      )}

      {/* G2: AI Innings Summary Highlights */}
      {Object.keys(inningsHighlights).length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            p: 2.25,
            borderRadius: 3,
            bgcolor: '#F0FDF9',
            borderColor: '#99F6E4',
          }}
        >
          <Stack spacing={1.5}>
            {Object.keys(inningsHighlights)
              .sort()
              .map((key) => {
                const h = inningsHighlights[key];
                return (
                  <Box key={key}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                      <Sparkles size={15} color={BRAND_COLORS.green} />
                      <Typography variant="subtitle2" fontWeight={800} color={BRAND_COLORS.navy}>
                        Innings {h.innings} AI Summary — {h.battingTeam}
                      </Typography>
                      <Chip size="small" label={h.provider} sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
                    </Stack>
                    <Stack component="ul" spacing={0.4} sx={{ m: 0, pl: 2.5 }}>
                      {h.highlights.map((line, i) => (
                        <Typography key={i} component="li" variant="body2" color="text.secondary">
                          {line}
                        </Typography>
                      ))}
                    </Stack>
                  </Box>
                );
              })}
          </Stack>
        </Paper>
      )}

      {/* Main Content Grid */}
      <Grid2 container spacing={3}>
        <Grid2 size={{ xs: 12, lg: 8 }}>
          <Paper variant="outlined" sx={{ borderRadius: '12px', overflow: 'hidden', mb: 2.5 }}>
            <Tabs
              value={tab}
              onChange={(_, v) => setTab(v as MatchTabKey)}
              variant="scrollable"
              aria-label="Match centre"
              allowScrollButtonsMobile
              scrollButtons="auto"
              sx={{ px: 1, bgcolor: '#FFFFFF' }}
            >
              <Tab value="live" icon={<Radio size={15} />} iconPosition="start" label="Commentary" />
              <Tab value="scorecard" icon={<ClipboardList size={15} />} iconPosition="start" label="Scorecard" />
              <Tab
                value="chat"
                icon={<MessageSquare size={15} />}
                iconPosition="start"
                label={chats.length > 0 ? `Chat (${chats.length})` : 'Chat'}
                sx={{ display: { lg: 'none' } }}
              />
              <Tab value="predictions" icon={<Target size={15} />} iconPosition="start" label="Predictions" />
              <Tab value="ai" icon={<Bot size={15} />} iconPosition="start" label="Ask the match" />
              <Tab value="leaders" icon={<Trophy size={15} />} iconPosition="start" label="Leaderboard" />
              <Tab value="overs" icon={<Layers size={15} />} iconPosition="start" label="Overs" />
              <Tab value="charts" icon={<BarChart3 size={15} />} iconPosition="start" label="Analytics" />
              <Tab value="squads" icon={<Users size={15} />} iconPosition="start" label="Squads" />
              <Tab value="info" icon={<Info size={15} />} iconPosition="start" label="Info" />
            </Tabs>
          </Paper>

          {/* INFO TAB */}
          {tab === 'info' && match && (
            <MatchInfoPanel match={match} scorecard={scorecard} />
          )}

          {/* SQUADS TAB */}
          {tab === 'squads' && match && (
            <SquadsPanel match={match} scorecard={scorecard} />
          )}

          {/* OVERS TAB */}
          {tab === 'overs' && (
            <Stack spacing={2}>
              {scorecard.innings.length > 1 && (
                <Tabs value={inningsTab} onChange={(_, v) => setInningsTab(v)}>
                  {scorecard.innings.map((inn, i) => (
                    <Tab key={inn.innings} label={`${inn.battingTeam} (${inn.runs}/${inn.wickets})`} value={i} />
                  ))}
                </Tabs>
              )}
              <OversBreakdownPanel innings={selectedInn} />
            </Stack>
          )}

          {/* LIVE: Cricbuzz-style Ball-by-Ball Commentary with End-of-Over Summary Banners */}
          {tab === 'live' && (
            <Stack spacing={1.5}>
              {ballsNewestFirst.length === 0 ? (
                <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    {scorecard.dataSource === 'LIVE_API'
                      ? 'This CricketData.org match is synced at scorecard level. Open the Scorecard tab for full batting and bowling tables.'
                      : 'No deliveries bowled yet. Once the admin starts simulating, ball-by-ball commentary will stream here live.'}
                  </Typography>
                </Paper>
              ) : (
                ballsNewestFirst.map((b, idx) => {
                  const comm = commentaryMap.get(b.sequenceNumber);
                  const badgeLabel =
                    b.wicket?.isWicket
                      ? 'W'
                      : b.extras.type === 'WIDE'
                      ? 'WD'
                      : b.extras.type === 'NO_BALL'
                      ? 'NB'
                      : b.extras.type === 'BYE'
                      ? `B${b.extras.runs}`
                      : b.extras.type === 'LEG_BYE'
                      ? `LB${b.extras.runs}`
                      : String(b.runs);

                  const ovSummary = overSummaryMap.get(`${b.innings}-${b.overNumber}`);
                  const prevBall = idx > 0 ? ballsNewestFirst[idx - 1] : null;
                  const showEndOfOverBanner =
                    ovSummary?.isComplete &&
                    (!prevBall || prevBall.overNumber !== b.overNumber || prevBall.innings !== b.innings);

                  return (
                    <React.Fragment key={b.sequenceNumber}>
                      {showEndOfOverBanner && ovSummary && (
                        <Paper
                          elevation={0}
                          sx={{
                            px: 2.25,
                            py: 1.25,
                            borderRadius: 2.5,
                            bgcolor: BRAND_COLORS.navy,
                            color: '#FFFFFF',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 1,
                          }}
                        >
                          <Stack direction="row" spacing={1.5} alignItems="center">
                            <Chip
                              size="small"
                              label={`OVER ${ovSummary.overNumber}`}
                              sx={{ bgcolor: BRAND_COLORS.greenLight, color: BRAND_COLORS.navyDark, fontWeight: 800, height: 22 }}
                            />
                            <Typography variant="body2" fontWeight={700} className="tabular-nums">
                              {ovSummary.runs} run{ovSummary.runs === 1 ? '' : 's'}
                              {ovSummary.wickets > 0 ? ` • ${ovSummary.wickets} wkt` : ''}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.68)' }}>
                              Bowler: {ovSummary.bowler}
                            </Typography>
                          </Stack>
                          <Typography variant="subtitle2" className="tabular-nums" sx={{ color: '#5EEAD4', fontWeight: 800 }}>
                            Total: {ovSummary.cumulativeRuns}
                          </Typography>
                        </Paper>
                      )}

                      <Paper
                        variant="outlined"
                        className="animate-in"
                        sx={{
                          p: 2,
                          borderRadius: 3,
                          bgcolor: '#FFFFFF',
                          borderLeft: b.wicket?.isWicket
                            ? `4px solid ${BRAND_COLORS.wicketRed}`
                            : b.deliveryType === 'SIX'
                            ? `4px solid ${BRAND_COLORS.sixPurple}`
                            : b.deliveryType === 'FOUR'
                            ? `4px solid ${BRAND_COLORS.fourBlue}`
                            : `1px solid ${BRAND_COLORS.border}`,
                        }}
                      >
                        <Stack direction="row" spacing={2} alignItems="flex-start">
                          <Stack alignItems="center" spacing={0.5} sx={{ minWidth: 46 }}>
                            <BallPill
                              ball={{
                                sequenceNumber: b.sequenceNumber,
                                label: badgeLabel,
                                displayOver: b.displayOver,
                                totalRuns: b.totalRuns,
                                isLegal: b.isLegal,
                                isWicket: Boolean(b.wicket?.isWicket),
                                deliveryType: b.deliveryType,
                              }}
                              size={36}
                            />
                            <Typography variant="caption" className="tabular-nums" fontWeight={800} color="text.secondary">
                              {b.displayOver}
                            </Typography>
                          </Stack>

                          <Box sx={{ flex: 1 }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={0.5}>
                              <Typography variant="subtitle2" fontWeight={700}>
                                {b.bowler} to {b.batsman} —{' '}
                                <span style={{ color: b.wicket?.isWicket ? BRAND_COLORS.wicketRed : BRAND_COLORS.green }}>
                                  {b.deliveryType}
                                </span>{' '}
                                ({b.totalRuns} run{b.totalRuns === 1 ? '' : 's'})
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                Inn {b.innings} • {formatTime(b.timestamp)}
                              </Typography>
                            </Stack>

                            {b.wicket?.isWicket && (
                              <Chip
                                size="small"
                                label={`WICKET: ${b.wicket.playerOut} (${b.wicket.dismissalType})`}
                                sx={{ mt: 0.6, height: 22, bgcolor: '#FFF1F2', color: BRAND_COLORS.wicketDark, fontSize: '0.7rem' }}
                              />
                            )}

                            {comm ? (
                              <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 0.75 }}>
                                <Sparkles size={13} color={BRAND_COLORS.green} style={{ marginTop: 3, flexShrink: 0 }} />
                                <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                                  {comm.text}
                                </Typography>
                              </Stack>
                            ) : (
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, fontStyle: 'italic' }}>
                                Generating AI commentary...
                              </Typography>
                            )}
                          </Box>
                        </Stack>
                      </Paper>
                    </React.Fragment>
                  );
                })
              )}
            </Stack>
          )}

          {/* SCORECARD TAB */}
          {tab === 'scorecard' && (
            <Stack spacing={2}>
              {scorecard.innings.length > 1 && (
                <Tabs value={inningsTab} onChange={(_, v) => setInningsTab(v)}>
                  {scorecard.innings.map((inn, i) => (
                    <Tab key={inn.innings} label={`${inn.battingTeam} (${inn.runs}/${inn.wickets})`} value={i} />
                  ))}
                </Tabs>
              )}
              <ScorecardTables
                innings={selectedInn}
                striker={selectedInn.innings === scorecard.currentInnings ? scorecard.striker : null}
                nonStriker={selectedInn.innings === scorecard.currentInnings ? scorecard.nonStriker : null}
                currentBowler={selectedInn.innings === scorecard.currentInnings ? scorecard.currentBowler : null}
              />
            </Stack>
          )}

          {/* CHARTS TAB */}
          {tab === 'charts' && <OverCharts innings={selectedInn} />}

          {/* PREDICTIONS TAB */}
          {tab === 'predictions' && (
            <OverPredictionPanel
              scorecard={scorecard}
              predictions={predictions}
              onSubmitted={(p) => setPredictions((prev) => [p, ...prev])}
            />
          )}

          {tab === 'leaders' && (
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Typography variant="h6">Match leaderboard</Typography>
              <Typography variant="body2" color="text.secondary" mb={2}>
                Points across all rounds of this match. Exact picks earn 10 points, adjacent picks earn 3.
              </Typography>
              {leaderError ? <Alert severity="error">Could not load rankings.</Alert> :
                !leaders ? <Skeleton height={70} /> :
                !leaders.length ? <Alert severity="info">Make the first prediction to join the board.</Alert> :
                leaders.map(row => (
                  <Stack key={row.userId} direction="row" spacing={2} py={1.5} borderTop="1px solid #e2e8f0">
                    <strong>#{row.rank}</strong>
                    <Typography noWrap sx={{ flex: 1 }}>{row.username}</Typography>
                    <strong>{row.totalPoints} pts</strong>
                  </Stack>
                ))}
            </Paper>
          )}

          {/* ASK AI TAB */}
          {tab === 'ai' && <AskAIPanel matchId={scorecard.matchId} matchTitle={scorecard.title} height={500} />}

          {/* MOBILE CHAT TAB */}
          {tab === 'chat' && (
            <FanChatPanel
              matchId={scorecard.matchId}
              messages={chats}
              onMessageSent={(m) => setChats((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))}
              height={480}
            />
          )}
        </Grid2>

        {/* Right Sidebar (Desktop): Live Fan Chat */}
        <Grid2 size={{ xs: 12, lg: 4 }} sx={{ display: { xs: 'none', lg: 'block' } }}>
          <Stack spacing={2.5} sx={{ position: 'sticky', top: 84 }}>
            <FanChatPanel
              matchId={scorecard.matchId}
              messages={chats}
              onMessageSent={(m) => setChats((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))}
              height={560}
            />
          </Stack>
        </Grid2>
      </Grid2>

      {/* Mobile Floating Chat Button — always visible on phones/tablets */}
      {tab !== 'chat' && !chatDrawerOpen && (
        <Fab
          color="primary"
          aria-label="Open Live Fan Chat"
          onClick={() => setChatDrawerOpen(true)}
          sx={{
            display: { xs: 'inline-flex', lg: 'none' },
            position: 'fixed',
            right: 18,
            bottom: 'calc(18px + env(safe-area-inset-bottom))',
            zIndex: 1200,
            bgcolor: BRAND_COLORS.green,
            color: '#FFFFFF',
            boxShadow: '0 10px 26px rgba(0, 146, 112, 0.42)',
            '&:hover': { bgcolor: '#00755A' },
          }}
        >
          <Badge
            badgeContent={chats.length}
            max={99}
            color="error"
            sx={{ '& .MuiBadge-badge': { fontWeight: 800, fontSize: '0.68rem' } }}
          >
            <MessageSquare size={22} />
          </Badge>
        </Fab>
      )}

      {/* Mobile Live Fan Chat Bottom Sheet */}
      <Drawer
        anchor="bottom"
        open={chatDrawerOpen}
        onClose={() => setChatDrawerOpen(false)}
        sx={{ display: { xs: 'block', lg: 'none' } }}
        PaperProps={{
          sx: {
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            maxHeight: '82vh',
            overflow: 'hidden',
            pb: 'env(safe-area-inset-bottom)',
          },
        }}
      >
        <FanChatPanel
          matchId={scorecard.matchId}
          messages={chats}
          onMessageSent={(m) => setChats((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))}
          height="76vh"
          onClose={() => setChatDrawerOpen(false)}
        />
      </Drawer>
    </Stack>
  );
};
