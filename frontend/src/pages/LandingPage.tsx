import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Container,
  Grid2,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import {
  ArrowRight,
  Bot,
  ChevronLeft,
  ChevronRight,
  Globe,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { MatchCard } from '../components/MatchCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { BRAND_COLORS } from '../theme/theme';
import type { MatchSummary } from '../types';

interface HeroSlide {
  image: string;
  badge: string;
  title: string;
  highlight: string;
  subtitle: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    image: '/images/hero-stadium-night.jpg',
    badge: 'REAL-TIME BROADCAST CENTRE',
    title: 'Experience Every Delivery',
    highlight: 'In Real Time.',
    subtitle:
      'Live WebSocket scoreboards with sequence-guaranteed replay, accurate ball-by-ball commentary, full squads, and real CricketData.org fixtures.',
  },
  {
    image: '/images/hero-batter-action.jpg',
    badge: 'PREDICT & COMPETE LIVE',
    title: 'Call the Next Over.',
    highlight: 'Rule the Podium.',
    subtitle:
      'Predict 0–5, 6–10, or 11+ runs before each over begins. Automatic locking, exactly-once backend scoring, and live tie-aware leaderboard ranks.',
  },
  {
    image: '/images/hero-cricket-ball.jpg',
    badge: 'GROQ AI MATCH ANALYST',
    title: 'Ask Anything About',
    highlight: 'The Live Match.',
    subtitle:
      'Instant AI answers strictly grounded in stored MongoDB match data, paired with asynchronous ball commentary and moderated fan chat.',
  },
];

const FEATURES = [
  {
    icon: <Radio size={22} color="#FB7185" />,
    tint: 'rgba(225, 29, 72, 0.1)',
    title: 'WebSocket Live Scoreboard',
    desc: 'Standard WebSocket streaming with per-match sequence numbers and race-free reconnect replay so you never miss a single delivery.',
  },
  {
    icon: <Zap size={22} color="#008767" />,
    tint: 'rgba(0, 135, 103, 0.1)',
    title: 'Accurate Cricket Scoring Engine',
    desc: 'Full laws-compliant ball simulator handling wides, no-balls, byes, leg-byes, run-outs, strike rotation, maidens, CRR, RRR, and SR.',
  },
  {
    icon: <Target size={22} color="#2563EB" />,
    tint: 'rgba(37, 99, 235, 0.1)',
    title: 'Over Predictions & Leaderboard',
    desc: 'Lock in your over run bucket before the first ball. Exact hits earn +10 pts, adjacent +3 pts, reflected instantly on a tiered podium.',
  },
  {
    icon: <MessageSquare size={22} color="#7C3AED" />,
    tint: 'rgba(124, 58, 237, 0.1)',
    title: 'Moderated Real-Time Fan Chat',
    desc: 'Chat live during matches with sliding-window rate limiting (5 msgs / 10s) and strict AI + safety-policy moderation.',
  },
  {
    icon: <Bot size={22} color="#D97706" />,
    tint: 'rgba(217, 119, 6, 0.1)',
    title: 'Groq AI Assistant & Commentary',
    desc: 'Data-grounded Q&A about scores, strikers, top scorers, and last overs — plus non-blocking asynchronous commentary per ball.',
  },
  {
    icon: <Globe size={22} color="#0284C7" />,
    tint: 'rgba(2, 132, 199, 0.1)',
    title: 'Hybrid CricketData.org Live Feed',
    desc: 'Quota-safe real-world fixture syncing with daily budget tracking, toss & winner info, scorecards, and smart squad derivation.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Open the Match Centre',
    desc: 'Browse real synced CricketData.org matches and live simulated fixtures across T10, T20, ODI, and Test formats.',
  },
  {
    num: '02',
    title: 'Follow, Predict & Chat',
    desc: 'Track live batters & bowlers side-by-side, read over-by-over commentary, submit over predictions, and join moderated fan chat.',
  },
  {
    num: '03',
    title: 'Ask AI & Climb the Ranks',
    desc: 'Query the Groq AI Match Analyst for grounded insights and earn leaderboard points as every over finishes automatically.',
  },
];

