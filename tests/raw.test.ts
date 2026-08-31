/* ============================================================
   原料检测判定 —— 单元测试

   石灰氮（本厂自制）
     有效氮   ≥ 22 %
     游离电石 ≤ 0.3 %
     筛余物   ≤ 5 %（80 目）
   二氧化碳气体
     纯度     ≥ 99 %（常压、室温）

   重点验的是「修约值比较法」：先按规定位数修约，再拿修约值去比标准。
   这一条如果走样，临界批的合格与否就会翻盘。
   ============================================================ */
import { describe, it, expect } from 'vitest';
import {
  judgeRaw, evaluateRaw, rawSpecText, rawMargin, type RawParamRow,
} from '../src/lib/raw-judge';
import { PERMISSIONS, RAW_DISPOSITION, RAW_USABLE, RAW_STATUS, can, type Role } from '../src/lib/constants';

const mk = (o: Partial<RawParamRow> & Pick<RawParamRow, 'code' | 'name' | 'direction'>): RawParamRow => ({
  id: o.code, code: o.code, name: o.name, unit: '%', method: '法', instrument: null,
  direction: o.direction,
  limitLow: o.limitLow ?? null, limitHigh: o.limitHigh ?? null,
  warnLow: o.warnLow ?? null, warnHigh: o.warnHigh ?? null,
  roundDigits: o.roundDigits ?? 2, showDigits: o.showDigits ?? 2,
  note: o.note ?? null, icon: 'flask', order: 1,
});

/* 与 seed 里的标准保持一致 */
const AN = mk({ code: 'AN', name: '有效氮', direction: 'ge', limitLow: 22, warnLow: 22.5, roundDigits: 1, showDigits: 1 });
const FC = mk({ code: 'FC', name: '游离电石', direction: 'le', limitHigh: 0.3, warnHigh: 0.25, roundDigits: 2, showDigits: 2 });
const SR = mk({ code: 'SR', name: '筛余物', direction: 'le', limitHigh: 5, warnHigh: 4, roundDigits: 1, showDigits: 1, note: '80 目' });
const PUR = mk({ code: 'PUR', name: '二氧化碳纯度', direction: 'ge', limitLow: 99, warnLow: 99.3, roundDigits: 1, showDigits: 1 });

const SHD = [AN, FC, SR];

describe('石灰氮 · 有效氮 ≥ 22%', () => {
  it('刚好 22.0 没有超标 —— 标准是"不低于"，等于就达标', () => {
    /* 但它落在内控预警线 22.5 以内，所以系统报「预警」而不是「合格」。
       这正是内控线存在的意义：卡着国标下限的料能用，但要盯着。 */
    expect(judgeRaw(AN, 22.0).verdict).toBe('预警');
    expect(judgeRaw(AN, 22.0).verdict).not.toBe('超标');
  });
  it('22.8 高于内控线 → 干干净净的合格', () => {
    expect(judgeRaw(AN, 22.8).verdict).toBe('合格');
  });
  it('21.9 不合格', () => {
    expect(judgeRaw(AN, 21.9).verdict).toBe('超标');
  });
  it('22.3 在预警区（内控 22.5）—— 仍是合格，但要盯着', () => {
    expect(judgeRaw(AN, 22.3).verdict).toBe('预警');
  });
  it('21.96 修约到一位是 22.0 → 不算超标（修约值比较法，不是拿原始值比）', () => {
    const j = judgeRaw(AN, 21.96);
    expect(j.rounded).toBe(22.0);
    expect(j.verdict).not.toBe('超标');
  });
  it('21.94 修约到一位是 21.9 → 不合格', () => {
    expect(judgeRaw(AN, 21.94).rounded).toBe(21.9);
    expect(judgeRaw(AN, 21.94).verdict).toBe('超标');
  });
  it('21.95 走"五成双"→ 22.0（进到偶数）→ 合格', () => {
    expect(judgeRaw(AN, 21.95).rounded).toBe(22.0);
  });
  it('规格文本给工人看的是 ≥ 22.0 %', () => {
    expect(rawSpecText(AN)).toBe('≥ 22.0 %');
  });
});

