import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  IconButton,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Clock, ExternalLink, Newspaper, Sparkles, X } from 'lucide-react';
import { api } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { NewsArticle } from '../types';

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function getCategoryColor(cat: string): { bg: string; color: string; gradient: string } {
  const c = (cat || '').toUpperCase();
  if (c === 'CRICKET') {
    return {
      bg: BRAND_COLORS.greenPale,
      color: BRAND_COLORS.green,
      gradient: 'linear-gradient(135deg, #064E3B 0%, #0A1628 100%)',
    };
  }
  if (c === 'FOOTBALL') {
    return {
      bg: '#EFF6FF',
      color: '#1D4ED8',
      gradient: 'linear-gradient(135deg, #1E3A8A 0%, #0A1628 100%)',
    };
  }
  if (c === 'TENNIS') {
    return {
      bg: '#FEF3C7',
      color: '#92400E',
      gradient: 'linear-gradient(135deg, #78350F 0%, #0A1628 100%)',
    };
  }
  return {
    bg: '#F3E8FF',
    color: '#6D28D9',
    gradient: 'linear-gradient(135deg, #4C1D95 0%, #0A1628 100%)',
  };
}

interface NewsBriefDialogProps {
  article: NewsArticle | null;
  onClose: () => void;
}

export const NewsBriefDialog: React.FC<NewsBriefDialogProps> = ({ article, onClose }) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [brief, setBrief] = useState<string | null>(null);
  const [briefSource, setBriefSource] = useState<string | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!article) return;
    setImgFailed(false);
    setBrief(article.brief || null);
    setBriefSource(article.briefSource || null);

    if (article.brief) return;

    let active = true;
    setLoadingBrief(true);
    api
      .post<{ brief: string; source: string }>(`/api/news/${article.id}/brief`)
      .then(({ data }) => {
        if (!active) return;
        setBrief(data.brief);
        setBriefSource(data.source);
      })
      .catch(() => {
        if (!active) return;
        setBrief(article.summary);
        setBriefSource('RSS_EXCERPT');
      })
      .finally(() => {
        if (active) setLoadingBrief(false);
      });

    return () => {
      active = false;
    };
  }, [article]);

  if (!article) return null;
  const catStyle = getCategoryColor(article.category);

  const briefLines = (brief || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <Dialog
      open={Boolean(article)}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      fullScreen={isMobile}
      PaperProps={{
        sx: {
          borderRadius: isMobile ? 0 : '16px',
          overflow: 'hidden',
          maxHeight: isMobile ? '100dvh' : '90vh',
        },
      }}
    >
      {/* Hero Image Banner */}
      <Box
        sx={{
          position: 'relative',
          height: { xs: 200, sm: 270 },
          background: catStyle.gradient,
          overflow: 'hidden',
        }}
      >
        {article.imageUrl && !imgFailed ? (
          <Box
            component="img"
            src={article.imageUrl}
            alt={article.title}
            onError={() => setImgFailed(true)}
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', opacity: 0.4 }}>
            <Newspaper size={52} color="#FFFFFF" />
          </Stack>
        )}

        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, rgba(6,14,26,0.35) 0%, rgba(6,14,26,0.82) 100%)',
          }}
        />

        <IconButton
          onClick={onClose}
          aria-label="Close brief"
          sx={{
            position: 'absolute',
            top: 12,
            right: 12,
            bgcolor: 'rgba(6,14,26,0.65)',
            color: '#FFFFFF',
            '&:hover': { bgcolor: 'rgba(6,14,26,0.9)' },
          }}
        >
          <X size={20} />
        </IconButton>

        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
          sx={{ position: 'absolute', bottom: 14, left: { xs: 14, sm: 20 }, right: { xs: 14, sm: 20 } }}
        >
          <Chip
            size="small"
            label={article.category}
            sx={{ bgcolor: catStyle.color, color: '#FFFFFF', fontWeight: 800, fontSize: '0.68rem', height: 22 }}
          />
          <Chip
            size="small"
            label={article.source}
            sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#FFFFFF', fontWeight: 700, fontSize: '0.68rem', height: 22, backdropFilter: 'blur(4px)' }}
          />
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: 'rgba(255,255,255,0.88)' }}>
            <Clock size={12} />
            <Typography variant="caption" fontWeight={600}>
              {formatRelativeTime(article.publishedAt)} • {article.readTimeMinutes} min read
            </Typography>
          </Stack>
        </Stack>
      </Box>

      <DialogContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
        <Typography variant="h5" fontWeight={800} color="secondary.main" sx={{ lineHeight: 1.25, mb: 2 }}>
          {article.title}
        </Typography>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2.5 }}>
          Published: {new Date(article.publishedAt).toLocaleString()} • Source: <strong>{article.source}</strong>
        </Typography>

        {/* Brief Summary Card */}
        <Box
          sx={{
            p: 2.5,
            borderRadius: '12px',
            bgcolor: '#F3F8F6',
            border: '1px solid #C6EDE1',
            mb: 2.5,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }} flexWrap="wrap" gap={0.75}>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Sparkles size={16} color={BRAND_COLORS.green} />
              <Typography variant="subtitle2" fontWeight={800} color="primary.dark">
                Quick News Brief
              </Typography>
            </Stack>
            {briefSource && (
              <Chip
                size="small"
                label={briefSource === 'RSS_EXCERPT' ? 'Publisher Summary' : `${briefSource} Brief`}
                sx={{ height: 20, fontSize: '0.64rem', bgcolor: '#FFFFFF', color: BRAND_COLORS.green, border: '1px solid #BCEAD9' }}
              />
            )}
          </Stack>

          {loadingBrief ? (
            <Stack spacing={1}>
              <Skeleton width="100%" height={20} />
              <Skeleton width="92%" height={20} />
              <Skeleton width="78%" height={20} />
            </Stack>
          ) : (
            <Stack spacing={1}>
              {briefLines.map((line, i) => {
                const isBullet = line.startsWith('•') || line.startsWith('- ') || line.startsWith('* ');
                return (
                  <Typography
                    key={i}
                    variant="body2"
                    sx={{
                      lineHeight: 1.6,
                      color: 'text.primary',
                      pl: isBullet ? 1.5 : 0,
                      fontWeight: isBullet ? 500 : 400,
                    }}
                  >
                    {line}
                  </Typography>
                );
              })}
            </Stack>
          )}
        </Box>

        <Divider sx={{ my: 2 }} />

        <Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
          Original Publisher Excerpt
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
          {article.summary}
        </Typography>
      </DialogContent>

      <DialogActions
        sx={{
          px: { xs: 2, sm: 3.5 },
          py: 2,
          pb: { xs: 'calc(14px + env(safe-area-inset-bottom))', sm: 2 },
          borderTop: `1px solid ${BRAND_COLORS.border}`,
          flexDirection: { xs: 'column-reverse', sm: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', sm: 'center' },
          gap: 1,
        }}
      >
        <Button onClick={onClose} variant="outlined" sx={{ width: { xs: '100%', sm: 'auto' }, ml: { xs: '0 !important', sm: 0 } }}>
          Close
        </Button>
        <Button
          component="a"
          href={article.link}
          target="_blank"
          rel="noopener noreferrer"
          variant="contained"
          endIcon={<ExternalLink size={16} />}
          sx={{ width: { xs: '100%', sm: 'auto' }, ml: { xs: '0 !important', sm: 0 } }}
        >
          Read Full Article
        </Button>
      </DialogActions>
    </Dialog>
  );
};
