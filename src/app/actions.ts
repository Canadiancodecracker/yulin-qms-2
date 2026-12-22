'use server';
/* ============================================================
   Server Actions —— 所有数据变更的唯一入口
   服务端强制校验：权限 / 电子签名 / 自审冲突 / 数据完整性
   ============================================================ */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import {
  createSession, destroySession, getSession, requireUser, requirePermission,
  verifyLogin, verifySignature, hashPassword,
} from '@/lib/auth';
import { writeAudit, writeAuditSafe, notify } from '@/lib/audit';
import {
  getParams, getPlan, getSpecIndex, getReportValues, evaluateBatch, getCurrentSpecVersion, getProduct,
} from '@/lib/queries';
import { evaluateGrade, judge, getSpec, roundGB, specText } from '@/lib/engine';
import {
  GRADES, ROLES, USER_STATUS, PRIVILEGED_ROLES, HOME_PATH,
  RAW_DISPOSITION, RAW_USABLE, MAT_CO2,
  STOCK_AREAS, SHIPMENT_OPEN, type Role,
} from '@/lib/constants';
import { getRawLot, evaluateLot, judgeRaw, type RawParamRow } from '@/lib/raw';
import { available, onHand, writeMove, getOrder } from '@/lib/stock';

type Result = { ok: boolean; message: string };
const fail = (m: string): Result => ({ ok: false, message: m });
const done = (m: string): Result => ({ ok: true, message: m });

/* ============================================================
   登录 / 登出
   ============================================================ */
export async function loginAction(_prev: unknown, fd: FormData): Promise<{ error?: string }> {
  const loginName = String(fd.get('loginName') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!loginName || !password) return { error: '请输入用户名与密码' };

  const res = await verifyLogin(loginName, password);
  if (!res.ok) return { error: res.error };

  const u = res.user;
  await createSession({
    id: u.id, loginName: u.loginName, name: u.name, empNo: u.empNo,
    role: u.role as Role, dept: u.dept, post: u.post,
  });
  await prisma.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
  await writeAudit(
    { id: u.id, loginName: u.loginName, name: u.name, empNo: u.empNo, role: u.role as Role, dept: u.dept, post: u.post },
    { action: '用户登录', targetType: '系统', targetRef: u.loginName, newValue: '登录成功' },
  );
  /* 新账号或刚被重置过密码的，先去改密码，改完再进系统 */
  if (u.mustChangePassword) redirect('/change-password?first=1');
  redirect(HOME_PATH[u.role as Role] ?? '/dashboard');
}

/**
 * 登出。
 * 清 Cookie 必须排在任何数据库操作前面 ——
 * 这样哪怕后面出任何岔子，用户也一定退得出去，不会被卡在登录态里。
 * 「退不出去」是比「少一条登出记录」严重得多的问题。
 */
export async function logoutAction() {
  const u = await getSession().catch(() => null);
  destroySession();
  if (u) await writeAuditSafe(u, { action: '用户登出', targetType: '系统', targetRef: u.loginName });
  redirect('/login');
}

/* ============================================================
   检验方案 / 草稿 / 提交
   ============================================================ */
interface EntryPayload {
  values: Record<string, number | string | undefined>;
  notes: Record<string, string>;
  plan: Record<string, boolean>;
}

export async function togglePlanItemAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('entry');
  const batchCode = String(fd.get('batchCode'));
  const paramCode = String(fd.get('paramCode'));
  const selected = String(fd.get('selected')) === 'true';

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (!['检验中', '已退回', '复检中'].includes(batch.status))
    return fail(`批次当前状态为「${batch.status}」，检验方案已锁定`);

  await prisma.testPlanItem.upsert({
    where: { batchId_paramCode: { batchId: batch.id, paramCode } },
    update: { selected }, create: { batchId: batch.id, paramCode, selected },
  });
  if (!selected)
    await prisma.testResult.deleteMany({ where: { batchId: batch.id, paramCode, round: 1, isReportable: true } });

  const params = await getParams();
  const p = params.find((x) => x.code === paramCode);
  await writeAudit(u, {
    action: '调整检验方案', targetType: '批次', targetRef: `${batchCode} / ${p?.name ?? paramCode}`,
    oldValue: selected ? '未检' : '已选', newValue: selected ? '已选' : '未检',
    reason: '按客户要求调整检验项目',
  });
  revalidatePath(`/tests/entry/${batchCode}`);
  return done('检验方案已更新');
}

export async function saveDraftAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('entry');
  const batchCode = String(fd.get('batchCode'));
  const payload = JSON.parse(String(fd.get('payload'))) as EntryPayload;

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (!['检验中', '已退回', '复检中'].includes(batch.status))
    return fail(`批次当前状态为「${batch.status}」，结果已锁定，不可保存草稿`);

  await persistResults(batch.id, batch.specVersionId, batch.targetGrade, payload, u.id);
  await writeAudit(u, {
    action: '保存草稿', targetType: '批次', targetRef: batchCode,
    oldValue: '草稿', newValue: '草稿', reason: '草稿修订（可修改，全部进审计日志）',
  });
  revalidatePath(`/tests/entry/${batchCode}`);
  return done('草稿已保存，尚未提交审核');
}

/** 写入 / 更新第 1 轮结果（草稿阶段允许覆盖，但每次动作均记审计） */
async function persistResults(
  batchId: string, specVersionId: string, targetGrade: string, payload: EntryPayload, analystId: string,
) {
  const params = await getParams();
  const idx = await getSpecIndex(specVersionId);

  for (const p of params) {
    if (!payload.plan[p.code]) continue;
    const v = payload.values[p.code];
    if (v === undefined || v === null || v === '') continue;

    const spec = getSpec(idx, targetGrade, p.code);
    const j = judge(p, v, spec);
    const isText = p.direction === 'text';
    const data = {
      rawValue: isText ? null : Number(v),
      textValue: isText ? String(v) : null,
      roundedValue: isText ? null : roundGB(Number(v), p.roundDigits),
      verdict: j.verdict,
      analystId, instrument: p.instrument, method: p.method, durationH: p.durationH,
      note: payload.notes[p.code] || null,
    };

    const existing = await prisma.testResult.findFirst({
      where: { batchId, paramCode: p.code, round: 1 },
    });
    if (existing) await prisma.testResult.update({ where: { id: existing.id }, data });
    else await prisma.testResult.create({
      data: { batchId, paramCode: p.code, round: 1, resultType: '首检', isReportable: true, ...data },
    });
  }
}

export async function submitResultsAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('submit');
  const batchCode = String(fd.get('batchCode'));
  const credential = String(fd.get('credential') ?? '');
  const payload = JSON.parse(String(fd.get('payload'))) as EntryPayload;

  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (!['检验中', '已退回', '复检中'].includes(batch.status))
    return fail(`批次当前状态为「${batch.status}」，不可重复提交`);

  const params = await getParams();
  const missing = params.filter(
    (p) => payload.plan[p.code] && (payload.values[p.code] === undefined || payload.values[p.code] === ''),
  );
  if (missing.length) return fail(`尚有 ${missing.length} 项未录入：${missing.map((p) => p.name).join('、')}`);

  await persistResults(batch.id, batch.specVersionId, batch.targetGrade, payload, u.id);

  const ev = await evaluateBatch(batch, params);
  const newStatus = ev.verdict === 'OOS' ? 'OOS' : '待审核';

  await prisma.batch.update({
    where: { id: batch.id },
    data: { status: newStatus, submittedById: u.id, submittedAt: new Date(), systemGrade: ev.achieved },
  });
  await prisma.workflowEvent.create({
    data: { batchId: batch.id, action: '提交审核', fromStatus: batch.status, toStatus: newStatus, actorId: u.id, signed: true },
  });
  await writeAudit(u, {
    action: '提交审核', targetType: '批次', targetRef: batchCode,
    oldValue: batch.status, newValue: newStatus,
    reason: `系统判级 ${ev.achieved ?? '未达任何等级'}；结论 ${ev.verdict}`, signed: true,
  });

  if (ev.verdict === 'OOS') await createOOSForBatch(batch.id, batchCode, ev, u.name);

  await notify({
    type: ev.verdict === 'OOS' ? 'OOS' : '待审核',
    level: ev.verdict === 'OOS' ? 'bad' : 'info',
    message: `批次 ${batchCode} ${ev.verdict === 'OOS' ? '触发 OOS，等待调查' : '已提交，等待审核'}`,
    roles: ['化验室主任', 'QC&QA经理'],
    link: ev.verdict === 'OOS' ? '/oos' : '/review',
  });

  revalidatePath('/', 'layout');
  return done('已提交审核，检测结果已锁定');
}

