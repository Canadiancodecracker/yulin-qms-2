/* ============================================================
   核心算法单元测试（不依赖数据库）
   ============================================================ */
import { describe, it, expect } from 'vitest';
import {
  roundGB, judge, evaluateGrade, computeTat, stats, capability,
  imr, nelson, pearson, matchCustomer, buildSpecIndex,
  type ParamDef, type SpecDef,
} from '../src/lib/engine';

const P = (o: Partial<ParamDef> & Pick<ParamDef, 'code' | 'direction'>): ParamDef => ({
  no: 1, name: o.code, nameEn: o.code, unit: '', method: 'm', instrument: 'i',
  durationH: 1, roundDigits: 2, showDigits: 2, isBase: true, isMust: true,
  showOnCoa: true, inTrend: true, ...o,
} as ParamDef);

const S = (o: Partial<SpecDef> & Pick<SpecDef, 'gradeName' | 'paramCode'>): SpecDef => ({
  limitLow: null, limitHigh: null, textValue: null, warnLow: null, warnHigh: null, notTested: false, ...o,
} as SpecDef);

/* ---------- 1. GB/T 8170 修约 ---------- */
describe('roundGB —— GB/T 8170 四舍六入五成双', () => {
  it('四舍', () => expect(roundGB(99.6941, 2)).toBe(99.69));
  it('六入', () => expect(roundGB(99.6961, 2)).toBe(99.70));
  it('恰为 5 且前位为偶 → 舍', () => expect(roundGB(0.125, 2)).toBe(0.12));
  it('恰为 5 且前位为奇 → 入', () => expect(roundGB(0.135, 2)).toBe(0.14));
  it('整数位修约', () => expect(roundGB(199.5, 0)).toBe(200));
  it('99.6951 修约至 2 位 = 99.70（关键业务场景）', () => expect(roundGB(99.6951, 2)).toBe(99.70));
});

describe('judge —— 修约值比较法判定', () => {
  const dcda = P({ code: 'DCDA', direction: 'ge', roundDigits: 2, unit: '%' });
  const spec = S({ gradeName: '医药级', paramCode: 'DCDA', limitLow: 99.70, warnLow: 99.75 });

  it('99.6951 修约后 = 99.70，达到规格限，不判超标（不可用原始值直接比较）', () => {
    // 若直接用原始值 99.6951 < 99.70 比较，会误判为超标 —— 这正是修约值比较法要解决的问题
    const r = judge(dcda, 99.6951, spec);
    expect(r.rounded).toBe(99.70);
    expect(r.verdict).not.toBe('超标');
    // 该规格设有内部预警线 99.75，故 99.70 落在预警区间（仍属合格范围，不阻断流程）
    expect(r.verdict).toBe('预警');
  });

  it('无内部预警线时，99.6951 修约后判合格', () => {
    const noWarn = S({ gradeName: '医药级', paramCode: 'DCDA', limitLow: 99.70 });
    expect(judge(dcda, 99.6951, noWarn).verdict).toBe('合格');
  });
  it('99.6941 修约后 = 99.69，判超标', () => {
    const r = judge(dcda, 99.6941, spec);
    expect(r.verdict).toBe('超标');
    expect(r.gap).toBeCloseTo(0.01, 5);
  });
  it('99.72 落在预警区间', () => expect(judge(dcda, 99.72, spec).verdict).toBe('预警'));
  it('规格标记 notTested 时返回「不检测」', () => {
    expect(judge(dcda, 99.9, S({ gradeName: '合格品', paramCode: 'DCDA', notTested: true })).verdict).toBe('不检测');
  });
  it('无值时返回「待检」', () => expect(judge(dcda, undefined, spec).verdict).toBe('待检'));

  const ca = P({ code: 'CA', direction: 'le', roundDigits: 0, unit: 'ppm' });
  const caSpec = S({ gradeName: '优级品', paramCode: 'CA', limitHigh: 200, warnHigh: 160 });
  it('上限型：118 合格 / 165 预警 / 220 超标', () => {
    expect(judge(ca, 118, caSpec).verdict).toBe('合格');
    expect(judge(ca, 165, caSpec).verdict).toBe('预警');
    expect(judge(ca, 220, caSpec).verdict).toBe('超标');
    expect(judge(ca, 220, caSpec).gap).toBe(20);
  });

  const mp = P({ code: 'MP', direction: 'range', roundDigits: 1, unit: '℃' });
  const mpSpec = S({ gradeName: '医药级', paramCode: 'MP', limitLow: 209, limitHigh: 212 });
  it('区间型：210.4 合格 / 208.5 超标', () => {
    expect(judge(mp, 210.4, mpSpec).verdict).toBe('合格');
    expect(judge(mp, 208.5, mpSpec).verdict).toBe('超标');
  });
});

