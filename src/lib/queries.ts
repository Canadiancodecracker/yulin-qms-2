/* ============================================================
   数据访问层：页面与 Server Action 共用的查询封装
   ============================================================ */

import 'server-only';
import { prisma } from './db';
import {
  buildSpecIndex, evaluateGrade, judge, getSpec,
  type ParamDef, type SpecDef, type PlanMap, type ValueMap, type SpecIndex, type GradeEvaluation,
} from './engine';
import { GRADES } from './constants';

export const PRODUCT_CODE = 'DCDA';

export async function getProduct() {
  const p = await prisma.product.findUnique({ where: { code: PRODUCT_CODE } });
  if (!p) throw new Error('产品主数据缺失，请先执行 npm run db:seed');
  return p;
}

export async function getParams(productId?: string): Promise<ParamDef[]> {
  const pid = productId ?? (await getProduct()).id;
  const rows = await prisma.testParameter.findMany({
    where: { productId: pid, active: true },
    orderBy: { no: 'asc' },
  });
  return rows.map((r) => ({
    code: r.code, no: r.no, name: r.name, nameEn: r.nameEn, unit: r.unit,
    direction: r.direction as ParamDef['direction'],
    method: r.method, instrument: r.instrument, durationH: r.durationH,
    roundDigits: r.roundDigits, showDigits: r.showDigits,
    isBase: r.isBase, isMust: r.isMust, showOnCoa: r.showOnCoa, inTrend: r.inTrend,
  }));
}

export async function getSpecIndex(versionId: string): Promise<SpecIndex> {
  const rows = await prisma.specification.findMany({ where: { versionId } });
  return buildSpecIndex(rows as unknown as SpecDef[]);
}

export async function getCurrentSpecVersion() {
  const p = await getProduct();
  const v = await prisma.specificationVersion.findFirst({
    where: { productId: p.id, status: '现行有效' },
    orderBy: { effectiveFrom: 'desc' },
  });
  if (!v) throw new Error('规格版本缺失，请先执行 npm run db:seed');
  return v;
}

/** 批次的检验方案（勾选项） */
export async function getPlan(batchId: string): Promise<PlanMap> {
  const rows = await prisma.testPlanItem.findMany({ where: { batchId } });
  const m: PlanMap = {};
  for (const r of rows) m[r.paramCode] = r.selected;
  return m;
}

/** 批次的报告值（isReportable = true 的那一轮） */
export async function getReportValues(batchId: string): Promise<ValueMap> {
  const rows = await prisma.testResult.findMany({ where: { batchId, isReportable: true } });
  const m: ValueMap = {};
  for (const r of rows) m[r.paramCode] = r.textValue ?? r.rawValue ?? undefined;
  return m;
}

/** 一次性批量取多个批次的报告值（避免 N+1 查询） */
export async function getReportValuesBulk(batchIds: string[]): Promise<Record<string, ValueMap>> {
  if (!batchIds.length) return {};
  const rows = await prisma.testResult.findMany({
    where: { batchId: { in: batchIds }, isReportable: true },
  });
  const out: Record<string, ValueMap> = {};
  for (const id of batchIds) out[id] = {};
  for (const r of rows) out[r.batchId][r.paramCode] = r.textValue ?? r.rawValue ?? undefined;
  return out;
}

export async function getPlansBulk(batchIds: string[]): Promise<Record<string, PlanMap>> {
  if (!batchIds.length) return {};
  const rows = await prisma.testPlanItem.findMany({ where: { batchId: { in: batchIds } } });
  const out: Record<string, PlanMap> = {};
  for (const id of batchIds) out[id] = {};
  for (const r of rows) out[r.batchId][r.paramCode] = r.selected;
  return out;
}

export type BatchWithRefs = Awaited<ReturnType<typeof getBatch>>;

export async function getBatch(code: string) {
  return prisma.batch.findUnique({
    where: { code },
    include: {
      product: true, specVersion: true,
      submittedBy: true, reviewedBy: true, releasedBy: true,
      samples: { include: { sampler: true } },
      coas: { include: { approvedBy: true } },
      oos: { include: { steps: { orderBy: { at: 'asc' } }, owner: true, decidedBy: true } },
      events: { include: { actor: true }, orderBy: { createdAt: 'asc' } },
    },
  });
}

/** 对单个批次执行自动定级 */
export async function evaluateBatch(batch: {
  id: string; targetGrade: string; specVersionId: string;
}, params?: ParamDef[]): Promise<GradeEvaluation> {
  const ps = params ?? (await getParams());
  const [idx, plan, values] = await Promise.all([
    getSpecIndex(batch.specVersionId), getPlan(batch.id), getReportValues(batch.id),
  ]);
  return evaluateGrade({ params: ps, specIndex: idx, plan, values, targetGrade: batch.targetGrade, grades: GRADES });
}

