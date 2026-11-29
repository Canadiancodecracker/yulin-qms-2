/* ============================================================
   综合质量回顾与管理报告 —— 服务端数据聚合层
   全部数据库读取经由 src/lib/queries.ts 批量查询（无 N+1），
   全部统计、修约与过程能力计算经由 src/lib/engine.ts。
   ============================================================ */

import 'server-only';
import {
  getParams,
  getReportValuesBulk,
  evaluateBatches,
  getCurrentSpecVersion,
  getSpecIndex,
  getQualityReportWindow,
  getTestResultRoundsBulk,
} from './queries';
import {
  stats,
  capability,
  capabilityLevel,
  judge,
  getSpec,
  specText,
  type ParamDef,
} from './engine';
import { GRADES } from './constants';
import { resolvePeriod, type ResolvedPeriod } from './report-period';
import type { Point, RefLine } from '@/components/charts';

export const KEY_PARAM_CODES = ['DCDA', 'CA', 'MEL', 'LOD'] as const;

export interface PeriodKpiSummary {
  totalBatches: number;
  totalTons: number;
  testedBatches: number;
  releasedBatches: number;
  releaseRate: number | null;
  passedBatches: number;
  firstPassYield: number | null;
  downgradedBatches: number;
  oosCount: number;
  oosClosed: number;
  oosOpen: number;
  oosClosureRate: number | null;
  /** 平均放行周期（小时）：取样/生产至 QA 放行的均值 */
  avgReleaseTatH: number | null;
}

export interface RawOosBreakdownItem {
  materialCode: string;
  materialName: string;
  paramCode: string;
  paramName: string;
  label: string;
  unit: string;
  specText: string;
  count: number;
  warnCount: number;
  lots: { code: string; prodDate: string; value: number; disposition: string | null }[];
}

export interface RawMaterialSummaryRow {
  code: string;
  name: string;
  unit: string;
  totalLots: number;
  completedLots: number;
  passedLots: number;
  failedLots: number;
  warnCount: number;
  passRate: number | null;
  prevPassRate: number | null;
  approvedLots: number;   // 准用
  concessionLots: number; // 让步使用
  rejectedLots: number;   // 退库处理 / 报废
}

export interface KeyParamStat {
  code: string;
  name: string;
  unit: string;
  showDigits: number;
  direction: ParamDef['direction'];
  n: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  sd: number | null;
  prevMean: number | null;
  specRefText: string;
  capText: string;
  cpk: number | null;
  capLevel: { label: string; tone: 'ok' | 'warn' | 'bad' } | null;
  warnCount: number;
  failCount: number;
  points: Point[];
  refLines: RefLine[];
}

export interface GradeDistItem {
  grade: string;
  count: number;
  tons: number;
  pct: number;
  color: string;
}

export interface DeviationReviewRow {
  kind: 'OOS' | '非OOS降级';
  refNo: string;
  batchCode: string;
  date: string;
  summary: string;
  roundsText: string;
  rootCause: string;
  disposition: string;
  decidedBy: string;
  status: string;
  isClosed: boolean;
  link: string;
}

export interface BatchExportRow {
  code: string;
  prodDate: string;
  workshop: string;
  shift: string;
  targetGrade: string;
  achievedGrade: string;
  finalGrade: string;
  status: string;
  verdict: string;
  quantityTon: number;
  dcda: number | null;
  ca: number | null;
  mel: number | null;
  lod: number | null;
}