async function createOOSForBatch(
  batchId: string, batchCode: string,
  ev: Awaited<ReturnType<typeof evaluateBatch>>, actorName: string,
) {
  const worst = ev.detail[ev.detail.length - 1];
  const f = worst.fails[0];
  if (!f) return;
  const count = await prisma.oOS.count();
  const no = `OOS-DCDA-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
  const supervisor = await prisma.user.findFirst({ where: { role: '化验室主任', status: '正常' } });

  const oos = await prisma.oOS.create({
    data: {
      no, batchId, paramCode: f.code, paramName: f.name,
      specText: `${f.spec}（合格品，最低标准）`, originalValue: Number(f.value), unit: f.unit,
      status: '待调查', phase: '发现',
      ownerId: supervisor?.id ?? (await prisma.user.findFirstOrThrow({ where: { role: 'QC&QA经理' } })).id,
    },
  });
  await prisma.oOSStep.create({
    data: {
      oosId: oos.id, actorName: '系统', action: '系统自动触发 OOS',
      note: `${f.name} 检测值 ${f.value}${f.unit} 超出最低标准 ${f.spec}（录入人：${actorName}）`,
    },
  });
  await prisma.testResult.updateMany({
    where: { batchId, paramCode: f.code }, data: { oosNo: no },
  });
  await writeAudit(null, {
    action: '触发OOS', targetType: 'OOS', targetRef: no,
    oldValue: '—', newValue: String(f.value),
    reason: `${batchCode} ${f.name} 超出合格品最低标准`,
  });
}

export async function requestCorrectionAction(fd: FormData): Promise<Result> {
  const u = await requireUser();
  const batchCode = String(fd.get('batchCode'));
  const reason = String(fd.get('reason') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');
  if (!reason) return fail('请填写更正原因');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  await writeAudit(u, {
    action: '申请更正', targetType: '批次', targetRef: batchCode,
    oldValue: '—', newValue: '待主任 / 经理处理', reason, signed: true,
  });
  await notify({
    type: '数据更正申请', level: 'warn',
    message: `${u.name} 对 ${batchCode} 提交了数据更正申请：${reason}`,
    roles: ['化验室主任', 'QC&QA经理'], link: `/batches/${batchCode}`,
  });
  revalidatePath(`/tests/entry/${batchCode}`);
  return done('更正申请已提交，等待处理');
}

/* ============================================================
   审核
   ============================================================ */
export async function reviewApproveAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('review');
  const batchCode = String(fd.get('batchCode'));
  const credential = String(fd.get('credential') ?? '');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (batch.status !== '待审核') return fail(`批次当前状态为「${batch.status}」，不可审核`);
  // 强制业务规则：审核人 ≠ 录入人
  if (batch.submittedById === u.id)
    return fail('不可审核本人录入的数据（审核人 ≠ 录入人）。请由 QC&QA 经理审核。');

  const ev = await evaluateBatch(batch);
  await prisma.batch.update({
    where: { id: batch.id },
    data: { status: '待放行', reviewedById: u.id, reviewedAt: new Date(), systemGrade: ev.achieved },
  });
  await prisma.workflowEvent.create({
    data: { batchId: batch.id, action: '审核通过', fromStatus: '待审核', toStatus: '待放行', actorId: u.id, signed: true },
  });
  await writeAudit(u, {
    action: '审核通过', targetType: '批次', targetRef: batchCode,
    oldValue: '待审核', newValue: '待放行',
    reason: `系统判级 ${ev.achieved ?? '—'}；结论 ${ev.verdict}`, signed: true,
  });
  await notify({
    type: '待放行', level: 'warn',
    message: `批次 ${batchCode} 已审核通过，等待最终放行`,
    roles: ['QC&QA经理'], link: '/release',
  });
  revalidatePath('/', 'layout');
  return done('审核通过，已提交至 QC&QA 经理放行');
}

export async function reviewRejectAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('reject');
  const batchCode = String(fd.get('batchCode'));
  const reason = String(fd.get('reason') ?? '').trim();
  if (!reason) return fail('请填写退回原因');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (batch.status !== '待审核') return fail(`批次当前状态为「${batch.status}」，不可退回`);

  await prisma.batch.update({ where: { id: batch.id }, data: { status: '已退回' } });
  await prisma.workflowEvent.create({
    data: { batchId: batch.id, action: '退回修改', fromStatus: '待审核', toStatus: '已退回', actorId: u.id, reason },
  });
  await writeAudit(u, {
    action: '退回修改', targetType: '批次', targetRef: batchCode,
    oldValue: '待审核', newValue: '已退回', reason,
  });
  await notify({
    type: '退回', level: 'warn', message: `批次 ${batchCode} 被退回：${reason}`,
    roles: ['化验员'], link: '/tests/my',
  });
  revalidatePath('/', 'layout');
  return done('已退回化验员');
}

export async function requestRetestAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('retest');
  const batchCode = String(fd.get('batchCode'));
  const reason = String(fd.get('reason') ?? '').trim();
  const paramCode = String(fd.get('paramCode') ?? '');
  if (!reason) return fail('请填写复检原因');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');

  await prisma.batch.update({ where: { id: batch.id }, data: { status: '复检中' } });
  await prisma.workflowEvent.create({
    data: { batchId: batch.id, action: '要求复检', fromStatus: batch.status, toStatus: '复检中', actorId: u.id, reason },
  });
  const params = await getParams();
  await writeAudit(u, {
    action: '要求复检', targetType: '批次',
    targetRef: `${batchCode}${paramCode ? ` / ${params.find((p) => p.code === paramCode)?.name}` : ''}`,
    oldValue: batch.status, newValue: '复检中', reason,
  });
  revalidatePath('/', 'layout');
  return done('已下达复检任务；复检结果将作为新一轮记录，不覆盖首检值');
}

/* ============================================================
   数据更正（主任 / 经理）—— 原始值永久保留
   ============================================================ */
export async function correctDataAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('correct');
  const batchCode = String(fd.get('batchCode'));
  const paramCode = String(fd.get('paramCode'));
  const newValueRaw = String(fd.get('newValue') ?? '').trim();
  const reason = String(fd.get('reason') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');

  if (!reason) return fail('请填写更正原因');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');

  const params = await getParams();
  const p = params.find((x) => x.code === paramCode);
  if (!p) return fail('检验项目不存在');

  const isText = p.direction === 'text';
  if (!isText && Number.isNaN(Number(newValueRaw))) return fail('请输入有效数值');

  const current = await prisma.testResult.findFirst({
    where: { batchId: batch.id, paramCode, isReportable: true },
    orderBy: { round: 'desc' },
  });
  const oldDisplay = current ? String(current.textValue ?? current.rawValue) : '—';

  const idx = await getSpecIndex(batch.specVersionId);
  const spec = getSpec(idx, batch.targetGrade, paramCode);
  const j = judge(p, isText ? newValueRaw : Number(newValueRaw), spec);

  // 关键：不修改原记录的值，只把"报告值"标记移交给新一轮记录
  if (current) await prisma.testResult.update({ where: { id: current.id }, data: { isReportable: false } });
  await prisma.testResult.create({
    data: {
      batchId: batch.id, paramCode,
      rawValue: isText ? null : Number(newValueRaw),
      textValue: isText ? newValueRaw : null,
      roundedValue: isText ? null : roundGB(Number(newValueRaw), p.roundDigits),
      round: (current?.round ?? 0) + 1, resultType: '更正', isReportable: true,
      verdict: j.verdict, analystId: u.id,
      instrument: p.instrument, method: p.method, durationH: p.durationH, note: reason,
    },
  });
  await writeAudit(u, {
    action: '数据更正', targetType: '检测结果', targetRef: `${batchCode} / ${p.name}`,
    oldValue: `${oldDisplay}（原始值保留）`, newValue: newValueRaw, reason, signed: true,
  });
  revalidatePath('/', 'layout');
  return done('数据已更正，原始值已永久保留');
}

/* ============================================================
   放行
   ============================================================ */
export async function releaseApproveAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('release');
  const batchCode = String(fd.get('batchCode'));
  const credential = String(fd.get('credential') ?? '');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');
  if (batch.status !== '待放行') return fail(`批次当前状态为「${batch.status}」，不可放行`);
  // 强制业务规则：放行人 ≠ 审核人
  if (batch.reviewedById === u.id) return fail('不可放行本人审核的批次（放行人 ≠ 审核人）');

  const ev = await evaluateBatch(batch);
  if (!ev.achieved) return fail('该批次未达任何等级标准，不可放行；请通过 OOS 流程处理');

  const isDowngrade = ev.verdict === '降级建议';
  await prisma.batch.update({
    where: { id: batch.id },
    data: {
      status: '已放行', releasedById: u.id, releasedAt: new Date(),
      finalGrade: ev.achieved, systemGrade: ev.achieved,
    },
  });
  await prisma.workflowEvent.create({
    data: { batchId: batch.id, action: '批准放行', fromStatus: '待放行', toStatus: '已放行', actorId: u.id, signed: true },
  });
  if (isDowngrade) {
    await prisma.workflowEvent.create({
      data: {
        batchId: batch.id, action: '批准降级', fromStatus: batch.targetGrade, toStatus: ev.achieved,
        actorId: u.id, signed: true, reason: '系统判级低于目标等级，经理批准按实际等级放行',
      },
    });
    await writeAudit(u, {
      action: '批准降级', targetType: '批次', targetRef: batchCode,
      oldValue: batch.targetGrade, newValue: ev.achieved,
      reason: `卡级项：${ev.blocker?.fails.map((f) => `${f.name} ${f.value}${f.unit}`).join('、') ?? '—'}`,
      signed: true,
    });
  }
  await writeAudit(u, {
    action: '批准放行', targetType: '批次', targetRef: batchCode,
    oldValue: '待放行', newValue: '已放行', reason: `最终等级 ${ev.achieved}`, signed: true,
  });

  // 自动生成 COA（仅依据已放行的正式数据）
  const count = await prisma.cOA.count();
  const no = `COA-DCDA-${new Date().getFullYear()}-${String(238 + count + 1).padStart(6, '0')}`;
  const retest = new Date(batch.prodDate);
  retest.setFullYear(retest.getFullYear() + 2);
  await prisma.cOA.create({
    data: { no, batchId: batch.id, grade: ev.achieved, approvedById: u.id, retestDate: retest },
  });
  await writeAudit(null, {
    action: '生成COA', targetType: 'COA', targetRef: no,
    oldValue: '—', newValue: batchCode, reason: '放行后自动生成',
  });
  await notify({
    type: 'COA', level: 'ok', message: `${no} 已生成，批次 ${batchCode} 可供销售查询`,
    roles: ['销售人员', 'QC&QA经理'], link: '/coa',
  });

  /* ---- 放行即入库 ----
     质量放行的意思就是"这批货可以卖了"，所以放行动作直接把它送进仓库，
     不需要仓库再手工录一遍 —— 手工重录既费事又容易把数量抄错。
     入库量取批次的生产数量；实际过磅有出入时，仓库可以做盘点调整。 */
  const already = await prisma.stockLot.findUnique({ where: { batchId: batch.id } });
  let stockCode = '';
  if (!already) {
    const n = await prisma.stockLot.count();
    stockCode = `WH-${new Date().getFullYear()}-${String(n + 1).padStart(4, '0')}`;
    await prisma.$transaction(async (tx) => {
      const lot = await tx.stockLot.create({
        data: {
          code: stockCode, batchId: batch.id, grade: ev.achieved!,
          qtyIn: batch.quantityTon, status: '在库',
          location: '暂存区', inById: u.id,
          remark: `批次 ${batchCode} 放行后自动入库`,
        },
      });
      await writeMove(tx, u, {
        stockLotId: lot.id, type: '入库',
        qty: batch.quantityTon, balance: batch.quantityTon,
        refType: '批次', refCode: batchCode,
        note: `${ev.achieved} · 放行自动入库`,
      });
    });
    await writeAudit(u, {
      action: '成品入库', targetType: '库存', targetRef: stockCode,
      oldValue: '—', newValue: `${batchCode} / ${ev.achieved} / ${batch.quantityTon} 吨`,
      reason: '质量放行后自动入库',
    });
    await notify({
      type: '新货入库', level: 'ok',
      message: `${batchCode}（${ev.achieved} ${batch.quantityTon}吨）已入库，可以安排销售`,
      roles: ['销售人员', '仓库管理员'], link: '/stock',
    });
  }

  revalidatePath('/', 'layout');
  return done(`已放行，${no} 已生成${stockCode ? `，货物已入库（${stockCode}）` : ''}`);
}

export async function releaseRefuseAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('release');
  const batchCode = String(fd.get('batchCode'));
  const decision = String(fd.get('decision') ?? '不放行');
  const reason = String(fd.get('reason') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');
  if (!reason) return fail('请填写拒绝原因');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');

  await prisma.batch.update({ where: { id: batch.id }, data: { status: '不合格' } });
  await prisma.workflowEvent.create({
    data: {
      batchId: batch.id, action: '拒绝放行', fromStatus: batch.status, toStatus: '不合格',
      actorId: u.id, reason: `${decision}：${reason}`, signed: true,
    },
  });
  await writeAudit(u, {
    action: '拒绝放行', targetType: '批次', targetRef: batchCode,
    oldValue: '待放行', newValue: '不合格', reason: `${decision}：${reason}`, signed: true,
  });
  revalidatePath('/', 'layout');
  return done('已拒绝放行');
}

/* ============================================================
   OOS
   ============================================================ */
export async function startOOSAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('oos');
  const batchCode = String(fd.get('batchCode'));
  const reason = String(fd.get('reason') ?? '').trim();

  const batch = await prisma.batch.findUnique({ where: { code: batchCode } });
  if (!batch) return fail('批次不存在');

  const ev = await evaluateBatch(batch);
  const f = ev.blocker?.fails[0] ?? ev.detail[ev.detail.length - 1].fails[0];
  const count = await prisma.oOS.count();
  const no = `OOS-DCDA-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;

  const oos = await prisma.oOS.create({
    data: {
      no, batchId: batch.id,
      paramCode: f?.code ?? 'DCDA', paramName: f?.name ?? '双氰胺含量',
      specText: f?.spec ?? '—', originalValue: f ? Number(f.value) : 0, unit: f?.unit ?? '',
      status: '调查中', phase: '初步调查', ownerId: u.id,
    },
  });
  await prisma.oOSStep.create({
    data: { oosId: oos.id, actorName: u.name, action: '手动启动 OOS 调查', note: reason || '化验室主任判断需进一步调查' },
  });
  await prisma.batch.update({ where: { id: batch.id }, data: { status: 'OOS' } });
  await writeAudit(u, {
    action: '启动OOS', targetType: 'OOS', targetRef: no,
    oldValue: batch.status, newValue: 'OOS', reason,
  });
  revalidatePath('/', 'layout');
  return done(`已启动 OOS 调查 ${no}`);
}