/** 批量定级（列表页使用，避免 N+1） */
export async function evaluateBatches(
  batches: { id: string; targetGrade: string; specVersionId: string }[],
  params?: ParamDef[],
): Promise<Record<string, GradeEvaluation>> {
  const ps = params ?? (await getParams());
  const ids = batches.map((b) => b.id);
  const versionIds = Array.from(new Set(batches.map((b) => b.specVersionId)));
  const [plans, valuesMap, ...indexes] = await Promise.all([
    getPlansBulk(ids), getReportValuesBulk(ids),
    ...versionIds.map((v) => getSpecIndex(v)),
  ]);
  const idxByVersion = new Map<string, SpecIndex>();
  versionIds.forEach((v, i) => idxByVersion.set(v, indexes[i] as SpecIndex));

  const out: Record<string, GradeEvaluation> = {};
  for (const b of batches) {
    out[b.id] = evaluateGrade({
      params: ps,
      specIndex: idxByVersion.get(b.specVersionId)!,
      plan: plans[b.id] ?? {},
      values: valuesMap[b.id] ?? {},
      targetGrade: b.targetGrade,
      grades: GRADES,
    });
  }
  return out;
}

/** 按生产日期区间查询成品批次（与趋势分析一致的含首尾闭合区间，避免 N+1） */
export async function getBatchesByDateRange(filter: { from?: string; to?: string } = {}) {
  const where: Record<string, unknown> = {};
  const fromDate = filter.from ? new Date(filter.from) : null;
  const toDate = filter.to ? new Date(`${filter.to}T23:59:59`) : null;
  const validFrom = fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : null;
  const validTo = toDate && !Number.isNaN(toDate.getTime()) ? toDate : null;

  if (validFrom || validTo) {
    where.prodDate = {
      ...(validFrom ? { gte: validFrom } : {}),
      ...(validTo ? { lte: validTo } : {}),
    };
  }
  return prisma.batch.findMany({ where, orderBy: { prodDate: 'asc' } });
}

/** 趋势 / SPC 用序列 */
export interface SeriesPoint {
  batchCode: string; prodDate: Date; shift: string; workshop: string; team: string;
  analyst: string; value: number; verdict: string;
}

export async function getSeries(paramCode: string, filter: {
  grade: string; shift?: string; workshop?: string; from?: string; to?: string;
}): Promise<SeriesPoint[]> {
  const params = await getParams();
  const p = params.find((x) => x.code === paramCode);
  if (!p) return [];

  const where: Record<string, unknown> = {};
  if (filter.shift && filter.shift !== '全部') where.shift = filter.shift;
  if (filter.workshop && filter.workshop !== '全部') where.workshop = filter.workshop;
  if (filter.from || filter.to) {
    where.prodDate = {
      ...(filter.from ? { gte: new Date(filter.from) } : {}),
      ...(filter.to ? { lte: new Date(`${filter.to}T23:59:59`) } : {}),
    };
  }

  const batches = await prisma.batch.findMany({
    where, orderBy: { prodDate: 'asc' },
    include: { results: { where: { paramCode, isReportable: true } } },
  });

  const idxCache = new Map<string, SpecIndex>();
  const out: SeriesPoint[] = [];
  for (const b of batches) {
    const r = b.results[0];
    if (!r || r.rawValue === null || r.rawValue === undefined) continue;
    if (!idxCache.has(b.specVersionId)) idxCache.set(b.specVersionId, await getSpecIndex(b.specVersionId));
    const spec = getSpec(idxCache.get(b.specVersionId)!, filter.grade, paramCode);
    const analystRow = await prisma.user.findUnique({ where: { id: r.analystId }, select: { name: true } });
    out.push({
      batchCode: b.code, prodDate: b.prodDate, shift: b.shift, workshop: b.workshop, team: b.team,
      analyst: analystRow?.name ?? '—',
      value: r.rawValue,
      verdict: judge(p, r.rawValue, spec).verdict,
    });
  }
  return out;
}

export async function getSpecRow(versionId: string, grade: string, code: string) {
  return prisma.specification.findUnique({
    where: { versionId_gradeName_paramCode: { versionId, gradeName: grade, paramCode: code } },
  });
}