export interface QualityReportData {
  period: ResolvedPeriod;
  generatedAt: string;
  specVersionLabel: string;
  kpi: PeriodKpiSummary;
  prevKpi: PeriodKpiSummary;
  rawSummary: {
    totalInspections: number;
    completedInspections: number;
    passedInspections: number;
    failedInspections: number;
    warnCount: number;
    passRate: number | null;
    prevPassRate: number | null;
    approved: number;
    concessions: number;
    rejected: number;
    byMaterial: RawMaterialSummaryRow[];
    outOfSpecBreakdown: RawOosBreakdownItem[];
  };
  keyParams: KeyParamStat[];
  gradeDistribution: GradeDistItem[];
  downgradeCountInDist: number;
  deviations: {
    total: number;
    oosTotal: number;
    oosClosed: number;
    oosOpen: number;
    downgradeTotal: number;
    downgradeClosed: number;
    downgradeOpen: number;
    rows: DeviationReviewRow[];
  };
  batchRows: BatchExportRow[];
}

const GRADE_RANK: Record<string, number> = Object.fromEntries(
  GRADES.map((g, idx) => [g, idx]),
);

const GRADE_COLORS: Record<string, string> = {
  电子级: '#6b4ea8',
  医药级: '#1f5fa8',
  '优+级': '#12776f',
  优级品: '#2f7d4f',
  一级品: '#5c8a3a',
  合格品: '#8a94a3',
  未定级: '#b3261e',
};

function isDowngradedBatch(
  targetGrade: string,
  finalGrade: string | null,
  verdict: string | undefined,
): boolean {
  if (verdict === 'OOS') return false;
  if (verdict === '降级建议') return true;
  if (finalGrade && GRADE_RANK[finalGrade] !== undefined && GRADE_RANK[targetGrade] !== undefined) {
    return GRADE_RANK[finalGrade] > GRADE_RANK[targetGrade];
  }
  return false;
}

async function summarizeWindow(start: Date, end: Date, params: ParamDef[]) {
  const { batches, oosRows, rawMaterials, rawLots } = await getQualityReportWindow(start, end);
  const values = await getReportValuesBulk(batches.map((b) => b.id));
  const evals = await evaluateBatches(batches, params);

  const tested = batches.filter((b) => evals[b.id]?.verdict !== '待检');
  const released = batches.filter((b) => b.status === '已放行');
  const passed = tested.filter((b) => evals[b.id]?.verdict === '合格');
  const downgraded = batches.filter((b) =>
    isDowngradedBatch(b.targetGrade, b.finalGrade, evals[b.id]?.verdict),
  );
  const oosClosed = oosRows.filter((o) => o.status === '已关闭').length;
  const oosOpen = oosRows.length - oosClosed;

  /* 平均放行周期（小时）：取样时间（或生产日期）至 QA 放行时间 */
  const tatHours: number[] = [];
  for (const b of released) {
    if (!b.releasedAt) continue;
    const startTs = (b.samples[0]?.sampledAt ?? b.prodDate).getTime();
    const diffH = (b.releasedAt.getTime() - startTs) / 3600000;
    if (Number.isFinite(diffH) && diffH >= 0) tatHours.push(diffH);
  }
  const avgReleaseTatH = tatHours.length
    ? tatHours.reduce((a, b) => a + b, 0) / tatHours.length
    : null;

  const kpi: PeriodKpiSummary = {
    totalBatches: batches.length,
    totalTons: Number(batches.reduce((s, b) => s + b.quantityTon, 0).toFixed(1)),
    testedBatches: tested.length,
    releasedBatches: released.length,
    releaseRate: batches.length ? (released.length / batches.length) * 100 : null,
    passedBatches: passed.length,
    firstPassYield: tested.length ? (passed.length / tested.length) * 100 : null,
    downgradedBatches: downgraded.length,
    oosCount: oosRows.length,
    oosClosed,
    oosOpen,
    oosClosureRate: oosRows.length ? (oosClosed / oosRows.length) * 100 : null,
    avgReleaseTatH,
  };

  return { batches, values, evals, oosRows, downgraded, kpi, rawMaterials, rawLots };
}

