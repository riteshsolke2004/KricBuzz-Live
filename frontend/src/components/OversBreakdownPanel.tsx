import React from 'react';
import { Box, Chip, Paper, Stack, Typography } from '@mui/material';
import { Layers } from 'lucide-react';
import { BRAND_COLORS } from '../theme/theme';
import type { InningsDetail } from '../types';
import { BallPill } from './BallIndicator';

export const OversBreakdownPanel: React.FC<{ innings: InningsDetail }> = ({ innings }) => {
  const oversNewestFirst = [...(innings.overSummaries || [])].sort(
    (a, b) => b.overNumber - a.overNumber
  );

  if (oversNewestFirst.length === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: '14px' }}>
        <Layers size={28} color="#94A3B8" />
        <Typography variant="subtitle2" fontWeight={700} sx={{ mt: 1 }}>
          No over-by-over breakdown yet
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Over cards with ball pills and bowler figures will appear once deliveries are recorded.
        </Typography>
      </Paper>
    );
  }

  return (
    <Stack spacing={1.5}>
      {oversNewestFirst.map((ov) => (
        <Paper
          key={ov.overNumber}
          variant="outlined"
          sx={{
            p: 2,
            borderRadius: '12px',
            bgcolor: '#FFFFFF',
            borderLeft: ov.wickets > 0
              ? `4px solid ${BRAND_COLORS.wicketRed}`
              : ov.runs >= 12
              ? `4px solid ${BRAND_COLORS.greenLight}`
              : `1px solid ${BRAND_COLORS.border}`,
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ sm: 'center' }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  px: 1.5,
                  py: 0.75,
                  borderRadius: '8px',
                  bgcolor: BRAND_COLORS.navy,
                  color: '#FFFFFF',
                  textAlign: 'center',
                  minWidth: 74,
                }}
              >
                <Typography variant="caption" sx={{ fontSize: '0.62rem', opacity: 0.7, display: 'block', lineHeight: 1 }}>
                  OVER
                </Typography>
                <Typography variant="subtitle1" className="tabular-nums" fontWeight={800} sx={{ lineHeight: 1.2 }}>
                  {ov.overNumber}
                </Typography>
              </Box>

              <Box>
                <Typography variant="body2" fontWeight={800}>
                  {ov.bowler}
                </Typography>
                <Typography variant="caption" className="tabular-nums" color="text.secondary">
                  {ov.runs} run{ov.runs === 1 ? '' : 's'}
                  {ov.wickets > 0 ? ` • ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'}` : ''}
                  {!ov.isComplete ? ' • In progress' : ''}
                </Typography>
              </Box>
            </Stack>

            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
              {ov.balls.map((b) => (
                <BallPill key={`${ov.overNumber}-${b.sequenceNumber}`} ball={b} size={30} />
              ))}
              <Chip
                size="small"
                label={`Score ${ov.cumulativeRuns}`}
                sx={{
                  ml: 0.5,
                  height: 24,
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  bgcolor: BRAND_COLORS.greenPale,
                  color: BRAND_COLORS.green,
                }}
              />
            </Stack>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
};
