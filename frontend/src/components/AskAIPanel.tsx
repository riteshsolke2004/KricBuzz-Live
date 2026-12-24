import React, { useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Bot, Mic, MicOff, Send, Sparkles, User as UserIcon } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { AIAskResponse } from '../types';

const SUGGESTED_QUESTIONS = [
  "What is the current score?",
  "Who is the current striker?",
  "What is the current run rate?",
  "How many runs are required to win?",
  "Who is the leading run scorer?",
  "How many wickets have fallen?",
  "What happened in the previous over?",
];

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  provider?: string;
  notice?: string | null;
}

export const AskAIPanel: React.FC<{ matchId: string; matchTitle?: string; height?: number }> = ({
  matchId,
  matchTitle,
  height = 460,
}) => {
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi! I'm the CricketLive AI Assistant. Ask me anything about ${matchTitle || 'this match'} — every answer is strictly grounded in stored MongoDB match data.`,
    },
  ]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    setError(null);
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setListening(true);
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setQuestion(transcript.trim());
        sendQuestion(transcript.trim());
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError('Could not capture voice input. Please try again.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
  };

  const sendQuestion = async (q: string) => {
    const cleaned = q.trim();
    if (!cleaned || loading || !matchId) return;
    setError(null);
    setQuestion('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: cleaned }]);
    setLoading(true);
    try {
      const { data } = await api.post<AIAskResponse>('/api/ai/ask', {
        matchId,
        question: cleaned,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          provider: data.provider,
          notice: data.notice,
        },
      ]);
    } catch (err) {
      setError(extractErrorMessage(err, 'AI Assistant failed to answer.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', display: 'flex', flexDirection: 'column', height }}>
      <Box sx={{ px: 2.25, py: 1.5, bgcolor: BRAND_COLORS.navy, color: '#FFF' }}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Stack direction="row" spacing={1} alignItems="center">
            <Sparkles size={18} color={BRAND_COLORS.greenLight} />
            <Typography variant="subtitle2" fontWeight={700}>
              Ask CricketLive AI
            </Typography>
          </Stack>
          <Chip
            size="small"
            label="Data-Grounded"
            sx={{ bgcolor: 'rgba(0,179,134,0.2)', color: '#5EEAD4', height: 22, fontSize: '0.7rem' }}
          />
        </Stack>
      </Box>

      {/* Suggested Question Chips */}
      <Box sx={{ px: 2, py: 1.25, borderBottom: `1px solid ${BRAND_COLORS.border}`, bgcolor: '#FFFFFF' }}>
        <Stack direction="row" spacing={0.75} sx={{ overflowX: 'auto', pb: 0.25 }}>
          {SUGGESTED_QUESTIONS.map((q) => (
            <Chip
              key={q}
              label={q}
              size="small"
              clickable
              variant="outlined"
              onClick={() => sendQuestion(q)}
              sx={{
                flexShrink: 0,
                fontSize: '0.74rem',
                borderColor: '#CBD5E1',
                '&:hover': { bgcolor: BRAND_COLORS.greenPale, borderColor: BRAND_COLORS.green },
              }}
            />
          ))}
        </Stack>
      </Box>

      {/* Conversation */}
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2, bgcolor: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {messages.map((m) => (
          <Stack
            key={m.id}
            direction="row"
            spacing={1.25}
            alignItems="flex-start"
            sx={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}
          >
            {m.role === 'assistant' && (
              <Avatar sx={{ width: 30, height: 30, bgcolor: BRAND_COLORS.navy }}>
                <Bot size={16} color="#5EEAD4" />
              </Avatar>
            )}
            <Box
              sx={{
                px: 1.75,
                py: 1.2,
                borderRadius: 2.5,
                bgcolor: m.role === 'user' ? BRAND_COLORS.green : '#FFFFFF',
                color: m.role === 'user' ? '#FFFFFF' : 'text.primary',
                border: m.role === 'user' ? 'none' : `1px solid ${BRAND_COLORS.border}`,
              }}
            >
              <Typography variant="body2" sx={{ lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                {m.text}
              </Typography>
              {m.provider && (
                <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'text.secondary', fontSize: '0.68rem' }}>
                  Source: {m.provider} {m.notice ? `• ${m.notice}` : ''}
                </Typography>
              )}
            </Box>
            {m.role === 'user' && (
              <Avatar sx={{ width: 30, height: 30, bgcolor: BRAND_COLORS.greenLight }}>
                <UserIcon size={16} color="#FFFFFF" />
              </Avatar>
            )}
          </Stack>
        ))}

        {loading && (
          <Stack direction="row" spacing={1.25} alignItems="center">
            <Avatar sx={{ width: 30, height: 30, bgcolor: BRAND_COLORS.navy }}>
              <Bot size={16} color="#5EEAD4" />
            </Avatar>
            <Paper variant="outlined" sx={{ px: 2, py: 1, borderRadius: 2.5, display: 'flex', alignItems: 'center', gap: 1 }}>
              <CircularProgress size={14} />
              <Typography variant="caption" color="text.secondary">
                Checking match stats...
              </Typography>
            </Paper>
          </Stack>
        )}
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ borderRadius: 0 }}>
          {error}
        </Alert>
      )}

      <Box sx={{ p: 1.5, borderTop: `1px solid ${BRAND_COLORS.border}`, bgcolor: '#FFFFFF' }}>
        <Stack
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          direction="row"
          spacing={1}
        >
          <TextField
            fullWidth
            size="small"
            placeholder={listening ? 'Listening... speak your question' : 'Ask about score, striker, run rate, wickets, top scorer...'}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={loading}
          />
          <Tooltip title={listening ? 'Stop voice input' : 'Voice Ask the match'}>
            <IconButton
              type="button"
              onClick={toggleVoiceInput}
              disabled={loading}
              aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
              sx={{
                bgcolor: listening ? BRAND_COLORS.wicketRed : '#F1F5F9',
                color: listening ? '#FFFFFF' : BRAND_COLORS.navy,
                '&:hover': { bgcolor: listening ? BRAND_COLORS.wicketDark : '#E2E8F0' },
              }}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </IconButton>
          </Tooltip>
          <IconButton
            type="submit"
            disabled={!question.trim() || loading}
            aria-label="Ask AI"
            sx={{
              bgcolor: BRAND_COLORS.navy,
              color: '#FFF',
              '&:hover': { bgcolor: BRAND_COLORS.navySoft },
              '&.Mui-disabled': { bgcolor: '#E2E8F0', color: '#94A3B8' },
            }}
          >
            <Send size={18} />
          </IconButton>
        </Stack>
      </Box>
    </Paper>
  );
};
