/* ============================================================
   认证与授权
   - 密码：bcrypt 哈希，服务端校验
   - 会话：httpOnly + SameSite=Lax 的签名 JWT Cookie（jose，HS256）
   - 电子签名：关键操作要求重新输入密码/PIN，服务端二次校验
   - RBAC：requirePermission 在服务端强制，非仅界面隐藏
   ============================================================ */

import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { prisma } from './db';
import { can, type Permission, type Role } from './constants';

const COOKIE = 'yl_qms_session';
const secret = () =>
  new TextEncoder().encode(process.env.AUTH_SECRET || 'dev-only-insecure-secret-please-change-me!!');
const ttlHours = () => Number(process.env.SESSION_HOURS || 12);

export interface SessionUser {
  id: string; loginName: string; name: string; empNo: string;
  role: Role; dept: string; post: string;
}

/* ---------- 会话 ---------- */
export async function createSession(u: SessionUser) {
  const token = await new SignJWT({ ...u })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ttlHours()}h`)
    .sign(secret());
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ttlHours() * 3600,
  });
}

export function destroySession() {
  cookies().set(COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
}

/**
 * 读取会话。
 *
 * Cookie 里的 JWT 只是「凭据」，不是「事实」。每次都要拿它去数据库核对：
 *   · 用户被删了（例如重新执行过 npm run setup / db:reset）→ 会话作废
 *   · 用户已离职 / 被禁用                                   → 会话作废
 *   · 角色被改过                                             → 以数据库为准
 * 否则旧 Cookie 会带着一个已经不存在的用户 ID 到处跑，写审计日志时
 * 外键对不上，整个请求崩掉；角色被降级的人也能靠旧 Cookie 继续用老权限。
 *
 * 用 React cache 包一层，同一个请求内只查一次库。
 */
type SessionRead = { user: SessionUser | null; stale: boolean };

const readSession = cache(async (): Promise<SessionRead> => {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return { user: null, stale: false };

  let payload: Record<string, unknown>;
  try {
    payload = (await jwtVerify(token, secret())).payload as Record<string, unknown>;
  } catch {
    return { user: null, stale: false };   // 签名不对或已过期
  }

  const id = String(payload.id ?? '');
  if (!id) return { user: null, stale: true };

  try {
    const u = await prisma.user.findUnique({ where: { id } });
    /* 用户不在了，或者已经禁用/离职 —— 这张 Cookie 作废 */
    if (!u || u.status !== '正常') return { user: null, stale: true };
    /* 一律以数据库为准，Cookie 里的角色不作数 */
    return {
      user: {
        id: u.id, loginName: u.loginName, name: u.name, empNo: u.empNo,
        role: u.role as Role, dept: u.dept, post: u.post,
      },
      stale: false,
    };
  } catch (e) {
    /* 数据库暂时连不上：不把人踢出去，用 Cookie 里的信息先撑着 */
    console.error('[认证] 校验会话时数据库不可用：', e);
    return {
      user: {
        id, loginName: String(payload.loginName ?? ''), name: String(payload.name ?? ''),
        empNo: String(payload.empNo ?? ''), role: payload.role as Role,
        dept: String(payload.dept ?? ''), post: String(payload.post ?? ''),
      },
      stale: false,
    };
  }
});

export async function getSession(): Promise<SessionUser | null> {
  return (await readSession()).user;
}

/** 页面守卫：未登录跳转登录页 */
export async function requireUser(): Promise<SessionUser> {
  const { user, stale } = await readSession();
  if (!user) redirect(stale ? '/login?stale=1' : '/login');
  return user;
}

/** 权限守卫：无权限抛错（Server Action 中使用） */
export async function requirePermission(p: Permission): Promise<SessionUser> {
  const u = await requireUser();
  if (!can(u.role, p)) throw new Error(`权限不足：您的角色「${u.role}」无权执行该操作`);
  return u;
}

/* ---------- 密码 ---------- */
export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);

export async function verifyLogin(loginName: string, password: string) {
  const user = await prisma.user.findUnique({ where: { loginName } });
  if (!user) return { ok: false as const, error: '用户名或密码错误' };
  if (user.status !== '正常') return { ok: false as const, error: '该账号已被禁用或已离职' };
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return { ok: false as const, error: '用户名或密码错误' };
  return { ok: true as const, user };
}

/**
 * 电子签名校验 —— 关键操作（提交结果、审核、放行、数据更正、OOS 决定、
 * 规格变更、COA 批准）必须调用本函数，服务端重新校验凭据后方可执行。
 */
export async function verifySignature(userId: string, credential: string): Promise<boolean> {
  if (!credential) return false;
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u || u.status !== '正常') return false;
  return (await bcrypt.compare(credential, u.pinHash)) || (await bcrypt.compare(credential, u.passwordHash));
}

/* ---------- 请求上下文（写入审计日志用） ---------- */
export function requestContext() {
  const h = headers();
  const ip =
    h.get('x-forwarded-for')?.split(',')[0].trim() ||
    h.get('x-real-ip') ||
    '内网终端';
  const ua = h.get('user-agent') || '';
  let device = '未知设备';
  if (/iPhone|Android|Mobile/i.test(ua)) device = '移动端';
  else if (/iPad|Tablet/i.test(ua)) device = '平板';
  else if (/Windows/i.test(ua)) device = '实验室终端 (Windows)';
  else if (/Mac OS/i.test(ua)) device = '办公终端 (macOS)';
  else if (ua) device = '桌面终端';
  return { ip, device };
}