/** 综合质量回顾报告：单窗口批量查询（批次 + 样品时间 + OOS + 原料），无 N+1 */
export async function getQualityReportWindow(start: Date, end: Date) {
  const [batches, oosRows, rawMaterials, rawLots] = await Promise.all([
    prisma.batch.findMany({
      where: { prodDate: { gte: start, lte: end } },
      orderBy: [{ prodDate: 'asc' }, { code: 'asc' }],
      include: {
        releasedBy: { select: { name: true } },
        reviewedBy: { select: { name: true } },
        samples: { select: { sampledAt: true, type: true }, orderBy: { sampledAt: 'asc' } },
      },
    }),
    prisma.oOS.findMany({
      where: {
        OR: [
          { foundAt: { gte: start, lte: end } },
          { batch: { prodDate: { gte: start, lte: end } } },
        ],
      },
      orderBy: { foundAt: 'desc' },
      include: {
        batch: { select: { id: true, code: true, prodDate: true, status: true, targetGrade: true, finalGrade: true } },
        owner: { select: { name: true } },
        decidedBy: { select: { name: true } },
      },
    }),
    prisma.rawMaterial.findMany({
      orderBy: { order: 'asc' },
      include: { params: { orderBy: { order: 'asc' } } },
    }),
    prisma.rawLot.findMany({
      where: { prodDate: { gte: start, lte: end } },
      orderBy: { prodDate: 'asc' },
      include: {
        material: true,
        results: { where: { isReportable: true }, include: { param: true } },
      },
    }),
  ]);

  return { batches, oosRows, rawMaterials, rawLots };
}

/** 批量查询指定批次的全部检测轮次（首检 + 复检 + 更正），保留原始值用于 OOS/异常回顾 */
export async function getTestResultRoundsBulk(batchIds: string[]) {
  if (!batchIds.length) return {};
  const rows = await prisma.testResult.findMany({
    where: { batchId: { in: batchIds } },
    orderBy: [{ round: 'asc' }, { testedAt: 'asc' }],
    select: {
      batchId: true,
      paramCode: true,
      round: true,
      resultType: true,
      rawValue: true,
      textValue: true,
      isReportable: true,
      testedAt: true,
    },
  });
  const out: Record<string, typeof rows> = {};
  for (const r of rows) {
    const key = `${r.batchId}:${r.paramCode}`;
    (out[key] ??= []).push(r);
  }
  return out;
}

/* ============================================================
   AI 质量助手 —— 按角色严格隔离的批量查询（无 N+1）
   ============================================================ */

export async function getAiQualitySnapshot(includeInventory: boolean) {
  const [params, specVersion, batches, oosRows, rawLots, stockLots, pendingShips] = await Promise.all([
    getParams(),
    getCurrentSpecVersion(),
    prisma.batch.findMany({
      orderBy: { prodDate: 'desc' },
      take: 60,
      select: {
        id: true, code: true, targetGrade: true, finalGrade: true,
        workshop: true, shift: true, quantityTon: true, prodDate: true,
        specVersionId: true, status: true, releasedAt: true,
      },
    }),
    prisma.oOS.findMany({
      orderBy: { foundAt: 'desc' },
      take: 15,
      include: {
        batch: { select: { code: true } },
        owner: { select: { name: true } },
        decidedBy: { select: { name: true } },
      },
    }),
    prisma.rawLot.findMany({
      orderBy: { prodDate: 'desc' },
      take: 30,
      include: {
        material: { select: { code: true, name: true, unit: true } },
        results: { where: { isReportable: true }, include: { param: { select: { code: true, name: true, unit: true } } } },
      },
    }),
    includeInventory
      ? prisma.stockLot.findMany({
          where: { status: '在库' },
          select: { code: true, grade: true, qtyIn: true, qtyOut: true, qtyLock: true, location: true, batch: { select: { code: true } } },
        })
      : Promise.resolve([]),
    includeInventory
      ? prisma.shipmentOrder.count({ where: { status: '待出库' } })
      : Promise.resolve(0),
  ]);

  const [specIndex, values, evals] = await Promise.all([
    getSpecIndex(specVersion.id),
    getReportValuesBulk(batches.map((b) => b.id)),
    evaluateBatches(batches, params),
  ]);

  return { params, specVersion, specIndex, batches, values, evals, oosRows, rawLots, stockLots, pendingShips };
}