export async function oosRecordAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('oos');
  const no = String(fd.get('oosNo'));
  const cause = String(fd.get('cause') ?? '');
  const conclusion = String(fd.get('conclusion') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();

  const oos = await prisma.oOS.findUnique({ where: { no } });
  if (!oos) return fail('OOS 记录不存在');
  if (oos.status === '已关闭') return fail('该 OOS 已关闭，不可修改');

  await prisma.oOS.update({
    where: { id: oos.id },
    data: { status: '调查中', phase: '根因分析', causeCategory: cause || null, conclusion: conclusion || null },
  });
  await prisma.oOSStep.create({
    data: { oosId: oos.id, actorName: u.name, action: '记录实验室调查', note: reason },
  });
  await writeAudit(u, {
    action: 'OOS调查记录', targetType: 'OOS', targetRef: no,
    oldValue: oos.phase, newValue: '根因分析', reason: `${cause}：${reason}`,
  });
  revalidatePath('/', 'layout');
  return done('调查记录已保存');
}

export async function oosRetestAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('oos');
  const no = String(fd.get('oosNo'));
  const valueRaw = String(fd.get('value') ?? '').trim();
  const note = String(fd.get('reason') ?? '原留样双平行复检');
  const credential = String(fd.get('credential') ?? '');

  if (Number.isNaN(Number(valueRaw))) return fail('请输入有效数值');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const oos = await prisma.oOS.findUnique({ where: { no }, include: { batch: true } });
  if (!oos) return fail('OOS 记录不存在');
  if (oos.status === '已关闭') return fail('该 OOS 已关闭');

  const params = await getParams();
  const p = params.find((x) => x.code === oos.paramCode)!;
  const rounds = await prisma.testResult.count({ where: { batchId: oos.batchId, paramCode: oos.paramCode } });

  // 复检作为新一轮追加，isReportable 保持 false —— 首检原始值不被覆盖
  await prisma.testResult.create({
    data: {
      batchId: oos.batchId, paramCode: oos.paramCode,
      rawValue: Number(valueRaw), roundedValue: roundGB(Number(valueRaw), p.roundDigits),
      round: rounds + 1, resultType: '复检', isReportable: false, verdict: '待判',
      analystId: u.id, instrument: p.instrument, method: p.method, durationH: p.durationH,
      note, oosNo: no,
    },
  });
  await prisma.oOS.update({ where: { id: oos.id }, data: { status: '调查中', phase: '根因分析' } });
  await prisma.oOSStep.create({
    data: {
      oosId: oos.id, actorName: u.name, action: '录入复检结果',
      note: `复检值 ${valueRaw}${oos.unit}；首检值 ${oos.originalValue}${oos.unit} 完整保留`,
    },
  });
  await writeAudit(u, {
    action: '录入复检结果', targetType: '检测结果', targetRef: `${oos.batch.code} / ${oos.paramName}`,
    oldValue: `${oos.originalValue}（首检，保留）`, newValue: `${valueRaw}（第${rounds + 1}轮·复检）`,
    reason: '首检原始值完整保留，未被覆盖', signed: true,
  });
  revalidatePath('/', 'layout');
  return done('复检结果已保存，首检原始值完整保留');
}

