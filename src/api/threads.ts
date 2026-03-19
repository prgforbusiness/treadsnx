import axios from 'axios';
import { env } from '../config';
import { createLogger } from '../utils/logger';
import {
  ThreadsPublishResponse,
  ThreadsInsightsResponse,
  PostMetrics,
} from '../types';

const logger = createLogger('ThreadsAPI');
const BASE_URL = 'https://graph.threads.net/v1.0';

async function request<T>(
  method: 'get' | 'post',
  endpoint: string,
  params?: Record<string, string>,
): Promise<T> {
  const url = `${BASE_URL}${endpoint}`;
  const config = {
    params: {
      access_token: env.threadsAccessToken,
      ...params,
    },
  };

  try {
    const res = method === 'get'
      ? await axios.get<T>(url, config)
      : await axios.post<T>(url, null, config);
    return res.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error)) {
      logger.error(`API error: ${endpoint}`, error.response?.data);
    }
    throw error;
  }
}

/** テキスト投稿のメディアコンテナを作成 */
export async function createTextContainer(
  text: string,
  replyToId?: string,
): Promise<string> {
  const params: Record<string, string> = {
    media_type: 'TEXT',
    text,
  };
  if (replyToId) {
    params.reply_to_id = replyToId;
  }

  const res = await request<{ id: string }>(
    'post',
    `/${env.threadsUserId}/threads`,
    params,
  );
  logger.info(`Created media container: ${res.id}`);
  return res.id;
}

/** メディアコンテナを公開 */
export async function publishContainer(
  containerId: string,
): Promise<ThreadsPublishResponse> {
  const res = await request<ThreadsPublishResponse>(
    'post',
    `/${env.threadsUserId}/threads_publish`,
    { creation_id: containerId },
  );
  logger.info(`Published post: ${res.id}`);
  return res;
}

/** テキスト投稿（作成→公開の一連の流れ） */
export async function postText(
  text: string,
  replyToId?: string,
): Promise<string> {
  const containerId = await createTextContainer(text, replyToId);
  // Threads APIは作成後に少し待つ必要がある
  await new Promise((r) => setTimeout(r, 3000));
  const result = await publishContainer(containerId);
  return result.id;
}

/** 投稿のインサイト（メトリクス）を取得 */
export async function getPostInsights(
  mediaId: string,
): Promise<PostMetrics> {
  const res = await request<ThreadsInsightsResponse>(
    'get',
    `/${mediaId}/insights`,
    { metric: 'views,likes,replies,reposts,quotes' },
  );

  const metrics: PostMetrics = {
    views: 0,
    likes: 0,
    replies: 0,
    reposts: 0,
    quotes: 0,
    fetchedAt: new Date().toISOString(),
  };

  for (const item of res.data) {
    const value = item.values?.[0]?.value ?? 0;
    switch (item.name) {
      case 'views': metrics.views = value; break;
      case 'likes': metrics.likes = value; break;
      case 'replies': metrics.replies = value; break;
      case 'reposts': metrics.reposts = value; break;
      case 'quotes': metrics.quotes = value; break;
    }
  }

  return metrics;
}

/** ユーザーの最新投稿一覧を取得 */
export async function getUserPosts(
  limit: number = 25,
): Promise<{ id: string; text?: string; timestamp: string }[]> {
  const res = await request<{
    data: { id: string; text?: string; timestamp: string }[];
  }>(
    'get',
    `/${env.threadsUserId}/threads`,
    { fields: 'id,text,timestamp', limit: String(limit) },
  );
  return res.data || [];
}
