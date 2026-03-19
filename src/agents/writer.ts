import { v4 as uuid } from 'uuid';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { askAIJson } from '../utils/ai';
import { calculateSimilarity } from '../utils/similarity';
import { readJsonFile, writeJsonFile, getDataPath, getKnowledgePath } from '../utils/storage';
import {
  Post, PostPattern, PostType, ScoreBreakdown,
  ResearchItem, AnalysisReport, Persona,
  PostPatternConfig, AffiliateConfig,
} from '../types';

const logger = createLogger('Writer');

const ALL_PATTERNS: PostPattern[] = [
  'expose', 'demand_check', 'list', 'assertion', 'question',
  'comparison', 'story', 'controversial', 'tips', 'myth_bust',
  'before_after', 'ranking', 'confession', 'prediction', 'checklist',
];

/** 直近で使ったパターンを除外して次のパターンを選ぶ */
function selectPattern(recentPosts: Post[]): PostPattern {
  const recentPatterns = recentPosts
    .slice(0, config.recentPatternsToAvoid)
    .map((p) => p.pattern);

  const available = ALL_PATTERNS.filter((p) => !recentPatterns.includes(p));
  if (available.length === 0) return ALL_PATTERNS[Math.floor(Math.random() * ALL_PATTERNS.length)];
  return available[Math.floor(Math.random() * available.length)];
}

/** 直近で同じテーマが連続していないかチェック */
function selectTheme(
  availableThemes: string[],
  recentPosts: Post[],
): string {
  const recentThemes = recentPosts
    .slice(0, config.maxConsecutiveSameTheme)
    .map((p) => p.theme);

  // 全部同じテーマなら別テーマを強制
  const allSame = recentThemes.length >= config.maxConsecutiveSameTheme &&
    recentThemes.every((t) => t === recentThemes[0]);

  if (allSame) {
    const otherThemes = availableThemes.filter((t) => t !== recentThemes[0]);
    if (otherThemes.length > 0) {
      return otherThemes[Math.floor(Math.random() * otherThemes.length)];
    }
  }

  return availableThemes[Math.floor(Math.random() * availableThemes.length)];
}

/** 投稿タイプを決定（アフィリエイト頻度に基づく） */
function selectPostType(
  recentPosts: Post[],
  affiliateConfig?: AffiliateConfig,
): PostType {
  if (affiliateConfig?.enabled) {
    const sinceLastAffiliate = recentPosts.findIndex((p) => p.isAffiliate);
    if (sinceLastAffiliate === -1 || sinceLastAffiliate >= affiliateConfig.frequency) {
      return 'affiliate';
    }
  }

  const types: PostType[] = ['single', 'single', 'single', 'comment_bait', 'thread'];
  return types[Math.floor(Math.random() * types.length)];
}

interface GeneratedPost {
  content: string;
  type: PostType;
  pattern: PostPattern;
  theme: string;
  subTheme: string;
  isAffiliate: boolean;
  affiliateComment?: string;
  threadReplies?: string[];
  commentBait?: string;
  scoreBreakdown: ScoreBreakdown;
  qualityScore: number;
}