export async function oosDecideAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('oosFinal');
  const no = String(fd.get('oosNo'));
  const decision = String(fd.get('decision'));
  const cause = String(fd.get('cause') ?? '');
  const conclusion = String(fd.get('conclusion') ?? '');
  const credential = String(fd.get('credential') ?? '');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const oos = await prisma.oOS.findUnique({ where: { no }, include: { batch: true } });
  if (!oos) return fail('OOS 记录不存在');
  if (oos.status === '已关闭') return fail('该 OOS 已关闭');

  await prisma.oOS.update({
    where: { id: oos.id },
    data: {
      status: '已关闭', phase: '关闭', decision, causeCategory: cause || null,
      conclusion: conclusion || null, decidedById: u.id, decidedAt: new Date(),
    },
  });
  await prisma.oOSStep.create({
    data: { oosId: oos.id, actorName: u.name, action: 'QA 最终决定', note: `原因类别：${cause}；决定：${decision}` },
  });

  // 依调查结论决定"报告值"是否转移到复检轮次 —— 首检值始终保留
  if (['放行', '降级'].includes(decision)) {
    const all = await prisma.testResult.findMany({
      where: { batchId: oos.batchId, paramCode: oos.paramCode }, orderBy: { round: 'desc' },
    });
    if (all.length > 1) {
      await prisma.testResult.updateMany({
        where: { batchId: oos.batchId, paramCode: oos.paramCode }, data: { isReportable: false },
      });
      await prisma.testResult.update({ where: { id: all[0].id }, data: { isReportable: true } });
      await writeAudit(u, {
        action: '报告值转移', targetType: '检测结果', targetRef: `${oos.batch.code} / ${oos.paramName}`,
        oldValue: `${oos.originalValue}（首检·永久保留）`,
        newValue: `${all[0].rawValue}（第${all[0].round}轮·作为报告值）`,
        reason: `依据 OOS 调查结论：${decision}`, signed: true,
      });
    }
    await prisma.batch.update({ where: { id: oos.batchId }, data: { status: '待放行' } });
  } else if (['报废', '不放行'].includes(decision)) {
    await prisma.batch.update({ where: { id: oos.batchId }, data: { status: '不合格' } });
  } else if (['重新取样', '复检'].includes(decision)) {
    await prisma.batch.update({ where: { id: oos.batchId }, data: { status: '复检中' } });
  }

  await writeAudit(u, {
    action: 'OOS最终决定', targetType: 'OOS', targetRef: no,
    oldValue: '调查中', newValue: `已关闭 / ${decision}`,
    reason: `${cause}：${conclusion}`.slice(0, 200), signed: true,
  });
  revalidatePath('/', 'layout');
  return done(`OOS 已关闭，处理决定：${decision}`);
}

/* ============================================================
   样品登记
   ============================================================ */
export async function createSampleAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('sample');
  const code = String(fd.get('batchCode') ?? '').trim();
  const targetGrade = String(fd.get('targetGrade') ?? '医药级');
  const workshop = String(fd.get('workshop') ?? '一车间');
  const line = String(fd.get('line') ?? '1#线');
  const shift = String(fd.get('shift') ?? '早');
  const team = String(fd.get('team') ?? '甲班');
  const quantityTon = Number(fd.get('quantityTon') ?? 20);
  const prodDate = new Date(String(fd.get('prodDate') ?? new Date().toISOString().slice(0, 10)));
  const samplePoint = String(fd.get('samplePoint') ?? '包装线出料口');
  const subLotCount = Number(fd.get('subLotCount') ?? 1);
  const selectedCodes = fd.getAll('param').map(String);

  if (!code) return fail('请填写生产批号');
  if (await prisma.batch.findUnique({ where: { code } })) return fail('该批号已存在');
  if (!selectedCodes.length) return fail('请至少勾选一个检验项目');

  const product = await getProduct();
  const specVersion = await getCurrentSpecVersion();
  const params = await getParams(product.id);

  const batch = await prisma.batch.create({
    data: {
      code, productId: product.id, targetGrade, workshop, line, shift, team,
      quantityTon, prodDate, subLotCount, specVersionId: specVersion.id, status: '检验中',
      materialLot: String(fd.get('materialLot') ?? ''), interLot: String(fd.get('interLot') ?? ''),
    },
  });
  for (const p of params)
    await prisma.testPlanItem.create({
      data: { batchId: batch.id, paramCode: p.code, selected: selectedCodes.includes(p.code) },
    });

  const ymd = prodDate.toISOString().slice(2, 10).replace(/-/g, '');
  const sameDay = await prisma.sample.count({ where: { code: { startsWith: `DCDA-${ymd}` } } });
  const sampleCode = `DCDA-${ymd}-${String(Math.floor(sameDay / 2) + 1).padStart(3, '0')}`;
  const expire = new Date(prodDate); expire.setFullYear(expire.getFullYear() + 2);

  await prisma.sample.create({
    data: {
      code: sampleCode, batchId: batch.id, type: '待检样', sampledAt: new Date(),
      samplePoint, samplerId: u.id, quantity: '500 g', status: '已取样',
    },
  });
  await prisma.sample.create({
    data: {
      code: `${sampleCode}-R`, batchId: batch.id, type: '留样', sampledAt: new Date(),
      samplePoint, samplerId: u.id, quantity: '300 g', status: '已取样',
      retainPosition: String(fd.get('retainPosition') ?? '留样室 A-01'),
      retainQty: '300 g', retainExpireAt: expire, retainStatus: '在库',
    },
  });

  await writeAudit(u, {
    action: '样品登记', targetType: '批次', targetRef: `${code} / ${sampleCode}`,
    oldValue: '—', newValue: '检验中',
    reason: `目标等级 ${targetGrade}；勾选检验项目 ${selectedCodes.length} 项`,
  });
  await notify({
    type: '新检验任务', level: 'info',
    message: `样品 ${sampleCode}（${code}）已登记，等待检测`,
    roles: ['化验员'], link: '/tests/my',
  });

  revalidatePath('/', 'layout');
  redirect(`/tests/entry/${code}`);
}

/* ============================================================
   留样复查
   ============================================================ */
export async function retainCheckAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('sample');
  const sampleCode = String(fd.get('sampleCode'));
  const reason = String(fd.get('reason') ?? '定期复查');
  const sample = await prisma.sample.findUnique({ where: { code: sampleCode } });
  if (!sample) return fail('留样不存在');

  await prisma.sample.update({
    where: { id: sample.id }, data: { retainStatus: '已复查', lastCheckedAt: new Date() },
  });
  await writeAudit(u, {
    action: '留样复查', targetType: '留样', targetRef: sampleCode,
    oldValue: sample.retainStatus ?? '在库', newValue: '已复查', reason,
  });
  revalidatePath('/samples/retain');
  return done('留样复查记录已登记');
}

/* ============================================================
   账号管理（系统管理员 / QC&QA 经理）

   职责分离：
     · 系统管理员管账号（建号、改资料、停用、重置密码、解锁），看不到质量数据；
     · 变更角色属于质量职责，只有 QC&QA 经理能做，且要电子签名；
     · 系统管理员不能创建 QC&QA经理 / 系统管理员 账号 —— 防止自我提权；
     · 不能停用自己，也不能停掉最后一个 QC&QA 经理或最后一个管理员；
     · 所有账号操作全部落审计追踪。
   ============================================================ */

const PW_MIN = 8;

/** 口令强度：长度 + 至少两类字符。太弱的口令在车间环境等于没有口令。 */
function checkPassword(pw: string): string | null {
  if (pw.length < PW_MIN) return `密码至少 ${PW_MIN} 位`;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds < 2) return '密码需至少包含两类字符（字母 / 数字 / 符号）';
  if (/^(\d)\1+$/.test(pw)) return '密码不能是重复的同一个数字';
  if (['12345678', '88888888', 'password', 'abcd1234'].includes(pw.toLowerCase()))
    return '这是常见弱口令，请换一个';
  return null;
}