describe('石灰氮 · 游离电石 ≤ 0.3%', () => {
  it('0.30 不算超标（等于上限即达标），但已进内控预警区 0.25', () => {
    expect(judgeRaw(FC, 0.3).verdict).toBe('预警');
    expect(judgeRaw(FC, 0.3).verdict).not.toBe('超标');
  });
  it('0.19 低于内控线 → 干干净净的合格', () => {
    expect(judgeRaw(FC, 0.19).verdict).toBe('合格');
  });
  it('0.34 超标 —— 这是水解工序剧烈放热的隐患', () => {
    expect(judgeRaw(FC, 0.34).verdict).toBe('超标');
  });
  it('0.27 进预警区（内控 0.25）', () => {
    expect(judgeRaw(FC, 0.27).verdict).toBe('预警');
  });
  it('0.304 修约到两位是 0.30 → 不算超标', () => {
    expect(judgeRaw(FC, 0.304).rounded).toBe(0.3);
    expect(judgeRaw(FC, 0.304).verdict).not.toBe('超标');
  });
  it('0.306 修约到两位是 0.31 → 超标', () => {
    expect(judgeRaw(FC, 0.306).rounded).toBe(0.31);
    expect(judgeRaw(FC, 0.306).verdict).toBe('超标');
  });
  it('余量方向对：0.20 还剩 0.10 的余量', () => {
    expect(rawMargin(FC, 0.2)).toBeCloseTo(0.1, 6);
  });
  it('超标时余量为负：0.34 → -0.04', () => {
    expect(rawMargin(FC, 0.34)).toBeCloseTo(-0.04, 6);
  });
});

describe('石灰氮 · 筛余物 ≤ 5%（80 目）', () => {
  it('5.0 不算超标（等于上限即达标），5.1 超标', () => {
    expect(judgeRaw(SR, 5.0).verdict).not.toBe('超标');
    expect(judgeRaw(SR, 5.1).verdict).toBe('超标');
  });
  it('3.4 低于内控线 4.0 → 合格', () => {
    expect(judgeRaw(SR, 3.4).verdict).toBe('合格');
  });
  it('4.5 进预警区（内控 4.0）', () => {
    expect(judgeRaw(SR, 4.5).verdict).toBe('预警');
  });
  it('目数写在项目备注里，不塞进标准文本', () => {
    expect(rawSpecText(SR)).toBe('≤ 5.0 %');
    expect(SR.note).toContain('80');
  });
});

describe('二氧化碳气体 · 纯度 ≥ 99%', () => {
  it('99.0 不算超标（等于下限即达标），98.9 不合格', () => {
    expect(judgeRaw(PUR, 99.0).verdict).not.toBe('超标');
    expect(judgeRaw(PUR, 98.9).verdict).toBe('超标');
  });
  it('99.5 高于内控线 99.3 → 合格', () => {
    expect(judgeRaw(PUR, 99.5).verdict).toBe('合格');
  });
  it('99.2 进预警区（内控 99.3）', () => {
    expect(judgeRaw(PUR, 99.2).verdict).toBe('预警');
  });
  it('98.96 修约到一位是 99.0 → 不算超标', () => {
    expect(judgeRaw(PUR, 98.96).rounded).toBe(99.0);
    expect(judgeRaw(PUR, 98.96).verdict).not.toBe('超标');
  });
});

