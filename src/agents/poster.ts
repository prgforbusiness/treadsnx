import dayjs from 'dayjs';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { readJsonFile, writeJsonFile, getDataPath } from '../utils/storage';
import { postText } from '../api/threads';
import { Post } from '../types';

const logger = createLogger('Poster');

/** 現在の時刻が投稿タイムスロットに該当するかチェック */
function isInTimeSlot(now: dayjs.Dayjs): boolean {
  const currentTime = now.format('HH:mm');
  for (const slot of config.timeSlots) {
    const slotTime = dayjs().hour(parseInt(slot.split(':')[0])).minute(parseInt(slot.split(':')[1]));
    const diffMinutes = Math.abs(now.diff(slotTime, 'minute'));
    // タイムスロットの前後15分以内なら投稿可能
    if (diffMinutes <= 15) return true;
  }
  return false;
}

/** 最後の投稿からの経過時間をチェック */
function canPostNow(lastPostedAt: string | undefined): boolean {
  if (!lastPostedAt) return true;
  const elapsed = dayjs().diff(dayjs(lastPostedAt), 'minute');
  return elapsed >= config.minPostIntervalMinutes;
}

/** 今日の投稿数をチェック */
function getTodayPostCount(posts: Post[]): number {
  const today = dayjs().format('YYYY-MM-DD');
  return posts.filter(
    (p) => p.status === 'posted' && p.postedAt?.startsWith(today),
  ).length;
}

/** メインの投稿処理 */
export async function runPoster(): Promise<void> {
  logger.info('ポスター開始');

  if (config.killSwitch) {
    logger.warn('KILL SWITCH が有効です。投稿を中止します。');
    return;
  }

  const accountId = config.accountId;
  const postsPath = getDataPath('posts', `${accountId}.json`);
  const queuePath = getDataPath('queue', `${accountId}.json`);

  const allPosts = readJsonFile<Post[]>(postsPath, []);
  const queue = readJsonFile<Post[]>(queuePath, []);

  if (queue.length === 0) {
    logger.info('キューが空です。ライターを先に実行してください。');
    return;
  }

  // 今日の投稿数チェック
  const todayCount = getTodayPostCount(allPosts);
  if (todayCount >= config.postsPerDay) {
    logger.info(`本日の投稿上限に達しました (${todayCount}/${config.postsPerDay})`);
    return;
  }

  // タイムスロットチェック
  const now = dayjs();
  if (!isInTimeSlot(now)) {
    logger.info('現在はタイムスロット外です。次のスロットまで待機します。');
    return;
  }

  // 最後の投稿からの間隔チェック
  const postedPosts = allPosts
    .filter((p) => p.status === 'posted' && p.postedAt)
    .sort((a, b) => (b.postedAt! > a.postedAt! ? 1 : -1));
  const lastPostedAt = postedPosts[0]?.postedAt;

  if (!canPostNow(lastPostedAt)) {
    const elapsed = dayjs().diff(dayjs(lastPostedAt), 'minute');
    logger.info(
      `投稿間隔が短すぎます (${elapsed}分 / 最低${config.minPostIntervalMinutes}分)`,
    );
    return;
  }

  // キューから1件取り出して投稿
  const post = queue.shift()!;

  try {
    logger.info(`投稿中: [${post.pattern}/${post.theme}] ${post.content.substring(0, 50)}...`);

    // メイン投稿
    const threadsId = await postText(post.content);
    post.threadsId = threadsId;
    post.status = 'posted';
    post.postedAt = new Date().toISOString();

    // comment_bait型: コメント欄に続きを投稿
    const postAny = post as Post & { commentBait?: string; threadReplies?: string[]; affiliateComment?: string };
    if (postAny.commentBait) {
      await new Promise((r) => setTimeout(r, 5000));
      await postText(postAny.commentBait, threadsId);
      logger.info('コメント欄に続きを投稿しました');
    }

    // thread型: 返信で繋げる
    if (postAny.threadReplies?.length) {
      let parentId = threadsId;
      for (const reply of postAny.threadReplies) {
        await new Promise((r) => setTimeout(r, 5000));
        parentId = await postText(reply, parentId);
      }
      logger.info(`スレッド投稿完了 (${postAny.threadReplies.length}件の返信)`);
    }

    // affiliate型: コメント欄にPRリンク
    if (postAny.affiliateComment) {
      await new Promise((r) => setTimeout(r, 5000));
      await postText(postAny.affiliateComment, threadsId);
      logger.info('アフィリエイトコメントを投稿しました');
    }

    logger.info(`投稿成功: ${threadsId}`);
  } catch (error) {
    post.status = 'failed';
    logger.error('投稿失敗', error);
  }

  // 保存
  allPosts.push(post);
  writeJsonFile(postsPath, allPosts);
  writeJsonFile(queuePath, queue);

  logger.info(`ポスター完了: キュー残${queue.length}件 / 本日${todayCount + 1}件目`);
}
