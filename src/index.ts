import dotenv from 'dotenv';
dotenv.config();

import { createLogger } from './utils/logger';
import { runResearcher } from './agents/researcher';
import { runAnalyst } from './agents/analyst';
import { runWriter } from './agents/writer';
import { runPoster } from './agents/poster';
import { runFetcher } from './agents/fetcher';
import { runSupervisor, activateKillSwitch } from './agents/supervisor';
import { config } from './config';

const logger = createLogger('Main');

type Mode = 'daily' | 'researcher' | 'analyst' | 'writer' | 'poster' | 'fetcher' | 'supervisor' | 'kill';

function getMode(): Mode {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf('--mode');
  if (modeIdx !== -1 && args[modeIdx + 1]) {
    return args[modeIdx + 1] as Mode;
  }
  return 'daily';
}

async function runDaily(): Promise<void> {
  logger.info('========================================');
  logger.info('デイリー自動運用を開始します');
  logger.info(`アカウント: ${config.accountId}`);
  logger.info('========================================');

  // 1. スーパーバイザーでシステムチェック
  logger.info('--- Step 1/6: システムチェック ---');
  await runSupervisor();

  if (config.killSwitch) {
    logger.error('KILL SWITCH が有効です。処理を中止します。');
    return;
  }

  // 2. フェッチャーで昨日のデータ取得
  logger.info('--- Step 2/6: メトリクス取得 ---');
  await runFetcher();

  // 3. アナリストでパフォーマンス分析
  logger.info('--- Step 3/6: パフォーマンス分析 ---');
  await runAnalyst();

  // 4. リサーチャーでネタ補充
  logger.info('--- Step 4/6: リサーチ ---');
  await runResearcher();

  // 5. ライターで投稿生成
  logger.info('--- Step 5/6: 投稿生成 ---');
  await runWriter(config.postsPerDay);

  // 6. ポスターで1件投稿（残りはcronで分散）
  logger.info('--- Step 6/6: 初回投稿 ---');
  await runPoster();

  logger.info('========================================');
  logger.info('デイリー処理完了');
  logger.info('========================================');
}

async function main(): Promise<void> {
  const mode = getMode();
  logger.info(`モード: ${mode}`);

  try {
    switch (mode) {
      case 'daily':
        await runDaily();
        break;
      case 'researcher':
        await runResearcher();
        break;
      case 'analyst':
        await runAnalyst();
        break;
      case 'writer':
        await runWriter();
        break;
      case 'poster':
        await runPoster();
        break;
      case 'fetcher':
        await runFetcher();
        break;
      case 'supervisor':
        await runSupervisor();
        break;
      case 'kill':
        activateKillSwitch();
        break;
      default:
        logger.error(`不明なモード: ${mode}`);
        process.exit(1);
    }
  } catch (error) {
    logger.error('実行エラー', error);
    process.exit(1);
  }
}

main();