describe('整批判定', () => {
  it('三项全合格 → 合格', () => {
    const ev = evaluateRaw(SHD, { AN: 23.2, FC: 0.19, SR: 3.4 });
    expect(ev.verdict).toBe('合格');
    expect(ev.failed).toHaveLength(0);
    expect(ev.done).toBe(3);
  });
  it('任何一项超标 → 整批不合格', () => {
    const ev = evaluateRaw(SHD, { AN: 23.2, FC: 0.34, SR: 3.4 });
    expect(ev.verdict).toBe('不合格');
    expect(ev.failed.map((f) => f.param.code)).toEqual(['FC']);
  });
  it('有项目没测 → 不下结论，停在待检', () => {
    const ev = evaluateRaw(SHD, { AN: 23.2, FC: 0.19 });
    expect(ev.verdict).toBe('待检');
    expect(ev.missing.map((m) => m.param.code)).toEqual(['SR']);
    expect(ev.done).toBe(2);
    expect(ev.total).toBe(3);
  });
  it('预警不影响整批合格结论，只挂黄灯提醒', () => {
    const ev = evaluateRaw(SHD, { AN: 22.3, FC: 0.19, SR: 3.4 });
    expect(ev.verdict).toBe('合格');
    expect(ev.warned.map((w) => w.param.code)).toEqual(['AN']);
    expect(ev.failed).toHaveLength(0);
  });
  it('卡在标准线上的料整批仍判合格 —— 内控预警不是不合格', () => {
    const ev = evaluateRaw(SHD, { AN: 22.0, FC: 0.30, SR: 5.0 });
    expect(ev.verdict).toBe('合格');
    expect(ev.warned).toHaveLength(3);
  });
  it('超标项优先于缺项 —— 已经确定不合格就不必等测完', () => {
    const ev = evaluateRaw(SHD, { FC: 0.34 });
    expect(ev.verdict).toBe('不合格');
  });
  it('空值、空字符串、非数字一律当作未测，不当成 0', () => {
    const ev = evaluateRaw(SHD, { AN: null, FC: undefined, SR: NaN });
    expect(ev.verdict).toBe('待检');
    expect(ev.done).toBe(0);
    /* 关键：不能把 null 判成 0 从而"合格"（0 ≤ 5）或"超标"（0 < 22） */
    expect(ev.failed).toHaveLength(0);
  });
  it('二氧化碳只有一项，测完即出结论', () => {
    expect(evaluateRaw([PUR], { PUR: 99.5 }).verdict).toBe('合格');
    expect(evaluateRaw([PUR], { PUR: 98.8 }).verdict).toBe('不合格');
    expect(evaluateRaw([PUR], {}).verdict).toBe('待检');
  });
});

describe('原料处置与流程', () => {
  it('处置只有四种，不合格的料没有"直接放行"这一项', () => {
    expect([...RAW_DISPOSITION]).toEqual(['准用', '让步使用', '退库处理', '报废']);
  });
  it('只有准用和让步使用算"还能投产"', () => {
    expect(RAW_USABLE).toContain('准用');
    expect(RAW_USABLE).toContain('让步使用');
    expect(RAW_USABLE).not.toContain('退库处理');
    expect(RAW_USABLE).not.toContain('报废');
  });
  it('状态流转里没有"删除"', () => {
    expect(RAW_STATUS as readonly string[]).not.toContain('删除');
  });
});

describe('原料检测的岗位权限', () => {
  it('化验员能建记录、能录入，但不能审核', () => {
    const R: Role = '化验员';
    expect(can(R, 'rawNew')).toBe(true);
    expect(can(R, 'rawEntry')).toBe(true);
    expect(can(R, 'rawReview')).toBe(false);
  });
  it('化验室主任和 QC&QA 经理能审核', () => {
    expect(can('化验室主任', 'rawReview')).toBe(true);
    expect(can('QC&QA经理', 'rawReview')).toBe(true);
  });
  it('销售人员和系统管理员碰不到原料检测', () => {
    for (const r of ['销售人员', '系统管理员'] as Role[]) {
      for (const p of ['rawView', 'rawEntry', 'rawReview', 'rawNew'] as const) {
        expect(can(r, p), `${r}-${p}`).toBe(false);
      }
    }
  });
  it('能审核的人必然也能查看', () => {
    for (const r of Object.keys(PERMISSIONS) as Role[]) {
      if (can(r, 'rawReview')) expect(can(r, 'rawView'), r).toBe(true);
    }
  });
});