export const LandingPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [matches, setMatches] = useState<MatchSummary[]>([]);

  useEffect(() => {
    api
      .get<MatchSummary[]>('/api/matches')
      .then(({ data }) => setMatches(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const goPrev = () => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  const goNext = () => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);

  const previewMatches = [
    ...matches.filter((m) => m.status === 'LIVE'),
    ...matches.filter((m) => m.status === 'UPCOMING'),
    ...matches.filter((m) => m.status === 'COMPLETED'),
  ].slice(0, 3);

  const currentSlide = HERO_SLIDES[slideIdx];

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      {/* FULL-WIDTH HERO SECTION WITH SLIDING CAROUSEL */}
      <Box
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        sx={{
          position: 'relative',
          height: { xs: 'auto', sm: 620, md: 'calc(100vh - 62px)' },
          minHeight: { xs: 510, sm: 620, md: 640 },
          maxHeight: { md: 820 },
          display: 'flex',
          alignItems: 'center',
          py: { xs: 8, sm: 0 },
          overflow: 'hidden',
          bgcolor: BRAND_COLORS.navyDark,
        }}
      >
        {/* Background Slides */}
        {HERO_SLIDES.map((slide, idx) => {
          const active = idx === slideIdx;
          return (
            <Box
              key={slide.image}
              sx={{
                position: 'absolute',
                inset: 0,
                opacity: active ? 1 : 0,
                transition: 'opacity 0.9s cubic-bezier(0.22, 1, 0.36, 1)',
                zIndex: 0,
              }}
            >
              <Box
                component="img"
                src={slide.image}
                alt={slide.title}
                className={active ? 'hero-slide-img-active' : undefined}
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center',
                }}
              />
            </Box>
          );
        })}

        {/* Broadcast Dark Gradient Overlay for Ultra-Crisp Readability */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 1,
            background:
              'linear-gradient(95deg, rgba(6,14,26,0.92) 0%, rgba(10,22,40,0.74) 48%, rgba(6,14,26,0.28) 100%)',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 1,
            background: 'linear-gradient(180deg, rgba(6,14,26,0.3) 0%, transparent 35%, rgba(6,14,26,0.72) 100%)',
          }}
        />

        {/* Hero Foreground Content */}
        <Container
          maxWidth="xl"
          sx={{
            position: 'relative',
            zIndex: 2,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Box sx={{ maxWidth: 660, color: '#FFFFFF', pr: { xs: 2, md: 0 } }}>
            <Chip
              icon={<Sparkles size={13} />}
              label={currentSlide.badge}
              size="small"
              sx={{
                mb: 2.5,
                bgcolor: 'rgba(16, 217, 168, 0.16)',
                color: '#5EEAD4',
                border: '1px solid rgba(16, 217, 168, 0.38)',
                fontWeight: 800,
                letterSpacing: '0.07em',
                fontSize: '0.7rem',
                height: 28,
                '& .MuiChip-icon': { color: '#5EEAD4' },
              }}
            />

            <Typography
              variant="h1"
              sx={{
                fontSize: { xs: '2rem', sm: '3.1rem', md: '3.85rem' },
                lineHeight: 1.09,
                fontWeight: 800,
                mb: 2,
                textShadow: '0 4px 22px rgba(0,0,0,0.35)',
              }}
            >
              {currentSlide.title}
              <br />
              <Box component="span" sx={{ color: BRAND_COLORS.greenGlow }}>
                {currentSlide.highlight}
              </Box>
            </Typography>

            <Typography
              variant="body1"
              sx={{
                color: 'rgba(255,255,255,0.84)',
                fontSize: { xs: '0.96rem', md: '1.1rem' },
                lineHeight: 1.62,
                mb: 3.5,
                maxWidth: 560,
              }}
            >
              {currentSlide.subtitle}
            </Typography>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} flexWrap="wrap" useFlexGap>
              <Button
                component={RouterLink}
                to="/home"
                variant="contained"
                size="large"
                endIcon={<ArrowRight size={19} />}
                sx={{
                  py: 1.4,
                  px: 3.25,
                  width: { xs: '100%', sm: 'auto' },
                  fontSize: '0.96rem',
                  fontWeight: 700,
                  boxShadow: '0 10px 26px rgba(0, 184, 141, 0.38)',
                }}
              >
                Open Match Centre
              </Button>

              {!isAuthenticated ? (
                <Button
                  component={RouterLink}
                  to="/signup"
                  variant="outlined"
                  size="large"
                  sx={{
                    py: 1.4,
                    px: 3,
                    width: { xs: '100%', sm: 'auto' },
                    fontSize: '0.95rem',
                    color: '#FFFFFF',
                    borderColor: 'rgba(255,255,255,0.38)',
                    bgcolor: 'rgba(255,255,255,0.06)',
                    backdropFilter: 'blur(6px)',
                    '&:hover': {
                      borderColor: '#FFFFFF',
                      bgcolor: 'rgba(255,255,255,0.14)',
                    },
                  }}
                >
                  Create Free Account
                </Button>
              ) : (
                <Button
                  component={RouterLink}
                  to="/live"
                  variant="outlined"
                  size="large"
                  startIcon={<span className="live-dot-bright" />}
                  sx={{
                    py: 1.4,
                    px: 3,
                    width: { xs: '100%', sm: 'auto' },
                    fontSize: '0.95rem',
                    color: '#FFFFFF',
                    borderColor: 'rgba(255,255,255,0.35)',
                    bgcolor: 'rgba(255,255,255,0.06)',
                    backdropFilter: 'blur(6px)',
                    '&:hover': { borderColor: '#5EEAD4', bgcolor: 'rgba(255,255,255,0.12)' },
                  }}
                >
                  Watch Live Scores
                </Button>
              )}
            </Stack>
          </Box>
        </Container>

        {/* Carousel Prev / Next Arrows */}
        <IconButton
          onClick={goPrev}
          aria-label="Previous slide"
          sx={{
            position: 'absolute',
            left: { xs: 8, md: 20 },
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 3,
            color: '#FFFFFF',
            bgcolor: 'rgba(6,14,26,0.45)',
            border: '1px solid rgba(255,255,255,0.18)',
            '&:hover': { bgcolor: 'rgba(0,184,141,0.5)' },
            display: { xs: 'none', sm: 'inline-flex' },
          }}
        >
          <ChevronLeft size={22} />
        </IconButton>
        <IconButton
          onClick={goNext}
          aria-label="Next slide"
          sx={{
            position: 'absolute',
            right: { xs: 8, md: 20 },
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 3,
            color: '#FFFFFF',
            bgcolor: 'rgba(6,14,26,0.45)',
            border: '1px solid rgba(255,255,255,0.18)',
            '&:hover': { bgcolor: 'rgba(0,184,141,0.5)' },
            display: { xs: 'none', sm: 'inline-flex' },
          }}
        >
          <ChevronRight size={22} />
        </IconButton>

        {/* Carousel Dot Indicators */}
        <Stack
          direction="row"
          spacing={1}
          sx={{
            position: 'absolute',
            bottom: 30,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 3,
          }}
        >
          {HERO_SLIDES.map((s, idx) => (
            <Box
              key={s.image}
              onClick={() => setSlideIdx(idx)}
              role="button"
              tabIndex={0}
              aria-label={`Slide ${idx + 1}`}
              sx={{
                width: idx === slideIdx ? 32 : 10,
                height: 10,
                borderRadius: 99,
                cursor: 'pointer',
                bgcolor: idx === slideIdx ? BRAND_COLORS.greenGlow : 'rgba(255,255,255,0.4)',
                transition: 'all 0.25s ease',
              }}
            />
          ))}
        </Stack>
      </Box>

      {/* LIVE MATCHES PREVIEW */}
      {previewMatches.length > 0 && (
        <Container maxWidth="xl" sx={{ pt: { xs: 6, md: 8 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1.5} sx={{ mb: 3 }}>
            <Box>
              <Typography variant="overline" sx={{ color: BRAND_COLORS.green, fontWeight: 800, letterSpacing: '0.1em' }}>
                Happening Now
              </Typography>
              <Typography variant="h4" fontWeight={800} color="secondary.main">
                Featured Match Centres
              </Typography>
            </Box>
            <Button component={RouterLink} to="/home" endIcon={<ArrowRight size={16} />} variant="outlined" sx={{ alignSelf: { xs: 'flex-start', sm: 'auto' } }}>
              View All Matches
            </Button>
          </Stack>
          <Grid2 container spacing={2.5}>
            {previewMatches.map((m) => (
              <Grid2 key={m.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                <MatchCard match={m} />
              </Grid2>
            ))}
          </Grid2>
        </Container>
      )}

      {/* COMPLETE FEATURES GRID */}
      <Container maxWidth="xl" sx={{ pt: { xs: 6, md: 9 } }}>
        <Box sx={{ textAlign: 'center', maxWidth: 640, mx: 'auto', mb: 5 }}>
          <Typography variant="overline" sx={{ color: BRAND_COLORS.green, fontWeight: 800, letterSpacing: '0.1em' }}>
            Complete Platform
          </Typography>
          <Typography variant="h3" fontWeight={800} color="secondary.main" sx={{ mt: 0.5, mb: 1.5, fontSize: { xs: '1.85rem', md: '2.45rem' } }}>
            Built Like a Real Broadcast Centre
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Every layer — from live WebSocket sequence replay to accurate cricket scoring laws,
            moderated fan chat, and Groq AI analysis — engineered end to end.
          </Typography>
        </Box>

        <Grid2 container spacing={2.5}>
          {FEATURES.map((f) => (
            <Grid2 key={f.title} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Paper
                variant="outlined"
                sx={{
                  p: 3,
                  height: '100%',
                  borderRadius: '16px',
                  transition: 'transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease',
                  '&:hover': {
                    transform: 'translateY(-4px)',
                    boxShadow: '0 14px 32px rgba(10, 22, 40, 0.08)',
                    borderColor: BRAND_COLORS.greenLight,
                  },
                }}
              >
                <Box
                  sx={{
                    width: 46,
                    height: 46,
                    borderRadius: '12px',
                    bgcolor: f.tint,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mb: 2,
                  }}
                >
                  {f.icon}
                </Box>
                <Typography variant="h6" fontWeight={800} color="secondary.main" gutterBottom>
                  {f.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                  {f.desc}
                </Typography>
              </Paper>
            </Grid2>
          ))}
        </Grid2>
      </Container>

      {/* HOW IT WORKS */}
      <Container maxWidth="xl" sx={{ pt: { xs: 6, md: 9 } }}>
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 3, md: 5 },
            borderRadius: '20px',
            bgcolor: '#FFFFFF',
          }}
        >
          <Box sx={{ textAlign: 'center', mb: 4 }}>
            <Typography variant="overline" sx={{ color: BRAND_COLORS.green, fontWeight: 800, letterSpacing: '0.1em' }}>
              Simple Flow
            </Typography>
            <Typography variant="h4" fontWeight={800} color="secondary.main">
              How Krikbuzz Live Works
            </Typography>
          </Box>
          <Grid2 container spacing={3}>
            {STEPS.map((st) => (
              <Grid2 key={st.num} size={{ xs: 12, md: 4 }}>
                <Stack spacing={1.25}>
                  <Typography
                    variant="h3"
                    sx={{
                      color: BRAND_COLORS.greenPale,
                      WebkitTextStroke: `1.5px ${BRAND_COLORS.green}`,
                      fontWeight: 900,
                      lineHeight: 1,
                    }}
                  >
                    {st.num}
                  </Typography>
                  <Typography variant="h6" fontWeight={800} color="secondary.main">
                    {st.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                    {st.desc}
                  </Typography>
                </Stack>
              </Grid2>
            ))}
          </Grid2>
        </Paper>
      </Container>

      {/* FINAL CTA BAND */}
      <Container maxWidth="xl" sx={{ py: { xs: 6, md: 9 } }}>
        <Box
          className="stadium-hero"
          sx={{
            p: { xs: 4, md: 6 },
            borderRadius: '20px',
            textAlign: 'center',
            color: '#FFFFFF',
            boxShadow: '0 20px 44px rgba(6, 14, 26, 0.22)',
          }}
        >
          <Trophy size={36} color={BRAND_COLORS.gold} style={{ marginBottom: 12 }} />
          <Typography variant="h3" fontWeight={800} sx={{ fontSize: { xs: '1.85rem', md: '2.5rem' }, mb: 1.5 }}>
            Ready for Every Ball?
          </Typography>
          <Typography variant="body1" sx={{ color: 'rgba(255,255,255,0.78)', maxWidth: 520, mx: 'auto', mb: 3.5 }}>
            Jump straight into the live Match Centre to track scores, read ball-by-ball commentary,
            inspect full squads, and test your prediction streak.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.75} justifyContent="center" flexWrap="wrap" useFlexGap>
            <Button
              component={RouterLink}
              to="/home"
              variant="contained"
              size="large"
              endIcon={<ArrowRight size={18} />}
              sx={{ px: 3.5, py: 1.35, width: { xs: '100%', sm: 'auto' } }}
            >
              Open Match Centre
            </Button>
            {!isAuthenticated && (
              <Button
                component={RouterLink}
                to="/login"
                variant="outlined"
                size="large"
                sx={{
                  px: 3,
                  py: 1.35,
                  width: { xs: '100%', sm: 'auto' },
                  color: '#FFFFFF',
                  borderColor: 'rgba(255,255,255,0.35)',
                  '&:hover': { borderColor: '#FFFFFF', bgcolor: 'rgba(255,255,255,0.1)' },
                }}
              >
                Login
              </Button>
            )}
          </Stack>
        </Box>
      </Container>
    </Box>
  );
};
