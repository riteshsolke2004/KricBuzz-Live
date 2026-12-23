import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type { BallBadge } from '../types';
import { getBallStyle } from '../utils/formatters';

export const BallPill: React.FC<{ ball: BallBadge; size?: number }> = ({ ball, size = 34 }) => {
  const s = getBallStyle(ball.label, ball.isWicket);
  return (
    <Box
      title={`Over ${ball.displayOver} • ${ball.deliveryType} (${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'})`}
      sx={{
        minWidth: size,
        height: size,
        px: ball.label.length > 2 ? 0.9 : 0,
        borderRadius: '999px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: s.bg,
        color: s.color,
        border: `1.5px solid ${s.border}`,
        fontWeight: 800,
        fontSize: ball.label.length > 2 ? '0.68rem' : '0.82rem',
        letterSpacing: '-0.02em',
        transition: 'transform 0.15s ease',
        '&:hover': { transform: 'scale(1.08)' },
      }}
    >
      {ball.label}
    </Box>
  );
};

export const CurrentOverBar: React.FC<{ balls: BallBadge[]; title?: string }> = ({
  balls,
  title = 'Recent Deliveries',
}) => {
  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mr: 0.5 }}>
        {title}:
      </Typography>
      {balls.length === 0 ? (
        <Typography variant="caption" color="text.secondary">
          No deliveries yet
        </Typography>
      ) : (
        balls.map((b) => <BallPill key={`${b.sequenceNumber}-${b.displayOver}`} ball={b} size={32} />)
      )}
    </Stack>
  );
};
