import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  Divider,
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
  Bot,
  ClipboardList,
  MapPin,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useParams } from 'react-router-dom';
import { AskAIPanel } from '../components/AskAIPanel';
import { BallPill, CurrentOverBar } from '../components/BallIndicator';
import { FanChatPanel } from '../components/FanChatPanel';
import { OverCharts } from '../components/OverCharts';
import { OverPredictionPanel } from '../components/OverPredictionPanel';
import { ScorecardTables } from '../components/ScorecardTables';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { useMatchWebSocket } from '../hooks/useMatchWebSocket';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type {
  BallRecord,
  ChatMessage,
  CommentaryItem,
  PredictionItem,
  Scorecard,
} from '../types';
import { formatTime } from '../utils/formatters';

export const MatchCentrePage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();
  const { isAuthenticated, refreshUser } = useAuth();
  const { notify } = useNotification();

  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [commentary, setCommentary] = useState<CommentaryItem[]>([]);
  const [chats, setChats] = useState<ChatMessage[]>([]);
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [inningsTab, setInningsTab] = useState(0);

  const loadPredictions = useCallback(async () => {
    if (!matchId || !isAuthenticated) return;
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
      try {
        const [scRes, bRes, cRes, chRes] = await Promise.all([
          api.get<Scorecard>(`/api/matches/${matchId}/scorecard`),
          api.get<BallRecord[]>(`/api/matches/${matchId}/balls`),
          api.get<CommentaryItem[]>(`/api/matches/${matchId}/commentary?limit=120`),
          api.get<ChatMessage[]>(`/api/matches/${matchId}/chat`),
        ]);
        if (!active) return;
        setScorecard(scRes.data);
        setInningsTab(Math.max(0, scRes.data.innings.length - 1));
        setBalls(bRes.data);
        setCommentary(cRes.data);
        setChats(chRes.data);
      } catch (err) {
        if (!active) return;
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

  useEffect(() => {
    loadPredictions();
  }, [loadPredictions]);

  const { status: wsStatus, lastSequence } = useMatchWebSocket({
    matchId,
    initialSequence: scorecard?.lastSequenceNumber ?? 0,
    enabled: Boolean(matchId && !loading && scorecard),
    onBall: (payload, replayed) => {
      setBalls((prev) => {
        if (prev.some((b) => b.sequenceNumber === payload.ball.sequenceNumber)) return prev;
        return [...prev, payload.ball].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      });
      if (payload.scorecard) {
        setScorecard(payload.scorecard);
        setInningsTab(Math.max(0, payload.scorecard.innings.length - 1));
      }
      if (payload.predictionsScored && payload.predictionsScored.scoredCount > 0) {
        loadPredictions();
        refreshUser();
      }
      if (!replayed && payload.ball.wicket?.isWicket) {
        notify(`WICKET! ${payload.ball.wicket.playerOut} dismissed!`, 'error');
      } else if (!replayed && payload.ball.deliveryType === 'SIX') {
        notify(`SIX! ${payload.ball.batsman} clears the ropes!`, 'info');
      }
    },
    onCommentary: (item) => {
      setCommentary((prev) => {
        if (prev.some((c) => c.sequenceNumber === item.sequenceNumber)) return prev;
        return [item, ...prev].sort((a, b) => b.sequenceNumber - a.sequenceNumber);
      });
    },
    onChat: (msg) => {
      setChats((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    },
    onMatchStatus: (_summary, updatedScorecard) => {
      if (updatedScorecard) {
        setScorecard(updatedScorecard);
      } else {
        api.get<Scorecard>(`/api/matches/${matchId}/scorecard`).then(({ data }) => setScorecard(data));
      }
    },
    onPredictionScored: (data) => {
      loadPredictions();
      refreshUser();
      notify(`Over ${data.overNumber} finished (${data.actualRuns} runs) — predictions scored!`, 'success');
    },
  });

  if (loading) {
    return (
      <Stack spacing={2.5}>
        <Skeleton variant="rounded" height={200} sx={{ borderRadius: 4 }} />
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
  const ballsNewestFirst = [...balls].sort((a, b) => b.sequenceNumber - a.sequenceNumber);

  const wsBadgeProps = {
    LIVE: { label: 'WS LIVE', color: '#065F46', bg: '#D1FAE5', icon: <Wifi size={13} /> },
    REPLAYING: { label: 'SYNCING...', color: '#1E40AF', bg: '#DBEAFE', icon: <Radio size={13} /> },
    RECONNECTING: { label: 'RECONNECTING', color: '#92400E', bg: '#FEF3C7', icon: <WifiOff size={13} /> },
    CONNECTING: { label: 'CONNECTING', color: '#334155', bg: '#E2E8F0', icon: <Radio size={13} /> },
    OFFLINE: { label: 'OFFLINE', color: '#991B1B', bg: '#FEE2E2', icon: <WifiOff size={13} /> },
  }[wsStatus];

  return (
    <Stack spacing={3}>
      {/* Broadcast Scoreboard Header */}
      <Box
        sx={{
          borderRadius: 4,
          p: { xs: 2.5, md: 3.5 },
          background: `linear-gradient(135deg, ${BRAND_COLORS.navyDark} 0%, ${BRAND_COLORS.navy} 65%, #064E3B 100%)`,
          color: '#FFFFFF',
          boxShadow: '0 12px 30px rgba(7, 17, 32, 0.16)',
        }}
      >
        {/* Top Metadata Row */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            {scorecard.status === 'LIVE' && (
              <Chip
                size="small"
                icon={<span className="live-dot" style={{ marginLeft: 8 }} />}
                label="LIVE"
                sx={{ bgcolor: '#FEE2E2', color: '#B91C1C', fontWeight: 800, height: 24 }}
              />
            )}
            {scorecard.status !== 'LIVE' && (
              <Chip size="small" label={scorecard.status} sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#FFF', height: 24 }} />
            )}
            <Chip
              size="small"
              label={`${scorecard.matchFormat} • ${scorecard.totalOvers} Overs • ${
                scorecard.dataSource === 'LIVE_API' ? 'CricketData.org' : 'Simulated'
              }`}
              sx={{
                bgcolor:
                  scorecard.dataSource === 'LIVE_API'
                    ? 'rgba(0, 179, 134, 0.25)'
                    : 'rgba(255,255,255,0.1)',
                color:
                  scorecard.dataSource === 'LIVE_API'
                    ? '#5EEAD4'
                    : 'rgba(255,255,255,0.88)',
                height: 24,
              }}
            />
            {scorecard.lastSyncedAt && (
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.68)' }}>
                Synced {formatTime(scorecard.lastSyncedAt)}
              </Typography>
            )}
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: 'rgba(255,255,255,0.72)' }}>
              <MapPin size={13} />
              <Typography variant="caption">{scorecard.venue}</Typography>
            </Stack>
          </Stack>

          {/* WebSocket Connection Status + Sequence */}
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip
              size="small"
              icon={wsBadgeProps.icon}
              label={`${wsBadgeProps.label} • Seq #${lastSequence}`}
              sx={{
                bgcolor: wsBadgeProps.bg,
                color: wsBadgeProps.color,
                fontWeight: 700,
                fontSize: '0.72rem',
                height: 24,
                '& .MuiChip-icon': { color: wsBadgeProps.color },
              }}
            />
          </Stack>
        </Stack>

        <Typography variant="h6" sx={{ color: 'rgba(255,255,255,0.82)', fontWeight: 600, mb: 1.5 }}>
          {scorecard.title}
        </Typography>

        {/* Main Score Row */}
        <Grid2 container spacing={2} alignItems="center">
          <Grid2 size={{ xs: 12, md: 7 }}>
            <Stack direction="row" spacing={2} alignItems="baseline" flexWrap="wrap">
              <Typography variant="h3" sx={{ fontWeight: 800, letterSpacing: '-0.02em' }}>
                {scorecard.battingTeam}{' '}
                <span style={{ color: '#5EEAD4' }}>
                  {cs.runs}/{cs.wickets}
                </span>
              </Typography>
              <Typography variant="h6" sx={{ color: 'rgba(255,255,255,0.78)', fontWeight: 600 }}>
                ({cs.overs} ov)
              </Typography>
            </Stack>

            {/* Innings 1 reference during 2nd innings */}
            {scorecard.inningsSummary['1'] && scorecard.currentInnings === 2 && (
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.72)', mt: 0.5 }}>
                1st Inn: {scorecard.inningsSummary['1'].battingTeam}{' '}
                {scorecard.inningsSummary['1'].runs}/{scorecard.inningsSummary['1'].wickets} (
                {scorecard.inningsSummary['1'].overs}) • Target: <strong>{scorecard.target}</strong>
              </Typography>
            )}

            {scorecard.result && (
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 1 }}>
                <Trophy size={16} color="#FCD34D" />
                <Typography variant="subtitle2" sx={{ color: '#FCD34D', fontWeight: 700 }}>
                  {scorecard.result}
                </Typography>
              </Stack>
            )}
          </Grid2>

          <Grid2 size={{ xs: 12, md: 5 }}>
            <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap justifyContent={{ md: 'flex-end' }}>
              {[
                { label: 'CRR', value: cs.runRate.toFixed(2) },
                ...(cs.requiredRunRate !== null && cs.target
                  ? [
                      { label: 'RRR', value: cs.requiredRunRate.toFixed(2) },
                      { label: 'Need', value: `${cs.runsRequired ?? 0} (${cs.ballsRemaining ?? 0}b)` },
                    ]
                  : []),
                { label: 'Innings', value: `${scorecard.currentInnings} / 2` },
              ].map((stat) => (
                <Box
                  key={stat.label}
                  sx={{
                    px: 2,
                    py: 1,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    minWidth: 78,
                  }}
                >
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', display: 'block' }}>
                    {stat.label}
                  </Typography>
                  <Typography variant="subtitle1" fontWeight={800}>
                    {stat.value}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Grid2>
        </Grid2>

        {/* Active Striker / Non-Striker / Bowler Strip */}
        {(scorecard.striker || scorecard.currentBowler) && (
          <Stack
            direction="row"
            spacing={3}
            flexWrap="wrap"
            useFlexGap
            sx={{ mt: 2.25, pt: 2, borderTop: '1px solid rgba(255,255,255,0.12)' }}
          >
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.9)' }}>
              <strong>Striker:</strong> {scorecard.striker || '—'} *
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.75)' }}>
              <strong>Non-Striker:</strong> {scorecard.nonStriker || '—'}
            </Typography>
            <Typography variant="body2" sx={{ color: '#5EEAD4' }}>
              <strong>Bowler:</strong> {scorecard.currentBowler || '—'}
            </Typography>
          </Stack>
        )}
      </Box>

      {/* Current Over Bar */}
      <Paper variant="outlined" sx={{ px: 2.5, py: 1.75, borderRadius: 3 }}>
        <CurrentOverBar balls={scorecard.lastSixDeliveries} title="Last 6 Legal Deliveries" />
      </Paper>

      {/* Main Content Grid */}
      <Grid2 container spacing={3}>
        <Grid2 size={{ xs: 12, lg: 8 }}>
          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', mb: 2.5 }}>
            <Tabs
              value={tab}
              onChange={(_, v) => setTab(v)}
              variant="scrollable"
              scrollButtons="auto"
              sx={{ px: 1, borderBottom: `1px solid ${BRAND_COLORS.border}`, bgcolor: '#FFFFFF' }}
            >
              <Tab icon={<Radio size={15} />} iconPosition="start" label="Commentary" />
              <Tab icon={<ClipboardList size={15} />} iconPosition="start" label="Scorecard" />
              <Tab icon={<BarChart3 size={15} />} iconPosition="start" label="Over Analytics" />
              <Tab icon={<Target size={15} />} iconPosition="start" label="Predictions" />
              <Tab icon={<Bot size={15} />} iconPosition="start" label="Ask AI" />
              <Tab icon={<MessageSquare size={15} />} iconPosition="start" label="Chat" sx={{ display: { lg: 'none' } }} />
            </Tabs>
          </Paper>

          {/* TAB 0: Ball-by-Ball Commentary */}
          {tab === 0 && (
            <Stack spacing={1.5}>
              {ballsNewestFirst.length === 0 ? (
                <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    No deliveries bowled yet. Once the admin starts simulating, ball-by-ball commentary will stream here live.
                  </Typography>
                </Paper>
              ) : (
                ballsNewestFirst.map((b) => {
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

                  return (
                    <Paper
                      key={b.sequenceNumber}
                      variant="outlined"
                      className="animate-in"
                      sx={{
                        p: 2,
                        borderRadius: 3,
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
                          <Typography variant="caption" fontWeight={700} color="text.secondary">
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
                              Inn {b.innings} • #{b.sequenceNumber} • {formatTime(b.timestamp)}
                            </Typography>
                          </Stack>

                          {b.wicket?.isWicket && (
                            <Typography variant="caption" sx={{ color: BRAND_COLORS.wicketRed, fontWeight: 700, display: 'block', mt: 0.25 }}>
                              OUT: {b.wicket.playerOut} ({b.wicket.dismissalType})
                            </Typography>
                          )}

                          {comm ? (
                            <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 0.75 }}>
                              <Sparkles size={13} color={BRAND_COLORS.green} style={{ marginTop: 3, flexShrink: 0 }} />
                              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.45 }}>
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
                  );
                })
              )}
            </Stack>
          )}

          {/* TAB 1: Scorecard */}
          {tab === 1 && (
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
              />
            </Stack>
          )}

          {/* TAB 2: Charts */}
          {tab === 2 && <OverCharts innings={selectedInn} />}

          {/* TAB 3: Predictions */}
          {tab === 3 && (
            <OverPredictionPanel
              scorecard={scorecard}
              predictions={predictions}
              onSubmitted={(p) => setPredictions((prev) => [p, ...prev])}
            />
          )}

          {/* TAB 4: Embedded Ask AI */}
          {tab === 4 && <AskAIPanel matchId={scorecard.matchId} matchTitle={scorecard.title} height={500} />}

          {/* TAB 5: Mobile Fan Chat */}
          {tab === 5 && (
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
              height={540}
            />
          </Stack>
        </Grid2>
      </Grid2>
    </Stack>
  );
};
