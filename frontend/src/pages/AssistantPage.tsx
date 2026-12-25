import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Bot } from 'lucide-react';
import { AskAIPanel } from '../components/AskAIPanel';
import { api } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';

export const AssistantPage: React.FC = () => {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; provider: string } | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<MatchSummary[]>('/api/matches'),
      api.get<{ configured: boolean; provider: string }>('/api/ai/status'),
    ]).then(([mRes, sRes]) => {
      setMatches(mRes.data);
      const preferred = mRes.data.find((m) => m.status === 'LIVE') || mRes.data[0];
      if (preferred) setSelectedMatchId(preferred.id);
      setAiStatus(sRes.data);
    });
  }, []);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId);

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Bot size={26} color={BRAND_COLORS.green} />
            <Typography variant="h4" fontWeight={800} color="secondary.main">
              AI Cricket Assistant
            </Typography>
            {aiStatus && (
              <Chip
                size="small"
                label={`Provider: ${aiStatus.provider}`}
                sx={{
                  bgcolor: aiStatus.configured ? BRAND_COLORS.greenPale : '#FEF3C7',
                  color: aiStatus.configured ? '#065F46' : '#92400E',
                  fontWeight: 700,
                }}
              />
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Ask natural-language questions about live scores, strikers, run rates, wickets, and previous overs.
          </Typography>
        </Box>

        <TextField
          select
          size="small"
          label="Select Match Context"
          value={selectedMatchId}
          onChange={(e) => setSelectedMatchId(e.target.value)}
          sx={{ minWidth: { xs: 0, md: 300 }, width: { xs: '100%', md: 'auto' }, bgcolor: '#FFFFFF' }}
        >
          {matches.map((m) => (
            <MenuItem key={m.id} value={m.id}>
              [{m.status}] {m.title}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      {aiStatus && !aiStatus.configured && (
        <Alert severity="info">
          No external Gemini or Groq API key is configured in <code>backend/.env</code>. Questions are answered
          using Krikbuzz Live&apos;s deterministic, strictly data-grounded local engine. Add <code>GEMINI_API_KEY</code> or{' '}
          <code>GROQ_API_KEY</code> to enable LLM responses.
        </Alert>
      )}

      {selectedMatchId ? (
        <AskAIPanel matchId={selectedMatchId} matchTitle={selectedMatch?.title} height={540} />
      ) : (
        <Alert severity="warning">No matches available yet. Ask an admin to create a match first.</Alert>
      )}
    </Stack>
  );
};
