/* ============================================================
   密码 / PIN 重置工具
   ------------------------------------------------------------
   用法：
     npx tsx scripts/reset-password.ts
         → 列出全部用户及状态

     npx tsx scripts/reset-password.ts <登录名> <新密码>
         → 重置该用户密码，PIN 同步设为相同值

     npx tsx scripts/reset-password.ts <登录名> <新密码> <新PIN>
         → 密码与 PIN 分别设置

     npx tsx scripts/reset-password.ts --all <新密码>
         → 把所有用户重置为同一密码（上线前清理演示账号用）

     npx tsx scripts/reset-password.ts --disable <登录名>
     npx tsx scripts/reset-password.ts --enable  <登录名>
         → 停用 / 启用账号

   说明：
     · 密码与 PIN 均以 bcrypt 哈希存储，数据库中不保存明文
     · 每次重置都会写入审计追踪（不记录密码本身）
   ============================================================ */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const G = '\x1b[32m', Y = '\x1b[33m', R = '\x1b[31m', B = '\x1b[34m', D = '\x1b[2m', N = '\x1b[0m';

function usage() {
  console.log(`
${B}密码 / PIN 重置工具${N}

  ${D}列出用户${N}
    npx tsx scripts/reset-password.ts

  ${D}重置某个用户（PIN 同步设为相同值）${N}
    npx tsx scripts/reset-password.ts analyst  新密码

  ${D}密码与 PIN 分开设置${N}
    npx tsx scripts/reset-password.ts analyst  新密码  8812

  ${D}全部用户重置为同一密码（上线前用）${N}
    npx tsx scripts/reset-password.ts --all  新密码

  ${D}停用 / 启用账号${N}
    npx tsx scripts/reset-password.ts --disable sales
    npx tsx scripts/reset-password.ts --enable  sales
`);
}

async function listUsers() {
  const users = await prisma.user.findMany({ orderBy: { empNo: 'asc' } });
  console.log(`\n${B}当前用户（共 ${users.length} 个）${N}\n`);
  console.log('  登录名        姓名        工号            角色           状态    最后登录');
  console.log('  ' + '─'.repeat(84));
  for (const u of users) {
    const last = u.lastLoginAt ? u.lastLoginAt.toISOString().replace('T', ' ').slice(0, 16) : '从未登录';
    const statusColor = u.status === '正常' ? G : Y;
    console.log(
      '  ' +
      u.loginName.padEnd(13) +
      u.name.padEnd(10) +
      u.empNo.padEnd(16) +
      u.role.padEnd(14) +
      `${statusColor}${u.status.padEnd(7)}${N}` +
      `${D}${last}${N}`,
    );
  }
  console.log();
}

/** 密码强度检查：不硬性阻断，但给出明确提示 */
function checkStrength(pw: string, label: string): string[] {
  const warns: string[] = [];
  if (pw.length < 8) warns.push(`${label}少于 8 位`);
  if (/^\d+$/.test(pw)) warns.push(`${label}为纯数字`);
  if (['123456', '888888', '000000', 'password', 'admin123'].includes(pw.toLowerCase()))
    warns.push(`${label}是常见弱口令`);
  return warns;
}

async function audit(action: string, target: string, reason: string) {
  await prisma.auditLog.create({
    data: {
      actorName: '系统管理员（命令行）', actorRole: '系统管理员',
      action, targetType: '用户', targetRef: target,
      oldValue: '—', newValue: '已变更（不记录明文）', reason,
      ip: '本机命令行', device: 'CLI', signed: false,
    },
  });
}

async function resetOne(loginName: string, password: string, pin: string) {
  const user = await prisma.user.findUnique({ where: { loginName } });
  if (!user) {
    console.log(`${R}✗ 未找到登录名为「${loginName}」的用户${N}`);
    await listUsers();
    process.exitCode = 1;
    return;
  }
  const [passwordHash, pinHash] = await Promise.all([bcrypt.hash(password, 10), bcrypt.hash(pin, 10)]);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash, pinHash } });
  await audit('重置密码', `${user.loginName}（${user.name}）`, '管理员通过命令行重置密码与 PIN');
  console.log(`${G}✓ 已重置：${user.name}（${user.loginName}·${user.role}）${N}`);
  console.log(`    登录密码：${password}`);
  console.log(`    电子签名 PIN：${pin}`);
}

async function main() {
  const args = process.argv.slice(2);

  if (!args.length) { usage(); await listUsers(); return; }

  /* ---------- 停用 / 启用 ---------- */
  if (args[0] === '--disable' || args[0] === '--enable') {
    const loginName = args[1];
    if (!loginName) { console.log(`${R}✗ 请指定登录名${N}`); usage(); process.exitCode = 1; return; }
    const user = await prisma.user.findUnique({ where: { loginName } });
    if (!user) { console.log(`${R}✗ 未找到用户「${loginName}」${N}`); process.exitCode = 1; return; }
    const status = args[0] === '--enable' ? '正常' : '禁用';
    await prisma.user.update({ where: { id: user.id }, data: { status } });
    await audit(status === '禁用' ? '停用账号' : '启用账号', `${user.loginName}（${user.name}）`, '管理员通过命令行操作');
    console.log(`${G}✓ ${user.name}（${user.loginName}）已${status === '禁用' ? '停用' : '启用'}${N}`);
    if (status === '禁用') console.log(`${D}    该账号将无法登录；历史数据与审计记录完整保留。${N}`);
    return;
  }

  /* ---------- 全部重置 ---------- */
  if (args[0] === '--all') {
    const password = args[1];
    if (!password) { console.log(`${R}✗ 请提供新密码${N}`); usage(); process.exitCode = 1; return; }
    const warns = checkStrength(password, '密码');
    if (warns.length) console.log(`${Y}! 提示：${warns.join('；')}${N}\n`);

    const users = await prisma.user.findMany();
    const [passwordHash, pinHash] = await Promise.all([bcrypt.hash(password, 10), bcrypt.hash(password, 10)]);
    for (const u of users) {
      await prisma.user.update({ where: { id: u.id }, data: { passwordHash, pinHash } });
      await audit('重置密码', `${u.loginName}（${u.name}）`, '管理员批量重置（命令行）');
      console.log(`${G}✓${N} ${u.loginName.padEnd(13)}${u.name.padEnd(10)}${u.role}`);
    }
    console.log(`\n${G}全部 ${users.length} 个账号密码与 PIN 已重置为：${password}${N}`);
    console.log(`${Y}! 请务必通知各岗位人员，并尽快为不同人员设置不同密码。${N}`);
    return;
  }

  /* ---------- 单个用户 ---------- */
  const [loginName, password, pinArg] = args;
  if (!password) { console.log(`${R}✗ 请提供新密码${N}`); usage(); process.exitCode = 1; return; }
  const pin = pinArg ?? password;

  const warns = [...checkStrength(password, '密码'), ...(pinArg ? checkStrength(pinArg, 'PIN') : [])];
  if (warns.length) console.log(`${Y}! 提示：${warns.join('；')}${N}\n`);

  await resetOne(loginName, password, pin);
}

main()
  .catch((e) => { console.error(`${R}执行失败：${N}`, e); process.exit(1); })
  .finally(() => prisma.$disconnect());
