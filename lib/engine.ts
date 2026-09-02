/* ============================================================
   核心算法引擎（同构：服务端与客户端共用）
   1. GB/T 8170 数值修约与修约值比较判定
   2. 三层结果判定：合格 / 预警 / 超标
   3. 自动定级引擎（本系统与通用 LIMS 的核心差异点）
   4. TAT 排产
   5. 描述性统计与过程能力（单侧规格只算 CPU/CPL）
   6. SPC：I-MR 控制图 + Nelson 判异准则
   7. 客户专用规格适配
   ============================================================ */

import { GRADES, type Grade, type ItemVerdict, type Verdict } from './constants';

/* ---------- 类型 ---------- */
export interface ParamDef {
  code: string;
  no: number;
  name: string;
  nameEn: string;
  unit: string;
  direction: 'ge' | 'le' | 'range' | 'text';
  method: string;
  instrument: string;
  durationH: number;
  roundDigits: number;
  showDigits: number;
  isBase: boolean;
  isMust: boolean;
  showOnCoa: boolean;
  inTrend: boolean;
}

export interface SpecDef {
  gradeName: string;
  paramCode: string;
  limitLow: number | null;
  limitHigh: number | null;
  textValue: string | null;
  warnLow: number | null;
  warnHigh: number | null;
  notTested: boolean;
}

/** paramCode -> 值（原始录入值）；定性项目为 string */
export type ValueMap = Record<string, number | string | undefined | null>;
/** paramCode -> 是否勾选检验 */
export type PlanMap = Record<string, boolean>;

export type SpecIndex = Map<string, SpecDef>; // key: `${grade}|${paramCode}`

export function buildSpecIndex(specs: SpecDef[]): SpecIndex {
  const m: SpecIndex = new Map();
  for (const s of specs) m.set(`${s.gradeName}|${s.paramCode}`, s);
  return m;
}
export function getSpec(idx: SpecIndex, grade: string, code: string): SpecDef | undefined {
  return idx.get(`${grade}|${code}`);
}

/* ============================================================
   1. GB/T 8170 修约（四舍六入五成双）
   ============================================================ */
export function roundGB(value: number, digits: number): number {
  if (!isFinite(value)) return NaN;
  const f = Math.pow(10, digits);
  const x = value * f;
  // 浮点补偿：避免 0.145*100 = 14.499999 之类的表示误差影响"五成双"判断
  const xr = Math.round(x * 1e8) / 1e8;
  const i = Math.floor(xr);
  const r = xr - i;
  let out: number;
  if (r > 0.5) out = i + 1;
  else if (r < 0.5) out = i;
  else out = i % 2 === 0 ? i : i + 1; // 恰为 0.5 → 取偶
  return Number((out / f).toFixed(digits));
}

/** 规格文本，例如 "≥99.70"、"≤200"、"209–212"、"白色结晶"、"—"（不检测） */
export function specText(p: ParamDef, s: SpecDef | undefined): string {
  if (!s || s.notTested) return '—';
  if (p.direction === 'text') return s.textValue ?? '—';
  if (p.direction === 'range')
    return `${fmtNum(s.limitLow, p.roundDigits)}–${fmtNum(s.limitHigh, p.roundDigits)}`;
  if (p.direction === 'ge') return `≥${fmtNum(s.limitLow, p.roundDigits)}`;
  return `≤${fmtNum(s.limitHigh, p.roundDigits)}`;
}
function fmtNum(v: number | null, d: number): string {
  return v === null || v === undefined ? '—' : v.toFixed(d);
}

/* ============================================================
   2. 单项判定（相对某等级）
   ============================================================ */
export interface JudgeResult {
  verdict: ItemVerdict;
  rounded?: number;
  gap?: number; // 超出规格的差距（绝对值）
}