/* ---------- 2. 自动定级引擎 ---------- */
const GRADES = ['电子级', '医药级', '优+级', '优级品', '一级品', '合格品'];
const PARAMS: ParamDef[] = [
  P({ code: 'DCDA', direction: 'ge', roundDigits: 2, unit: '%', name: '双氰胺含量' }),
  P({ code: 'CA', direction: 'le', roundDigits: 0, unit: 'ppm', name: '钙含量' }),
  P({ code: 'MEL', direction: 'le', roundDigits: 0, unit: 'ppm', name: '三聚氰胺' }),
  P({ code: 'BLK', direction: 'le', roundDigits: 0, unit: '个', name: '抽滤试验黑渣数量', isBase: false }),
];
/** 真实报告单 QES/JL-8.5.2-01/A 的子集 */
const SPECS: SpecDef[] = [
  S({ gradeName: '电子级', paramCode: 'DCDA', limitLow: 99.80 }),
  S({ gradeName: '医药级', paramCode: 'DCDA', limitLow: 99.70 }),
  S({ gradeName: '优+级', paramCode: 'DCDA', limitLow: 99.50 }),
  S({ gradeName: '优级品', paramCode: 'DCDA', limitLow: 99.50 }),
  S({ gradeName: '一级品', paramCode: 'DCDA', limitLow: 99.50 }),
  S({ gradeName: '合格品', paramCode: 'DCDA', limitLow: 99.50 }),
  S({ gradeName: '电子级', paramCode: 'CA', limitHigh: 25 }),
  S({ gradeName: '医药级', paramCode: 'CA', limitHigh: 50 }),
  S({ gradeName: '优+级', paramCode: 'CA', limitHigh: 150 }),
  S({ gradeName: '优级品', paramCode: 'CA', limitHigh: 200 }),
  S({ gradeName: '一级品', paramCode: 'CA', limitHigh: 220 }),
  S({ gradeName: '合格品', paramCode: 'CA', limitHigh: 250 }),
  S({ gradeName: '电子级', paramCode: 'MEL', notTested: true }),
  S({ gradeName: '医药级', paramCode: 'MEL', limitHigh: 100 }),
  S({ gradeName: '优+级', paramCode: 'MEL', limitHigh: 300 }),
  S({ gradeName: '优级品', paramCode: 'MEL', limitHigh: 600 }),
  S({ gradeName: '一级品', paramCode: 'MEL', limitHigh: 1000 }),
  S({ gradeName: '合格品', paramCode: 'MEL', notTested: true }),
  S({ gradeName: '电子级', paramCode: 'BLK', limitHigh: 2 }),
  S({ gradeName: '医药级', paramCode: 'BLK', limitHigh: 5 }),
  S({ gradeName: '优+级', paramCode: 'BLK', notTested: true }),
  S({ gradeName: '优级品', paramCode: 'BLK', notTested: true }),
  S({ gradeName: '一级品', paramCode: 'BLK', notTested: true }),
  S({ gradeName: '合格品', paramCode: 'BLK', notTested: true }),
];
const IDX = buildSpecIndex(SPECS);
const FULL_PLAN = { DCDA: true, CA: true, MEL: true, BLK: true };
const evalG = (values: Record<string, number>, target = '医药级', plan = FULL_PLAN) =>
  evaluateGrade({ params: PARAMS, specIndex: IDX, plan, values, targetGrade: target, grades: GRADES });

