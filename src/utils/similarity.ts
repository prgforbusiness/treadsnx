/**
 * テキスト類似度チェック
 * bi-gram ベースの Jaccard 類似度で高速に判定
 */

function getBigrams(text: string): Set<string> {
  const normalized = text
    .replace(/[　\s]+/g, '')
    .toLowerCase();
  const bigrams = new Set<string>();
  for (let i = 0; i < normalized.length - 1; i++) {
    bigrams.add(normalized.substring(i, i + 2));
  }
  return bigrams;
}

export function calculateSimilarity(text1: string, text2: string): number {
  const bigrams1 = getBigrams(text1);
  const bigrams2 = getBigrams(text2);

  if (bigrams1.size === 0 && bigrams2.size === 0) return 1;
  if (bigrams1.size === 0 || bigrams2.size === 0) return 0;

  let intersection = 0;
  for (const bigram of bigrams1) {
    if (bigrams2.has(bigram)) intersection++;
  }

  const union = bigrams1.size + bigrams2.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function findMostSimilar(
  newText: string,
  existingTexts: string[],
): { maxSimilarity: number; mostSimilarIndex: number } {
  let maxSimilarity = 0;
  let mostSimilarIndex = -1;

  for (let i = 0; i < existingTexts.length; i++) {
    const sim = calculateSimilarity(newText, existingTexts[i]);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
      mostSimilarIndex = i;
    }
  }

  return { maxSimilarity, mostSimilarIndex };
}
