// ===== 投稿関連 =====
export interface Post {
  id: string;
  threadsId?: string;
  content: string;
  type: PostType;
  pattern: PostPattern;
  theme: string;
  subTheme: string;
  qualityScore: number;
  scoreBreakdown: ScoreBreakdown;
  status: PostStatus;
  isAffiliate: boolean;
  affiliateLink?: string;
  createdAt: string;
  postedAt?: string;
  metrics?: PostMetrics;
}

export type PostStatus = 'draft' | 'queued' | 'posted' | 'rejected' | 'failed';

export type PostType = 'single' | 'comment_bait' | 'thread' | 'affiliate';

export type PostPattern =
  | 'expose'          // 暴露系
  | 'demand_check'    // 需要確認型
  | 'list'            // リスト系
  | 'assertion'       // 断言型
  | 'question'        // 問いかけ型
  | 'comparison'      // 比較型
  | 'story'           // ストーリー型
  | 'controversial'   // 賛否両論型
  | 'tips'            // Tips系
  | 'myth_bust'       // 常識破壊型
  | 'before_after'    // ビフォーアフター型
  | 'ranking'         // ランキング型
  | 'confession'      // 告白型
  | 'prediction'      // 予測型
  | 'checklist';      // チェックリスト型

export interface ScoreBreakdown {
  hookStrength: number;      // フックの強さ (0-10)
  usefulness: number;        // 有益性 (0-10)
  specificity: number;       // 具体性 (0-10)
  rhythm: number;            // テンポ感 (0-10)
  personaMatch: number;      // ペルソナ一致度 (0-10)
  emotionalImpact: number;   // 感情的インパクト (0-10)
  readability: number;       // 読みやすさ (0-10)
  actionability: number;     // 行動喚起力 (0-10)
  uniqueness: number;        // 独自性 (0-10)
  engagement: number;        // エンゲージメント誘発力 (0-10)
}

export interface PostMetrics {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  fetchedAt: string;
}

// ===== リサーチ関連 =====
export interface ResearchItem {
  id: string;
  source: string;
  sourceUrl?: string;
  theme: string;
  subTheme: string;
  title: string;
  keyPoints: string[];
  rawContent?: string;
  usedCount: number;
  createdAt: string;
}

export interface ThemeTree {
  themes: ThemeNode[];
}

export interface ThemeNode {
  name: string;
  subThemes: string[];
  priority: number;
  lastResearchedAt?: string;
}

// ===== 分析関連 =====
export interface AnalysisReport {
  id: string;
  createdAt: string;
  period: { from: string; to: string };
  totalPosts: number;
  avgViews: number;
  avgLikes: number;
  avgReplies: number;
  topPatterns: { pattern: PostPattern; avgViews: number }[];
  weakPatterns: { pattern: PostPattern; avgViews: number }[];
  topThemes: { theme: string; avgViews: number }[];
  weakThemes: { theme: string; avgViews: number }[];
  recommendations: string[];
  writerDirectives: WriterDirective[];
}

export interface WriterDirective {
  type: 'prefer' | 'avoid' | 'adjust';
  target: string;
  reason: string;
}

// ===== ナレッジ関連 =====
export interface AccountKnowledge {
  accountId: string;
  persona: Persona;
  themes: ThemeTree;
  patterns: PostPatternConfig[];
  ngWords: string[];
  hookTemplates: string[];
  affiliateConfig?: AffiliateConfig;
}

export interface Persona {
  name: string;
  genre: string;
  tone: string;
  targetAudience: string;
  description: string;
  writingStyle: string[];
  avoidTopics: string[];
}

export interface PostPatternConfig {
  pattern: PostPattern;
  description: string;
  template: string;
  example: string;
}

export interface AffiliateConfig {
  enabled: boolean;
  links: AffiliateLink[];
  frequency: number; // 何投稿に1回アフィリエイト投稿を入れるか
}

export interface AffiliateLink {
  id: string;
  name: string;
  url: string;
  description: string;
  ctaText: string;
}

// ===== 設定関連 =====
export interface AppConfig {
  accountId: string;
  postsPerDay: number;
  minPostIntervalMinutes: number;
  minQualityScore: number;
  similarityThreshold: number;
  killSwitch: boolean;
  timeSlots: string[]; // HH:mm format
  maxRewriteAttempts: number;
  recentPostsForSimilarity: number;
  recentPatternsToAvoid: number;
  maxConsecutiveSameTheme: number;
}

// ===== Threads API関連 =====
export interface ThreadsPublishResponse {
  id: string;
}

export interface ThreadsMediaResponse {
  id: string;
}

export interface ThreadsInsightsResponse {
  data: {
    name: string;
    period: string;
    values: { value: number }[];
    title: string;
    description: string;
    id: string;
  }[];
}

// ===== スーパーバイザー関連 =====
export interface SystemStatus {
  lastCheck: string;
  consecutiveErrors: number;
  isRunning: boolean;
  killSwitchActive: boolean;
  agentStatuses: {
    researcher: AgentStatus;
    analyst: AgentStatus;
    writer: AgentStatus;
    poster: AgentStatus;
    fetcher: AgentStatus;
  };
  alerts: Alert[];
}

export interface AgentStatus {
  lastRun?: string;
  lastSuccess?: string;
  lastError?: string;
  errorCount: number;
}

export interface Alert {
  level: 'info' | 'warning' | 'critical';
  message: string;
  timestamp: string;
  resolved: boolean;
}
