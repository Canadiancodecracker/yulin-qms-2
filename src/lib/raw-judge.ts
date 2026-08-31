/* ============================================================
   原料检测 —— 判定逻辑（纯函数，可单测）

   判定沿用成品那一套 GB/T 8170 修约值比较法（engine.ts 的 judge），
   做法是把 RawParam 适配成 ParamDef / SpecDef 再喂进去。
   这样「先修约、后比较」的规则全厂只有一份实现，不会两处走样。

   本文件不碰数据库、不引 server-only，便于单元测试直接调用。
   ============================================================ */

import { judge, roundGB, type ParamDef, type SpecDef, type JudgeResult } from './engine';
import type { ItemVerdict } from './constants';

/* ------------------------------------------------------------
   适配层
   ------------------------------------------------------------ */
export interface RawParamRow {
  id: string; code: string; name: string; unit: string; method: string;
  instrument: string | null; direction: string;
  limitLow: number | null; limitHigh: number | null;
  warnLow: number | null; warnHigh: number | null;
  roundDigits: number; showDigits: number;
  note: string | null; icon: string; order: number;
}

export function toParamDef(p: RawParamRow): ParamDef {
  return {
    code: p.code, no: p.order, name: p.name, nameEn: '', unit: p.unit,
    direction: p.direction as ParamDef['direction'],
    method: p.method, instrument: p.instrument ?? '',
    durationH: 0, roundDigits: p.roundDigits, showDigits: p.showDigits,
    isBase: true, isMust: true, showOnCoa: false, inTrend: true,
  };
}

export function toSpecDef(p: RawParamRow): SpecDef {
  return {
    gradeName: '原料标准', paramCode: p.code,
    limitLow: p.limitLow, limitHigh: p.limitHigh, textValue: null,
    warnLow: p.warnLow, warnHigh: p.warnHigh, notTested: false,
  };
}

/** 单项判定 —— 与成品同一套修约比较逻辑 */
export function judgeRaw(p: RawParamRow, value: number | null | undefined): JudgeResult {
  return judge(toParamDef(p), value ?? null, toSpecDef(p));
}

/** 规格文本：≥22.0 / ≤0.30 —— 界面上直接给工人看的那一行 */
export function rawSpecText(p: RawParamRow): string {
  const d = p.showDigits;
  if (p.direction === 'ge') return `≥ ${(p.limitLow ?? 0).toFixed(d)} ${p.unit}`;
  return `≤ ${(p.limitHigh ?? 0).toFixed(d)} ${p.unit}`;
}

/** 距离标准还差多少 —— 让操作工一眼看出"还有多少余量" */
export function rawMargin(p: RawParamRow, value: number | null | undefined): number | null {
  if (value === null || value === undefined || !isFinite(value)) return null;
  const rv = roundGB(value, p.roundDigits);
  if (p.direction === 'ge') return p.limitLow === null ? null : Number((rv - p.limitLow).toFixed(p.roundDigits));
  return p.limitHigh === null ? null : Number((p.limitHigh - rv).toFixed(p.roundDigits));
}

/* ------------------------------------------------------------
   整批判定
   ------------------------------------------------------------
   规则朴素但要说清楚：
     · 任何一项超标            → 不合格
     · 有项目没测              → 数据不全，不下结论
     · 有项目落在预警区间      → 仍是合格，但界面挂黄灯提醒
   原料不定等级，所以没有"降级"这条路 —— 要么能用，要么不能用。
   ------------------------------------------------------------ */
export interface RawItemEval {
  param: RawParamRow;
  value: number | null;
  rounded: number | null;
  verdict: ItemVerdict;
  margin: number | null;
  spec: string;
}

export interface RawEvaluation {
  items: RawItemEval[];
  verdict: '合格' | '不合格' | '待检';
  failed: RawItemEval[];
  warned: RawItemEval[];
  missing: RawItemEval[];
  /** 已测项目数 / 应测项目数 —— 界面上画进度条 */
  done: number;
  total: number;
}

export function evaluateRaw(
  params: RawParamRow[],
  values: Record<string, number | null | undefined>,
): RawEvaluation {
  const items: RawItemEval[] = params.map((p) => {
    const v = values[p.code];
    const val = v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v);
    const j = judgeRaw(p, val);
    return {
      param: p,
      value: val,
      rounded: j.rounded ?? null,
      verdict: j.verdict,
      margin: rawMargin(p, val),
      spec: rawSpecText(p),
    };
  });

  const failed = items.filter((i) => i.verdict === '超标');
  const warned = items.filter((i) => i.verdict === '预警');
  const missing = items.filter((i) => i.verdict === '待检');

  const verdict: RawEvaluation['verdict'] =
    failed.length ? '不合格' : missing.length ? '待检' : '合格';

  return {
    items, verdict, failed, warned, missing,
    done: items.length - missing.length,
    total: items.length,
  };
}

