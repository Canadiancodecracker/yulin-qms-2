/* ============================================================
   审计追踪写入器
   - 所有审计记录一律在服务端写入，客户端无法伪造或绕过
   - 审计日志为只读：系统未提供任何 update / delete 接口
   ============================================================ */

import 'server-only';
import { prisma } from './db';
import { requestContext, type SessionUser } from './auth';

export interface AuditInput {
  action: string;                 // 操作类型：提交审核 / 审核通过 / 批准放行 / 数据更正 ...
  targetType: string;             // 对象类型：批次 / 检测结果 / OOS / COA / 规格 / 用户
  targetRef: string;              // 对象标识：批号 / 编号
  oldValue?: string | null;
  newValue?: string | null;
  reason?: string | null;
  signed?: boolean;               // 是否经过电子签名
}

/**
 * 写入一条审计记录。
 *
 * 关于 actorId：审计记录关联的是 User 表。如果这个用户已经不在了
 * （典型情况：数据库重新初始化过，但浏览器里还留着旧的登录 Cookie），
 * 直接写会触发外键约束，把整个业务操作一起带崩。
 *
 * 处理原则：**审计记录本身绝不能丢**。
 * 关联关系可以断（actorId 置空），但操作人姓名、角色、时间、前后值
 * 必须照记，并在原因里注明关联已断，事后仍然查得清是谁做的。
 */
export async function writeAudit(actor: SessionUser | null, input: AuditInput) {
  const { ip, device } = requestContext();

  const base = {
    actorName: actor?.name ?? '系统',
    actorRole: actor?.role ?? '系统',
    action: input.action,
    targetType: input.targetType,
    targetRef: input.targetRef,
    oldValue: input.oldValue ?? null,
    newValue: input.newValue ?? null,
    reason: input.reason ?? null,
    signed: input.signed ?? false,
    ip, device,
  };

  /* 先确认这个用户还在，避免明知会失败还去撞外键 */
  let actorId: string | null = null;
  if (actor?.id) {
    const exists = await prisma.user
      .findUnique({ where: { id: actor.id }, select: { id: true } })
      .catch(() => null);
    actorId = exists ? actor.id : null;
  }

  try {
    await prisma.auditLog.create({ data: { ...base, actorId } });
  } catch (e) {
    /* 兜底：并发删用户等极端情况仍可能撞上外键，降级为无关联写入，
       宁可断掉关联，也不能让审计记录写不进去。 */
    if (!isForeignKeyError(e) || actorId === null) throw e;
    console.error('[审计] 操作人关联失效，已改为无关联写入：', actor?.loginName, e);
    await prisma.auditLog.create({
      data: {
        ...base,
        actorId: null,
        reason: [base.reason, `（操作人账号 ${actor?.loginName ?? '未知'} 已不存在，仅保留姓名与角色）`]
          .filter(Boolean).join(' '),
      },
    });
  }
}

function isForeignKeyError(e: unknown): boolean {
  const code = (e as { code?: string })?.code;
  const msg = String((e as { message?: string })?.message ?? '');
  return code === 'P2003' || /foreign key/i.test(msg);
}

/** 非关键路径用（登出等）：审计写不进去也不能挡住这个动作本身 */
export async function writeAuditSafe(actor: SessionUser | null, input: AuditInput) {
  try {
    await writeAudit(actor, input);
  } catch (e) {
    console.error('[审计] 写入失败（该操作本身继续执行）：', input.action, e);
  }
}

export async function notify(args: {
  type: string; level: 'info' | 'warn' | 'bad' | 'ok';
  message: string; roles: string[]; link: string;
}) {
  await prisma.notification.create({
    data: {
      type: args.type, level: args.level, message: args.message,
      roles: args.roles.join(','), link: args.link,
    },
  });
}
