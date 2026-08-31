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
  verifyLogin, verifySignature,
} from '@/lib/auth';
import { writeAudit, writeAuditSafe, notify } from '@/lib/audit';
import {
  getParams, getPlan, getSpecIndex, getReportValues, evaluateBatch, getCurrentSpecVersion, getProduct,
} from '@/lib/queries';
import { evaluateGrade, judge, getSpec, roundGB, specText } from '@/lib/engine';
import { GRADES, type Role } from '@/lib/constants';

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
  redirect(u.role === '销售人员' ? '/sales' : '/dashboard');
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

  revalidatePath('/', 'layout');
  return done(`已放行，${no} 已自动生成`);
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