/** 建号或重置后发的初始口令：好念、好输，但仍然要求首次登录立即更换。 */
function initialPassword(): string {
  const n = Math.floor(Math.random() * 9000) + 1000;
  return `Yl${n}@qms`;
}

async function loadTarget(id: string) {
  return prisma.user.findUnique({ where: { id } });
}

/** 系统里还剩几个「正常」状态的该角色 */
const activeCount = (role: Role) =>
  prisma.user.count({ where: { role, status: '正常' } });

/* ---------- 新建账号 ---------- */
export async function createUserAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('users');

  const loginName = String(fd.get('loginName') ?? '').trim().toLowerCase();
  const name = String(fd.get('name') ?? '').trim();
  const empNo = String(fd.get('empNo') ?? '').trim();
  const dept = String(fd.get('dept') ?? '').trim();
  const post = String(fd.get('post') ?? '').trim();
  const role = String(fd.get('role') ?? '') as Role;
  const phone = String(fd.get('phone') ?? '').trim() || null;
  const email = String(fd.get('email') ?? '').trim() || null;
  const remark = String(fd.get('remark') ?? '').trim() || null;

  if (!loginName || !name || !empNo || !dept || !post) return fail('带 * 的项都要填');
  if (!/^[a-z][a-z0-9._-]{2,19}$/.test(loginName))
    return fail('登录名用小写字母开头，3–20 位，只能含字母、数字、. _ -');
  if (!ROLES.includes(role)) return fail('请选择岗位角色');

  /* 防止自我提权：管理员不能造出经理或另一个管理员 */
  if (u.role === '系统管理员' && PRIVILEGED_ROLES.includes(role))
    return fail(`系统管理员不能创建「${role}」账号。这类账号涉及质量最终责任，请由 QC&QA 经理创建。`);

  if (await prisma.user.findUnique({ where: { loginName } }))
    return fail(`登录名「${loginName}」已被占用`);
  if (await prisma.user.findUnique({ where: { empNo } }))
    return fail(`工号「${empNo}」已存在，同一个人不要建两个账号`);

  const pw = initialPassword();
  const created = await prisma.user.create({
    data: {
      loginName, name, empNo, dept, post, role, phone, email, remark,
      passwordHash: await hashPassword(pw),
      pinHash: await hashPassword(pw),
      status: '正常',
      mustChangePassword: true,
      createdByName: `${u.name}（${u.role}）`,
    },
  });

  await writeAudit(u, {
    action: '新建账号', targetType: '用户', targetRef: loginName,
    newValue: `${name} / 工号 ${empNo} / ${dept} ${post} / 角色 ${role}`,
    reason: remark,
  });
  await notify({
    type: '账号变更', level: 'info',
    message: `新建账号 ${name}（${role}），由 ${u.name} 创建`,
    roles: ['QC&QA经理', '系统管理员'], link: '/users',
  });

  revalidatePath('/users');
  return done(`账号已建好。请把初始密码交给本人：${pw}（登录名 ${created.loginName}，首次登录必须改密码）`);
}

/* ---------- 修改资料（不含角色） ---------- */
export async function updateUserAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('users');
  const id = String(fd.get('id') ?? '');
  const t = await loadTarget(id);
  if (!t) return fail('账号不存在');

  const name = String(fd.get('name') ?? '').trim();
  const dept = String(fd.get('dept') ?? '').trim();
  const post = String(fd.get('post') ?? '').trim();
  const phone = String(fd.get('phone') ?? '').trim() || null;
  const email = String(fd.get('email') ?? '').trim() || null;
  const remark = String(fd.get('remark') ?? '').trim() || null;
  if (!name || !dept || !post) return fail('姓名、部门、职务不能为空');

  const before = `${t.name} / ${t.dept} ${t.post} / ${t.phone ?? '—'} / ${t.email ?? '—'}`;
  const after = `${name} / ${dept} ${post} / ${phone ?? '—'} / ${email ?? '—'}`;
  if (before === after && (t.remark ?? null) === remark) return done('没有改动');

  await prisma.user.update({ where: { id }, data: { name, dept, post, phone, email, remark } });
  await writeAudit(u, {
    action: '修改账号资料', targetType: '用户', targetRef: t.loginName,
    oldValue: before, newValue: after, reason: remark,
  });
  revalidatePath('/users');
  return done('资料已更新');
}

/* ---------- 变更角色（只有 QC&QA 经理，且要电子签名） ---------- */
export async function changeUserRoleAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('userRole');
  const id = String(fd.get('id') ?? '');
  const role = String(fd.get('role') ?? '') as Role;
  const reason = String(fd.get('reason') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');

  if (!ROLES.includes(role)) return fail('请选择新的岗位角色');
  if (!reason) return fail('请写明变更原因（转岗 / 兼任 / 授权调整）');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const t = await loadTarget(id);
  if (!t) return fail('账号不存在');
  if (t.role === role) return fail('新角色与当前角色相同');

  /* 不能把最后一个质量责任人调走 —— 否则没人能放行、没人能改角色 */
  if (t.role === 'QC&QA经理' && (await activeCount('QC&QA经理')) <= 1)
    return fail('这是系统里最后一位 QC&QA 经理，调整角色前请先任命接替人');
  if (t.role === '系统管理员' && (await activeCount('系统管理员')) <= 1)
    return fail('这是系统里最后一位系统管理员，调整角色前请先设置接替人');
  if (t.id === u.id) return fail('不能变更自己的角色，请由另一位 QC&QA 经理操作');

  await prisma.user.update({ where: { id }, data: { role } });
  await writeAudit(u, {
    action: '变更岗位角色', targetType: '用户', targetRef: t.loginName,
    oldValue: t.role, newValue: role, reason, signed: true,
  });
  await notify({
    type: '权限变更', level: 'warn',
    message: `${t.name} 的岗位角色由「${t.role}」变更为「${role}」`,
    roles: ['QC&QA经理', '系统管理员'], link: '/users',
  });
  revalidatePath('/', 'layout');
  return done(`已变更为「${role}」。对方下次操作时即刻生效（会话以数据库为准）。`);
}

/* ---------- 停用 / 恢复 / 离职 ---------- */
export async function setUserStatusAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('users');
  const id = String(fd.get('id') ?? '');
  const status = String(fd.get('status') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();

  if (!USER_STATUS.includes(status as never)) return fail('状态取值不合法');
  const t = await loadTarget(id);
  if (!t) return fail('账号不存在');
  if (t.status === status) return fail(`账号已经是「${status}」`);
  if (status !== '正常' && !reason) return fail('停用或离职必须写明原因');

  if (t.id === u.id) return fail('不能停用自己的账号');
  if (status !== '正常') {
    if (t.role === 'QC&QA经理' && (await activeCount('QC&QA经理')) <= 1)
      return fail('这是最后一位在岗的 QC&QA 经理，停用后将无人可放行批次');
    if (t.role === '系统管理员' && (await activeCount('系统管理员')) <= 1)
      return fail('这是最后一位在岗的系统管理员，停用后将无人可管理账号');
  }

  await prisma.user.update({
    where: { id },
    data: {
      status,
      /* 恢复在岗时顺手清掉锁定与错误计数 */
      ...(status === '正常' ? { failedAttempts: 0, lockedAt: null } : {}),
      remark: reason || t.remark,
    },
  });
  await writeAudit(u, {
    action: status === '正常' ? '恢复账号' : status === '离职' ? '标记离职' : '停用账号',
    targetType: '用户', targetRef: t.loginName,
    oldValue: t.status, newValue: status, reason: reason || null,
  });
  revalidatePath('/users');
  return done(
    status === '正常'
      ? `${t.name} 的账号已恢复`
      : `${t.name} 的账号已${status === '离职' ? '标记离职' : '停用'}，其历史记录与签名一律保留`,
  );
}

/* ---------- 重置密码 ---------- */
export async function resetPasswordAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('users');
  const id = String(fd.get('id') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  const t = await loadTarget(id);
  if (!t) return fail('账号不存在');
  if (!reason) return fail('请写明重置原因（忘记密码 / 口令泄露 / 定期更换）');

  const pw = initialPassword();
  await prisma.user.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(pw),
      pinHash: await hashPassword(pw),
      mustChangePassword: true,
      passwordChangedAt: null,
      failedAttempts: 0,
      lockedAt: null,
    },
  });
  await writeAudit(u, {
    action: '重置密码', targetType: '用户', targetRef: t.loginName,
    newValue: '密码与电子签名 PIN 已重置，要求首次登录更换', reason,
  });
  revalidatePath('/users');
  return done(`已重置。请当面把新密码交给 ${t.name}：${pw}（同时也是电子签名 PIN，登录后必须更换）`);
}

