import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type { BallBadge } from '../types';
import { getBallStyle } from '../utils/formatters';

export const BallPill: React.FC<{ ball: BallBadge; size?: number }> = ({ ball, size = 34 }) => {
  const s = getBallStyle(ball.label, ball.isWicket);
  const upper = (ball.label || '').toUpperCase();
  const isSpecial = ball.isWicket || upper === 'W' || upper.includes('+W') || upper === '6' || upper === '4';
  const glow = ball.isWicket || upper === 'W' || upper.includes('+W')
    ? '0 3px 10px rgba(225, 29, 72, 0.35)'
    : upper === '6'
    ? '0 3px 10px rgba(124, 58, 237, 0.35)'
    : upper === '4'
    ? '0 3px 10px rgba(37, 99, 235, 0.32)'
    : 'none';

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
        boxShadow: glow,
        fontWeight: 800,
        fontSize: ball.label.length > 2 ? '0.68rem' : '0.82rem',
        letterSpacing: '-0.02em',
        transition: 'transform 0.16s ease, box-shadow 0.16s ease',
        cursor: 'default',
        '&:hover': {
          transform: isSpecial ? 'scale(1.12)' : 'scale(1.06)',
        },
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
      <Typography
        variant="caption"
        sx={{
          fontWeight: 800,
          color: 'text.secondary',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          mr: 0.5,
          fontSize: '0.7rem',
        }}
      >
        {title}
      </Typography>
      {balls.length === 0 ? (
        <Typography variant="caption" color="text.secondary">
          No deliveries yet
        </Typography>
      ) : (
        balls.map((b) => <BallPill key={`${b.sequenceNumber}-${b.displayOver}`} ball={b} size={33} />)
      )}
    </Stack>
  );
};
