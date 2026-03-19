#!/bin/bash
# デイリー自動運用スクリプト
# 使い方: ./scripts/run-daily.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

echo "=== Threads自動運用 開始 ==="
echo "日時: $(date '+%Y-%m-%d %H:%M:%S')"
echo ""

# デイリー処理（フェッチ→分析→リサーチ→ライティング→初回投稿）
npx ts-node src/index.ts --mode daily

echo ""
echo "=== Threads自動運用 完了 ==="