/** AIに投稿を生成させる */
async function generatePost(
  persona: Persona,
  pattern: PostPattern,
  postType: PostType,
  theme: string,
  researchItems: ResearchItem[],
  directives: string[],
  hookTemplates: string[],
  patternConfigs: PostPatternConfig[],
  affiliateConfig?: AffiliateConfig,
): Promise<GeneratedPost> {
  const patternConfig = patternConfigs.find((p) => p.pattern === pattern);
  const selectedResearch = researchItems
    .filter((r) => r.theme === theme)
    .slice(0, 3);

  const randomHooks = hookTemplates
    .sort(() => Math.random() - 0.5)
    .slice(0, 5);

  let affiliateInfo = '';
  if (postType === 'affiliate' && affiliateConfig?.links.length) {
    const link = affiliateConfig.links[Math.floor(Math.random() * affiliateConfig.links.length)];
    affiliateInfo = `\n\n【アフィリエイト情報】
商品: ${link.name}
説明: ${link.description}
CTA: ${link.ctaText}
※本文にはリンクを入れず、コメント欄用のPR文も生成してください。`;
  }

  const systemPrompt = `あなたはThreadsで大量のフォロワーを持つインフルエンサーのゴーストライターです。

【ペルソナ】
名前: ${persona.name}
ジャンル: ${persona.genre}
トーン: ${persona.tone}
ターゲット: ${persona.targetAudience}
特徴: ${persona.description}
文体: ${persona.writingStyle.join('、')}

【投稿パターン: ${pattern}】
${patternConfig?.description ?? ''}
${patternConfig?.template ?? ''}

【投稿タイプ: ${postType}】
${postType === 'comment_bait' ? '本文 + コメント欄に続きを書くスタイル。本文は「続きはコメント欄」で終わる。' : ''}
${postType === 'thread' ? '返信で繋げるスレッド形式。メイン投稿 + 2〜3個の返信。' : ''}

以下の形式のJSONで返してください:
{
  "content": "投稿本文（500文字以内）",
  "theme": "${theme}",
  "subTheme": "具体的なサブテーマ",
  "commentBait": "コメント欄に書く続き（comment_bait型の場合のみ）",
  "threadReplies": ["返信1", "返信2"]（thread型の場合のみ）,
  "affiliateComment": "PR投稿のコメント（affiliate型の場合のみ）",
  "scoreBreakdown": {
    "hookStrength": 0-10,
    "usefulness": 0-10,
    "specificity": 0-10,
    "rhythm": 0-10,
    "personaMatch": 0-10,
    "emotionalImpact": 0-10,
    "readability": 0-10,
    "actionability": 0-10,
    "uniqueness": 0-10,
    "engagement": 0-10
  }
}`;

  const userPrompt = `【リサーチネタ】
${selectedResearch.map((r) => `- ${r.title}: ${r.keyPoints.join(', ')}`).join('\n')}

【アナリストからの指示】
${directives.length > 0 ? directives.join('\n') : '特になし'}

【参考になるフック（1行目）の例】
${randomHooks.join('\n')}
${affiliateInfo}

上記を参考に、テーマ「${theme}」で「${pattern}」パターンの投稿を1つ作成してください。
フックの例は構造だけ参考にし、内容は自分のジャンルに合わせて変えてください。
品質が低い投稿は棄却されるので、全力で書いてください。`;

  const result = await askAIJson<GeneratedPost>(systemPrompt, userPrompt, {
    temperature: 0.8,
  });

  // スコア計算
  const scores = result.scoreBreakdown;
  const avg = Object.values(scores).reduce((a, b) => a + b, 0) / 10;
  result.qualityScore = Math.round(avg * 10) / 10;
  result.pattern = pattern;
  result.type = postType;
  result.theme = theme;
  result.isAffiliate = postType === 'affiliate';

  return result;
}

/** 過去の投稿との類似度チェック */
function checkSimilarity(
  newContent: string,
  existingPosts: Post[],
): { isTooSimilar: boolean; maxSimilarity: number } {
  const recent = existingPosts.slice(0, config.recentPostsForSimilarity);
  let maxSim = 0;

  for (const post of recent) {
    const sim = calculateSimilarity(newContent, post.content);
    if (sim > maxSim) maxSim = sim;
  }

  return {
    isTooSimilar: maxSim >= config.similarityThreshold,
    maxSimilarity: maxSim,
  };
}