export function judge(
  p: ParamDef,
  raw: number | string | null | undefined,
  s: SpecDef | undefined,
): JudgeResult {
  if (raw === null || raw === undefined || raw === '') return { verdict: '待检' };
  if (!s || s.notTested) return { verdict: '不检测' };

  if (p.direction === 'text') {
    const ok = String(raw).trim() === String(s.textValue ?? '').trim();
    return { verdict: ok ? '合格' : '超标' };
  }

  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!isFinite(num)) return { verdict: '待检' };
  const rv = roundGB(num, p.roundDigits); // 修约值比较法

  if (p.direction === 'ge') {
    const lo = s.limitLow!;
    if (rv < lo) return { verdict: '超标', rounded: rv, gap: round2(lo - rv, p.roundDigits) };
    if (s.warnLow !== null && s.warnLow !== undefined && rv < s.warnLow)
      return { verdict: '预警', rounded: rv };
    return { verdict: '合格', rounded: rv };
  }
  if (p.direction === 'le') {
    const hi = s.limitHigh!;
    if (rv > hi) return { verdict: '超标', rounded: rv, gap: round2(rv - hi, p.roundDigits) };
    if (s.warnHigh !== null && s.warnHigh !== undefined && rv > s.warnHigh)
      return { verdict: '预警', rounded: rv };
    return { verdict: '合格', rounded: rv };
  }
  // range
  const lo = s.limitLow!, hi = s.limitHigh!;
  if (rv < lo) return { verdict: '超标', rounded: rv, gap: round2(lo - rv, p.roundDigits) };
  if (rv > hi) return { verdict: '超标', rounded: rv, gap: round2(rv - hi, p.roundDigits) };
  if (
    (s.warnLow !== null && s.warnLow !== undefined && rv < s.warnLow) ||
    (s.warnHigh !== null && s.warnHigh !== undefined && rv > s.warnHigh)
  )
    return { verdict: '预警', rounded: rv };
  return { verdict: '合格', rounded: rv };
}
const round2 = (v: number, d: number) => Number(v.toFixed(Math.max(d, 0)));

/* ============================================================
   3. 自动定级引擎
   ------------------------------------------------------------
   业务实质：双氰胺报告单是一张等级阶梯表。实际做法不是"先定等级再判
   合格"，而是"测完一组数据，看它能落到哪一级"。

   规则：
   - 从最高等级向下逐级比对
   - 某等级下标记为"不检测(/)"的项目不参与该等级的判定
   - 某等级要求检测但未勾选或未出结果 → 该等级"数据不足"，不可判定
   - 全部要求项目合格的最高等级即为系统判定等级
   - 卡级项 = 阻止升到上一等级的项目及其差距
   ============================================================ */
export interface GradeFail {
  code: string; name: string; value: number | string; unit: string;
  spec: string; gap?: number;
}
export interface GradeMissing { code: string; name: string; why: string }
export interface GradeDetail {
  grade: string; ok: boolean;
  fails: GradeFail[]; missing: GradeMissing[]; warns: { code: string; name: string }[];
}
export interface GradeEvaluation {
  achieved: string | null;
  detail: GradeDetail[];
  blocker: { grade: string; fails: GradeFail[]; missing: GradeMissing[] } | null;
  verdict: Verdict;
  targetGrade: string;
  warns: { code: string; name: string }[];
}

