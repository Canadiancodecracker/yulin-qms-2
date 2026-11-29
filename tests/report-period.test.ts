import { describe, it, expect } from 'vitest';
import { resolvePeriod, dateToIsoWeek, formatDelta, toUtcYmd } from '../src/lib/report-period';

describe('综合质量回顾报告周期计算', () => {
  const fixedNow = new Date(2026, 10, 28, 10, 0, 0); // 2026-11-28 (Saturday)

  it('日报默认取今日，环比昨日', () => {
    const p = resolvePeriod('daily', undefined, fixedNow);
    expect(p.mode).toBe('daily');
    expect(p.value).toBe('2026-11-28');
    expect(toUtcYmd(p.start)).toBe('2026-11-28');
    expect(toUtcYmd(p.end)).toBe('2026-11-28');
    expect(toUtcYmd(p.prevStart)).toBe('2026-11-27');
    expect(p.compareKind).toBe('环比');
  });

  it('周报按周一至周日计算，环比上周', () => {
    const p = resolvePeriod('weekly', undefined, fixedNow);
    expect(p.mode).toBe('weekly');
    expect(p.value).toBe(dateToIsoWeek('2026-11-28').value);
    expect(toUtcYmd(p.start)).toBe('2026-11-23'); // Monday
    expect(toUtcYmd(p.end)).toBe('2026-11-29');   // Sunday
    expect(toUtcYmd(p.prevStart)).toBe('2026-11-16');
    expect(toUtcYmd(p.prevEnd)).toBe('2026-11-22');
    expect(p.compareKind).toBe('环比');
  });

  it('月报按自然月首尾计算，支持跨年环比', () => {
    const p = resolvePeriod('monthly', '2026-01', fixedNow);
    expect(toUtcYmd(p.start)).toBe('2026-01-01');
    expect(toUtcYmd(p.end)).toBe('2026-01-31');
    expect(toUtcYmd(p.prevStart)).toBe('2025-12-01');
    expect(toUtcYmd(p.prevEnd)).toBe('2025-12-31');
  });

  it('年报（APQR）按自然年计算，同比上年', () => {
    const p = resolvePeriod('yearly', '2026', fixedNow);
    expect(toUtcYmd(p.start)).toBe('2026-01-01');
    expect(toUtcYmd(p.end)).toBe('2026-12-31');
    expect(toUtcYmd(p.prevStart)).toBe('2025-01-01');
    expect(toUtcYmd(p.prevEnd)).toBe('2025-12-31');
    expect(p.compareKind).toBe('同比');
    expect(p.label).toContain('APQR');
  });

  it('同比/环比差值格式化正确', () => {
    expect(formatDelta(95.5, 92.0, 'pp', 1)).toEqual({ text: '+3.5pp', diff: 3.5 });
    expect(formatDelta(2, 5, ' 批', 0)).toEqual({ text: '-3 批', diff: -3 });
    expect(formatDelta(90, null, 'pp', 1)).toEqual({ text: '上期无数据', diff: null });
  });
});
