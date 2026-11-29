'use client';
/* ============================================================
   综合质量回顾与管理报告 —— 交互控件
   - 周期切换器（日报 / 周报 / 月报 / 年报）+ 日期选择 + 上一期/下一期
   - 打印 / 导出 PDF（A4 排版）+ 导出 Excel/CSV（底层批次汇总表）
   ============================================================ */
import { useRouter, usePathname } from 'next/navigation';
import {
  defaultValueFor,
  dateToIsoWeek,
  toUtcYmd,
  type PeriodMode,
} from '@/lib/report-period';
import type { BatchExportRow } from '@/lib/quality-report';

const MODES: { mode: PeriodMode; label: string; hint: string }[] = [
  { mode: 'daily', label: '日报', hint: '按单日统计' },
  { mode: 'weekly', label: '周报', hint: '周一至周日' },
  { mode: 'monthly', label: '月报', hint: '按自然月统计' },
  { mode: 'yearly', label: '年报 (APQR)', hint: '年度产品质量回顾' },
];

function shiftDateYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return toUtcYmd(dt);
}

function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function PeriodControls({
  mode,
  value,
  rangeText,
  weekMondayYmd,
}: {
  mode: PeriodMode;
  value: string;
  rangeText: string;
  weekMondayYmd: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const go = (nextMode: PeriodMode, nextValue?: string) => {
    const v = nextValue ?? defaultValueFor(nextMode);
    const q = new URLSearchParams({ mode: nextMode, value: v });
    router.push(`${pathname}?${q.toString()}`);
  };

  const step = (dir: -1 | 1) => {
    if (mode === 'daily') {
      go('daily', shiftDateYmd(value, dir));
    } else if (mode === 'weekly') {
      const shiftedMonday = shiftDateYmd(weekMondayYmd, dir * 7);
      go('weekly', dateToIsoWeek(shiftedMonday).value);
    } else if (mode === 'monthly') {
      go('monthly', shiftMonthYm(value, dir));
    } else {
      go('yearly', String(Number(value) + dir));
    }
  };

  const curYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(curYear - 3 + i));
  if (!yearOptions.includes(value) && mode === 'yearly') {
    yearOptions.push(value);
    yearOptions.sort();
  }

  return (
    <div className="noprint bg-white border border-line rounded-[3px] px-3.5 py-2.5 mb-3.5 flex flex-wrap items-center gap-3">
      {/* 分段切换：日报 / 周报 / 月报 / 年报 */}
      <div className="inline-flex border border-line rounded-[3px] overflow-hidden bg-[#f7f9fb]">
        {MODES.map((m) => {
          const active = mode === m.mode;
          return (
            <button
              key={m.mode}
              type="button"
              title={m.hint}
              onClick={() => go(m.mode)}
              className={`px-3 py-1.5 text-[12px] border-r border-line last:border-r-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-pri text-white font-semibold'
                  : 'text-ink-2 hover:bg-white hover:text-ink'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* 日期选择器 + 上一期 / 本期 / 下一期 */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => step(-1)}
          title="上一周期"
        >
          ‹ 上期
        </button>

        {mode === 'daily' && (
          <input
            type="date"
            aria-label="选择日期"
            className="fi fi-sm w-auto font-mono"
            value={value}
            onChange={(e) => e.target.value && go('daily', e.target.value)}
          />
        )}

        {mode === 'weekly' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="选择周内日期"
              title="选择任意日期将自动定位到该周（周一至周日）"
              className="fi fi-sm w-auto font-mono"
              value={weekMondayYmd}
              onChange={(e) => {
                if (e.target.value) {
                  go('weekly', dateToIsoWeek(e.target.value).value);
                }
              }}
            />
            <span className="text-[11.5px] text-ink-3 font-mono hidden sm:inline">
              {value}（{rangeText}）
            </span>
          </div>
        )}

        {mode === 'monthly' && (
          <input
            type="month"
            aria-label="选择月份"
            className="fi fi-sm w-auto font-mono"
            value={value}
            onChange={(e) => e.target.value && go('monthly', e.target.value)}
          />
        )}

        {mode === 'yearly' && (
          <select
            aria-label="选择年份"
            className="fi fi-sm w-auto font-mono"
            value={value}
            onChange={(e) => go('yearly', e.target.value)}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => step(1)}
          title="下一周期"
        >
          下期 ›
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => go(mode, defaultValueFor(mode))}
        >
          {mode === 'daily' ? '今天' : mode === 'weekly' ? '本周' : mode === 'monthly' ? '本月' : '今年'}
        </button>
      </div>

      <div className="ml-auto text-[11.5px] text-ink-3 font-mono">
        统计区间：{rangeText}
      </div>
    </div>
  );
}

export function ReportExportBar({
  periodValue,
  periodLabel,
  batchRows,
}: {
  periodValue: string;
  periodLabel: string;
  batchRows: BatchExportRow[];
}) {
  const exportCsv = () => {
    const header = [
      '批次号', '生产日期', '车间', '班次', '产量(吨)',
      '目标等级', '系统定级', '最终放行等级', '批次状态', '判定结论',
      '双氰胺含量(%)', '钙含量(ppm)', '三聚氰胺(ppm)', '加热减量(%)',
    ];
    const lines = [
      header,
      ...batchRows.map((r) => [
        r.code,
        r.prodDate,
        r.workshop,
        `${r.shift}班`,
        r.quantityTon.toFixed(1),
        r.targetGrade,
        r.achievedGrade,
        r.finalGrade,
        r.status,
        r.verdict,
        r.dcda !== null ? r.dcda.toFixed(3) : '',
        r.ca !== null ? String(Math.round(r.ca)) : '',
        r.mel !== null ? String(Math.round(r.mel)) : '',
        r.lod !== null ? r.lod.toFixed(3) : '',
      ]),
    ];
    const csv = lines
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `综合质量回顾报告_${periodValue}_批次明细.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="noprint flex items-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        onClick={exportCsv}
        disabled={batchRows.length === 0}
        title={`导出 ${periodLabel} 底层批次汇总表（Excel 兼容 UTF-8 CSV）`}
      >
        导出 Excel/CSV ({batchRows.length} 批)
      </button>
      <button
        type="button"
        className="btn btn-pri btn-sm"
        onClick={() => window.print()}
      >
        打印 / 导出 PDF
      </button>
    </div>
  );
}