/* ---------- 解锁 ---------- */
export async function unlockUserAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('users');
  const id = String(fd.get('id') ?? '');
  const t = await loadTarget(id);
  if (!t) return fail('账号不存在');
  if (!t.lockedAt && t.failedAttempts === 0) return done('该账号当前并未锁定');

  await prisma.user.update({ where: { id }, data: { lockedAt: null, failedAttempts: 0 } });
  await writeAudit(u, {
    action: '解锁账号', targetType: '用户', targetRef: t.loginName,
    oldValue: `连续输错 ${t.failedAttempts} 次`, newValue: '已解锁',
  });
  revalidatePath('/users');
  return done(`${t.name} 的账号已解锁，可以立即登录`);
}

/* ---------- 本人修改密码 ---------- */
export async function changeOwnPasswordAction(fd: FormData): Promise<Result> {
  const u = await requireUser();
  /* 评审期间账号由多位专家共用，一人改密其他人就进不来 */
  if (process.env.LOCK_SHARED_PASSWORDS === '1') return fail('评审期间账号为多人共用，暂不能修改密码');
  const oldPw = String(fd.get('oldPassword') ?? '');
  const newPw = String(fd.get('newPassword') ?? '');
  const confirm = String(fd.get('confirm') ?? '');

  if (!oldPw || !newPw) return fail('请填写原密码与新密码');
  if (newPw !== confirm) return fail('两次输入的新密码不一致');
  if (newPw === oldPw) return fail('新密码不能与原密码相同');
  const bad = checkPassword(newPw);
  if (bad) return fail(bad);

  const me = await prisma.user.findUnique({ where: { id: u.id } });
  if (!me) return fail('账号不存在，请重新登录');
  if (!(await verifySignature(u.id, oldPw))) return fail('原密码不正确');

  const setPin = String(fd.get('samePin') ?? '') === '1';
  await prisma.user.update({
    where: { id: u.id },
    data: {
      passwordHash: await hashPassword(newPw),
      ...(setPin ? { pinHash: await hashPassword(newPw) } : {}),
      mustChangePassword: false,
      passwordChangedAt: new Date(),
      failedAttempts: 0,
      lockedAt: null,
    },
  });
  await writeAudit(u, {
    action: '修改本人密码', targetType: '用户', targetRef: u.loginName,
    newValue: setPin ? '密码与电子签名 PIN 已更新' : '密码已更新',
  });
  revalidatePath('/', 'layout');
  return done('密码已更新');
}

/* ============================================================
   原料检测（石灰氮 / 二氧化碳气体）

   与成品的区别：
     · 两级流程 —— 化验员录入提交，主任审核判「准用 / 不准用」，
       不占用成品那条三级放行链；
     · 不定等级、不发 COA，只判这批料能不能投产；
     · 但「审核人 ≠ 录入人」这条红线照样守，判定照样走
       GB/T 8170 修约值比较法。
   ============================================================ */

