import dayjs from 'dayjs';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { readJsonFile, writeJsonFile, getDataPath } from '../utils/storage';
import { Post, SystemStatus, Alert } from '../types';

const logger = createLogger('Supervisor');

const MAX_CONSECUTIVE_ERRORS = 3;

/** システムステータスを初期化 */
function initStatus(): SystemStatus {
  return {
    lastCheck: new Date().toISOString(),
    consecutiveErrors: 0,
    isRunning: true,
    killSwitchActive: config.killSwitch,
    agentStatuses: {
      researcher: { errorCount: 0 },
      analyst: { errorCount: 0 },
      writer: { errorCount: 0 },
      poster: { errorCount: 0 },
      fetcher: { errorCount: 0 },
    },
    alerts: [],
  };
}

/** アラートを追加 */
function addAlert(
  status: SystemStatus,
  level: Alert['level'],
  message: string,
): void {
  status.alerts.push({
    level,
    message,
    timestamp: new Date().toISOString(),
    resolved: false,
  });

  // 直近100件だけ保持
  if (status.alerts.length > 100) {
    status.alerts = status.alerts.slice(-100);
  }

  if (level === 'critical') {
    logger.error(`🚨 CRITICAL: ${message}`);
  } else if (level === 'warning') {
    logger.warn(`⚠ WARNING: ${message}`);
  } else {
    logger.info(`ℹ INFO: ${message}`);
  }
}

/** 投稿スケジュールの異常検知 */
function checkPostingSchedule(
  status: SystemStatus,
  posts: Post[],
): void {
  const today = dayjs().format('YYYY-MM-DD');
  const todayPosts = posts.filter(
    (p) => p.status === 'posted' && p.postedAt?.startsWith(today),
  );

  const now = dayjs();
  const currentHour = now.hour();

  // 12時を過ぎて投稿が0件の場合
  if (currentHour >= 12 && todayPosts.length === 0) {
    addAlert(status, 'warning', `本日${currentHour}時時点で投稿が0件です`);
  }

  // 失敗した投稿が連続している場合
  const recentFailed = posts
    .filter((p) => p.status === 'failed')
    .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1))
    .slice(0, MAX_CONSECUTIVE_ERRORS);

  if (recentFailed.length >= MAX_CONSECUTIVE_ERRORS) {
    const allRecent = recentFailed.every(
      (p) => dayjs().diff(dayjs(p.createdAt), 'hour') < 24,
    );
    if (allRecent) {
      addAlert(
        status,
        'critical',
        `直近24時間で${MAX_CONSECUTIVE_ERRORS}件連続の投稿失敗を検出。自動停止を推奨します。`,
      );
      status.consecutiveErrors = MAX_CONSECUTIVE_ERRORS;
    }
  }
}

/** キューの状態チェック */
function checkQueue(status: SystemStatus, accountId: string): void {
  const queuePath = getDataPath('queue', `${accountId}.json`);
  const queue = readJsonFile<Post[]>(queuePath, []);

  if (queue.length === 0) {
    addAlert(status, 'warning', 'キューが空です。ライターの実行が必要です。');
  } else if (queue.length < 3) {
    addAlert(status, 'info', `キュー残量が少なくなっています (${queue.length}件)`);
  }
}

/** 品質スコアの傾向チェック */
function checkQualityTrend(
  status: SystemStatus,
  posts: Post[],
): void {
  const recent10 = posts
    .filter((p) => p.status === 'posted')
    .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1))
    .slice(0, 10);

  if (recent10.length < 5) return;

  const avgScore = recent10.reduce((s, p) => s + p.qualityScore, 0) / recent10.length;

  if (avgScore < config.minQualityScore) {
    addAlert(
      status,
      'warning',
      `直近10投稿の平均品質スコアが低下しています (${avgScore.toFixed(1)})`,
    );
  }
}

/** メインの監視処理 */
export async function runSupervisor(): Promise<void> {
  logger.info('スーパーバイザー開始');

  const accountId = config.accountId;
  const statusPath = getDataPath('system', 'status.json');
  const status = readJsonFile<SystemStatus>(statusPath, initStatus());

  // KILL SWITCH チェック
  if (config.killSwitch) {
    status.killSwitchActive = true;
    addAlert(status, 'critical', 'KILL SWITCH が有効化されています。全投稿を停止中。');
    status.isRunning = false;
    writeJsonFile(statusPath, status);
    return;
  }

  status.killSwitchActive = false;
  status.lastCheck = new Date().toISOString();

  // 投稿データ読み込み
  const postsPath = getDataPath('posts', `${accountId}.json`);
  const allPosts = readJsonFile<Post[]>(postsPath, []);

  // 各種チェック
  checkPostingSchedule(status, allPosts);
  checkQueue(status, accountId);
  checkQualityTrend(status, allPosts);

  // 連続エラーが閾値超えたら自動停止
  if (status.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
    addAlert(
      status,
      'critical',
      `連続エラーが${MAX_CONSECUTIVE_ERRORS}回に達したため、自動停止します。`,
    );
    status.isRunning = false;
  }

  // ステータスサマリー
  const todayPosts = allPosts.filter(
    (p) => p.status === 'posted' && p.postedAt?.startsWith(dayjs().format('YYYY-MM-DD')),
  );
  const unresolvedAlerts = status.alerts.filter((a) => !a.resolved);

  logger.info('===== システムステータス =====');
  logger.info(`稼働状態: ${status.isRunning ? '稼働中' : '停止中'}`);
  logger.info(`KILL SWITCH: ${status.killSwitchActive ? 'ON' : 'OFF'}`);
  logger.info(`本日の投稿: ${todayPosts.length}/${config.postsPerDay}件`);
  logger.info(`未解決アラート: ${unresolvedAlerts.length}件`);
  logger.info(`連続エラー: ${status.consecutiveErrors}回`);
  logger.info('============================');

  // 保存
  writeJsonFile(statusPath, status);

  logger.info('スーパーバイザー完了');
}

/** 緊急停止 */
export function activateKillSwitch(): void {
  logger.error('🚨 KILL SWITCH 発動！全投稿を即時停止します。');

  const statusPath = getDataPath('system', 'status.json');
  const status = readJsonFile<SystemStatus>(statusPath, initStatus());

  status.killSwitchActive = true;
  status.isRunning = false;
  addAlert(status, 'critical', 'KILL SWITCH が手動で発動されました。');

  writeJsonFile(statusPath, status);

  // 環境変数にも反映（次回起動時用）
  process.env.KILL_SWITCH = 'true';
}
