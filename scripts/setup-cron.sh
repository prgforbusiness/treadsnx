#!/bin/bash
# cron設定スクリプト
# 使い方: ./scripts/setup-cron.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=== Threads自動投稿 cron設定 ==="
echo ""
echo "以下のcronジョブを設定します:"
echo ""
echo "# 毎朝7:30にデイリー処理（リサーチ→分析→ライティング→初回投稿）"
echo "30 7 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode daily >> logs/daily.log 2>&1"
echo ""
echo "# 2時間おきに投稿（8時〜24時）"
echo "0 8,10,12,14,16,18,20,22,0 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode poster >> logs/poster.log 2>&1"
echo ""
echo "# 毎日AM3時にスーパーバイザー（夜間チェック）"
echo "0 3 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode supervisor >> logs/supervisor.log 2>&1"
echo ""

# ログディレクトリ作成
mkdir -p "$PROJECT_DIR/logs"

read -p "crontabに追加しますか？ (y/N): " confirm
if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
  (crontab -l 2>/dev/null || true; echo "
# === Threads自動運用 ===
30 7 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode daily >> $PROJECT_DIR/logs/daily.log 2>&1
0 8,10,12,14,16,18,20,22,0 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode poster >> $PROJECT_DIR/logs/poster.log 2>&1
0 3 * * * cd $PROJECT_DIR && npx ts-node src/index.ts --mode supervisor >> $PROJECT_DIR/logs/supervisor.log 2>&1
# === Threads自動運用 ここまで ===
") | crontab -
  echo "crontabに追加しました！"
  echo ""
  crontab -l
else
  echo "キャンセルしました。上記の内容を手動でcrontabに追加してください。"
fi
