import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Lock, Target, TrendingUp } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { PredictionBucket, PredictionItem, Scorecard } from '../types';

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: '0-5', label: '0–5 Runs', hint: 'Tight over / Wicket' },
  { value: '6-10', label: '6–10 Runs', hint: 'Balanced over' },
  { value: '11+', label: '11+ Runs', hint: 'Big hitting over' },
];

interface OverPredictionPanelProps {
  scorecard: Scorecard;
  predictions: PredictionItem[];
  onSubmitted: (pred: PredictionItem) => void;
}

export const OverPredictionPanel: React.FC<OverPredictionPanelProps> = ({
  scorecard,
  predictions,
  onSubmitted,
}) => {
  const { isAuthenticated } = useAuth();
  const { notify } = useNotification();
  const [selected, setSelected] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);

  const activeInn = scorecard.innings[scorecard.innings.length - 1];
  const currentOverNum = activeInn?.currentOverNumber ?? 1;
  const currentOverStarted = (activeInn?.currentOverBalls?.length ?? 0) > 0;
  // Next open over is currentOverNum if no ball bowled yet in it, else currentOverNum + 1
  const targetOver = currentOverStarted ? currentOverNum + 1 : currentOverNum;
  const canPredict =
    scorecard.status !== 'COMPLETED' && targetOver <= scorecard.totalOvers;

  const existingForTarget = predictions.find(
    (p) => p.innings === scorecard.currentInnings && p.overNumber === targetOver
  );

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const { data } = await api.post<PredictionItem>('/api/predictions', {
        matchId: scorecard.matchId,
        innings: scorecard.currentInnings,
        overNumber: targetOver,
        predictedBucket: selected,
      });
      onSubmitted(data);
      notify(`Prediction saved for Over ${targetOver}: ${selected} runs!`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err, 'Could not submit prediction.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Target size={20} color={BRAND_COLORS.green} />
            <Typography variant="h6" fontSize="1.05rem">
              Predict Upcoming Over
            </Typography>
          </Stack>
          <Chip
            size="small"
            icon={<TrendingUp size={13} />}
            label="Exact: +10 pts • Adjacent: +3 pts"
            sx={{ bgcolor: BRAND_COLORS.greenPale, color: BRAND_COLORS.green, fontWeight: 700 }}
          />
        </Stack>

        {!isAuthenticated ? (
          <Alert severity="info" action={<Button component={RouterLink} to="/login" size="small">Login</Button>}>
            Sign in to submit over predictions and climb the Krikbuzz Live leaderboard.
          </Alert>
        ) : !canPredict ? (
          <Alert severity="warning">
            All overs in this match are complete or in progress. No new predictions are open.
          </Alert>
        ) : existingForTarget ? (
          <Alert
            severity={existingForTarget.status === 'LOCKED' ? 'warning' : 'success'}
            icon={existingForTarget.status === 'LOCKED' ? <Lock size={18} /> : undefined}
          >
            Your prediction for <strong>Innings {scorecard.currentInnings}, Over {targetOver}</strong> is{' '}
            <strong>{existingForTarget.predictedBucket} runs</strong> (Status: <strong>{existingForTarget.status}</strong>).
            {existingForTarget.status === 'PENDING' && ' It will lock automatically when the first ball of the over is bowled.'}
          </Alert>
        ) : (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Predicting total runs for <strong>Innings {scorecard.currentInnings}, Over {targetOver}</strong>{' '}
              (before the over starts — includes extras).
              {currentOverStarted && ` Over ${currentOverNum} is currently live and locked.`}
            </Typography>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              {BUCKETS.map((b) => {
                const active = selected === b.value;
                return (
                  <Box
                    key={b.value}
                    onClick={() => setSelected(b.value)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelected(b.value);
                    }}
                    sx={{
                      flex: 1,
                      p: 2,
                      borderRadius: 2.5,
                      border: `2px solid ${active ? BRAND_COLORS.green : BRAND_COLORS.border}`,
                      bgcolor: active ? BRAND_COLORS.greenPale : '#FFFFFF',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.15s ease',
                      '&:hover': { borderColor: BRAND_COLORS.greenLight },
                    }}
                  >
                    <Typography variant="h6" sx={{ color: active ? BRAND_COLORS.green : 'text.primary', fontSize: '1.1rem' }}>
                      {b.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {b.hint}
                    </Typography>
                  </Box>
                );
              })}
            </Stack>

            <Box>
              <Button variant="contained" size="large" onClick={handleSubmit} disabled={submitting} sx={{ width: { xs: '100%', sm: 'auto' } }}>
                {submitting ? 'Submitting...' : `Lock Prediction (${selected}) for Over ${targetOver}`}
              </Button>
            </Box>
          </Stack>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 1.5, borderBottom: `1px solid ${BRAND_COLORS.border}` }}>
          <Typography variant="subtitle2" fontWeight={700}>
            Your Prediction History (This Match)
          </Typography>
        </Box>
        {predictions.length === 0 ? (
          <Box sx={{ p: 3, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              You haven&apos;t submitted any predictions for this match yet.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Innings</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Over</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Predicted</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Actual Runs</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>Status</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Points</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {predictions.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>Inn {p.innings}</TableCell>
                    <TableCell>Over {p.overNumber}</TableCell>
                    <TableCell><strong>{p.predictedBucket}</strong></TableCell>
                    <TableCell>{p.actualRuns !== null ? `${p.actualRuns} (${p.actualBucket})` : '—'}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={p.status}
                        sx={{
                          fontSize: '0.68rem',
                          height: 22,
                          bgcolor:
                            p.status === 'SCORED'
                              ? '#E6F7F2'
                              : p.status === 'LOCKED'
                              ? '#FEF3C7'
                              : '#E0F2FE',
                          color:
                            p.status === 'SCORED'
                              ? '#065F46'
                              : p.status === 'LOCKED'
                              ? '#92400E'
                              : '#0369A1',
                        }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Typography
                        variant="body2"
                        fontWeight={800}
                        color={
                          p.pointsAwarded === 10
                            ? 'success.dark'
                            : p.pointsAwarded === 3
                            ? 'warning.dark'
                            : 'text.secondary'
                        }
                      >
                        {p.pointsAwarded !== null ? `+${p.pointsAwarded}` : '—'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </Stack>
  );
};
