import dayjs from 'dayjs';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { readJsonFile, writeJsonFile, getDataPath } from '../utils/storage';
import { getPostInsights } from '../api/threads';
import { Post } from '../types';

const logger = createLogger('Fetcher');

/** メインのデータ取得処理 */
export async function runFetcher(): Promise<void> {
  logger.info('フェッチャー開始');

  const accountId = config.accountId;
  const postsPath = getDataPath('posts', `${accountId}.json`);
  const allPosts = readJsonFile<Post[]>(postsPath, []);

  // メトリクス未取得 or 24時間以上前に投稿されたものを対象
  const targetPosts = allPosts.filter((p) => {
    if (p.status !== 'posted' || !p.threadsId) return false;
    if (!p.postedAt) return false;

    const hoursSincePost = dayjs().diff(dayjs(p.postedAt), 'hour');

    // 投稿後24時間以上経過 & まだメトリクス未取得
    if (!p.metrics && hoursSincePost >= 24) return true;

    // 投稿後48時間以上経過 & 前回取得から24時間以上経過（更新用）
    if (p.metrics && hoursSincePost >= 48) {
      const hoursSinceFetch = dayjs().diff(dayjs(p.metrics.fetchedAt), 'hour');
      return hoursSinceFetch >= 24;
    }

    return false;
  });

  if (targetPosts.length === 0) {
    logger.info('メトリクス取得対象の投稿がありません');
    return;
  }

  logger.info(`${targetPosts.length}件の投稿のメトリクスを取得します`);

  let successCount = 0;
  let errorCount = 0;

  for (const post of targetPosts) {
    try {
      const metrics = await getPostInsights(post.threadsId!);
      post.metrics = metrics;
      successCount++;

      logger.info(
        `取得成功 [${post.id.substring(0, 8)}]: ${metrics.views}views, ${metrics.likes}likes, ${metrics.replies}replies`,
      );

      // API レート制限対策
      await new Promise((r) => setTimeout(r, 2000));
    } catch (error) {
      errorCount++;
      logger.error(`取得失敗 [${post.id.substring(0, 8)}]`, error);
    }
  }

  // 保存
  writeJsonFile(postsPath, allPosts);

  logger.info(`フェッチャー完了: 成功${successCount}件 / 失敗${errorCount}件`);
}
