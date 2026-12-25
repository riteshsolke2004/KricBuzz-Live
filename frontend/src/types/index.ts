export type UserRole = 'USER' | 'ADMIN' | 'fan' | 'admin';
export type MatchFormat = 'T20' | 'ODI' | 'T10' | 'TEST';
export type MatchStatus = 'UPCOMING' | 'LIVE' | 'PAUSED' | 'COMPLETED';
export type ExtrasType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';
export type DismissalType = 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface User {
  id: string;
  fullName: string;
  name?: string;
  username: string;
  email: string;
  role: UserRole;
  totalPoints: number;
  createdAt: string;
}

export interface AuthResponse {
  token?: string;
  accessToken: string;
  tokenType: string;
  user: User;
}

export interface InningsHighlight {
  innings: number;
  battingTeam?: string;
  highlights: string[];
  provider: string;
  generatedAt?: string;
}

export interface TeamInfo {
  name: string;
  shortName: string;
  color: string;
  img?: string | null;
  players: string[];
}

export interface ScoreSummary {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  requiredRunRate: number | null;
  runsRequired?: number | null;
  ballsRemaining?: number | null;
  target: number | null;
  currentOverNumber?: number;
  lastOverCompleted?: boolean;
}

export interface InningsShort {
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: TeamInfo;
  teamB: TeamInfo;
  venue: string;
  matchFormat: MatchFormat;
  totalOvers: number;
  scheduledAt: string;
  status: MatchStatus;
  currentInnings: number;
  battingTeam: string | null;
  bowlingTeam: string | null;
  firstInningsBattingTeam?: string | null;
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  tossWinner?: string | null;
  tossDecision?: 'BAT' | 'BOWL' | 'FIELD' | null;
  tossText?: string | null;
  target: number | null;
  result: string | null;
  winner: string | null;
  currentScore: ScoreSummary;
  inningsSummary: Record<string, InningsShort>;
  lastSequenceNumber: number;
  isSimulated: boolean;
  dataSource?: 'SIMULATED' | 'LIVE_API';
  externalMatchId?: string | null;
  hasSquad?: boolean | null;
  fantasyEnabled?: boolean | null;
  bbbEnabled?: boolean | null;
  infoSyncedAt?: string | null;
  lastSyncedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
}

export interface BowlerLine {
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface BallBadge {
  sequenceNumber: number;
  label: string;
  displayOver: string;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  deliveryType: string;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  player: string;
  dismissal: string;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  legalBalls: number;
  isComplete: boolean;
  bowler: string;
  balls: BallBadge[];
}

export interface InningsDetail {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  runsRequired: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  batting: BatterLine[];
  bowling: BowlerLine[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  currentOverNumber: number;
  currentOverBalls: BallBadge[];
  recentOverBalls: BallBadge[];
  lastOverCompleted: boolean;
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  isAllOut: boolean;
  isOversComplete: boolean;
  isTargetChased: boolean;
}

export interface Scorecard {
  demoCycle?: number;
  matchId: string;
  title: string;
  status: MatchStatus;
  matchFormat: MatchFormat;
  totalOvers: number;
  venue: string;
  isSimulated: boolean;
  dataSource?: 'SIMULATED' | 'LIVE_API';
  hasSquad?: boolean | null;
  fantasyEnabled?: boolean | null;
  bbbEnabled?: boolean | null;
  lastSyncedAt?: string | null;
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  tossWinner?: string | null;
  tossDecision?: 'BAT' | 'BOWL' | 'FIELD' | null;
  tossText?: string | null;
  target: number | null;
  lastSequenceNumber: number;
  result: string | null;
  winner: string | null;
  currentScore: ScoreSummary;
  lastSixDeliveries: BallBadge[];
  innings: InningsDetail[];
  inningsSummary: Record<string, InningsShort>;
  inningsHighlights?: Record<string, InningsHighlight>;
}

export interface BallRecord {
  cycle?: number;
  id: string;
  matchId: string;
  seq?: number;
  sequenceNumber: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  displayOver: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: { type: ExtrasType; runs: number };
  totalRuns: number;
  isLegal: boolean;
  deliveryType: string;
  wicket: {
    isWicket: boolean;
    dismissalType: DismissalType | null;
    playerOut: string | null;
    fielder: string | null;
  } | null;
  newBatter?: string | null;
  timestamp: string;
}

export interface CommentaryItem {
  id: string;
  matchId: string;
  sequenceNumber: number;
  text: string;
  source: string;
  overLabel: string;
  deliveryType: string;
  totalRuns: number;
  isWicket: boolean;
  generatedAt: string;
}

export interface PredictionItem {
  id: string;
  userId: string;
  username: string;
  matchId: string;
  innings: number;
  overNumber: number;
  predictedBucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: string | null;
  pointsAwarded: number | null;
  status: 'PENDING' | 'LOCKED' | 'SCORED' | 'VOID';
  scoredAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  totalPoints: number;
  totalPredictions: number;
  scoredPredictions: number;
  correctPredictions: number;
  accuracy: number;
}

export interface LeaderboardResponse {
  scope: 'overall' | 'match';
  matchId: string | null;
  entries: LeaderboardEntry[];
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  message: string;
  moderationStatus: string;
  moderationProvider: string;
  createdAt: string;
}

export interface AIAskResponse {
  matchId: string;
  question: string;
  answer: string;
  provider: string;
  grounded: boolean;
  notice: string | null;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  link: string;
  imageUrl: string | null;
  source: string;
  category: 'CRICKET' | 'FOOTBALL' | 'TENNIS' | 'SPORTS' | string;
  publishedAt: string;
  readTimeMinutes: number;
  fetchedAt?: string | null;
  brief?: string | null;
  briefSource?: string | null;
}

export interface NewsListResponse {
  articles: NewsArticle[];
  count: number;
  newCount?: number;
  sources: string[];
  lastFetchedAt: string | null;
}