export async function getAiAnalystSnapshot() {
  const [params, specVersion, pendingBatches, pendingRawLots, rawMaterials] = await Promise.all([
    getParams(),
    getCurrentSpecVersion(),
    prisma.batch.findMany({
      where: { status: { in: ['待取样', '已取样', '待分配', '检验中', '已退回', '复检中'] } },
      orderBy: { prodDate: 'desc' },
      take: 20,
      select: {
        id: true, code: true, targetGrade: true, workshop: true, shift: true,
        prodDate: true, specVersionId: true, status: true,
      },
    }),
    prisma.rawLot.findMany({
      where: { status: { in: ['待检验', '检验中', '已退回'] } },
      orderBy: { prodDate: 'desc' },
      take: 15,
      include: {
        material: { select: { code: true, name: true } },
        results: { where: { isReportable: true }, include: { param: { select: { code: true, name: true, unit: true } } } },
      },
    }),
    prisma.rawMaterial.findMany({
      orderBy: { order: 'asc' },
      include: { params: { orderBy: { order: 'asc' } } },
    }),
  ]);

  const [specIndex, values, evals] = await Promise.all([
    getSpecIndex(specVersion.id),
    getReportValuesBulk(pendingBatches.map((b) => b.id)),
    evaluateBatches(pendingBatches, params),
  ]);

  return { params, specVersion, specIndex, pendingBatches, values, evals, pendingRawLots, rawMaterials };
}

export async function getAiSalesSnapshot(userId: string) {
  const [params, releasedBatches, stockLots, customers, myOrders] = await Promise.all([
    getParams(),
    prisma.batch.findMany({
      where: { status: '已放行' },
      orderBy: { prodDate: 'desc' },
      take: 30,
      select: {
        id: true, code: true, targetGrade: true, finalGrade: true,
        prodDate: true, quantityTon: true, releasedAt: true,
        coas: { select: { no: true, grade: true, issuedAt: true }, take: 1 },
      },
    }),
    prisma.stockLot.findMany({
      where: { status: '在库' },
      orderBy: { inAt: 'desc' },
      select: {
        code: true, grade: true, qtyIn: true, qtyOut: true, qtyLock: true, location: true,
        batch: { select: { id: true, code: true, prodDate: true } },
      },
    }),
    prisma.customer.findMany({
      where: { active: true },
      include: { limits: true },
    }),
    /* 销售员严格只能看到自己提交的出库单 */
    prisma.shipmentOrder.findMany({
      where: { requestedById: userId },
      orderBy: { requestedAt: 'desc' },
      take: 20,
      include: {
        lines: { include: { stockLot: { select: { code: true, grade: true, batch: { select: { code: true } } } } } },
      },
    }),
  ]);

  const batchIds = Array.from(
    new Set([...releasedBatches.map((b) => b.id), ...stockLots.map((s) => s.batch.id)]),
  );
  /* getReportValuesBulk 严格仅取 isReportable = true 的正式报告值 */
  const reportableValues = await getReportValuesBulk(batchIds);

  return { params, releasedBatches, reportableValues, stockLots, customers, myOrders };
}

export async function getAiWarehouseSnapshot() {
  const [stockLots, orders, moves] = await Promise.all([
    prisma.stockLot.findMany({
      where: { status: { in: ['在库', '冻结'] } },
      orderBy: { inAt: 'desc' },
      take: 50,
      select: {
        code: true, grade: true, qtyIn: true, qtyOut: true, qtyLock: true,
        location: true, status: true, inAt: true,
        batch: { select: { code: true, prodDate: true } },
      },
    }),
    prisma.shipmentOrder.findMany({
      orderBy: { requestedAt: 'desc' },
      take: 25,
      include: {
        requestedBy: { select: { name: true } },
        shippedBy: { select: { name: true } },
        lines: { include: { stockLot: { select: { code: true, grade: true } } } },
      },
    }),
    prisma.stockMove.findMany({
      orderBy: { at: 'desc' },
      take: 25,
      select: {
        type: true, qty: true, balance: true, refType: true, refCode: true,
        actorName: true, at: true, note: true,
        stockLot: { select: { code: true } },
      },
    }),
  ]);

  return { stockLots, orders, moves };
}

export async function getAiAdminSnapshot() {
  const [users, auditLogs, totalAudits, lockedCount] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        loginName: true, name: true, empNo: true, dept: true, role: true,
        status: true, failedAttempts: true, lockedAt: true, mustChangePassword: true, lastLoginAt: true,
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { at: 'desc' },
      take: 25,
      select: {
        at: true, actorName: true, actorRole: true, action: true,
        targetType: true, targetRef: true, signed: true, reason: true,
      },
    }),
    prisma.auditLog.count(),
    prisma.user.count({ where: { lockedAt: { not: null } } }),
  ]);

  return { users, auditLogs, totalAudits, lockedCount };
}
