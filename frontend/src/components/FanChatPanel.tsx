import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { MessageSquare, Send, ShieldAlert, X } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { api, extractErrorMessage } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { ChatMessage } from '../types';
import { formatTime } from '../utils/formatters';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  onMessageSent?: (msg: ChatMessage) => void;
  height?: number | string;
  onClose?: () => void;
}

export const FanChatPanel: React.FC<FanChatPanelProps> = ({
  matchId,
  messages,
  onMessageSent,
  height = 420,
  onClose,
}) => {
  const { user, isAuthenticated } = useAuth();
  const { notify } = useNotification();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || sending) return;
    setError(null);
    setSending(true);
    try {
      const { data } = await api.post<ChatMessage>(`/api/matches/${matchId}/chat`, { message: cleaned });
      setText('');
      onMessageSent?.(data);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Could not send message.');
      setError(msg);
      notify(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', display: 'flex', flexDirection: 'column', height }}>
      <Box sx={{ px: 2, py: 1.5, bgcolor: BRAND_COLORS.navy, color: '#FFF' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={1} alignItems="center">
            <MessageSquare size={17} color={BRAND_COLORS.greenLight} />
            <Typography variant="subtitle2" fontWeight={700}>Live Fan Chat</Typography>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.68)' }}>
              Moderated • 5/10s limit
            </Typography>
            {onClose && (
              <IconButton
                aria-label="Close Live Fan Chat"
                onClick={onClose}
                size="small"
                sx={{
                  color: '#FFFFFF',
                  bgcolor: 'rgba(255,255,255,0.12)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' },
                }}
              >
                <X size={16} />
              </IconButton>
            )}
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', p: 2, bgcolor: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {messages.length === 0 ? (
          <Stack alignItems="center" justifyContent="center" sx={{ flex: 1, opacity: 0.7 }}>
            <MessageSquare size={28} color="#94A3B8" />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              No messages yet. Kick off the match chatter!
            </Typography>
          </Stack>
        ) : (
          messages.map((m) => {
            const isMine = user?.id === m.userId;
            return (
              <Stack
                key={m.id}
                direction="row"
                spacing={1}
                alignItems="flex-start"
                className="animate-in"
                sx={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '88%' }}
              >
                {!isMine && (
                  <Avatar sx={{ width: 28, height: 28, bgcolor: BRAND_COLORS.navySoft, fontSize: '0.72rem', fontWeight: 700, mt: 0.25 }}>
                    {m.username.charAt(0).toUpperCase()}
                  </Avatar>
                )}
                <Box
                  sx={{
                    px: 1.5,
                    py: 1,
                    borderRadius: 2.5,
                    bgcolor: isMine ? BRAND_COLORS.green : '#FFFFFF',
                    color: isMine ? '#FFFFFF' : 'text.primary',
                    border: isMine ? 'none' : `1px solid ${BRAND_COLORS.border}`,
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.25 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, opacity: isMine ? 0.92 : 0.85 }}>
                      {isMine ? 'You' : m.username}
                    </Typography>
                    <Typography variant="caption" sx={{ fontSize: '0.66rem', opacity: 0.7 }}>
                      {formatTime(m.createdAt)}
                    </Typography>
                  </Stack>
                  <Typography variant="body2" sx={{ wordBreak: 'break-word', lineHeight: 1.38 }}>
                    {m.message}
                  </Typography>
                </Box>
              </Stack>
            );
          })
        )}
        <div ref={bottomRef} />
      </Box>

      {error && (
        <Alert
          severity="warning"
          icon={<ShieldAlert size={16} />}
          onClose={() => setError(null)}
          sx={{ borderRadius: 0, py: 0.5, fontSize: '0.78rem' }}
        >
          {error}
        </Alert>
      )}

      <Box sx={{ p: 1.5, borderTop: `1px solid ${BRAND_COLORS.border}`, bgcolor: '#FFFFFF' }}>
        {isAuthenticated ? (
          <Stack component="form" onSubmit={handleSend} direction="row" spacing={1} alignItems="center">
            <TextField
              fullWidth
              size="small"
              placeholder="Say something about the match..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              inputProps={{ maxLength: 500 }}
              disabled={sending}
            />
            <IconButton
              type="submit"
              color="primary"
              disabled={!text.trim() || sending}
              aria-label="Send message"
              sx={{
                bgcolor: BRAND_COLORS.green,
                color: '#FFF',
                '&:hover': { bgcolor: '#007A5E' },
                '&.Mui-disabled': { bgcolor: '#E2E8F0', color: '#94A3B8' },
              }}
            >
              <Send size={18} />
            </IconButton>
          </Stack>
        ) : (
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="caption" color="text.secondary">
              Sign in to join the live fan chat
            </Typography>
            <Button component={RouterLink} to="/login" size="small" variant="outlined">
              Login
            </Button>
          </Stack>
        )}
      </Box>
    </Paper>
  );
};