/** メインのライター処理 */
export async function runWriter(batchSize: number = 5): Promise<void> {
  logger.info(`ライター開始 (バッチサイズ: ${batchSize})`);

  const accountId = config.accountId;

  // データ読み込み
  const postsPath = getDataPath('posts', `${accountId}.json`);
  const allPosts = readJsonFile<Post[]>(postsPath, []);
  const queuePath = getDataPath('queue', `${accountId}.json`);
  const queue = readJsonFile<Post[]>(queuePath, []);
  const researchPath = getDataPath('research', `${accountId}.json`);
  const research = readJsonFile<ResearchItem[]>(researchPath, []);
  const reportsPath = getDataPath('analysis', `${accountId}.json`);
  const reports = readJsonFile<AnalysisReport[]>(reportsPath, []);

  // ナレッジ読み込み
  const persona = readJsonFile<Persona>(
    getKnowledgePath(accountId, 'persona.json'),
    { name: '', genre: '', tone: '', targetAudience: '', description: '', writingStyle: [], avoidTopics: [] },
  );
  const patternConfigs = readJsonFile<PostPatternConfig[]>(
    getKnowledgePath(accountId, 'patterns.json'),
    [],
  );
  const hookTemplates = readJsonFile<string[]>(
    getKnowledgePath(accountId, 'hooks.json'),
    [],
  );
  const affiliateConfig = readJsonFile<AffiliateConfig | undefined>(
    getKnowledgePath(accountId, 'affiliate.json'),
    undefined,
  );

  if (!persona.name) {
    logger.warn('ペルソナが設定されていません。knowledge/accounts/{accountId}/persona.json を設定してください');
    return;
  }

  // 直近のアナリストレポートから指示を取得
  const latestReport = reports[reports.length - 1];
  const directives = latestReport?.recommendations ?? [];

  // 利用可能なテーマ一覧
  const themeTree = readJsonFile<{ themes: { name: string }[] }>(
    getKnowledgePath(accountId, 'themes.json'),
    { themes: [] },
  );
  const availableThemes = themeTree.themes.map((t) => t.name);
  if (availableThemes.length === 0) {
    logger.warn('テーマが設定されていません');
    return;
  }

  // ソート: 新しい投稿が先
  const sortedPosts = [...allPosts].sort(
    (a, b) => (b.createdAt > a.createdAt ? 1 : -1),
  );

  let generated = 0;
  let rejected = 0;

  for (let i = 0; i < batchSize; i++) {
    const pattern = selectPattern(sortedPosts);
    const theme = selectTheme(availableThemes, sortedPosts);
    const postType = selectPostType(sortedPosts, affiliateConfig);

    logger.info(`生成中 [${i + 1}/${batchSize}]: ${pattern} / ${theme} / ${postType}`);

    let attempts = 0;
    let accepted = false;

    while (attempts <= config.maxRewriteAttempts && !accepted) {
      attempts++;

      try {
        const generated_post = await generatePost(
          persona, pattern, postType, theme,
          research, directives, hookTemplates, patternConfigs, affiliateConfig,
        );

        // 品質チェック
        if (generated_post.qualityScore < config.minQualityScore) {
          logger.warn(
            `品質スコア不足: ${generated_post.qualityScore} < ${config.minQualityScore} (試行${attempts})`,
          );
          continue;
        }

        // 類似度チェック
        const simCheck = checkSimilarity(generated_post.content, sortedPosts);
        if (simCheck.isTooSimilar) {
          logger.warn(
            `類似度が高すぎます: ${simCheck.maxSimilarity.toFixed(2)} >= ${config.similarityThreshold} (試行${attempts})`,
          );
          continue;
        }

        // 投稿をキューに追加
        const post: Post = {
          id: uuid(),
          content: generated_post.content,
          type: generated_post.type,
          pattern: generated_post.pattern,
          theme: generated_post.theme,
          subTheme: generated_post.subTheme || theme,
          qualityScore: generated_post.qualityScore,
          scoreBreakdown: generated_post.scoreBreakdown,
          status: 'queued',
          isAffiliate: generated_post.isAffiliate,
          createdAt: new Date().toISOString(),
        };

        // thread型やcomment_bait型の追加データをcontentに含める
        if (generated_post.threadReplies?.length) {
          (post as Post & { threadReplies: string[] }).threadReplies = generated_post.threadReplies;
        }
        if (generated_post.commentBait) {
          (post as Post & { commentBait: string }).commentBait = generated_post.commentBait;
        }
        if (generated_post.affiliateComment) {
          (post as Post & { affiliateComment: string }).affiliateComment = generated_post.affiliateComment;
        }

        queue.push(post);
        sortedPosts.unshift(post); // 類似度チェック用に追加
        accepted = true;
        generated_post; // already counted below

        logger.info(
          `✔ 投稿生成成功 [${pattern}/${theme}] スコア: ${post.qualityScore}`,
        );
      } catch (error) {
        logger.error(`生成エラー (試行${attempts})`, error);
      }
    }

    if (accepted) {
      generated++;
    } else {
      rejected++;
      logger.warn(`棄却: ${pattern}/${theme} (${config.maxRewriteAttempts + 1}回試行)`);
    }
  }

  // 保存
  writeJsonFile(queuePath, queue);

  logger.info(`ライター完了: 生成${generated}件 / 棄却${rejected}件 / キュー残${queue.length}件`);
}
