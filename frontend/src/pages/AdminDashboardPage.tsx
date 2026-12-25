import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid2,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { CurrentOverBar } from '../components/BallIndicator';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { DismissalType, ExtrasType, MatchFormat, MatchSummary, Scorecard } from '../types';

const DEFAULT_IND_PLAYERS =
  'Rohit Sharma, Virat Kohli, Suryakumar Yadav, Rishabh Pant, Hardik Pandya, Ravindra Jadeja, Axar Patel, Kuldeep Yadav, Jasprit Bumrah, Mohammed Siraj, Arshdeep Singh';
const DEFAULT_AUS_PLAYERS =
  'Travis Head, Mitchell Marsh, Steve Smith, Glenn Maxwell, Marcus Stoinis, Tim David, Josh Inglis, Pat Cummins, Mitchell Starc, Adam Zampa, Josh Hazlewood';

export const AdminDashboardPage: React.FC = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { notify } = useNotification();
  const [tab, setTab] = useState(0);
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedStatus, setFeedStatus] = useState<{
    provider: string;
    dataSourceMode: string;
    configured: boolean;
    syncEnabled: boolean;
    syncIntervalSeconds: number;
    dailyBudget: number;
    hitsUsed: number;
    hitsToday: number | null;
    hitsLimit: number;
    remainingBudget: number;
    lastSyncAt: string | null;
    lastError: string | null;
    syncedMatchCount: number;
  } | null>(null);

  // Simulator controls
  const [runs, setRuns] = useState<number>(0);
  const [extrasType, setExtrasType] = useState<ExtrasType>('NONE');
  const [extrasRuns, setExtrasRuns] = useState<number>(0);
  const [isWicket, setIsWicket] = useState<boolean>(false);
  const [dismissalType, setDismissalType] = useState<DismissalType>('BOWLED');
  const [playerOut, setPlayerOut] = useState<string>('');
  const [fielder, setFielder] = useState<string>('');
  const [newBatter, setNewBatter] = useState<string>('');
  const [wicketDialogOpen, setWicketDialogOpen] = useState<boolean>(false);
  const [wicketRuns, setWicketRuns] = useState<number>(0);
  const [striker, setStriker] = useState<string>('');
  const [nonStriker, setNonStriker] = useState<string>('');
  const [bowler, setBowler] = useState<string>('');

  // Create Match form
  const [newMatch, setNewMatch] = useState({
    teamAName: 'India',
    teamAShort: 'IND',
    teamAColor: '#1E6BFF',
    teamAPlayers: DEFAULT_IND_PLAYERS,
    teamBName: 'Australia',
    teamBShort: 'AUS',
    teamBColor: '#F5B700',
    teamBPlayers: DEFAULT_AUS_PLAYERS,
    venue: 'MCG, Melbourne',
    matchFormat: 'T20' as MatchFormat,
    totalOvers: 20,
    scheduledAt: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
    tossWinner: 'India',
    tossDecision: 'BAT' as 'BAT' | 'FIELD',
  });
  const [simTossWinner, setSimTossWinner] = useState<string>('');
  const [simTossDecision, setSimTossDecision] = useState<'BAT' | 'FIELD'>('BAT');

  const loadMatches = useCallback(async () => {
    try {
      const { data } = await api.get<MatchSummary[]>('/api/matches');
      setMatches(data);
      setSelectedMatchId((prev) => {
        if (prev && data.some((m) => m.id === prev)) return prev;
        const live = data.find((m) => m.status === 'LIVE') || data[0];
        return live ? live.id : '';
      });
    } catch (err) {
      notify(extractErrorMessage(err, 'Failed to load matches.'), 'error');
    }
  }, [notify]);

  const loadScorecard = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const { data } = await api.get<Scorecard>(`/api/matches/${id}/scorecard`);
      setScorecard(data);
      setStriker(data.striker || '');
      setNonStriker(data.nonStriker || '');
      setBowler(data.currentBowler || '');
      setPlayerOut(data.striker || '');
      setSimTossWinner(data.tossWinner || '');
      setSimTossDecision(data.tossDecision === 'BOWL' || data.tossDecision === 'FIELD' ? 'FIELD' : 'BAT');
    } catch {
      // Soft fail
    }
  }, []);

  const loadFeedStatus = useCallback(async () => {
    try {
      const { data } = await api.get('/api/admin/live-feed/status');
      setFeedStatus(data);
    } catch {
      // Ignore soft failure
    }
  }, []);

  useEffect(() => {
    loadMatches();
    loadFeedStatus();
  }, [loadMatches, loadFeedStatus]);

  useEffect(() => {
    if (selectedMatchId) loadScorecard(selectedMatchId);
  }, [selectedMatchId, loadScorecard]);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId);
  const battingTeamObj =
    selectedMatch && scorecard
      ? selectedMatch.teamA.name === scorecard.battingTeam
        ? selectedMatch.teamA
        : selectedMatch.teamB
      : selectedMatch?.teamA;
  const bowlingTeamObj =
    selectedMatch && scorecard
      ? selectedMatch.teamA.name === scorecard.bowlingTeam
        ? selectedMatch.teamA
        : selectedMatch.teamB
      : selectedMatch?.teamB;

  const activeInn = scorecard?.innings?.[scorecard.innings.length - 1];
  const dismissedNames = new Set(
    (activeInn?.batting || []).filter((b) => b.isOut).map((b) => b.name)
  );
  const availableNewBatters = (battingTeamObj?.players || []).filter(
    (p) => !dismissedNames.has(p) && p !== striker && p !== nonStriker
  );

  const needsFielder = (t: DismissalType) =>
    t === 'CAUGHT' || t === 'RUN_OUT' || t === 'STUMPED';

  const formatDismissalPreview = (
    t: DismissalType,
    outName: string,
    fld: string,
    bwl: string
  ) => {
    const p = outName || 'Batter';
    const b = bwl || 'Bowler';
    if (t === 'BOWLED') return `${p} b ${b}`;
    if (t === 'LBW') return `${p} lbw b ${b}`;
    if (t === 'CAUGHT') return fld ? `${p} c ${fld} b ${b}` : `${p} c & b ${b}`;
    if (t === 'STUMPED') return fld ? `${p} st ${fld} b ${b}` : `${p} st b ${b}`;
    if (t === 'HIT_WICKET') return `${p} hit wicket b ${b}`;
    if (t === 'RUN_OUT') return fld ? `${p} run out (${fld})` : `${p} run out`;
    return `${p} out`;
  };

  const handleAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    try {
      await fn();
      notify(successMsg, 'success');
      await loadMatches();
      if (selectedMatchId) await loadScorecard(selectedMatchId);
    } catch (err) {
      notify(extractErrorMessage(err, 'Action failed.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const simulateBall = async (payloadOverride?: Record<string, unknown>) => {
    if (!selectedMatchId) return;
    setBusy(true);
    try {
      const body = payloadOverride || {
        runs,
        extras: {
          type: extrasType,
          runs: extrasType === 'NONE' ? 0 : Math.max(1, extrasRuns),
        },
        wicket: {
          isWicket,
          dismissalType: isWicket ? dismissalType : null,
          playerOut: isWicket ? playerOut || striker : null,
          fielder: isWicket && needsFielder(dismissalType) && fielder ? fielder : null,
        },
        batsman: striker || undefined,
        nonStriker: nonStriker || undefined,
        bowler: bowler || undefined,
        newBatter: isWicket && newBatter ? newBatter : undefined,
      };
      const { data } = await api.post(`/api/admin/matches/${selectedMatchId}/simulate`, body);
      setScorecard(data.scorecard);
      setStriker(data.scorecard.striker || '');
      setNonStriker(data.scorecard.nonStriker || '');
      setBowler(data.scorecard.currentBowler || '');
      setPlayerOut(data.scorecard.striker || '');
      setFielder('');
      setNewBatter('');
      setWicketRuns(0);
      setIsWicket(false);
      setWicketDialogOpen(false);
      setExtrasType('NONE');
      setExtrasRuns(0);
      notify(
        `Seq #${data.ball.sequenceNumber}: ${data.ball.deliveryType} (${data.ball.totalRuns} run${data.ball.totalRuns === 1 ? '' : 's'})` +
          (data.overCompleted ? ' — Over complete!' : ''),
        'success'
      );
      if (data.overCompleted) {
        loadMatches();
      }
    } catch (err) {
      notify(extractErrorMessage(err, 'Delivery simulation failed.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickOutcome = (r: number, ext: ExtrasType = 'NONE', wkt = false) => {
    if (wkt) {
      setPlayerOut(striker || '');
      setFielder('');
      setNewBatter('');
      setWicketRuns(0);
      setWicketDialogOpen(true);
      return;
    }
    simulateBall({
      runs: r,
      extras: { type: ext, runs: ext === 'NONE' ? 0 : 1 },
      wicket: {
        isWicket: false,
        dismissalType: null,
        playerOut: null,
        fielder: null,
      },
      batsman: striker || undefined,
      nonStriker: nonStriker || undefined,
      bowler: bowler || undefined,
    });
  };

  const handleConfirmWicket = () => {
    const allowedRuns = dismissalType === 'RUN_OUT' ? wicketRuns : 0;
    simulateBall({
      runs: allowedRuns,
      extras: { type: 'NONE', runs: 0 },
      wicket: {
        isWicket: true,
        dismissalType,
        playerOut: playerOut || striker || undefined,
        fielder: needsFielder(dismissalType) && fielder ? fielder : null,
      },
      batsman: striker || undefined,
      nonStriker: nonStriker || undefined,
      bowler: bowler || undefined,
      newBatter: newBatter || undefined,
    });
  };

  const handleCreateMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsePlayers = (str: string) =>
      str
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    await handleAction(async () => {
      const { data } = await api.post<MatchSummary>('/api/matches', {
        teamA: {
          name: newMatch.teamAName.trim(),
          shortName: newMatch.teamAShort.trim().toUpperCase(),
          color: newMatch.teamAColor,
          players: parsePlayers(newMatch.teamAPlayers),
        },
        teamB: {
          name: newMatch.teamBName.trim(),
          shortName: newMatch.teamBShort.trim().toUpperCase(),
          color: newMatch.teamBColor,
          players: parsePlayers(newMatch.teamBPlayers),
        },
        venue: newMatch.venue.trim(),
        matchFormat: newMatch.matchFormat,
        totalOvers: Number(newMatch.totalOvers),
        scheduledAt: new Date(newMatch.scheduledAt).toISOString(),
        tossWinner: newMatch.tossWinner || newMatch.teamAName.trim(),
        tossDecision: newMatch.tossDecision,
      });
      setSelectedMatchId(data.id);
      setTab(0);
    }, 'Match created! Ready to start & simulate.');
  };

  const handleUpdatePlayers = () =>
    handleAction(
      () =>
        api.post(`/api/admin/matches/${selectedMatchId}/players`, {
          striker: striker || undefined,
          nonStriker: nonStriker || undefined,
          bowler: bowler || undefined,
        }).then(() => {}),
      'Active batters and bowler updated.'
    );

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <ShieldCheck size={26} color={BRAND_COLORS.gold} />
            <Typography variant="h4" fontWeight={800} color="secondary.main">
              Admin Dashboard &amp; Ball Simulator
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Manage matches, control innings, and simulate real-time deliveries persisted to MongoDB &amp; broadcast via WebSockets.
          </Typography>
        </Box>
      </Stack>

      <Paper variant="outlined" sx={{ borderRadius: 3 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }} variant="scrollable" scrollButtons="auto">
          <Tab icon={<Zap size={16} />} iconPosition="start" label="Live Ball Simulator" />
          <Tab icon={<Plus size={16} />} iconPosition="start" label="Create / Manage Matches" />
          <Tab icon={<RefreshCw size={16} />} iconPosition="start" label="Live Data Feed (CricketData.org)" />
        </Tabs>
      </Paper>

      {/* TAB 0: LIVE SIMULATOR */}
      {tab === 0 && (
        <Grid2 container spacing={3}>
          <Grid2 size={{ xs: 12, lg: 7 }}>
            <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
              <Stack spacing={2.5}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Select Match"
                    value={selectedMatchId}
                    onChange={(e) => setSelectedMatchId(e.target.value)}
                  >
                    {matches.map((m) => (
                      <MenuItem key={m.id} value={m.id}>
                        [{m.status}] {m.title}
                      </MenuItem>
                    ))}
                  </TextField>
                  {selectedMatch && (
                    <Button
                      component={RouterLink}
                      to={`/matches/${selectedMatch.id}`}
                      variant="outlined"
                      endIcon={<ExternalLink size={15} />}
                      sx={{ flexShrink: 0 }}
                    >
                      Open Centre
                    </Button>
                  )}
                </Stack>

                {/* Match Toss & Lifecycle Controls */}
                {selectedMatch && (
                  <Stack spacing={1.5}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
                      <TextField
                        select
                        size="small"
                        label="Toss Winner"
                        value={simTossWinner}
                        onChange={(e) => setSimTossWinner(e.target.value)}
                        sx={{ minWidth: 180 }}
                      >
                        <MenuItem value="">Not decided</MenuItem>
                        <MenuItem value={selectedMatch.teamA.name}>{selectedMatch.teamA.name}</MenuItem>
                        <MenuItem value={selectedMatch.teamB.name}>{selectedMatch.teamB.name}</MenuItem>
                      </TextField>
                      <TextField
                        select
                        size="small"
                        label="Chose To"
                        value={simTossDecision}
                        onChange={(e) => setSimTossDecision(e.target.value as 'BAT' | 'FIELD')}
                        sx={{ minWidth: 130 }}
                      >
                        <MenuItem value="BAT">Bat First</MenuItem>
                        <MenuItem value="FIELD">Field First</MenuItem>
                      </TextField>
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={busy || !simTossWinner}
                        onClick={() =>
                          handleAction(
                            () =>
                              api
                                .put(`/api/matches/${selectedMatchId}`, {
                                  tossWinner: simTossWinner,
                                  tossDecision: simTossDecision,
                                })
                                .then(() => {}),
                            `Toss saved: ${simTossWinner} elected to ${simTossDecision === 'FIELD' ? 'field' : 'bat'}.`
                          )
                        }
                      >
                        Save Toss
                      </Button>
                    </Stack>

                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      {selectedMatch.status !== 'LIVE' && selectedMatch.status !== 'COMPLETED' && (
                        <Button
                          variant="contained"
                          color="primary"
                          startIcon={<Play size={16} />}
                          disabled={busy}
                          onClick={() =>
                            handleAction(
                              () =>
                                api
                                  .post(`/api/admin/matches/${selectedMatchId}/start`, {
                                    tossWinner: simTossWinner || undefined,
                                    tossDecision: simTossWinner ? simTossDecision : undefined,
                                  })
                                  .then(() => {}),
                              'Match started — now LIVE!'
                            )
                          }
                        >
                          Start / Resume
                        </Button>
                      )}
                    {selectedMatch.status === 'LIVE' && (
                      <Button
                        variant="outlined"
                        color="warning"
                        startIcon={<Pause size={16} />}
                        disabled={busy}
                        onClick={() =>
                          handleAction(
                            () => api.post(`/api/admin/matches/${selectedMatchId}/pause`).then(() => {}),
                            'Match paused.'
                          )
                        }
                      >
                        Pause
                      </Button>
                    )}
                    {selectedMatch.status !== 'COMPLETED' && selectedMatch.currentInnings === 1 && (
                      <Button
                        variant="outlined"
                        startIcon={<ArrowRightLeft size={16} />}
                        disabled={busy}
                        onClick={() =>
                          handleAction(
                            () => api.post(`/api/admin/matches/${selectedMatchId}/end-innings`, {}).then(() => {}),
                            '1st innings ended! 2nd innings started.'
                          )
                        }
                      >
                        End Innings
                      </Button>
                    )}
                    {selectedMatch.status !== 'COMPLETED' && (
                      <Button
                        variant="outlined"
                        color="error"
                        startIcon={<CheckCircle2 size={16} />}
                        disabled={busy}
                        onClick={() =>
                          handleAction(
                            () => api.post(`/api/admin/matches/${selectedMatchId}/complete`, {}).then(() => {}),
                            'Match marked COMPLETED.'
                          )
                        }
                      >
                        Complete Match
                      </Button>
                    )}
                    </Stack>
                  </Stack>
                )}

                <Divider />

                {/* Active Striker / Non-Striker / Bowler */}
                <Grid2 container spacing={1.5}>
                  <Grid2 size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Striker"
                      value={striker}
                      onChange={(e) => setStriker(e.target.value)}
                    >
                      {(battingTeamObj?.players || []).map((p) => (
                        <MenuItem key={p} value={p}>{p}</MenuItem>
                      ))}
                    </TextField>
                  </Grid2>
                  <Grid2 size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Non-Striker"
                      value={nonStriker}
                      onChange={(e) => setNonStriker(e.target.value)}
                    >
                      {(battingTeamObj?.players || []).map((p) => (
                        <MenuItem key={p} value={p}>{p}</MenuItem>
                      ))}
                    </TextField>
                  </Grid2>
                  <Grid2 size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Bowler"
                      value={bowler}
                      onChange={(e) => setBowler(e.target.value)}
                    >
                      {(bowlingTeamObj?.players || []).map((p) => (
                        <MenuItem key={p} value={p}>{p}</MenuItem>
                      ))}
                    </TextField>
                  </Grid2>
                </Grid2>
                <Box>
                  <Button size="small" variant="text" onClick={handleUpdatePlayers} disabled={busy || !selectedMatchId}>
                    Save Player Selections
                  </Button>
                </Box>

                {/* Quick Outcome Buttons */}
                <Box>
                  <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', display: 'block', mb: 1 }}>
                    Quick Simulate Delivery
                  </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {[
                    { label: '0 (Dot)', fn: () => handleQuickOutcome(0), color: 'inherit' as const },
                    { label: '1 Run', fn: () => handleQuickOutcome(1), color: 'primary' as const },
                    { label: '2 Runs', fn: () => handleQuickOutcome(2), color: 'primary' as const },
                    { label: '3 Runs', fn: () => handleQuickOutcome(3), color: 'primary' as const },
                    { label: '4 FOUR', fn: () => handleQuickOutcome(4), color: 'info' as const },
                    { label: '6 SIX', fn: () => handleQuickOutcome(6), color: 'secondary' as const },
                    { label: 'WD', fn: () => handleQuickOutcome(0, 'WIDE'), color: 'warning' as const },
                    { label: 'NB', fn: () => handleQuickOutcome(0, 'NO_BALL'), color: 'warning' as const },
                    { label: 'B1', fn: () => handleQuickOutcome(0, 'BYE'), color: 'info' as const },
                    { label: 'LB1', fn: () => handleQuickOutcome(0, 'LEG_BYE'), color: 'info' as const },
                    { label: 'WICKET', fn: () => handleQuickOutcome(0, 'NONE', true), color: 'error' as const },
                  ].map((btn) => (
                    <Button
                      key={btn.label}
                      variant={btn.color === 'inherit' ? 'outlined' : 'contained'}
                      color={btn.color}
                      disabled={busy || selectedMatch?.status !== 'LIVE'}
                      onClick={btn.fn}
                      sx={{ minWidth: { xs: 'calc(33.33% - 7px)', sm: 78 }, fontWeight: 700, fontSize: { xs: '0.78rem', sm: '0.84rem' } }}
                    >
                      {btn.label}
                    </Button>
                  ))}
                </Stack>
                </Box>

                <Divider />

                {/* Custom / Detailed Delivery Builder */}
                <Box>
                  <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', display: 'block', mb: 1.5 }}>
                    Custom Delivery (Extras / Dismissals)
                  </Typography>
                  <Grid2 container spacing={2}>
                    <Grid2 size={{ xs: 6, sm: 4 }}>
                      <TextField
                        type="number"
                        fullWidth
                        size="small"
                        label="Bat Runs"
                        value={runs}
                        onChange={(e) => setRuns(Math.max(0, Math.min(6, Number(e.target.value))))}
                        inputProps={{ min: 0, max: 6 }}
                      />
                    </Grid2>
                    <Grid2 size={{ xs: 6, sm: 4 }}>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        label="Extras Type"
                        value={extrasType}
                        onChange={(e) => {
                          const t = e.target.value as ExtrasType;
                          setExtrasType(t);
                          setExtrasRuns(t === 'NONE' ? 0 : 1);
                        }}
                      >
                        <MenuItem value="NONE">None</MenuItem>
                        <MenuItem value="WIDE">Wide (illegal)</MenuItem>
                        <MenuItem value="NO_BALL">No-Ball (illegal)</MenuItem>
                        <MenuItem value="BYE">Bye (legal)</MenuItem>
                        <MenuItem value="LEG_BYE">Leg-Bye (legal)</MenuItem>
                      </TextField>
                    </Grid2>
                    <Grid2 size={{ xs: 12, sm: 4 }}>
                      <TextField
                        type="number"
                        fullWidth
                        size="small"
                        label="Extra Runs"
                        value={extrasRuns}
                        disabled={extrasType === 'NONE'}
                        onChange={(e) => setExtrasRuns(Math.max(0, Math.min(7, Number(e.target.value))))}
                      />
                    </Grid2>
                  </Grid2>

                  <FormControlLabel
                    sx={{ mt: 1.5 }}
                    control={<Switch checked={isWicket} onChange={(e) => setIsWicket(e.target.checked)} color="error" />}
                    label="Record Wicket on this delivery"
                  />

                  {isWicket && (
                    <Grid2 container spacing={2} sx={{ mt: 0.5 }}>
                      <Grid2 size={{ xs: 12, sm: 6, md: 3 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label="Dismissal Type"
                          value={dismissalType}
                          onChange={(e) => {
                            const next = e.target.value as DismissalType;
                            setDismissalType(next);
                            if (!needsFielder(next)) setFielder('');
                            if (next !== 'RUN_OUT') setPlayerOut(striker || '');
                          }}
                        >
                          <MenuItem value="BOWLED">Bowled</MenuItem>
                          <MenuItem value="CAUGHT">Caught</MenuItem>
                          <MenuItem value="LBW">LBW</MenuItem>
                          <MenuItem value="RUN_OUT">Run Out (no bowler wkt)</MenuItem>
                          <MenuItem value="STUMPED">Stumped</MenuItem>
                          <MenuItem value="HIT_WICKET">Hit Wicket</MenuItem>
                        </TextField>
                      </Grid2>
                      <Grid2 size={{ xs: 12, sm: 6, md: 3 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label="Player Out"
                          value={playerOut}
                          disabled={dismissalType !== 'RUN_OUT' && Boolean(striker)}
                          onChange={(e) => setPlayerOut(e.target.value)}
                        >
                          {[striker, nonStriker].filter(Boolean).map((p) => (
                            <MenuItem key={p} value={p}>
                              {p}{p === striker ? ' (Striker)' : ' (Non-Striker)'}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Grid2>
                      <Grid2 size={{ xs: 12, sm: 6, md: 3 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label={dismissalType === 'STUMPED' ? 'Keeper' : 'Fielder'}
                          value={fielder}
                          disabled={!needsFielder(dismissalType)}
                          onChange={(e) => setFielder(e.target.value)}
                        >
                          <MenuItem value="">
                            {dismissalType === 'CAUGHT' ? 'Caught & Bowled (same bowler)' : 'None / Unspecified'}
                          </MenuItem>
                          {(bowlingTeamObj?.players || []).map((p) => (
                            <MenuItem key={p} value={p}>{p}</MenuItem>
                          ))}
                        </TextField>
                      </Grid2>
                      <Grid2 size={{ xs: 12, sm: 6, md: 3 }}>
                        <TextField
                          select
                          fullWidth
                          size="small"
                          label="New Batter"
                          value={newBatter}
                          onChange={(e) => setNewBatter(e.target.value)}
                        >
                          <MenuItem value="">Auto-select next</MenuItem>
                          {availableNewBatters.map((p) => (
                            <MenuItem key={p} value={p}>{p}</MenuItem>
                          ))}
                        </TextField>
                      </Grid2>
                    </Grid2>
                  )}

                  <Button
                    variant="contained"
                    size="large"
                    fullWidth
                    sx={{ mt: 2 }}
                    disabled={busy || selectedMatch?.status !== 'LIVE'}
                    onClick={() => simulateBall()}
                  >
                    Simulate Custom Delivery
                  </Button>
                </Box>
              </Stack>
            </Paper>
          </Grid2>

          {/* Right Live Preview Card */}
          <Grid2 size={{ xs: 12, lg: 5 }}>
            {scorecard ? (
              <Paper
                sx={{
                  p: 3,
                  borderRadius: 4,
                  bgcolor: BRAND_COLORS.navy,
                  color: '#FFFFFF',
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Chip size="small" label={scorecard.status} color={scorecard.status === 'LIVE' ? 'error' : 'default'} />
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.68)' }}>
                    Seq #{scorecard.lastSequenceNumber} • Inn {scorecard.currentInnings}
                  </Typography>
                </Stack>
                <Typography variant="subtitle2" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                  {scorecard.title}
                </Typography>
                <Typography variant="h3" fontWeight={800} sx={{ my: 1, color: '#5EEAD4' }}>
                  {scorecard.battingTeam} {scorecard.currentScore.runs}/{scorecard.currentScore.wickets}{' '}
                  <span style={{ fontSize: '1.15rem', color: 'rgba(255,255,255,0.8)' }}>
                    ({scorecard.currentScore.overs})
                  </span>
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.78)', mb: 2 }}>
                  CRR: <strong>{scorecard.currentScore.runRate.toFixed(2)}</strong>
                  {scorecard.target ? ` • Target: ${scorecard.target} (Need ${scorecard.currentScore.runsRequired})` : ''}
                </Typography>
                <Box sx={{ bgcolor: 'rgba(255,255,255,0.08)', p: 1.5, borderRadius: 2.5, mb: 2 }}>
                  <Typography variant="caption" display="block">Striker: <strong>{scorecard.striker || '—'}</strong></Typography>
                  <Typography variant="caption" display="block">Non-Striker: <strong>{scorecard.nonStriker || '—'}</strong></Typography>
                  <Typography variant="caption" display="block" sx={{ color: '#5EEAD4' }}>Bowler: <strong>{scorecard.currentBowler || '—'}</strong></Typography>
                </Box>
                <Box sx={{ bgcolor: '#FFFFFF', p: 1.5, borderRadius: 2.5 }}>
                  <CurrentOverBar balls={scorecard.lastSixDeliveries} title="Last 6" />
                </Box>
                {selectedMatch?.status !== 'LIVE' && (
                  <Alert severity="info" sx={{ mt: 2 }}>
                    Click <strong>Start / Resume</strong> to begin simulating deliveries.
                  </Alert>
                )}
              </Paper>
            ) : (
              <Alert severity="info">Select or create a match to preview the simulator.</Alert>
            )}
          </Grid2>
        </Grid2>
      )}

      {/* TAB 1: CREATE MATCH */}
      {tab === 1 && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            Create New Simulated Match
          </Typography>
          <Box component="form" onSubmit={handleCreateMatch} sx={{ mt: 2 }}>
            <Grid2 container spacing={2}>
              <Grid2 size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  label="Team A Name"
                  fullWidth
                  required
                  value={newMatch.teamAName}
                  onChange={(e) => setNewMatch({ ...newMatch, teamAName: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 6, sm: 3, md: 2 }}>
                <TextField
                  label="Short"
                  fullWidth
                  required
                  value={newMatch.teamAShort}
                  onChange={(e) => setNewMatch({ ...newMatch, teamAShort: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  label="Team B Name"
                  fullWidth
                  required
                  value={newMatch.teamBName}
                  onChange={(e) => setNewMatch({ ...newMatch, teamBName: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 6, sm: 3, md: 2 }}>
                <TextField
                  label="Short"
                  fullWidth
                  required
                  value={newMatch.teamBShort}
                  onChange={(e) => setNewMatch({ ...newMatch, teamBShort: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, md: 6 }}>
                <TextField
                  label="Team A Squad (comma-separated)"
                  fullWidth
                  multiline
                  rows={2}
                  value={newMatch.teamAPlayers}
                  onChange={(e) => setNewMatch({ ...newMatch, teamAPlayers: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, md: 6 }}>
                <TextField
                  label="Team B Squad (comma-separated)"
                  fullWidth
                  multiline
                  rows={2}
                  value={newMatch.teamBPlayers}
                  onChange={(e) => setNewMatch({ ...newMatch, teamBPlayers: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, md: 4 }}>
                <TextField
                  label="Venue"
                  fullWidth
                  required
                  value={newMatch.venue}
                  onChange={(e) => setNewMatch({ ...newMatch, venue: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 6, md: 2 }}>
                <TextField
                  select
                  label="Format"
                  fullWidth
                  value={newMatch.matchFormat}
                  onChange={(e) => {
                    const fmt = e.target.value as MatchFormat;
                    const overs = fmt === 'T10' ? 10 : fmt === 'T20' ? 20 : fmt === 'ODI' ? 50 : 90;
                    setNewMatch({ ...newMatch, matchFormat: fmt, totalOvers: overs });
                  }}
                >
                  <MenuItem value="T10">T10</MenuItem>
                  <MenuItem value="T20">T20</MenuItem>
                  <MenuItem value="ODI">ODI</MenuItem>
                  <MenuItem value="TEST">TEST</MenuItem>
                </TextField>
              </Grid2>
              <Grid2 size={{ xs: 6, md: 2 }}>
                <TextField
                  type="number"
                  label="Overs"
                  fullWidth
                  value={newMatch.totalOvers}
                  onChange={(e) => setNewMatch({ ...newMatch, totalOvers: Number(e.target.value) })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, md: 4 }}>
                <TextField
                  type="datetime-local"
                  label="Scheduled At"
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  value={newMatch.scheduledAt}
                  onChange={(e) => setNewMatch({ ...newMatch, scheduledAt: e.target.value })}
                />
              </Grid2>
              <Grid2 size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  select
                  label="Toss Winner"
                  fullWidth
                  value={newMatch.tossWinner}
                  onChange={(e) => setNewMatch({ ...newMatch, tossWinner: e.target.value })}
                >
                  <MenuItem value={newMatch.teamAName}>{newMatch.teamAName || 'Team A'}</MenuItem>
                  <MenuItem value={newMatch.teamBName}>{newMatch.teamBName || 'Team B'}</MenuItem>
                </TextField>
              </Grid2>
              <Grid2 size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  select
                  label="Toss Decision"
                  fullWidth
                  value={newMatch.tossDecision}
                  onChange={(e) => setNewMatch({ ...newMatch, tossDecision: e.target.value as 'BAT' | 'FIELD' })}
                >
                  <MenuItem value="BAT">Bat First</MenuItem>
                  <MenuItem value="FIELD">Field First</MenuItem>
                </TextField>
              </Grid2>
            </Grid2>
            <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ mt: 3 }}>
              Create Match
            </Button>
          </Box>
        </Paper>
      )}

      {/* TAB 2: LIVE DATA FEED (CRICKETDATA.ORG) */}
      {tab === 2 && (
        <Stack spacing={2.5}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  CricketData.org (CricAPI) – Free Tier Control Panel
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Manual sync keeps you safely under the 100 hits/day free quota. Auto-polling is{' '}
                  <strong>{feedStatus?.syncEnabled ? `ON (every ${feedStatus.syncIntervalSeconds}s)` : 'OFF (manual mode)'}</strong>.
                </Typography>
              </Box>
              <Stack direction="row" spacing={1.25}>
                <Button variant="outlined" onClick={loadFeedStatus} disabled={busy}>
                  Refresh Status
                </Button>
                <Button
                  variant="contained"
                  startIcon={<RefreshCw size={16} />}
                  disabled={busy || !feedStatus?.configured}
                  onClick={() =>
                    handleAction(async () => {
                      const { data } = await api.post('/api/admin/live-feed/sync-matches');
                      setFeedStatus(data.status);
                    }, 'Synced current matches from CricketData.org (1 API hit)!')
                  }
                >
                  Sync Current Matches (1 hit)
                </Button>
              </Stack>
            </Stack>

            {feedStatus && !feedStatus.configured && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                <code>CRICKETDATA_API_KEY</code> is not set in <code>backend/.env</code> yet. Sign up for a free key at{' '}
                <strong>cricketdata.org</strong>, add it to <code>backend/.env</code>, and restart the backend server.
              </Alert>
            )}

            {feedStatus?.lastError && (
              <Alert severity="error" sx={{ mt: 2 }}>
                Last API message: {feedStatus.lastError}
              </Alert>
            )}

            {feedStatus && (
              <Box sx={{ mt: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                  <Typography variant="caption" fontWeight={700} color="text.secondary">
                    DAILY SAFETY BUDGET: {feedStatus.hitsUsed} / {feedStatus.dailyBudget} hits used (remaining: {feedStatus.remainingBudget})
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {feedStatus.hitsToday !== null ? `CricAPI reports: ${feedStatus.hitsToday}/${feedStatus.hitsLimit}` : `Limit: ${feedStatus.hitsLimit}/day`}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(100, (feedStatus.hitsUsed / Math.max(1, feedStatus.dailyBudget)) * 100)}
                  sx={{ height: 10, borderRadius: 5 }}
                />
                <Stack direction="row" spacing={3} sx={{ mt: 1.5 }} flexWrap="wrap">
                  <Typography variant="caption" color="text.secondary">
                    Synced real matches: <strong>{feedStatus.syncedMatchCount}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Last sync: <strong>{feedStatus.lastSyncAt ? new Date(feedStatus.lastSyncAt).toLocaleString() : 'Never'}</strong>
                  </Typography>
                </Stack>
              </Box>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 2.5, py: 1.5, borderBottom: `1px solid ${BRAND_COLORS.border}` }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Synced Real-World Matches (CricketData.org)
              </Typography>
            </Box>
            {matches.filter((m) => m.dataSource === 'LIVE_API').length === 0 ? (
              <Box sx={{ p: 4, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  No real matches synced yet. Click <strong>Sync Current Matches (1 hit)</strong> above once your API key is configured.
                </Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Match</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Format</TableCell>
                      <TableCell>Score</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {matches
                      .filter((m) => m.dataSource === 'LIVE_API')
                      .map((m) => (
                        <TableRow key={m.id}>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{m.title}</Typography>
                            <Typography variant="caption" color="text.secondary">{m.venue}</Typography>
                          </TableCell>
                          <TableCell><Chip size="small" label={m.status} color={m.status === 'LIVE' ? 'error' : 'default'} /></TableCell>
                          <TableCell>{m.matchFormat}</TableCell>
                          <TableCell>
                            {m.currentScore.runs}/{m.currentScore.wickets} ({m.currentScore.overs})
                          </TableCell>
                          <TableCell align="right">
                            <Stack direction="row" spacing={0.75} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                              <Button
                                size="small"
                                variant="outlined"
                                disabled={busy}
                                onClick={() =>
                                  handleAction(async () => {
                                    const { data } = await api.post(`/api/admin/live-feed/sync-info/${m.id}`);
                                    setFeedStatus(data.status);
                                  }, `Match info (toss, winner, flags) synced for ${m.title} (1 hit).`)
                                }
                              >
                                Sync Info (1 hit)
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                disabled={busy || m.hasSquad === false}
                                title={
                                  m.hasSquad === false
                                    ? 'CricketData.org reports hasSquad: false for this match — skipped to save 10 hits.'
                                    : 'Uses ~10 hits on CricketData.org; checks hasSquad first.'
                                }
                                onClick={() =>
                                  handleAction(async () => {
                                    const { data } = await api.post(`/api/admin/live-feed/sync-squads/${m.id}`);
                                    setFeedStatus(data.status);
                                  }, `Squads synced for ${m.title}.`)
                                }
                              >
                                {m.hasSquad === false ? 'No Squad' : 'Sync Squads (~10)'}
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                disabled={busy}
                                onClick={() =>
                                  handleAction(async () => {
                                    const { data } = await api.post(`/api/admin/live-feed/sync-match/${m.id}`);
                                    setFeedStatus(data.status);
                                  }, `Scorecard synced for ${m.title}.`)
                                }
                              >
                                Sync Scorecard
                              </Button>
                              <Button
                                size="small"
                                variant="text"
                                component={RouterLink}
                                to={`/matches/${m.id}`}
                              >
                                View
                              </Button>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </Stack>
      )}
      {/* Declare Wicket Dialog (opened by Quick WICKET button) */}
      <Dialog
        open={wicketDialogOpen}
        onClose={() => !busy && setWicketDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        fullScreen={isMobile}
      >
        <DialogTitle sx={{ fontWeight: 800, color: BRAND_COLORS.wicketDark }}>
          Declare Wicket
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.25} sx={{ pt: 0.5 }}>
            <Box>
              <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', display: 'block', mb: 1 }}>
                Select Dismissal Type
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {(
                  [
                    { value: 'BOWLED', label: 'Bowled' },
                    { value: 'CAUGHT', label: 'Caught' },
                    { value: 'LBW', label: 'LBW' },
                    { value: 'RUN_OUT', label: 'Run Out' },
                    { value: 'STUMPED', label: 'Stumped' },
                    { value: 'HIT_WICKET', label: 'Hit Wicket' },
                  ] as { value: DismissalType; label: string }[]
                ).map((opt) => {
                  const active = dismissalType === opt.value;
                  return (
                    <Chip
                      key={opt.value}
                      label={opt.label}
                      clickable
                      onClick={() => {
                        setDismissalType(opt.value);
                        if (!needsFielder(opt.value)) setFielder('');
                        if (opt.value !== 'RUN_OUT') {
                          setPlayerOut(striker || '');
                          setWicketRuns(0);
                        }
                      }}
                      sx={{
                        fontWeight: 700,
                        bgcolor: active ? BRAND_COLORS.wicketRed : '#F1F5F9',
                        color: active ? '#FFFFFF' : BRAND_COLORS.textPrimary,
                        border: active ? `1px solid ${BRAND_COLORS.wicketDark}` : `1px solid ${BRAND_COLORS.border}`,
                        '&:hover': { bgcolor: active ? BRAND_COLORS.wicketDark : '#E2E8F0' },
                      }}
                    />
                  );
                })}
              </Stack>
              {dismissalType === 'RUN_OUT' && (
                <Typography variant="caption" color="warning.dark" sx={{ display: 'block', mt: 0.75, fontWeight: 600 }}>
                  Note: Run out is counted against the team wickets, NOT credited to the bowler.
                </Typography>
              )}
            </Box>

            <Grid2 container spacing={2}>
              <Grid2 size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Player Out"
                  value={playerOut}
                  disabled={dismissalType !== 'RUN_OUT' && Boolean(striker)}
                  onChange={(e) => setPlayerOut(e.target.value)}
                >
                  {[striker, nonStriker].filter(Boolean).map((p) => (
                    <MenuItem key={p} value={p}>
                      {p}{p === striker ? ' (Striker *)' : ' (Non-Striker)'}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid2>

              {needsFielder(dismissalType) && (
                <Grid2 size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label={dismissalType === 'STUMPED' ? 'Wicketkeeper' : 'Fielder'}
                    value={fielder}
                    onChange={(e) => setFielder(e.target.value)}
                  >
                    <MenuItem value="">
                      {dismissalType === 'CAUGHT' ? 'Caught & Bowled (c & b)' : 'Unspecified'}
                    </MenuItem>
                    {(bowlingTeamObj?.players || []).map((p) => (
                      <MenuItem key={p} value={p}>{p}</MenuItem>
                    ))}
                  </TextField>
                </Grid2>
              )}

              {dismissalType === 'RUN_OUT' && (
                <Grid2 size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Runs Completed Before Out"
                    value={wicketRuns}
                    onChange={(e) => setWicketRuns(Number(e.target.value))}
                  >
                    {[0, 1, 2, 3].map((r) => (
                      <MenuItem key={r} value={r}>{r} run{r === 1 ? '' : 's'}</MenuItem>
                    ))}
                  </TextField>
                </Grid2>
              )}

              <Grid2 size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Incoming New Batter"
                  value={newBatter}
                  onChange={(e) => setNewBatter(e.target.value)}
                >
                  <MenuItem value="">Auto-select next batter</MenuItem>
                  {availableNewBatters.map((p) => (
                    <MenuItem key={p} value={p}>{p}</MenuItem>
                  ))}
                </TextField>
              </Grid2>
            </Grid2>

            <Alert severity="error" sx={{ py: 0.75 }}>
              Preview: <strong>{formatDismissalPreview(dismissalType, playerOut || striker, fielder, bowler)}</strong>
              {dismissalType === 'RUN_OUT' && wicketRuns > 0 ? ` (+${wicketRuns} run${wicketRuns === 1 ? '' : 's'})` : ''}
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{
            px: { xs: 2, sm: 3 },
            py: 2,
            pb: { xs: 'calc(14px + env(safe-area-inset-bottom))', sm: 2 },
            flexDirection: { xs: 'column-reverse', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'center' },
            gap: 1,
          }}
        >
          <Button onClick={() => setWicketDialogOpen(false)} disabled={busy} sx={{ width: { xs: '100%', sm: 'auto' }, ml: { xs: '0 !important', sm: 0 } }}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={handleConfirmWicket} disabled={busy} sx={{ width: { xs: '100%', sm: 'auto' }, ml: { xs: '0 !important', sm: 0 } }}>
            {busy ? 'Recording...' : 'Confirm Wicket'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};
