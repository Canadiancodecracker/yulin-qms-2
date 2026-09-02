/* ============================================================
   原料检测 —— 数据库查询

   判定逻辑在 raw-judge.ts（纯函数、可单测），这里只管取数。
   ============================================================ */

import 'server-only';
import { prisma } from './db';
import { evaluateRaw, type RawParamRow, type RawEvaluation } from './raw-judge';

export * from './raw-judge';

/* ------------------------------------------------------------
   查询
   ------------------------------------------------------------ */
export async function getMaterials() {
  return prisma.rawMaterial.findMany({
    orderBy: { order: 'asc' },
    include: { params: { orderBy: { order: 'asc' } } },
  });
}

export async function getMaterial(code: string) {
  return prisma.rawMaterial.findUnique({
    where: { code },
    include: { params: { orderBy: { order: 'asc' } } },
  });
}

export async function getRawLot(code: string) {
  return prisma.rawLot.findUnique({
    where: { code },
    include: {
      material: { include: { params: { orderBy: { order: 'asc' } } } },
      enteredBy: { select: { name: true, empNo: true } },
      reviewedBy: { select: { name: true, empNo: true } },
      results: { include: { param: true }, orderBy: [{ round: 'asc' }] },
    },
  });
}

export type RawLotFull = NonNullable<Awaited<ReturnType<typeof getRawLot>>>;

/** 取当前上报轮次的值 —— 复检以新轮次追加，首检原始值永久保留 */
export function reportValues(lot: {
  results: { value: number | null; isReportable: boolean; param: { code: string } }[];
}): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const r of lot.results) if (r.isReportable) out[r.param.code] = r.value;
  return out;
}

export function evaluateLot(lot: RawLotFull): RawEvaluation {
  return evaluateRaw(lot.material.params as RawParamRow[], reportValues(lot));
}

/** 列表页用：一次算完多条，避免 N+1 */
export async function listLots(where: Record<string, unknown> = {}, take = 200) {
  const lots = await prisma.rawLot.findMany({
    where,
    orderBy: [{ prodDate: 'desc' }, { createdAt: 'desc' }],
    take,
    include: {
      material: { include: { params: { orderBy: { order: 'asc' } } } },
      enteredBy: { select: { name: true } },
      reviewedBy: { select: { name: true } },
      results: { include: { param: true } },
    },
  });
  return lots.map((l) => ({
    lot: l,
    ev: evaluateRaw(l.material.params as RawParamRow[], reportValues(l)),
  }));
}

/* ------------------------------------------------------------
   原料质量分析用的取数
   ------------------------------------------------------------ */
export interface RawSeriesPoint {
  code: string; lotNo: string; prodDate: Date;
  shift: string | null; workshop: string | null;
  analyst: string; value: number; rounded: number | null;
  verdict: string; status: string; disposition: string | null;
}

export interface RawSeries {
  material: { code: string; name: string; unit: string; lotBy: string };
  param: RawParamRow;
  points: RawSeriesPoint[];
}

/**
 * 取某原料某项目的时间序列。
 * 只取已经审核完的记录（合格 / 不合格）—— 还在检、还没审的数据
 * 拉进趋势图会让人误判，因为它随时可能被退回重测。
 */
export async function getRawSeries(
  materialCode: string,
  paramCode: string,
  filter: { shift?: string; workshop?: string; from?: string; to?: string; includePending?: boolean } = {},
): Promise<RawSeries | null> {
  const material = await prisma.rawMaterial.findUnique({
    where: { code: materialCode },
    include: { params: { orderBy: { order: 'asc' } } },
  });
  if (!material) return null;
  const param = (material.params.find((p) => p.code === paramCode) ?? material.params[0]) as RawParamRow | undefined;
  if (!param) return null;

  const where: Record<string, unknown> = { materialId: material.id };
  if (!filter.includePending) where.status = { in: ['合格', '不合格'] };
  if (filter.shift && filter.shift !== '全部') where.shift = filter.shift;
  if (filter.workshop && filter.workshop !== '全部') where.workshop = filter.workshop;
  if (filter.from || filter.to) {
    where.prodDate = {
      ...(filter.from ? { gte: new Date(filter.from) } : {}),
      ...(filter.to ? { lte: new Date(`${filter.to}T23:59:59`) } : {}),
    };
  }

  const lots = await prisma.rawLot.findMany({
    where,
    orderBy: [{ prodDate: 'asc' }, { createdAt: 'asc' }],
    include: {
      results: { where: { paramId: param.id, isReportable: true }, include: { analyst: { select: { name: true } } } },
    },
  });

  const points: RawSeriesPoint[] = [];
  for (const l of lots) {
    const r = l.results[0];
    if (!r || r.value === null) continue;
    points.push({
      code: l.code, lotNo: l.lotNo, prodDate: l.prodDate,
      shift: l.shift, workshop: l.workshop,
      analyst: r.analyst?.name ?? '—',
      value: r.value, rounded: r.rounded, verdict: r.verdict,
      status: l.status, disposition: l.disposition,
    });
  }
  return {
    material: { code: material.code, name: material.name, unit: material.unit, lotBy: material.lotBy },
    param,
    points,
  };
}

/** 原料质量总览：按原料 × 项目汇总合格率与均值 */
export async function rawOverview(from?: string, to?: string) {
  const materials = await getMaterials();
  const out = [];
  for (const m of materials) {
    const where: Record<string, unknown> = { materialId: m.id, status: { in: ['合格', '不合格'] } };
    if (from || to) {
      where.prodDate = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59`) } : {}),
      };
    }
    const lots = await prisma.rawLot.findMany({
      where, orderBy: { prodDate: 'asc' },
      include: { results: { where: { isReportable: true }, include: { param: true } } },
    });

    const total = lots.length;
    const ok = lots.filter((l) => l.status === '合格').length;
    const bad = lots.filter((l) => l.status === '不合格').length;
    const concession = lots.filter((l) => l.disposition === '让步使用').length;
    const scrapped = lots.filter((l) => ['退库处理', '报废'].includes(l.disposition ?? '')).length;

    const byParam = (m.params as RawParamRow[]).map((p) => {
      const vals: number[] = [];
      let fails = 0, warns = 0;
      for (const l of lots) {
        const r = l.results.find((x) => x.param.code === p.code);
        if (!r || r.value === null) continue;
        vals.push(r.value);
        if (r.verdict === '超标') fails++;
        else if (r.verdict === '预警') warns++;
      }
      const n = vals.length;
      const mean = n ? vals.reduce((a, b) => a + b, 0) / n : null;
      const sd = n > 1 && mean !== null
        ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
        : null;
      return {
        param: p, n, mean, sd,
        min: n ? Math.min(...vals) : null,
        max: n ? Math.max(...vals) : null,
        fails, warns,
        passRate: n ? ((n - fails) / n) * 100 : null,
      };
    });

    out.push({ material: m, total, ok, bad, concession, scrapped, byParam, lots });
  }
  return out;
}