describe('evaluateGrade —— 自动定级引擎', () => {
  it('全部达标 → 电子级（三聚氰胺在电子级为 "/"，不参与判定）', () => {
    const r = evalG({ DCDA: 99.85, CA: 20, MEL: 900, BLK: 1 }, '电子级');
    expect(r.achieved).toBe('电子级');
    expect(r.verdict).toBe('合格');
  });

  it('钙 48ppm 卡住电子级 → 判医药级，并给出卡级项与差距', () => {
    const r = evalG({ DCDA: 99.85, CA: 48, MEL: 90, BLK: 1 }, '医药级');
    expect(r.achieved).toBe('医药级');
    expect(r.verdict).toBe('合格');
    expect(r.blocker?.grade).toBe('电子级');
    expect(r.blocker?.fails[0].name).toBe('钙含量');
    expect(r.blocker?.fails[0].gap).toBe(23); // 48 - 25
  });

  it('降级场景：三聚氰胺 520，目标医药级 → 落到优级品，判定为「降级建议」而非 OOS', () => {
    const r = evalG({ DCDA: 99.71, CA: 138, MEL: 520, BLK: 1 }, '医药级');
    expect(r.achieved).toBe('优级品');
    expect(r.verdict).toBe('降级建议');
    expect(r.verdict).not.toBe('OOS');
  });

  it('真 OOS 场景：双氰胺 99.42 低于合格品最低标准 → OOS', () => {
    const r = evalG({ DCDA: 99.42, CA: 185, MEL: 181, BLK: 1 }, '优+级');
    expect(r.achieved).toBeNull();
    expect(r.verdict).toBe('OOS');
  });

  it('三聚氰胺 1200 超一级品，但合格品对该项为 "/" → 仍可判合格品，不是 OOS', () => {
    const r = evalG({ DCDA: 99.60, CA: 240, MEL: 1200, BLK: 1 }, '优+级');
    expect(r.achieved).toBe('合格品');
    expect(r.verdict).toBe('降级建议');
  });

  it('未勾选抽滤黑渣 → 无法判定电子级 / 医药级（数据不足）', () => {
    const r = evalG({ DCDA: 99.85, CA: 20, MEL: 90 }, '电子级', { DCDA: true, CA: true, MEL: true, BLK: false });
    expect(r.achieved).toBe('优+级');
    expect(r.detail.find((d) => d.grade === '电子级')?.missing.map((m) => m.code)).toContain('BLK');
    expect(r.blocker?.missing.some((m) => m.code === 'BLK')).toBe(true);
  });

  it('无任何结果 → 待检', () => {
    expect(evalG({}).verdict).toBe('待检');
  });
});

/* ---------- 3. TAT ---------- */
describe('computeTat —— 排产', () => {
  const ps = [
    P({ code: 'LOD', direction: 'le', durationH: 4 }),
    P({ code: 'ASH', direction: 'le', durationH: 3 }),
    P({ code: 'CA', direction: 'le', durationH: 0.5 }),
  ];
  it('并行关键路径 = 最长项；串行 = 合计', () => {
    const t = computeTat(ps, { LOD: true, ASH: true, CA: true });
    expect(t.parallelH).toBe(4);
    expect(t.serialH).toBe(7.5);
    expect(t.bottleneck?.code).toBe('LOD');
  });
  it('未勾选的项目不计入', () => {
    expect(computeTat(ps, { CA: true }).parallelH).toBe(0.5);
  });
});

/* ---------- 4. 统计与过程能力 ---------- */
describe('stats / capability', () => {
  const v = [1, 2, 3, 4, 5];
  it('基本统计量', () => {
    const s = stats(v)!;
    expect(s.n).toBe(5);
    expect(s.mean).toBe(3);
    expect(s.median).toBe(3);
    expect(s.range).toBe(4);
    expect(s.sd).toBeCloseTo(1.5811, 3);
  });

  it('单侧上限规格：只有 CPU，没有 Cp', () => {
    const p = P({ code: 'CA', direction: 'le' });
    const cap = capability(p, S({ gradeName: 'g', paramCode: 'CA', limitHigh: 200 }), [100, 110, 105, 95, 108])!;
    expect(cap.kind).toBe('single-upper');
    expect(cap.Cp).toBeUndefined();
    expect(cap.CPU).toBeDefined();
    expect(cap.Cpk).toBe(cap.CPU);
  });

  it('单侧下限规格：只有 CPL', () => {
    const p = P({ code: 'DCDA', direction: 'ge' });
    const cap = capability(p, S({ gradeName: 'g', paramCode: 'DCDA', limitLow: 99.5 }), [99.7, 99.8, 99.75, 99.72, 99.78])!;
    expect(cap.kind).toBe('single-lower');
    expect(cap.Cp).toBeUndefined();
    expect(cap.CPL).toBeDefined();
  });

  it('双侧区间规格：Cp 与 Cpk 均计算', () => {
    const p = P({ code: 'MP', direction: 'range' });
    const cap = capability(p, S({ gradeName: 'g', paramCode: 'MP', limitLow: 209, limitHigh: 212 }),
      [210, 210.5, 210.2, 209.8, 210.4])!;
    expect(cap.kind).toBe('bilateral');
    expect(cap.Cp).toBeDefined();
    expect(cap.Cpk).toBeLessThanOrEqual(cap.Cp!);
  });

  it('规格为「不检测」时不计算过程能力', () => {
    expect(capability(P({ code: 'X', direction: 'le' }), S({ gradeName: 'g', paramCode: 'X', notTested: true }), [1, 2, 3])).toBeNull();
  });
});

