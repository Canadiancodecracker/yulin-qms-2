#!/bin/sh
# ============================================================
#  自动备份 —— 每天 BACKUP_AT（默认 02:00）跑一次，保留 KEEP_DAYS 天
#
#  质量记录属于必须留档的数据。ISO / GMP 审计时，审计员一定会问
#  「备份策略是什么、做过恢复演练没有」—— 所以备份不是可选项，
#  而且要能拿出「某月某日的备份文件」给人看。
#
#  恢复方法（务必演练一次，别等真出事才第一次用）：
#    gunzip -c backups/yulin-qms-20260901-0200.sql.gz \
#      | docker exec -i yulin-qms-db psql -U qms -d yulin_qms
# ============================================================
set -e
AT="${BACKUP_AT:-0200}"
KEEP="${KEEP_DAYS:-30}"

echo "▸ 备份服务已启动：每天 ${AT} 备份一次，保留 ${KEEP} 天"

while true; do
  if [ "$(date +%H%M)" = "$AT" ]; then
    F="/backups/yulin-qms-$(date +%Y%m%d-%H%M).sql.gz"
    echo "[$(date '+%F %T')] 开始备份 → $F"
    if pg_dump -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB" | gzip > "$F"; then
      echo "[$(date '+%F %T')] 备份完成，大小 $(du -h "$F" | cut -f1)"
      find /backups -name 'yulin-qms-*.sql.gz' -mtime "+$KEEP" -delete
    else
      echo "[$(date '+%F %T')] ✗ 备份失败，请检查数据库状态"
      rm -f "$F"
    fi
    sleep 90   # 跳过这一分钟，避免同一分钟内重复触发
  fi
  sleep 30
done
