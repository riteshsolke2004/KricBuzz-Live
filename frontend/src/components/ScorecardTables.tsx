import React from 'react';
import {
  Box,
  Chip,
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
import { BRAND_COLORS } from '../theme/theme';
import type { InningsDetail } from '../types';

export const ScorecardTables: React.FC<{
  innings: InningsDetail;
  striker?: string | null;
  nonStriker?: string | null;
  currentBowler?: string | null;
}> = ({ innings, striker, nonStriker, currentBowler }) => {
  return (
    <Stack spacing={2.5}>
      {/* Batting Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: 1.75, sm: 2.5 }, py: 1.5, bgcolor: BRAND_COLORS.navy, color: '#FFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {innings.battingTeam} Innings
          </Typography>
          <Typography variant="subtitle1" fontWeight={800} className="tabular-nums" sx={{ color: '#5EEAD4', whiteSpace: 'nowrap' }}>
            {innings.runs}/{innings.wickets} ({innings.overs} ov)
          </Typography>
        </Box>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>Batter</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>Dismissal</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>R</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>B</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>4s</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>6s</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>SR</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {innings.batting.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No batting records yet
                  </TableCell>
                </TableRow>
              ) : (
                innings.batting.map((b) => {
                  const isActive = !b.isOut && (b.name === striker || b.name === nonStriker);
                  return (
                    <TableRow key={b.name} sx={{ bgcolor: b.name === striker && !b.isOut ? 'rgba(0,184,141,0.08)' : 'inherit' }}>
                      <TableCell>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <Typography variant="body2" fontWeight={isActive ? 700 : 500}>
                            {b.name}
                            {b.name === striker && !b.isOut && (
                              <Box component="span" sx={{ color: BRAND_COLORS.green, fontWeight: 900, ml: 0.4 }}>
                                *
                              </Box>
                            )}
                          </Typography>
                          {b.name === striker && !b.isOut && (
                            <Chip
                              size="small"
                              label="Striker"
                              sx={{ height: 18, fontSize: '0.62rem', bgcolor: BRAND_COLORS.greenPale, color: BRAND_COLORS.green }}
                            />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color={b.isOut ? 'text.secondary' : 'success.dark'} fontWeight={b.isOut ? 400 : 600}>
                          {b.dismissalText}
                        </Typography>
                      </TableCell>
                      <TableCell align="right"><strong>{b.runs}</strong></TableCell>
                      <TableCell align="right">{b.balls}</TableCell>
                      <TableCell align="right">{b.fours}</TableCell>
                      <TableCell align="right">{b.sixes}</TableCell>
                      <TableCell align="right">{b.strikeRate.toFixed(1)}</TableCell>
                    </TableRow>
                  );
                })
              )}
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell colSpan={2}>
                  <Typography variant="caption" fontWeight={700}>Extras</Typography>
                </TableCell>
                <TableCell colSpan={5}>
                  <Typography variant="caption" color="text.secondary">
                    <strong>{innings.extras.total}</strong> (w {innings.extras.wides}, nb {innings.extras.noBalls}, b {innings.extras.byes}, lb {innings.extras.legByes})
                  </Typography>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Fall of Wickets */}
      {innings.fallOfWickets.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', display: 'block', mb: 1 }}>
            Fall of Wickets
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {innings.fallOfWickets.map((fw) => (
              <Chip
                key={fw.wicketNumber}
                size="small"
                variant="outlined"
                label={`${fw.score}/${fw.wicketNumber} (${fw.player}, ${fw.overs} ov)`}
                sx={{ borderColor: '#FCA5A5', bgcolor: '#FEF2F2', color: '#991B1B', fontWeight: 600 }}
              />
            ))}
          </Stack>
        </Paper>
      )}

      {/* Bowling Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: 1.75, sm: 2.5 }, py: 1.25, borderBottom: `1px solid ${BRAND_COLORS.border}` }}>
          <Typography variant="subtitle2" fontWeight={700}>
            {innings.bowlingTeam} Bowling
          </Typography>
        </Box>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>Bowler</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>O</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>M</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>R</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>W</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>WD</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>NB</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>Econ</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {innings.bowling.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No bowling records yet
                  </TableCell>
                </TableRow>
              ) : (
                innings.bowling.map((bw) => {
                  const isCurrent = Boolean(currentBowler && bw.name === currentBowler);
                  return (
                    <TableRow key={bw.name} sx={{ bgcolor: isCurrent ? 'rgba(245, 158, 11, 0.08)' : 'inherit' }}>
                      <TableCell>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <strong>{bw.name}</strong>
                          {isCurrent && (
                            <Chip
                              size="small"
                              label="Bowling"
                              sx={{ height: 18, fontSize: '0.62rem', bgcolor: '#FEF3C7', color: '#92400E' }}
                            />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell align="right">{bw.overs}</TableCell>
                      <TableCell align="right">{bw.maidens}</TableCell>
                      <TableCell align="right">{bw.runs}</TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={800} color={bw.wickets > 0 ? 'error.main' : 'text.primary'}>
                          {bw.wickets}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{bw.wides}</TableCell>
                      <TableCell align="right">{bw.noBalls}</TableCell>
                      <TableCell align="right">{bw.economy.toFixed(2)}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Stack>
  );
};
