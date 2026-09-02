#!/bin/sh
# ============================================================
#  容器启动流程
#    1. 等数据库真正就绪（不是端口通了就算，要能建连接）
#    2. 建表 / 同步表结构（幂等，已存在就跳过）
#    3. 库里没有用户时才写入初始数据 —— 绝不覆盖已有的质量记录
#    4. 起 Next.js
#
#  第 3 步的判断很关键：这套系统的原则是质量数据禁止物理删除，
#  种子脚本会先清库，所以只能在「确实是一个空库」时才允许跑。
# ============================================================
set -e

echo "▸ 等待数据库就绪 ..."
i=0
until node -e "
const {PrismaClient}=require('@prisma/client');
new PrismaClient().\$queryRaw\`SELECT 1\`.then(()=>process.exit(0)).catch(()=>process.exit(1));
" 2>/dev/null; do
  i=$((i+1))
  if [ "$i" -gt 60 ]; then
    echo "✗ 等了 2 分钟数据库仍连不上，请检查 DATABASE_URL 与数据库容器状态"
    exit 1
  fi
  sleep 2
done
echo "✓ 数据库已就绪"

echo "▸ 同步表结构 ..."
npx prisma db push --skip-generate --accept-data-loss=false 2>/dev/null \
  || npx prisma db push --skip-generate

USERS=$(node -e "
const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
p.user.count().then(n=>{console.log(n);process.exit(0)}).catch(()=>{console.log(-1);process.exit(0)});
")

if [ "$USERS" = "0" ]; then
  echo "▸ 空库，写入初始数据（演示账号 + 规格主数据）..."
  npx tsx prisma/seed.ts
  echo ""
  echo "  ⚠ 演示账号密码统一为 123456，上线前请立刻用 admin 登录逐个重置。"
  echo ""
else
  echo "✓ 库中已有 $USERS 个账号，跳过初始化（不会覆盖任何已有数据）"
fi

echo "▸ 启动应用 ..."
exec "$@"
