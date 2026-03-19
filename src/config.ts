import dotenv from 'dotenv';
import { AppConfig } from './types';

dotenv.config();

function requireEnv(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

export const env = {
  threadsAppId: process.env.THREADS_APP_ID || '',
  threadsAppSecret: process.env.THREADS_APP_SECRET || '',
  threadsAccessToken: process.env.THREADS_ACCESS_TOKEN || '',
  threadsUserId: process.env.THREADS_USER_ID || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
};

export const config: AppConfig = {
  accountId: process.env.ACCOUNT_ID || 'default',
  postsPerDay: parseInt(process.env.POSTS_PER_DAY || '10', 10),
  minPostIntervalMinutes: parseInt(process.env.MIN_POST_INTERVAL_MINUTES || '60', 10),
  minQualityScore: parseFloat(process.env.MIN_QUALITY_SCORE || '7.0'),
  similarityThreshold: parseFloat(process.env.SIMILARITY_THRESHOLD || '0.85'),
  killSwitch: process.env.KILL_SWITCH === 'true',
  timeSlots: [
    '08:00', '09:30', '11:00', '12:30',
    '14:00', '16:00', '18:00', '20:00',
    '22:00', '00:00',
  ],
  maxRewriteAttempts: 2,
  recentPostsForSimilarity: 100,
  recentPatternsToAvoid: 3,
  maxConsecutiveSameTheme: 3,
};