/** 生成记录编号：石灰氮按批号，CO₂ 按日期+班次 */
async function nextRawCode(materialCode: string, prodDate: Date, shift?: string | null) {
  const d = prodDate.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = materialCode === MAT_CO2 ? `CO2-${d}` : `SHD-${d}`;
  if (materialCode === MAT_CO2 && shift) return `${prefix}-${shift}`;
  const n = await prisma.rawLot.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}-${String(n + 1).padStart(2, '0')}`;
}

/* ---------- 建立检测记录 ---------- */
export async function createRawLotAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('rawNew');
  const materialCode = String(fd.get('materialCode') ?? '');
  const lotNo = String(fd.get('lotNo') ?? '').trim();
  const prodDateS = String(fd.get('prodDate') ?? '');
  const shift = String(fd.get('shift') ?? '').trim() || null;
  const workshop = String(fd.get('workshop') ?? '').trim() || null;
  const qtyS = String(fd.get('qty') ?? '').trim();

  const material = await prisma.rawMaterial.findUnique({ where: { code: materialCode } });
  if (!material) return fail('原料品种不存在');
  if (!prodDateS) return fail('请选择生产日期');
  const prodDate = new Date(prodDateS);
  if (isNaN(prodDate.getTime())) return fail('生产日期格式不对');
  if (material.lotBy === '批号' && !lotNo) return fail('请填写生产批号');
  if (material.lotBy === '班次' && !shift) return fail('请选择班次');

  const code = await nextRawCode(materialCode, prodDate, shift);
  if (await prisma.rawLot.findUnique({ where: { code } }))
    return fail(`记录 ${code} 已经建过了，请勿重复建立`);

  const qty = qtyS ? Number(qtyS) : null;
  if (qtyS && (!isFinite(qty!) || qty! < 0)) return fail('数量填得不对');

  await prisma.rawLot.create({
    data: {
      code, materialId: material.id,
      lotNo: lotNo || `${prodDate.toISOString().slice(0, 10)} ${shift ?? ''}`.trim(),
      prodDate, shift, workshop, qty, status: '待检验',
    },
  });
  await writeAudit(u, {
    action: '建立原料检测记录', targetType: '原料', targetRef: code,
    newValue: `${material.name} / 批号 ${lotNo || '—'}${shift ? ` / ${shift}班` : ''}`,
  });
  await notify({
    type: '原料待检', level: 'info',
    message: `${material.name} ${code} 已登记，等待检测`,
    roles: ['化验员', '化验室主任'], link: `/raw/${code}`,
  });
  revalidatePath('/raw');
  redirect(`/raw/${code}`);
}

/* ---------- 录入 / 保存数据 ---------- */
export async function saveRawResultsAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('rawEntry');
  const code = String(fd.get('code') ?? '');
  const lot = await getRawLot(code);
  if (!lot) return fail('检测记录不存在');
  if (['合格', '不合格'].includes(lot.status))
    return fail(`该记录已审核完成（${lot.status}），如需更改请走复检`);

  let saved = 0;
  for (const p of lot.material.params) {
    const raw = String(fd.get(`v_${p.code}`) ?? '').trim();
    const existing = lot.results.find((r) => r.param.code === p.code && r.isReportable);
    if (raw === '') continue;
    const value = Number(raw);
    if (!isFinite(value)) return fail(`${p.name} 填的不是数字`);
    if (value < 0) return fail(`${p.name} 不能是负数`);

    const j = judgeRaw(p as RawParamRow, value);
    const data = {
      value, rounded: j.rounded ?? null, verdict: j.verdict,
      analystId: u.id, testedAt: new Date(),
    };
    if (existing) await prisma.rawResult.update({ where: { id: existing.id }, data });
    else
      await prisma.rawResult.create({
        data: { lotId: lot.id, paramId: p.id, round: 1, isReportable: true, ...data },
      });
    saved++;
  }
  if (!saved) return fail('还没填任何数据');

  if (lot.status === '待检验' || lot.status === '已退回')
    await prisma.rawLot.update({ where: { id: lot.id }, data: { status: '检验中' } });

  revalidatePath(`/raw/${code}`);
  return done(`已保存 ${saved} 项数据。确认无误后点「提交审核」。`);
}

/* ---------- 提交审核 ---------- */
export async function submitRawAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('rawEntry');
  const code = String(fd.get('code') ?? '');
  const credential = String(fd.get('credential') ?? '');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const lot = await getRawLot(code);
  if (!lot) return fail('检测记录不存在');
  if (lot.status === '待审核') return fail('该记录已提交，正在等待审核');
  if (['合格', '不合格'].includes(lot.status)) return fail('该记录已审核完成');

  const ev = evaluateLot(lot);
  if (ev.missing.length)
    return fail(`还有 ${ev.missing.length} 项没测：${ev.missing.map((m) => m.param.name).join('、')}`);

  await prisma.rawLot.update({
    where: { id: lot.id },
    data: { status: '待审核', enteredById: u.id, enteredAt: new Date() },
  });
  await writeAudit(u, {
    action: '提交原料检测结果', targetType: '原料', targetRef: code,
    oldValue: lot.status, newValue: '待审核',
    reason: `系统判定 ${ev.verdict}${ev.failed.length ? `；超标项：${ev.failed.map((f) => f.param.name).join('、')}` : ''}`,
    signed: true,
  });
  await notify({
    type: '原料待审核', level: ev.verdict === '不合格' ? 'bad' : 'info',
    message: `${lot.material.name} ${code} 检测完成，系统判定「${ev.verdict}」，等待审核`,
    roles: ['化验室主任', 'QC&QA经理'], link: `/raw/${code}`,
  });
  revalidatePath('/', 'layout');
  return done('已提交，等待化验室主任审核');
}

/* ---------- 审核：判准用 / 不准用 ---------- */
export async function reviewRawAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('rawReview');
  const code = String(fd.get('code') ?? '');
  const disposition = String(fd.get('disposition') ?? '');
  const note = String(fd.get('note') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');

  if (!RAW_DISPOSITION.includes(disposition as never)) return fail('请选择处置方式');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const lot = await getRawLot(code);
  if (!lot) return fail('检测记录不存在');
  if (lot.status !== '待审核') return fail(`该记录当前状态为「${lot.status}」，不可审核`);
  /* 红线：审核人 ≠ 录入人 */
  if (lot.enteredById === u.id)
    return fail('不可审核本人录入的数据（审核人 ≠ 录入人）。请由 QC&QA 经理审核。');

  const ev = evaluateLot(lot);
  /* 不合格却判准用 —— 不允许；要用只能走让步使用，并留下理由 */
  if (ev.verdict === '不合格' && disposition === '准用')
    return fail('检测结果不合格，不能直接判「准用」。确需投用请选「让步使用」并写明理由。');
  if (disposition === '让步使用' && !note)
    return fail('让步使用必须写明理由与限制条件（用于哪个批次、掺用比例等）');

  const usable = RAW_USABLE.includes(disposition);
  await prisma.rawLot.update({
    where: { id: lot.id },
    data: {
      status: ev.verdict === '不合格' ? '不合格' : '合格',
      verdict: ev.verdict === '不合格' ? '不合格' : '合格',
      disposition, reviewNote: note || null,
      reviewedById: u.id, reviewedAt: new Date(),
    },
  });
  await writeAudit(u, {
    action: '原料检测审核', targetType: '原料', targetRef: code,
    oldValue: '待审核', newValue: `${ev.verdict} / ${disposition}`,
    reason: note || `系统判定 ${ev.verdict}`, signed: true,
  });
  if (!usable || ev.verdict === '不合格')
    await notify({
      type: '原料不合格', level: 'bad',
      message: `${lot.material.name} ${code} 判定「${disposition}」，请生产部门注意`,
      roles: ['化验室主任', 'QC&QA经理'], link: `/raw/${code}`,
    });
  revalidatePath('/', 'layout');
  return done(`已审核：${ev.verdict} · ${disposition}`);
}

/* ---------- 退回重测 ---------- */
export async function rejectRawAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('rawReview');
  const code = String(fd.get('code') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  if (!reason) return fail('请写明退回原因');

  const lot = await getRawLot(code);
  if (!lot) return fail('检测记录不存在');
  if (lot.status !== '待审核') return fail(`该记录当前状态为「${lot.status}」，不可退回`);

  await prisma.rawLot.update({
    where: { id: lot.id },
    data: { status: '已退回', reviewNote: reason },
  });
  await writeAudit(u, {
    action: '退回原料检测', targetType: '原料', targetRef: code,
    oldValue: '待审核', newValue: '已退回', reason,
  });
  await notify({
    type: '原料退回', level: 'warn',
    message: `${lot.material.name} ${code} 被退回：${reason}`,
    roles: ['化验员'], link: `/raw/${code}`,
  });
  revalidatePath('/', 'layout');
  return done('已退回，化验员可重新录入');
}

/* ============================================================
   仓库：出库申请 → 确认发货

   两条红线，都在服务端硬拦：

     ① 销售 ≠ 发货人。销售只能提交申请，货由仓库核对后发出。
        这跟「审核人 ≠ 录入人」是同一个道理：下单的人不能自己把货放走。

     ② 不许超卖。多个业务员可能同时盯着同一批货，
        所以可用量校验必须放在事务里，跟扣减一起做 ——
        先查后写的两步式写法在并发下必然出错。
   ============================================================ */

/** 出库单号：OUT-20260901-01 */
async function nextShipCode(d = new Date()) {
  const day = d.toISOString().slice(0, 10).replace(/-/g, '');
  const n = await prisma.shipmentOrder.count({ where: { code: { startsWith: `OUT-${day}` } } });
  return `OUT-${day}-${String(n + 1).padStart(2, '0')}`;
}

/* ---------- 销售：勾选下单 ---------- */
export async function createShipmentAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('shipRequest');

  const customerName = String(fd.get('customerName') ?? '').trim();
  const customerId = String(fd.get('customerId') ?? '').trim() || null;
  const note = String(fd.get('note') ?? '').trim() || null;
  if (!customerName) return fail('请填写客户名称');

  /* 表单里每个勾选的库存批带一个数量：pick_<库存编号> = 吨数 */
  const picks: { code: string; qty: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith('pick_')) continue;
    const qty = Number(String(v));
    if (!isFinite(qty) || qty <= 0) continue;
    picks.push({ code: k.slice(5), qty: Number(qty.toFixed(3)) });
  }
  if (!picks.length) return fail('请至少勾选一批货，并填写出库数量');

  const code = await nextShipCode();

  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.shipmentOrder.create({
        data: {
          code, customerId, customerName, status: '待出库',
          requestedById: u.id, note,
        },
      });

      for (const p of picks) {
        /* 在事务里重新读一次，拿到的是最新余额 —— 
           不能信任页面上渲染时的那个数字，那可能是几分钟前的。 */
        const lot = await tx.stockLot.findUnique({ where: { code: p.code } });
        if (!lot) throw new Error(`库存 ${p.code} 不存在`);
        if (lot.status !== '在库')
          throw new Error(`${p.code} 当前状态为「${lot.status}」，不可出库`);

        const avail = available(lot);
        if (p.qty > avail + 0.0005)
          throw new Error(
            `${p.code}（${lot.grade}）可用量只剩 ${avail.toFixed(3)} 吨，` +
            `您要 ${p.qty} 吨 —— 可能刚被别的业务员下单占用了，请刷新后重选`,
          );

        await tx.shipmentLine.create({
          data: { orderId: order.id, stockLotId: lot.id, qty: p.qty },
        });
        const locked = Number((lot.qtyLock + p.qty).toFixed(3));
        await tx.stockLot.update({ where: { id: lot.id }, data: { qtyLock: locked } });
        await writeMove(tx, u, {
          stockLotId: lot.id, type: '预留', qty: -p.qty,
          balance: Number((lot.qtyIn - lot.qtyOut - locked).toFixed(3)),
          refType: '出库单', refCode: code,
          note: `${customerName} · 业务员 ${u.name}`,
        });
      }
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : '下单失败，请重试');
  }

  const total = picks.reduce((a, b) => a + b.qty, 0);
  await writeAudit(u, {
    action: '提交出库申请', targetType: '出库单', targetRef: code,
    newValue: `${customerName} / ${picks.length} 批 / ${total.toFixed(3)} 吨`,
    reason: note,
  });
  await notify({
    type: '待发货', level: 'warn',
    message: `${code}（${customerName} ${total.toFixed(1)}吨）等待仓库发货`,
    roles: ['仓库管理员'], link: `/stock/orders/${code}`,
  });
  revalidatePath('/', 'layout');
  redirect(`/stock/orders/${code}`);
}

/* ---------- 仓库：确认发货 ---------- */
export async function shipOrderAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('shipRelease');
  const code = String(fd.get('code') ?? '');
  const vehicleNo = String(fd.get('vehicleNo') ?? '').trim() || null;
  const driver = String(fd.get('driver') ?? '').trim() || null;
  const credential = String(fd.get('credential') ?? '');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const order = await getOrder(code);
  if (!order) return fail('出库单不存在');
  if (order.status !== '待出库') return fail(`该单当前状态为「${order.status}」，不可发货`);
  /* 红线：下单人不能自己发货 */
  if (order.requestedById === u.id)
    return fail('不可发出本人提交的出库单（下单人 ≠ 发货人）。请由仓库管理员操作。');

  try {
    await prisma.$transaction(async (tx) => {
      for (const line of order.lines) {
        const lot = await tx.stockLot.findUnique({ where: { id: line.stockLotId } });
        if (!lot) throw new Error('库存记录不存在');
        if (lot.qtyLock + 0.0005 < line.qty)
          throw new Error(`${lot.code} 的预留量与单据对不上，请联系管理员核查`);

        const qtyOut = Number((lot.qtyOut + line.qty).toFixed(3));
        const qtyLock = Number((lot.qtyLock - line.qty).toFixed(3));
        const rest = Number((lot.qtyIn - qtyOut).toFixed(3));
        await tx.stockLot.update({
          where: { id: lot.id },
          data: {
            qtyOut, qtyLock,
            /* 发完就出清 —— 销售的可选列表里自然就没有它了 */
            status: rest <= 0.0005 ? '已出清' : lot.status,
          },
        });
        await writeMove(tx, u, {
          stockLotId: lot.id, type: '出库', qty: -line.qty,
          balance: Number((rest - qtyLock).toFixed(3)),
          refType: '出库单', refCode: code,
          note: `${order.customerName}${vehicleNo ? ` · 车号 ${vehicleNo}` : ''}`,
        });
      }
      await tx.shipmentOrder.update({
        where: { id: order.id },
        data: { status: '已出库', shippedById: u.id, shippedAt: new Date(), vehicleNo, driver },
      });
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : '发货失败，请重试');
  }

  const total = order.lines.reduce((a, b) => a + b.qty, 0);
  await writeAudit(u, {
    action: '确认发货', targetType: '出库单', targetRef: code,
    oldValue: '待出库', newValue: '已出库',
    reason: `${order.customerName} / ${total.toFixed(3)} 吨${vehicleNo ? ` / 车号 ${vehicleNo}` : ''}`,
    signed: true,
  });
  await notify({
    type: '已发货', level: 'ok',
    message: `${code} 已发货：${order.customerName} ${total.toFixed(1)}吨${vehicleNo ? `（${vehicleNo}）` : ''}`,
    roles: ['销售人员', 'QC&QA经理'], link: `/stock/orders/${code}`,
  });
  revalidatePath('/', 'layout');
  return done(`已发货。库存已扣减，流水已入账。`);
}

/* ---------- 销售撤回自己的单 ---------- */
export async function cancelShipmentAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('shipRequest');
  const code = String(fd.get('code') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  if (!reason) return fail('请写明撤回原因');

  const order = await getOrder(code);
  if (!order) return fail('出库单不存在');
  if (!SHIPMENT_OPEN.includes(order.status))
    return fail(`该单已经是「${order.status}」，不能再撤回`);
  if (order.requestedById !== u.id)
    return fail('只能撤回自己提交的出库单');

  await releaseLines(order, u, code, '已撤回', reason);
  await writeAudit(u, {
    action: '撤回出库申请', targetType: '出库单', targetRef: code,
    oldValue: '待出库', newValue: '已撤回', reason,
  });
  revalidatePath('/', 'layout');
  return done('已撤回，货物已释放回可选库存');
}

/* ---------- 仓库驳回 ---------- */
export async function rejectShipmentAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('shipRelease');
  const code = String(fd.get('code') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  if (!reason) return fail('请写明驳回原因');

  const order = await getOrder(code);
  if (!order) return fail('出库单不存在');
  if (!SHIPMENT_OPEN.includes(order.status))
    return fail(`该单已经是「${order.status}」，不能再驳回`);

  await releaseLines(order, u, code, '已驳回', reason);
  await writeAudit(u, {
    action: '驳回出库申请', targetType: '出库单', targetRef: code,
    oldValue: '待出库', newValue: '已驳回', reason,
  });
  await notify({
    type: '出库被驳回', level: 'bad',
    message: `${code} 被仓库驳回：${reason}`,
    roles: ['销售人员'], link: `/stock/orders/${code}`,
  });
  revalidatePath('/', 'layout');
  return done('已驳回，货物已释放回可选库存');
}

/** 撤回与驳回共用：把预留量还回去，并留下流水 */
async function releaseLines(
  order: NonNullable<Awaited<ReturnType<typeof getOrder>>>,
  u: Awaited<ReturnType<typeof requireUser>>,
  code: string,
  newStatus: string,
  reason: string,
) {
  await prisma.$transaction(async (tx) => {
    for (const line of order.lines) {
      const lot = await tx.stockLot.findUnique({ where: { id: line.stockLotId } });
      if (!lot) continue;
      const qtyLock = Number(Math.max(0, lot.qtyLock - line.qty).toFixed(3));
      await tx.stockLot.update({ where: { id: lot.id }, data: { qtyLock } });
      await writeMove(tx, u, {
        stockLotId: lot.id, type: '释放预留', qty: line.qty,
        balance: Number((lot.qtyIn - lot.qtyOut - qtyLock).toFixed(3)),
        refType: '出库单', refCode: code,
        note: `${newStatus}：${reason}`,
      });
    }
    await tx.shipmentOrder.update({
      where: { id: order.id },
      data: { status: newStatus, rejectReason: reason },
    });
  });
}

/* ---------- 仓库：改库位 ---------- */
export async function setLocationAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('stockIn');
  const code = String(fd.get('code') ?? '');
  const location = String(fd.get('location') ?? '').trim();
  if (!location) return fail('请填写库位');

  const lot = await prisma.stockLot.findUnique({ where: { code } });
  if (!lot) return fail('库存记录不存在');

  await prisma.stockLot.update({ where: { id: lot.id }, data: { location } });
  await writeAudit(u, {
    action: '调整库位', targetType: '库存', targetRef: code,
    oldValue: lot.location ?? '—', newValue: location,
  });
  revalidatePath('/stock');
  return done(`库位已改为 ${location}`);
}

/* ---------- 仓库：盘点调整 ---------- */
export async function adjustStockAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('stockAdjust');
  const code = String(fd.get('code') ?? '');
  const actual = Number(String(fd.get('actual') ?? ''));
  const reason = String(fd.get('reason') ?? '').trim();
  const credential = String(fd.get('credential') ?? '');

  if (!isFinite(actual) || actual < 0) return fail('实盘数量填得不对');
  if (!reason) return fail('盘点调整必须写明原因');
  if (!(await verifySignature(u.id, credential))) return fail('电子签名失败：密码 / PIN 错误');

  const lot = await prisma.stockLot.findUnique({ where: { code } });
  if (!lot) return fail('库存记录不存在');

  const book = onHand(lot);
  const diff = Number((actual - book).toFixed(3));
  if (Math.abs(diff) < 0.0005) return done('实盘与账面一致，无需调整');
  if (actual < lot.qtyLock)
    return fail(`实盘 ${actual} 吨少于已被出库单预留的 ${lot.qtyLock} 吨，请先处理相关出库单`);

  const qtyIn = Number((lot.qtyIn + diff).toFixed(3));
  await prisma.$transaction(async (tx) => {
    await tx.stockLot.update({
      where: { id: lot.id },
      data: { qtyIn, status: actual <= 0.0005 ? '已出清' : lot.status },
    });
    await writeMove(tx, u, {
      stockLotId: lot.id, type: '盘点调整', qty: diff,
      balance: Number((actual - lot.qtyLock).toFixed(3)),
      refType: '盘点', refCode: code,
      note: `账面 ${book} → 实盘 ${actual}；${reason}`,
    });
  });
  await writeAudit(u, {
    action: '盘点调整', targetType: '库存', targetRef: code,
    oldValue: `${book} 吨`, newValue: `${actual} 吨`,
    reason, signed: true,
  });
  revalidatePath('/', 'layout');
  return done(`已调整：账面 ${book} → 实盘 ${actual} 吨（差异 ${diff > 0 ? '+' : ''}${diff}）`);
}

/* ---------- 仓库：冻结 / 解冻 ---------- */
export async function freezeStockAction(fd: FormData): Promise<Result> {
  const u = await requirePermission('stockAdjust');
  const code = String(fd.get('code') ?? '');
  const to = String(fd.get('to') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  if (!['冻结', '在库'].includes(to)) return fail('目标状态不合法');
  if (!reason) return fail('请写明原因');

  const lot = await prisma.stockLot.findUnique({ where: { code } });
  if (!lot) return fail('库存记录不存在');
  if (lot.status === '已出清') return fail('该批货已出清，无需冻结');
  if (lot.status === to) return fail(`已经是「${to}」`);
  if (to === '冻结' && lot.qtyLock > 0.0005)
    return fail('这批货还有出库单占着，请先让相关出库单撤回或驳回，再冻结');

  await prisma.$transaction(async (tx) => {
    await tx.stockLot.update({ where: { id: lot.id }, data: { status: to } });
    await writeMove(tx, u, {
      stockLotId: lot.id, type: to === '冻结' ? '冻结' : '解冻', qty: 0,
      balance: available(lot), refType: '库存', refCode: code, note: reason,
    });
  });
  await writeAudit(u, {
    action: to === '冻结' ? '冻结库存' : '解冻库存', targetType: '库存', targetRef: code,
    oldValue: lot.status, newValue: to, reason,
  });
  await notify({
    type: '库存冻结', level: to === '冻结' ? 'bad' : 'ok',
    message: `${code}（${lot.grade}）已${to === '冻结' ? '冻结，暂不可发货' : '解冻，恢复可售'}：${reason}`,
    roles: ['销售人员', 'QC&QA经理', '仓库管理员'], link: '/stock/list',
  });
  revalidatePath('/', 'layout');
  return done(to === '冻结' ? '已冻结，销售那边看不到这批货了' : '已解冻，恢复可售');
}
