/* ============================================================
   按 DATABASE_URL 自动选用对应的 Prisma schema

   为什么需要这一步：
     Prisma 的 datasource provider 不支持写成 env("...")，
     所以 SQLite 和 PostgreSQL 只能各存一份 schema 文件。

   本地开发用 SQLite（零配置、开箱即用），
   部署到 Vercel / 服务器时用 PostgreSQL（Vercel 的文件系统只读且
   用完即弃，SQLite 在上面连一条审计日志都写不进去）。

   这个脚本在 build 前跑一次：
     DATABASE_URL 以 postgres 开头  → 用 schema.postgres.prisma
     其余（file: 开头）              → 保持 schema.prisma 不动

   注意：命中 PostgreSQL 时会覆盖 prisma/schema.prisma。
   在 Vercel 上无所谓（每次都是全新检出）；本地若误触发，
   用 git checkout prisma/schema.prisma 还原即可。
   ============================================================ */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'prisma', 'schema.prisma');
const pg = join(root, 'prisma', 'schema.postgres.prisma');

const url = process.env.DATABASE_URL ?? '';
const isPg = /^postgres(ql)?:\/\//i.test(url);

if (!isPg) {
  console.log('▸ 数据库：SQLite（保持 prisma/schema.prisma 不变）');
  process.exit(0);
}

if (!existsSync(pg)) {
  console.error('✗ 找不到 prisma/schema.postgres.prisma，无法切换到 PostgreSQL');
  process.exit(1);
}

const src = readFileSync(pg, 'utf8');
const cur = existsSync(target) ? readFileSync(target, 'utf8') : '';
if (src === cur) {
  console.log('▸ 数据库：PostgreSQL（schema 已是最新，无需切换）');
} else {
  writeFileSync(target, src);
  console.log('▸ 数据库：PostgreSQL —— 已用 schema.postgres.prisma 覆盖 schema.prisma');
}
