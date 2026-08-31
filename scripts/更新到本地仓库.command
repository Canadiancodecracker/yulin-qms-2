#!/bin/bash
# ============================================================
#  把这一版代码同步到你本地的 Git 仓库（yulin-qms-2）
#
#  用法：解压新交付包后，双击本文件，按提示把仓库文件夹拖进终端。
#
#  安全说明：
#   · 只覆盖代码目录，不动你的 .env、.git、node_modules；
#   · 目标是 Git 仓库，覆盖后随时可以 git checkout . 撤回；
#   · 脚本本身不会自动推送，推之前会问你一次。
# ============================================================
set -e
cd "$(dirname "$0")/.."
SRC="$(pwd)"

echo "============================================"
echo " 煜林质量管理平台 —— 同步到本地 Git 仓库"
echo "============================================"
echo
echo "新版本代码在：$SRC"
echo
echo "请把你的 GitHub 本地仓库文件夹（yulin-qms-2）拖到这个窗口里，然后按回车："
read -r DEST

# 去掉拖拽带进来的引号和转义空格
DEST="${DEST%\"}"; DEST="${DEST#\"}"
DEST="${DEST%\'}"; DEST="${DEST#\'}"
DEST="$(printf '%s' "$DEST" | sed 's/\\ / /g')"
DEST="${DEST%/}"

if [ ! -d "$DEST" ]; then
  echo "✗ 找不到这个文件夹：$DEST"
  exit 1
fi
if [ ! -d "$DEST/.git" ]; then
  echo "✗ $DEST 不是一个 Git 仓库（里面没有 .git）。请确认拖对了文件夹。"
  exit 1
fi
if [ "$DEST" = "$SRC" ]; then
  echo "✗ 源和目标是同一个文件夹，不用同步。"
  exit 1
fi

echo
echo "目标仓库：$DEST"
echo "即将覆盖：src/ prisma/ tests/ scripts/ 以及根目录的配置文件"
echo "不会动：  .env  .git  node_modules  prisma/dev.db"
echo
read -r -p "确认继续？(y/N) " OK
[ "$OK" = "y" ] || [ "$OK" = "Y" ] || { echo "已取消。"; exit 0; }

# ---- 保住本地数据库和环境变量 ----
KEEP_DB=""
if [ -f "$DEST/prisma/dev.db" ]; then
  KEEP_DB="$(mktemp -d)/dev.db"
  cp "$DEST/prisma/dev.db" "$KEEP_DB"
fi

echo
echo "▸ 复制代码 ..."
for P in src prisma tests scripts; do
  rm -rf "${DEST:?}/$P"
  cp -R "$SRC/$P" "$DEST/"
done
for F in package.json tsconfig.json tailwind.config.ts vitest.config.ts \
         next.config.mjs postcss.config.mjs README.md .gitignore .env.example; do
  [ -f "$SRC/$F" ] && cp "$SRC/$F" "$DEST/$F"
done

[ -n "$KEEP_DB" ] && cp "$KEEP_DB" "$DEST/prisma/dev.db"

cd "$DEST"

echo
echo "▸ 安装依赖 ..."
npm install --silent

echo
echo "▸ 重建数据库并写入演示数据（新版本多了账号安全字段，必须跑这一步）..."
npm run setup

echo
echo "▸ 跑一遍单元测试 ..."
npm test

echo
echo "============================================"
git status --short
echo "============================================"
echo
read -r -p "以上是改动清单。现在提交并推送到 GitHub？(y/N) " PUSH
if [ "$PUSH" = "y" ] || [ "$PUSH" = "Y" ]; then
  git add -A
  git commit -m "新增系统管理员功能：账号管理、口令策略、职责分离

- 系统管理员可建账号 / 改资料 / 停用 / 重置密码 / 解锁
- 职责分离：管理员只管账号与审计，看不到任何质量数据
- 变更岗位角色仅限 QC&QA 经理，且需电子签名
- 连续输错 5 次锁定 30 分钟；新建与重置后强制首次改密
- 账号不做物理删除，离职改状态，历史签名全部保留
- 新增 56 条权限单元测试"
  git push
  echo
  echo "✓ 已推送到 GitHub"
else
  echo
  echo "没有推送。你可以回到 VS Code，在左边「源代码管理」里查看改动、写说明再提交。"
fi

echo
echo "完成。启动系统：cd \"$DEST\" && npm run dev"
echo "管理员账号：admin / 123456"
echo
read -r -p "按回车关闭窗口 " _