export function evaluateGrade(args: {
  params: ParamDef[];
  specIndex: SpecIndex;
  plan: PlanMap;
  values: ValueMap;
  targetGrade: string;
  grades?: readonly string[];
}): GradeEvaluation {
  const { params, specIndex, plan, values, targetGrade } = args;
  const grades = args.grades ?? GRADES;

  const hasAny = params.some(
    (p) => values[p.code] !== undefined && values[p.code] !== null && values[p.code] !== '',
  );
  if (!hasAny) {
    return {
      achieved: null,
      detail: grades.map((g) => ({ grade: g, ok: false, fails: [], missing: [], warns: [] })),
      blocker: null, verdict: '待检', targetGrade, warns: [],
    };
  }

  const detail: GradeDetail[] = [];
  let achieved: string | null = null;

  for (const g of grades) {
    const fails: GradeFail[] = [];
    const missing: GradeMissing[] = [];
    const warns: { code: string; name: string }[] = [];

    for (const p of params) {
      const s = getSpec(specIndex, g, p.code);
      if (!s || s.notTested) continue; // 该等级不要求此项
      if (!plan[p.code]) { missing.push({ code: p.code, name: p.name, why: '未勾选检验' }); continue; }
      const v = values[p.code];
      if (v === undefined || v === null || v === '') {
        missing.push({ code: p.code, name: p.name, why: '未出结果' });
        continue;
      }
      const j = judge(p, v, s);
      if (j.verdict === '超标')
        fails.push({ code: p.code, name: p.name, value: v, unit: p.unit, spec: specText(p, s), gap: j.gap });
      else if (j.verdict === '预警') warns.push({ code: p.code, name: p.name });
    }

    const ok = fails.length === 0 && missing.length === 0;
    detail.push({ grade: g, ok, fails, missing, warns });
    if (ok && achieved === null) achieved = g;
  }

  const ai = achieved ? grades.indexOf(achieved) : grades.length;
  let blocker: GradeEvaluation['blocker'] = null;
  if (ai > 0) {
    const up = detail[ai - 1];
    if (up && (up.fails.length || up.missing.length))
      blocker = { grade: up.grade, fails: up.fails, missing: up.missing };
  }

  let verdict: Verdict;
  if (achieved === null) verdict = 'OOS';
  else if (grades.indexOf(achieved) <= grades.indexOf(targetGrade)) verdict = '合格';
  else verdict = '降级建议';

  const cur = detail.find((d) => d.grade === (achieved ?? grades[grades.length - 1]));
  return { achieved, detail, blocker, verdict, targetGrade, warns: cur?.warns ?? [] };
}

/* ============================================================
   4. TAT 排产
   ============================================================ */
export interface TatResult {
  items: ParamDef[];
  parallelH: number; // 并行检测关键路径
  serialH: number; // 串行合计工时
  bottleneck: ParamDef | null;
}
export function computeTat(params: ParamDef[], plan: PlanMap): TatResult {
  const items = params.filter((p) => plan[p.code]);
  if (!items.length) return { items, parallelH: 0, serialH: 0, bottleneck: null };
  const sorted = [...items].sort((a, b) => b.durationH - a.durationH);
  return {
    items,
    parallelH: Number(sorted[0].durationH.toFixed(2)),
    serialH: Number(items.reduce((s, p) => s + p.durationH, 0).toFixed(2)),
    bottleneck: sorted[0],
  };
}

/* ============================================================
   5. 描述性统计与过程能力
   ------------------------------------------------------------
   重要：双氰胺多数项目为单侧规格（≤ 或 ≥）。单侧规格不存在 Cp
   （Cp 需要 USL 与 LSL 两个界限），故只计算 CPU 或 CPL。
   ============================================================ */
export interface Stats {
  n: number; mean: number; sd: number; variance: number;
  min: number; max: number; range: number;
  median: number; p25: number; p75: number; cv: number;
}
export function stats(values: number[]): Stats | null {
  const a = values.filter((v) => typeof v === 'number' && isFinite(v)).slice().sort((x, y) => x - y);
  const n = a.length;
  if (!n) return null;
  const mean = a.reduce((s, v) => s + v, 0) / n;
  const sd = n > 1 ? Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const q = (p: number) => {
    const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return a[lo] + (a[hi] - a[lo]) * (i - lo);
  };
  return {
    n, mean, sd, variance: sd * sd,
    min: a[0], max: a[n - 1], range: a[n - 1] - a[0],
    median: q(0.5), p25: q(0.25), p75: q(0.75),
    cv: mean !== 0 ? (sd / mean) * 100 : 0,
  };
}