/* ---------- 5. SPC ---------- */
describe('imr / nelson —— SPC', () => {
  it('I-MR 控制限公式正确', () => {
    const c = imr([10, 12, 11, 13, 12])!;
    expect(c.CL).toBeCloseTo(11.6, 5);
    const mrBar = (2 + 1 + 2 + 1) / 4;
    expect(c.mrCL).toBeCloseTo(mrBar, 5);
    expect(c.UCL).toBeCloseTo(11.6 + 2.66 * mrBar, 5);
    expect(c.sigma).toBeCloseTo(mrBar / 1.128, 5);
  });

  it('规则3：连续 6 点持续上升被检出', () => {
    const arr = [10, 10.2, 9.9, 10.1, 11, 12, 13, 14, 15, 16];
    const flags = nelson(arr, imr(arr), [3]);
    expect(flags.some((f) => f.rule === 3)).toBe(true);
  });

  it('规则2：连续 9 点位于中心线同侧被检出', () => {
    // 前 9 点均高于中心线（均值 ≈ 10.82），后 4 点低于中心线
    const arr = [12, 12.5, 11.8, 12.2, 12.1, 11.9, 12.3, 12.4, 12.0, 8, 7.5, 8.2, 7.8];
    const flags = nelson(arr, imr(arr), [2]);
    expect(flags.some((f) => f.rule === 2)).toBe(true);
  });

  it('恰好落在中心线上的点不计入"同侧"判定（符合标准做法）', () => {
    const arr = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 1, 9];
    expect(nelson(arr, imr(arr), [2]).length).toBe(0);
  });

  it('稳定过程不应产生大量误报', () => {
    const arr = [10, 10.1, 9.9, 10.05, 9.95, 10.02, 9.98, 10.03];
    expect(nelson(arr, imr(arr), [1]).length).toBe(0);
  });

  it('数据不足时返回 null', () => expect(imr([1])).toBeNull());
});

/* ---------- 6. 相关性 ---------- */
describe('pearson', () => {
  it('完全正相关 r = 1', () => {
    const r = pearson([1, 2, 3, 4], [2, 4, 6, 8])!;
    expect(r.r).toBeCloseTo(1, 6);
    expect(r.slope).toBeCloseTo(2, 6);
  });
  it('完全负相关 r = -1', () => {
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])!.r).toBeCloseTo(-1, 6);
  });
  it('样本不足返回 null', () => expect(pearson([1, 2], [1, 2])).toBeNull());
});

/* ---------- 7. 客户适配 ---------- */
describe('matchCustomer', () => {
  const ps = [
    P({ code: 'DCDA', direction: 'ge', roundDigits: 2, unit: '%', name: '双氰胺含量' }),
    P({ code: 'CA', direction: 'le', roundDigits: 0, unit: 'ppm', name: '钙含量' }),
  ];
  const limits = [
    { paramCode: 'DCDA', limitLow: 99.70, limitHigh: null },
    { paramCode: 'CA', limitLow: null, limitHigh: 200 },
  ];
  it('全部符合', () => {
    expect(matchCustomer(ps, limits, { DCDA: 99.75, CA: 120 }).ok).toBe(true);
  });
  it('钙超限 → 不符合', () => {
    const m = matchCustomer(ps, limits, { DCDA: 99.75, CA: 210 });
    expect(m.ok).toBe(false);
    expect(m.rows.find((r) => r.code === 'CA')!.status).toBe('不符合');
  });
  it('缺项 → 不符合并标记缺项', () => {
    const m = matchCustomer(ps, limits, { DCDA: 99.75 });
    expect(m.ok).toBe(false);
    expect(m.rows.find((r) => r.code === 'CA')!.status).toBe('缺项');
  });
});
