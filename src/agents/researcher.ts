import axios from 'axios';
import { v4 as uuid } from 'uuid';
import { config, env } from '../config';
import { createLogger } from '../utils/logger';
import { askAIJson } from '../utils/ai';
import { readJsonFile, writeJsonFile, getDataPath, getKnowledgePath } from '../utils/storage';
import { ResearchItem, ThemeTree, ThemeNode } from '../types';

const logger = createLogger('Researcher');

/** テーマツリーを読み込み、ネタが足りないテーマを特定 */
function findUnderResearchedThemes(
  themeTree: ThemeTree,
  existingResearch: ResearchItem[],
  limit: number = 3,
): ThemeNode[] {
  const themeCounts = new Map<string, number>();
  for (const item of existingResearch) {
    themeCounts.set(item.theme, (themeCounts.get(item.theme) || 0) + 1);
  }

  return themeTree.themes
    .map((t) => ({ ...t, count: themeCounts.get(t.name) || 0 }))
    .sort((a, b) => a.count - b.count)
    .slice(0, limit);
}

/** YouTube Data API で動画を検索 */
async function searchYouTube(
  query: string,
  maxResults: number = 5,
): Promise<{ videoId: string; title: string; description: string }[]> {
  if (!env.youtubeApiKey) {
    logger.warn('YouTube API key not set, skipping YouTube research');
    return [];
  }

  try {
    const res = await axios.get('https://www.googleapis.com/youtube/v3/search', {
      params: {
        part: 'snippet',
        q: query,
        type: 'video',
        maxResults,
        order: 'relevance',
        relevanceLanguage: 'ja',
        key: env.youtubeApiKey,
      },
    });

    return (res.data.items || []).map((item: {
      id: { videoId: string };
      snippet: { title: string; description: string };
    }) => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
    }));
  } catch (error) {
    logger.error('YouTube search failed', error);
    return [];
  }
}

/** AIを使ってリサーチ素材からネタを抽出 */
async function extractResearchItems(
  theme: string,
  subTheme: string,
  rawData: string,
): Promise<Omit<ResearchItem, 'id' | 'usedCount' | 'createdAt'>[]> {
  const systemPrompt = `あなたはSNS投稿のネタを抽出するリサーチャーです。
与えられた素材から、Threadsの投稿ネタとして使える情報を抽出してください。
以下の形式のJSON配列で回答してください:
[{
  "source": "情報源の種類",
  "sourceUrl": "URL（あれば）",
  "theme": "テーマ",
  "subTheme": "サブテーマ",
  "title": "ネタのタイトル（短く）",
  "keyPoints": ["ポイント1", "ポイント2", "ポイント3"]
}]`;

  const userPrompt = `テーマ: ${theme} / ${subTheme}

以下の素材からThreads投稿に使えるネタを3〜5個抽出してください:

${rawData}`;

  return askAIJson(systemPrompt, userPrompt);
}

/** メインのリサーチ処理 */
export async function runResearcher(): Promise<void> {
  logger.info('リサーチャー開始');

  const accountId = config.accountId;
  const themeTree = readJsonFile<ThemeTree>(
    getKnowledgePath(accountId, 'themes.json'),
    { themes: [] },
  );

  if (themeTree.themes.length === 0) {
    logger.warn('テーマツリーが空です。knowledge/accounts/{accountId}/themes.json を設定してください');
    return;
  }

  const researchPath = getDataPath('research', `${accountId}.json`);
  const existingResearch = readJsonFile<ResearchItem[]>(researchPath, []);

  // ネタが足りないテーマを特定
  const targetThemes = findUnderResearchedThemes(themeTree, existingResearch);
  logger.info(`リサーチ対象テーマ: ${targetThemes.map((t) => t.name).join(', ')}`);

  const newItems: ResearchItem[] = [];

  for (const theme of targetThemes) {
    for (const subTheme of theme.subThemes.slice(0, 2)) {
      const searchQuery = `${theme.name} ${subTheme}`;
      logger.info(`検索中: ${searchQuery}`);

      // YouTube検索
      const videos = await searchYouTube(searchQuery, 3);
      const rawData = videos
        .map((v) => `【${v.title}】\n${v.description}`)
        .join('\n\n---\n\n');

      if (!rawData.trim()) {
        // YouTube APIが使えない場合、AIに直接ネタ出しを依頼
        const aiItems = await extractResearchItems(
          theme.name,
          subTheme,
          `テーマ「${theme.name} - ${subTheme}」について、最新のトレンドや読者が興味を持ちそうな話題をあなたの知識から5つ提案してください。`,
        );

        for (const item of aiItems) {
          newItems.push({
            ...item,
            id: uuid(),
            theme: theme.name,
            subTheme,
            usedCount: 0,
            createdAt: new Date().toISOString(),
          });
        }
      } else {
        const extracted = await extractResearchItems(theme.name, subTheme, rawData);
        for (const item of extracted) {
          newItems.push({
            ...item,
            id: uuid(),
            theme: theme.name,
            subTheme,
            usedCount: 0,
            createdAt: new Date().toISOString(),
          });
        }
      }

      // API レート制限対策
      await new Promise((r) => setTimeout(r, 1000));
    }

    // テーマのリサーチ日時を更新
    theme.lastResearchedAt = new Date().toISOString();
  }

  // 保存
  const allResearch = [...existingResearch, ...newItems];
  writeJsonFile(researchPath, allResearch);
  writeJsonFile(getKnowledgePath(accountId, 'themes.json'), themeTree);

  logger.info(`リサーチ完了: ${newItems.length}件の新規ネタを追加`);
}