export interface Capability {
  kind: 'single-upper' | 'single-lower' | 'bilateral';
  Cp?: number; CPU?: number; CPL?: number; Cpk: number; Ppk: number;
  note: string; stats: Stats;
}
export function capability(p: ParamDef, s: SpecDef | undefined, values: number[]): Capability | null {
  const st = stats(values);
  if (!st || st.sd === 0 || !s || s.notTested || p.direction === 'text') return null;

  if (p.direction === 'le') {
    const CPU = (s.limitHigh! - st.mean) / (3 * st.sd);
    return { kind: 'single-upper', CPU, Cpk: CPU, Ppk: CPU, stats: st,
      note: '单侧上限规格 → 仅 CPU 有效，Cp 不适用' };
  }
  if (p.direction === 'ge') {
    const CPL = (st.mean - s.limitLow!) / (3 * st.sd);
    return { kind: 'single-lower', CPL, Cpk: CPL, Ppk: CPL, stats: st,
      note: '单侧下限规格 → 仅 CPL 有效，Cp 不适用' };
  }
  const Cp = (s.limitHigh! - s.limitLow!) / (6 * st.sd);
  const CPU = (s.limitHigh! - st.mean) / (3 * st.sd);
  const CPL = (st.mean - s.limitLow!) / (3 * st.sd);
  const Cpk = Math.min(CPU, CPL);
  return { kind: 'bilateral', Cp, CPU, CPL, Cpk, Ppk: Cpk, stats: st,
    note: '双侧区间规格 → Cp / Cpk 均适用' };
}

export function capabilityLevel(cpk: number): { label: string; tone: 'ok' | 'warn' | 'bad' } {
  if (cpk >= 1.67) return { label: '优秀（≥1.67）', tone: 'ok' };
  if (cpk >= 1.33) return { label: '充分（1.33~1.67）', tone: 'ok' };
  if (cpk >= 1.0) return { label: '勉强（1.00~1.33）', tone: 'warn' };
  return { label: '不足（<1.00）', tone: 'bad' };
}

/* ============================================================
   6. SPC：I-MR 控制图 + Nelson 判异准则
   ============================================================ */
export interface ImrChart {
  CL: number; UCL: number; LCL: number; sigma: number;
  mr: number[]; mrCL: number; mrUCL: number; mrLCL: number;
}
export function imr(values: number[]): ImrChart | null {
  const n = values.length;
  if (n < 2) return null;
  const mr: number[] = [];
  for (let i = 1; i < n; i++) mr.push(Math.abs(values[i] - values[i - 1]));
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const mrbar = mr.reduce((s, v) => s + v, 0) / mr.length;
  return {
    CL: mean,
    UCL: mean + 2.66 * mrbar,
    LCL: mean - 2.66 * mrbar,
    sigma: mrbar / 1.128, // d2 = 1.128 (n=2)
    mr, mrCL: mrbar, mrUCL: 3.267 * mrbar, mrLCL: 0,
  };
}

export interface NelsonSignal { index: number; rule: number; text: string }

