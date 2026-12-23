import React from 'react';
import { Box, Grid2, Paper, Typography } from '@mui/material';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BRAND_COLORS } from '../theme/theme';
import type { InningsDetail } from '../types';

export const OverCharts: React.FC<{ innings: InningsDetail }> = ({ innings }) => {
  const data = innings.overSummaries.map((ov) => ({
    over: `Ov ${ov.overNumber}`,
    runs: ov.runs,
    cumulative: ov.cumulativeRuns,
    wickets: ov.wickets,
  }));

  if (data.length === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
        <Typography variant="body2" color="text.secondary">
          Over analytics will appear once deliveries are simulated.
        </Typography>
      </Paper>
    );
  }

  return (
    <Grid2 container spacing={2.5}>
      <Grid2 size={{ xs: 12, md: 6 }}>
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>
            Runs per Over (Manhattan)
          </Typography>
          <Box sx={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="over" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="runs" fill={BRAND_COLORS.green} radius={[6, 6, 0, 0]} name="Runs" />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Paper>
      </Grid2>
      <Grid2 size={{ xs: 12, md: 6 }}>
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>
            Cumulative Run Progression (Worm)
          </Typography>
          <Box sx={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="over" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="cumulative"
                  stroke={BRAND_COLORS.navy}
                  strokeWidth={3}
                  dot={{ fill: BRAND_COLORS.greenLight, r: 4 }}
                  name="Total Runs"
                />
              </LineChart>
            </ResponsiveContainer>
          </Box>
        </Paper>
      </Grid2>
    </Grid2>
  );
};
