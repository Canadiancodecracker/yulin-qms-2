/* ============================================================
   综合质量回顾与管理报告 —— 时间周期计算（纯函数，客户端/服务端共用）
   支持：日报（Daily）/ 周报（Weekly，周一~周日）/ 月报（Monthly）/ 年报（Yearly，APQR）
   ============================================================ */

export type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface ResolvedPeriod {
  mode: PeriodMode;
  /** 标准化后的查询值：YYYY-MM-DD / YYYY-Www / YYYY-MM / YYYY */
  value: string;
  /** 报告标题用的中文周期标签 */
  label: string;
  /** 起止日期字符串 YYYY-MM-DD ~ YYYY-MM-DD */
  rangeText: string;
  /** 环比/同比标签 */
  compareKind: '环比' | '同比';
  compareLabel: string;
  prevLabel: string;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function localTodayYmd(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function utcStart(y: number, m1: number, d: number): Date {
  return new Date(Date.UTC(y, m1 - 1, d, 0, 0, 0, 0));
}

export function utcEnd(y: number, m1: number, d: number): Date {
  return new Date(Date.UTC(y, m1 - 1, d, 23, 59, 59, 999));
}

export function toUtcYmd(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** 计算某日期（UTC YYYY-MM-DD）所属 ISO 周（周一为一周第一天） */
export function dateToIsoWeek(ymd: string): { year: number; week: number; value: string } {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum); // Thursday of same ISO week
  const isoYear = dt.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: isoYear, week, value: `${isoYear}-W${pad2(week)}` };
}

/** 根据 ISO 周（YYYY-Www）计算周一与周日（UTC） */
export function isoWeekRange(year: number, week: number): { monday: Date; sunday: Date } {
  // Jan 4 is always in ISO week 1
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4.getTime() - (jan4Day - 1) * 86400000);
  const monday = new Date(week1Monday.getTime() + (week - 1) * 7 * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  sunday.setUTCHours(23, 59, 59, 999);
  return { monday, sunday };
}

export function defaultValueFor(mode: PeriodMode, now = new Date()): string {
  const today = localTodayYmd(now);
  if (mode === 'daily') return today;
  if (mode === 'weekly') return dateToIsoWeek(today).value;
  if (mode === 'monthly') return today.slice(0, 7);
  return today.slice(0, 4);
}

export function isValidPeriodMode(v: string | undefined): v is PeriodMode {
  return v === 'daily' || v === 'weekly' || v === 'monthly' || v === 'yearly';
}

export function resolvePeriod(
  rawMode?: string,
  rawValue?: string,
  now = new Date(),
): ResolvedPeriod {
  const mode: PeriodMode = isValidPeriodMode(rawMode) ? rawMode : 'monthly';
  const today = localTodayYmd(now);

  if (mode === 'daily') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawValue ?? '');
    const ymd = m ? m[0] : today;
    const [y, mo, d] = ymd.split('-').map(Number);
    const start = utcStart(y, mo, d);
    const end = utcEnd(y, mo, d);
    const prevStart = new Date(start.getTime() - 86400000);
    const prevEnd = new Date(end.getTime() - 86400000);
    const prevYmd = toUtcYmd(prevStart);
    return {
      mode,
      value: ymd,
      label: `${y}年${mo}月${d}日 质量日报`,
      rangeText: ymd,
      compareKind: '环比',
      compareLabel: '较昨日',
      prevLabel: prevYmd,
      start,
      end,
      prevStart,
      prevEnd,
    };
  }

  if (mode === 'weekly') {
    let year: number;
    let week: number;
    const wm = /^(\d{4})-W(\d{2})$/.exec(rawValue ?? '');
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawValue ?? '');
    if (wm) {
      year = Number(wm[1]);
      week = Math.max(1, Math.min(53, Number(wm[2])));
    } else if (dm) {
      const iso = dateToIsoWeek(dm[0]);
      year = iso.year;
      week = iso.week;
    } else {
      const iso = dateToIsoWeek(today);
      year = iso.year;
      week = iso.week;
    }
    const { monday, sunday } = isoWeekRange(year, week);
    const prevStart = new Date(monday.getTime() - 7 * 86400000);
    const prevEnd = new Date(sunday.getTime() - 7 * 86400000);
    const startStr = toUtcYmd(monday);
    const endStr = toUtcYmd(sunday);
    const prevIso = dateToIsoWeek(toUtcYmd(prevStart));
    return {
      mode,
      value: `${year}-W${pad2(week)}`,
      label: `${year}年第${week}周 质量周报`,
      rangeText: `${startStr} ~ ${endStr}`,
      compareKind: '环比',
      compareLabel: '较上周',
      prevLabel: `${prevIso.year}年第${prevIso.week}周`,
      start: monday,
      end: sunday,
      prevStart,
      prevEnd,
    };
  }

  if (mode === 'monthly') {
    const mm = /^(\d{4})-(\d{2})$/.exec(rawValue ?? '');
    const ym = mm ? mm[0] : today.slice(0, 7);
    const [y, mo] = ym.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const start = utcStart(y, mo, 1);
    const end = utcEnd(y, mo, lastDay);

    const prevY = mo === 1 ? y - 1 : y;
    const prevMo = mo === 1 ? 12 : mo - 1;
    const prevLast = new Date(Date.UTC(prevY, prevMo, 0)).getUTCDate();
    const prevStart = utcStart(prevY, prevMo, 1);
    const prevEnd = utcEnd(prevY, prevMo, prevLast);

    return {
      mode,
      value: `${y}-${pad2(mo)}`,
      label: `${y}年${mo}月 质量月报`,
      rangeText: `${toUtcYmd(start)} ~ ${toUtcYmd(end)}`,
      compareKind: '环比',
      compareLabel: '较上月',
      prevLabel: `${prevY}年${prevMo}月`,
      start,
      end,
      prevStart,
      prevEnd,
    };
  }

  // yearly (APQR)
  const ym = /^(\d{4})$/.exec(rawValue ?? '');
  const y = ym ? Number(ym[1]) : Number(today.slice(0, 4));
  const start = utcStart(y, 1, 1);
  const end = utcEnd(y, 12, 31);
  const prevStart = utcStart(y - 1, 1, 1);
  const prevEnd = utcEnd(y - 1, 12, 31);
  return {
    mode: 'yearly',
    value: String(y),
    label: `${y}年度产品质量回顾报告（APQR）`,
    rangeText: `${y}-01-01 ~ ${y}-12-31`,
    compareKind: '同比',
    compareLabel: '较上年',
    prevLabel: `${y - 1}年`,
    start,
    end,
    prevStart,
    prevEnd,
  };
}

/** 计算同比/环比差值字符串 */
export function formatDelta(
  cur: number | null,
  prev: number | null,
  unit: string,
  digits = 1,
): { text: string; diff: number | null } {
  if (cur === null || prev === null) return { text: '上期无数据', diff: null };
  const diff = cur - prev;
  if (Math.abs(diff) < 10 ** -(digits + 2)) return { text: `持平 (0${unit})`, diff: 0 };
  const sign = diff > 0 ? '+' : '';
  return { text: `${sign}${diff.toFixed(digits)}${unit}`, diff };
}
