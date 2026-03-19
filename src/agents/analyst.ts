import { v4 as uuid } from 'uuid';
import dayjs from 'dayjs';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { askAIJson } from '../utils/ai';
import { readJsonFile, writeJsonFile, getDataPath } from '../utils/storage';
import { Post, AnalysisReport, WriterDirective, PostPattern } from '../types';

const logger = createLogger('Analyst');

/** パターン別の平均メトリクスを計算 */
function analyzeByPattern(
  posts: Post[],
): { pattern: PostPattern; avgViews: number; count: number }[] {
  const patternMap = new Map<PostPattern, { totalViews: number; count: number }>();

  for (const post of posts) {
    if (!post.metrics) continue;
    const existing = patternMap.get(post.pattern) || { totalViews: 0, count: 0 };
    existing.totalViews += post.metrics.views;
    existing.count += 1;
    patternMap.set(post.pattern, existing);
  }

  return Array.from(patternMap.entries())
    .map(([pattern, data]) => ({
      pattern,
      avgViews: Math.round(data.totalViews / data.count),
      count: data.count,
    }))
    .sort((a, b) => b.avgViews - a.avgViews);
}

/** テーマ別の平均メトリクスを計算 */
function analyzeByTheme(
  posts: Post[],
): { theme: string; avgViews: number; count: number }[] {
  const themeMap = new Map<string, { totalViews: number; count: number }>();

  for (const post of posts) {
    if (!post.metrics) continue;
    const existing = themeMap.get(post.theme) || { totalViews: 0, count: 0 };
    existing.totalViews += post.metrics.views;
    existing.count += 1;
    themeMap.set(post.theme, existing);
  }

  return Array.from(themeMap.entries())
    .map(([theme, data]) => ({
      theme,
      avgViews: Math.round(data.totalViews / data.count),
      count: data.count,
    }))
    .sort((a, b) => b.avgViews - a.avgViews);
}

/** AIを使ってライターへの指示書を生成 */
async function generateDirectives(
  patternStats: { pattern: PostPattern; avgViews: number }[],
  themeStats: { theme: string; avgViews: number }[],
  recentPosts: Post[],
): Promise<WriterDirective[]> {
  const systemPrompt = `あなたはSNS投稿の分析エキスパートです。
投稿パフォーマンスデータを分析して、次回の投稿作成者（ライター）への具体的な指示を生成してください。
以下の形式のJSON配列で返してください:
[{
  "type": "prefer" | "avoid" | "adjust",
  "target": "対象（パターン名やテーマ名）",
  "reason": "理由"
}]`;

  const userPrompt = `## パターン別パフォーマンス
${patternStats.map((p) => `- ${p.pattern}: 平均${p.avgViews}views`).join('\n')}

## テーマ別パフォーマンス
${themeStats.map((t) => `- ${t.theme}: 平均${t.avgViews}views`).join('\n')}

## 直近10投稿
${recentPosts.slice(0, 10).map((p) => `- [${p.pattern}/${p.theme}] ${p.content.substring(0, 50)}... → ${p.metrics?.views ?? '未取得'}views`).join('\n')}

上記データからライターへの指示書を5〜8個生成してください。`;

  return askAIJson(systemPrompt, userPrompt);
}

/** メインの分析処理 */
export async function runAnalyst(): Promise<void> {
  logger.info('アナリスト開始');

  const accountId = config.accountId;
  const postsPath = getDataPath('posts', `${accountId}.json`);
  const allPosts = readJsonFile<Post[]>(postsPath, []);

  // メトリクスがある投稿だけ抽出
  const postsWithMetrics = allPosts.filter((p) => p.metrics && p.status === 'posted');

  if (postsWithMetrics.length < 5) {
    logger.warn(`分析に必要なデータが不足しています（${postsWithMetrics.length}件）。最低5件の投稿メトリクスが必要です。`);
    return;
  }

  // 直近30日間のデータに絞る
  const thirtyDaysAgo = dayjs().subtract(30, 'day').toISOString();
  const recentPosts = postsWithMetrics.filter(
    (p) => p.postedAt && p.postedAt >= thirtyDaysAgo,
  );

  const patternStats = analyzeByPattern(recentPosts);
  const themeStats = analyzeByTheme(recentPosts);

  // 全体の平均
  const totalViews = recentPosts.reduce((s, p) => s + (p.metrics?.views ?? 0), 0);
  const totalLikes = recentPosts.reduce((s, p) => s + (p.metrics?.likes ?? 0), 0);
  const totalReplies = recentPosts.reduce((s, p) => s + (p.metrics?.replies ?? 0), 0);

  // AIで指示書を生成
  const directives = await generateDirectives(patternStats, themeStats, recentPosts);

  const report: AnalysisReport = {
    id: uuid(),
    createdAt: new Date().toISOString(),
    period: {
      from: thirtyDaysAgo,
      to: new Date().toISOString(),
    },
    totalPosts: recentPosts.length,
    avgViews: Math.round(totalViews / recentPosts.length),
    avgLikes: Math.round(totalLikes / recentPosts.length),
    avgReplies: Math.round(totalReplies / recentPosts.length),
    topPatterns: patternStats.slice(0, 3),
    weakPatterns: patternStats.slice(-3),
    topThemes: themeStats.slice(0, 3),
    weakThemes: themeStats.slice(-3),
    recommendations: directives.map((d) => `[${d.type}] ${d.target}: ${d.reason}`),
    writerDirectives: directives,
  };

  // レポートを保存
  const reportsPath = getDataPath('analysis', `${accountId}.json`);
  const reports = readJsonFile<AnalysisReport[]>(reportsPath, []);
  reports.push(report);
  // 直近10件だけ保持
  const recentReports = reports.slice(-10);
  writeJsonFile(reportsPath, recentReports);

  logger.info('分析完了', {
    totalPosts: report.totalPosts,
    avgViews: report.avgViews,
    topPattern: report.topPatterns[0]?.pattern,
    directiveCount: report.writerDirectives.length,
  });
}