export async function buildQualityReport(
  rawMode?: string,
  rawValue?: string,
): Promise<QualityReportData> {
  const period = resolvePeriod(rawMode, rawValue);
  const [params, specVersion] = await Promise.all([
    getParams(),
    getCurrentSpecVersion(),
  ]);
  const specIndex = await getSpecIndex(specVersion.id);

  const [cur, prev] = await Promise.all([
    summarizeWindow(period.start, period.end, params),
    summarizeWindow(period.prevStart, period.prevEnd, params),
  ]);

  /* ---------- 原料检测汇总 ---------- */
  const prevRawDone = prev.rawLots.filter((l) => l.status === '合格' || l.status === '不合格');
  const prevRawPassed = prevRawDone.filter((l) => l.status === '合格').length;
  const prevRawPassRate = prevRawDone.length ? (prevRawPassed / prevRawDone.length) * 100 : null;

  const curRawDone = cur.rawLots.filter((l) => l.status === '合格' || l.status === '不合格');
  const curRawPassed = curRawDone.filter((l) => l.status === '合格').length;
  const curRawFailed = curRawDone.filter((l) => l.status === '不合格').length;
  const curRawPassRate = curRawDone.length ? (curRawPassed / curRawDone.length) * 100 : null;
  const curRawApproved = cur.rawLots.filter((l) => l.disposition === '准用').length;
  const curRawConcessions = cur.rawLots.filter((l) => l.disposition === '让步使用').length;
  const curRawRejected = cur.rawLots.filter((l) => ['退库处理', '报废'].includes(l.disposition ?? '')).length;
  const curRawWarns = cur.rawLots.reduce(
    (sum, l) => sum + l.results.filter((r) => r.verdict === '预警').length,
    0,
  );

  const byMaterial: RawMaterialSummaryRow[] = cur.rawMaterials.map((m) => {
    const mlots = cur.rawLots.filter((l) => l.materialId === m.id);
    const mdone = mlots.filter((l) => l.status === '合格' || l.status === '不合格');
    const mok = mdone.filter((l) => l.status === '合格').length;
    const mbad = mdone.filter((l) => l.status === '不合格').length;
    const mwarns = mlots.reduce(
      (sum, l) => sum + l.results.filter((r) => r.verdict === '预警').length,
      0,
    );

    const pmlots = prev.rawLots.filter(
      (l) => l.materialId === m.id && (l.status === '合格' || l.status === '不合格'),
    );
    const pmok = pmlots.filter((l) => l.status === '合格').length;

    return {
      code: m.code,
      name: m.name,
      unit: m.unit,
      totalLots: mlots.length,
      completedLots: mdone.length,
      passedLots: mok,
      failedLots: mbad,
      warnCount: mwarns,
      passRate: mdone.length ? (mok / mdone.length) * 100 : null,
      prevPassRate: pmlots.length ? (pmok / pmlots.length) * 100 : null,
      approvedLots: mlots.filter((l) => l.disposition === '准用').length,
      concessionLots: mlots.filter((l) => l.disposition === '让步使用').length,
      rejectedLots: mlots.filter((l) => ['退库处理', '报废'].includes(l.disposition ?? '')).length,
    };
  });

  const oosMap = new Map<string, RawOosBreakdownItem>();
  for (const m of cur.rawMaterials) {
    for (const p of m.params) {
      const specStr = p.direction === 'ge'
        ? `≥ ${p.limitLow}${p.unit}`
        : `≤ ${p.limitHigh}${p.unit}`;
      oosMap.set(`${m.code}:${p.code}`, {
        materialCode: m.code,
        materialName: m.name,
        paramCode: p.code,
        paramName: p.name,
        label: `${p.name}超标`,
        unit: p.unit,
        specText: specStr,
        count: 0,
        warnCount: 0,
        lots: [],
      });
    }
  }
  for (const l of cur.rawLots) {
    for (const r of l.results) {
      const key = `${l.material.code}:${r.param.code}`;
      const bucket = oosMap.get(key);
      if (!bucket) continue;
      if (r.verdict === '预警') {
        bucket.warnCount += 1;
      } else if (r.verdict === '超标' && r.value !== null) {
        bucket.count += 1;
        bucket.lots.push({
          code: l.code,
          prodDate: l.prodDate.toISOString().slice(0, 10),
          value: r.value,
          disposition: l.disposition,
        });
      }
    }
  }
  const outOfSpecBreakdown = Array.from(oosMap.values()).sort(
    (a, b) => b.count - a.count || b.warnCount - a.warnCount,
  );

  /* ---------- 成品关键指标统计分析（仅汇总 isReportable = true） ---------- */
  const keyParams: KeyParamStat[] = KEY_PARAM_CODES.map((code) => {
    const p = params.find((x) => x.code === code)!;
    const specOpt = getSpec(specIndex, '优级品', code);
    const specPharma = getSpec(specIndex, '医药级', code);
    const specMin = getSpec(specIndex, '合格品', code);

    const curVals: number[] = [];
    const points: Point[] = [];
    let warnCount = 0;
    let failCount = 0;

    for (const b of cur.batches) {
      const v = cur.values[b.id]?.[code];
      if (typeof v !== 'number') continue;
      curVals.push(v);
      const targetSpec = getSpec(specIndex, b.targetGrade, code) ?? specOpt;
      const j = judge(p, v, targetSpec);
      if (j.verdict === '超标') failCount++;
      else if (j.verdict === '预警') warnCount++;

      const dateMd = b.prodDate.toISOString().slice(5, 10);
      const xLabel = period.mode === 'daily'
        ? `${b.shift}班`
        : period.mode === 'yearly'
          ? b.prodDate.toISOString().slice(2, 10)
          : dateMd;
      points.push({
        x: xLabel,
        x2: b.code.slice(-4),
        y: v,
        color: j.verdict === '超标' ? '#b3261e' : j.verdict === '预警' ? '#a76a00' : '#1f5fa8',
        flagged: j.verdict === '超标',
        tip: `${b.code} (${b.prodDate.toISOString().slice(0, 10)} ${b.shift}班 · ${b.targetGrade}): ${v.toFixed(p.showDigits)}${p.unit} [${j.verdict}]`,
      });
    }

    const prevVals = prev.batches
      .map((b) => prev.values[b.id]?.[code])
      .filter((v): v is number => typeof v === 'number');

    const st = stats(curVals);
    const prevSt = stats(prevVals);
    const hasSpread = (st?.n ?? 0) >= 2;
    const cap = hasSpread ? capability(p, specOpt, curVals) : null;
    const capText = cap
      ? [
          cap.Cp !== undefined ? `Cp ${cap.Cp.toFixed(2)}` : null,
          cap.CPU !== undefined ? `CPU ${cap.CPU.toFixed(2)}` : null,
          cap.CPL !== undefined ? `CPL ${cap.CPL.toFixed(2)}` : null,
        ].filter(Boolean).join(' / ')
      : '—';

    const refLines: RefLine[] = [];
    if (p.direction === 'ge') {
      if (specPharma?.limitLow != null) {
        refLines.push({ y: specPharma.limitLow, color: '#1f5fa8', label: `医药级 ≥${specPharma.limitLow}`, dash: '4,3' });
      }
      if (specMin?.limitLow != null) {
        refLines.push({ y: specMin.limitLow, color: '#b3261e', label: `合格品 ≥${specMin.limitLow}`, dash: '6,3' });
      }
    } else if (p.direction === 'le') {
      if (specPharma?.limitHigh != null) {
        refLines.push({ y: specPharma.limitHigh, color: '#1f5fa8', label: `医药级 ≤${specPharma.limitHigh}`, dash: '4,3' });
      }
      if (specOpt?.limitHigh != null) {
        refLines.push({ y: specOpt.limitHigh, color: '#a76a00', label: `优级品 ≤${specOpt.limitHigh}`, dash: '5,4' });
      }
      if (specMin?.limitHigh != null && specMin.limitHigh !== specOpt?.limitHigh) {
        refLines.push({ y: specMin.limitHigh, color: '#b3261e', label: `合格品 ≤${specMin.limitHigh}`, dash: '6,3' });
      }
    }

    const specRefText = `医药级 ${specText(p, specPharma)} / 优级品 ${specText(p, specOpt)}`;

    return {
      code: p.code,
      name: p.name,
      unit: p.unit,
      showDigits: p.showDigits,
      direction: p.direction,
      n: st?.n ?? 0,
      mean: st?.mean ?? null,
      min: st?.min ?? null,
      max: st?.max ?? null,
      sd: hasSpread && st ? st.sd : null,
      prevMean: prevSt?.mean ?? null,
      specRefText,
      capText,
      cpk: cap ? cap.Cpk : null,
      capLevel: cap ? capabilityLevel(cap.Cpk) : null,
      warnCount,
      failCount,
      points,
      refLines,
    };
  });

  /* ---------- 6 级产品等级分布 ---------- */
  const distBuckets: Record<string, { count: number; tons: number }> = Object.fromEntries(
    [...GRADES, '未定级'].map((g) => [g, { count: 0, tons: 0 }]),
  );
  const testedBatches = cur.batches.filter((b) => cur.evals[b.id]?.verdict !== '待检');
  for (const b of testedBatches) {
    const g = b.finalGrade ?? cur.evals[b.id]?.achieved ?? '未定级';
    const key = distBuckets[g] ? g : '未定级';
    distBuckets[key].count += 1;
    distBuckets[key].tons += b.quantityTon;
  }
  const gradeDistribution: GradeDistItem[] = [...GRADES, '未定级']
    .map((g) => ({
      grade: g,
      count: distBuckets[g].count,
      tons: Number(distBuckets[g].tons.toFixed(1)),
      pct: testedBatches.length ? (distBuckets[g].count / testedBatches.length) * 100 : 0,
      color: GRADE_COLORS[g] ?? '#1f5fa8',
    }))
    .filter((d) => d.grade !== '未定级' || d.count > 0);

  /* ---------- OOS 与异常回顾（批量读取首检/复检轮次，保留原始值） ---------- */
  const deviationBatchIds = Array.from(
    new Set([
      ...cur.oosRows.map((o) => o.batch.id),
      ...cur.downgraded.map((b) => b.id),
    ]),
  );
  const roundsMap = await getTestResultRoundsBulk(deviationBatchIds);
  const paramByCode = new Map(params.map((p) => [p.code, p]));

  const formatRounds = (batchId: string, paramCode: string, unit: string) => {
    const list = roundsMap[`${batchId}:${paramCode}`] ?? [];
    if (!list.length) return '—';
    const p = paramByCode.get(paramCode);
    const dg = p?.showDigits ?? 2;
    return list
      .map((r) => {
        const valStr = r.rawValue !== null ? `${r.rawValue.toFixed(dg)}${unit}` : (r.textValue ?? '—');
        return `R${r.round}(${r.resultType}): ${valStr}${r.isReportable ? '[报告]' : ''}`;
      })
      .join(' → ');
  };

  const deviationRows: DeviationReviewRow[] = [];

  for (const o of cur.oosRows) {
    deviationRows.push({
      kind: 'OOS',
      refNo: o.no,
      batchCode: o.batch.code,
      date: o.foundAt.toISOString().slice(0, 10),
      summary: `${o.paramName} ${o.originalValue}${o.unit}（标准 ${o.specText}）`,
      roundsText: formatRounds(o.batch.id, o.paramCode, o.unit),
      rootCause: o.causeCategory ?? (o.conclusion ? o.conclusion.slice(0, 28) : `调查中（${o.phase}）`),
      disposition: o.decision ?? '待经理决定',
      decidedBy: o.decidedBy?.name ?? '—',
      status: o.status,
      isClosed: o.status === '已关闭',
      link: `/oos/${o.no}`,
    });
  }

  for (const b of cur.downgraded) {
    const ev = cur.evals[b.id];
    const actualGrade = b.finalGrade ?? ev?.achieved ?? '合格品';
    const targetRow = ev?.detail.find((d) => d.grade === b.targetGrade);
    const firstFail = targetRow?.fails[0];
    const failNames = targetRow?.fails.map((f) => `${f.name}(${f.value})`).join('、') || '指标未达目标等级';
    const closed = b.status === '已放行' || b.status === '已关闭';
    deviationRows.push({
      kind: '非OOS降级',
      refNo: b.code,
      batchCode: b.code,
      date: b.prodDate.toISOString().slice(0, 10),
      summary: `${b.targetGrade} → ${actualGrade}（${failNames}）`,
      roundsText: firstFail ? formatRounds(b.id, firstFail.code, firstFail.unit) : '仅首检',
      rootCause: `${b.workshop}${b.shift}班 · 目标等级指标偏离（仍符合${actualGrade}标准）`,
      disposition: b.status === '已放行' ? `批准按 ${actualGrade} 放行` : '待经理批准降级放行',
      decidedBy: b.releasedBy?.name ?? '—',
      status: b.status === '已放行' ? '已关闭' : b.status,
      isClosed: closed,
      link: `/batches/${b.code}`,
    });
  }

  deviationRows.sort((a, b) => b.date.localeCompare(a.date));

  const downgradeClosed = cur.downgraded.filter(
    (b) => b.status === '已放行' || b.status === '已关闭',
  ).length;

  /* ---------- 底层批次明细（供 CSV 导出与附表） ---------- */
  const batchRows: BatchExportRow[] = cur.batches.map((b) => {
    const ev = cur.evals[b.id];
    const v = cur.values[b.id] ?? {};
    const num = (code: string) => (typeof v[code] === 'number' ? (v[code] as number) : null);
    return {
      code: b.code,
      prodDate: b.prodDate.toISOString().slice(0, 10),
      workshop: b.workshop,
      shift: b.shift,
      targetGrade: b.targetGrade,
      achievedGrade: ev?.achieved ?? '—',
      finalGrade: b.finalGrade ?? (b.status === '已放行' ? (ev?.achieved ?? b.targetGrade) : '—'),
      status: b.status,
      verdict: ev?.verdict ?? '待检',
      quantityTon: b.quantityTon,
      dcda: num('DCDA'),
      ca: num('CA'),
      mel: num('MEL'),
      lod: num('LOD'),
    };
  });

  const now = new Date();
  const generatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return {
    period,
    generatedAt,
    specVersionLabel: `${specVersion.code} ${specVersion.version}`,
    kpi: cur.kpi,
    prevKpi: prev.kpi,
    rawSummary: {
      totalInspections: cur.rawLots.length,
      completedInspections: curRawDone.length,
      passedInspections: curRawPassed,
      failedInspections: curRawFailed,
      warnCount: curRawWarns,
      passRate: curRawPassRate,
      prevPassRate: prevRawPassRate,
      approved: curRawApproved,
      concessions: curRawConcessions,
      rejected: curRawRejected,
      byMaterial,
      outOfSpecBreakdown,
    },
    keyParams,
    gradeDistribution,
    downgradeCountInDist: cur.downgraded.length,
    deviations: {
      total: deviationRows.length,
      oosTotal: cur.oosRows.length,
      oosClosed: cur.kpi.oosClosed,
      oosOpen: cur.kpi.oosOpen,
      downgradeTotal: cur.downgraded.length,
      downgradeClosed,
      downgradeOpen: cur.downgraded.length - downgradeClosed,
      rows: deviationRows,
    },
    batchRows,
  };
}