/** Nelson 8 准则；rules 参数可指定启用哪几条（默认 1/2/3/5/6） */
export function nelson(values: number[], c: ImrChart | null, rules: number[] = [1, 2, 3, 5, 6]): NelsonSignal[] {
  if (!c || c.sigma === 0) return [];
  const out: NelsonSignal[] = [];
  const n = values.length;
  const z = (v: number) => (v - c.CL) / c.sigma;
  const on = (r: number) => rules.includes(r);

  if (on(1)) values.forEach((v, i) => {
    if (Math.abs(z(v)) > 3) out.push({ index: i, rule: 1, text: '规则1：单点超出 ±3σ 控制限' });
  });
  if (on(2)) for (let i = 8; i < n; i++) {
    const s = values.slice(i - 8, i + 1);
    if (s.every((v) => v > c.CL) || s.every((v) => v < c.CL))
      out.push({ index: i, rule: 2, text: '规则2：连续 9 点位于中心线同一侧' });
  }
  if (on(3)) for (let i = 5; i < n; i++) {
    const s = values.slice(i - 5, i + 1);
    let up = true, dn = true;
    for (let k = 1; k < s.length; k++) { if (s[k] <= s[k - 1]) up = false; if (s[k] >= s[k - 1]) dn = false; }
    if (up) out.push({ index: i, rule: 3, text: '规则3：连续 6 点持续上升（过程存在漂移）' });
    if (dn) out.push({ index: i, rule: 3, text: '规则3：连续 6 点持续下降（过程存在漂移）' });
  }
  if (on(4)) for (let i = 13; i < n; i++) {
    const s = values.slice(i - 13, i + 1);
    let alt = true;
    for (let k = 1; k < s.length; k++) {
      const a = s[k] - s[k - 1], b = k > 1 ? s[k - 1] - s[k - 2] : -a;
      if (a === 0 || a * b > 0) { alt = false; break; }
    }
    if (alt) out.push({ index: i, rule: 4, text: '规则4：连续 14 点上下交替' });
  }
  if (on(5)) for (let i = 2; i < n; i++) {
    const s = values.slice(i - 2, i + 1);
    if (s.filter((v) => z(v) > 2).length >= 2) out.push({ index: i, rule: 5, text: '规则5：连续 3 点中 2 点超出 +2σ' });
    if (s.filter((v) => z(v) < -2).length >= 2) out.push({ index: i, rule: 5, text: '规则5：连续 3 点中 2 点超出 -2σ' });
  }
  if (on(6)) for (let i = 4; i < n; i++) {
    const s = values.slice(i - 4, i + 1);
    if (s.filter((v) => z(v) > 1).length >= 4) out.push({ index: i, rule: 6, text: '规则6：连续 5 点中 4 点超出 +1σ' });
    if (s.filter((v) => z(v) < -1).length >= 4) out.push({ index: i, rule: 6, text: '规则6：连续 5 点中 4 点超出 -1σ' });
  }
  if (on(7)) for (let i = 14; i < n; i++) {
    const s = values.slice(i - 14, i + 1);
    if (s.every((v) => Math.abs(z(v)) < 1)) out.push({ index: i, rule: 7, text: '规则7：连续 15 点位于 ±1σ 内（过程变异异常小）' });
  }
  if (on(8)) for (let i = 7; i < n; i++) {
    const s = values.slice(i - 7, i + 1);
    if (s.every((v) => Math.abs(z(v)) > 1)) out.push({ index: i, rule: 8, text: '规则8：连续 8 点均在 ±1σ 之外' });
  }

  const seen = new Set<string>();
  return out
    .filter((o) => { const k = `${o.index}-${o.rule}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.index - b.index);
}

export function movingAverage(values: number[], w: number): number[] {
  return values.map((_, i) => {
    const s = values.slice(Math.max(0, i - w + 1), i + 1);
    return s.reduce((x, v) => x + v, 0) / s.length;
  });
}

export interface Correlation { r: number; r2: number; slope: number; intercept: number; n: number }
export function pearson(x: number[], y: number[]): Correlation | null {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const mx = x.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const my = y.slice(0, n).reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  if (sxx === 0 || syy === 0) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  const slope = sxy / sxx;
  return { r, r2: r * r, slope, intercept: my - slope * mx, n };
}

/* ============================================================
   7. 客户专用规格适配
   ============================================================ */
export interface CustomerLimit { paramCode: string; limitLow: number | null; limitHigh: number | null }
export interface CustomerMatchRow {
  code: string; name: string; unit: string; limitText: string;
  value: number | string | null; status: '符合' | '不符合' | '缺项';
}
export function matchCustomer(
  params: ParamDef[], limits: CustomerLimit[], values: ValueMap,
): { ok: boolean; rows: CustomerMatchRow[] } {
  const rows: CustomerMatchRow[] = [];
  let ok = true;
  for (const lim of limits) {
    const p = params.find((x) => x.code === lim.paramCode);
    if (!p) continue;
    const v = values[p.code];
    let status: CustomerMatchRow['status'];
    if (v === undefined || v === null || v === '') { status = '缺项'; ok = false; }
    else {
      const rv = roundGB(Number(v), p.roundDigits);
      const passLow = lim.limitLow === null || rv >= lim.limitLow;
      const passHigh = lim.limitHigh === null || rv <= lim.limitHigh;
      status = passLow && passHigh ? '符合' : '不符合';
      if (status === '不符合') ok = false;
    }
    const limitText =
      lim.limitLow !== null && lim.limitHigh !== null ? `${lim.limitLow}–${lim.limitHigh}`
        : lim.limitLow !== null ? `≥${lim.limitLow}` : `≤${lim.limitHigh}`;
    rows.push({ code: p.code, name: p.name, unit: p.unit, limitText,
      value: (v as number | string) ?? null, status });
  }
  return { ok, rows };
}

/* ---------- 展示辅助 ---------- */
export function formatValue(p: ParamDef, v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  if (p.direction === 'text') return String(v);
  return Number(v).toFixed(p.showDigits);
}
