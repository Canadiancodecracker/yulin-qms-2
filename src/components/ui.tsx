/* ============================================================
   基础展示组件（服务端安全，无 'use client'）
   ============================================================ */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_TONE } from '@/lib/constants';

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'grade';

const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-ok-bg text-ok border-[#c3e2ce]',
  warn: 'bg-warn-bg text-warn border-[#f0dcb4]',
  bad: 'bg-bad-bg text-bad border-[#f0c9c6]',
  info: 'bg-pri-soft text-pri border-[#c6dcf1]',
  mute: 'bg-mute-bg text-mute border-line',
  grade: 'bg-[#f0ecfa] text-[#5b3ca8] border-[#d9d0f0]',
};

export function Tag({ children, tone = 'mute' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-block px-[7px] leading-[17px] rounded-[2px] text-[11px] border whitespace-nowrap ${TONE_CLASS[tone]}`}>
      {children}
    </span>
  );
}

export function StatusTag({ status }: { status: string }) {
  return <Tag tone={(STATUS_TONE[status] ?? 'mute') as Tone}>{status}</Tag>;
}

export function GradeTag({ grade }: { grade: string | null | undefined }) {
  if (!grade) return <Tag tone="bad">未定级</Tag>;
  const tone: Tone =
    grade === '电子级' ? 'grade'
    : grade === '医药级' ? 'info'
    : grade === '一级品' || grade === '合格品' ? 'mute'
    : 'ok';
  return <Tag tone={tone}>{grade}</Tag>;
}

export function VerdictTag({ verdict }: { verdict: string }) {
  const tone: Tone =
    verdict === '合格' ? 'ok'
    : verdict === '预警' || verdict === '降级建议' ? 'warn'
    : verdict === '超标' || verdict === 'OOS' ? 'bad'
    : 'mute';
  return <Tag tone={tone}>{verdict}</Tag>;
}

export function Card({ title, right, children, noPad }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; noPad?: boolean;
}) {
  return (
    <div className="card">
      {title && (
        <h4>
          {title}
          {right && <span className="ml-auto font-normal flex items-center gap-1.5">{right}</span>}
        </h4>
      )}
      <div className={noPad ? '' : 'bd'}>{children}</div>
    </div>
  );
}

export function Kpi({ label, value, sub, tone = 'pri' }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: 'pri' | 'ok' | 'warn' | 'bad' | 'mute';
}) {
  const bar = { pri: 'bg-pri', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', mute: 'bg-mute' }[tone];
  return (
    <div className="relative bg-white border border-line rounded-[3px] px-3.5 py-3 overflow-hidden">
      <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${bar}`} />
      <div className="text-[11.5px] text-ink-3">{label}</div>
      <div className="text-[25px] font-semibold tracking-tight tabular-nums leading-tight mt-0.5">{value}</div>
      {sub && <div className="text-[11px] text-ink-3 mt-0.5">{sub}</div>}
    </div>
  );
}

export function Hint({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  const cls = { info: 'hint', warn: 'hint hint-w', bad: 'hint hint-d', ok: 'hint hint-g' }[tone];
  return <div className={cls}>{children}</div>;
}

export function InfoBar({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="grid gap-x-4 gap-y-2.5 px-3.5 py-3 bg-[#fafbfd] border-b border-line-2"
         style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))' }}>
      {items.map(([k, v], i) => (
        <div key={i}>
          <div className="text-[11px] text-ink-3">{k}</div>
          <div className="text-[13px] font-semibold mt-px">{v}</div>
        </div>
      ))}
    </div>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <table className="w-full text-[12px] border-collapse">
      <tbody>
        {rows.map(([k, v], i) => (
          <tr key={i}>
            <td className="text-ink-3 py-[5px] px-2 border-b border-line-2 w-[130px] align-top">{k}</td>
            <td className="py-[5px] px-2 border-b border-line-2">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="flex my-1 mb-3.5">
      {steps.map((s, i) => (
        <div key={s} className={`flex-1 text-center text-[11.5px] relative pt-5 ${
          i === current ? 'text-pri font-semibold' : 'text-ink-3'}`}>
          {i < steps.length - 1 && (
            <span className={`absolute top-[6px] left-1/2 w-full h-0.5 ${i < current ? 'bg-ok' : 'bg-line'}`} />
          )}
          <span className={`absolute top-0 left-1/2 -translate-x-1/2 w-[13px] h-[13px] rounded-full border-2 z-[2] ${
            i < current ? 'bg-ok border-ok'
            : i === current ? 'bg-pri border-pri ring-[3px] ring-pri-soft'
            : 'bg-white border-line'}`} />
          {s}
        </div>
      ))}
    </div>
  );
}

/** 等级阶梯条 —— 自动定级结果可视化 */
export function GradeBar({ detail, achieved }: {
  detail: { grade: string; ok: boolean; fails: unknown[]; missing: unknown[] }[];
  achieved: string | null;
}) {
  return (
    <div className="flex border border-line rounded-[2px] overflow-hidden">
      {detail.map((d) => {
        const isCur = achieved === d.grade;
        const cls = isCur ? 'bg-pri text-white font-bold'
          : d.ok ? 'bg-ok-bg text-ok font-semibold'
          : d.fails.length ? 'bg-[#fbfbfc] text-[#b9c0c9]'
          : 'bg-[#fafbfc] text-ink-3';
        return (
          <div key={d.grade} className={`flex-1 text-center py-1.5 px-0.5 text-[11px] border-r border-line-2 last:border-r-0 ${cls}`}>
            {d.grade}
            <div className="text-[9.5px] mt-px">
              {d.ok ? '✓ 满足' : d.missing.length ? `缺 ${d.missing.length} 项` : `✕ ${d.fails.length} 项不符`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Empty({ children = '暂无数据' }: { children?: ReactNode }) {
  return <div className="py-10 text-center text-ink-3 text-[12.5px]">{children}</div>;
}

export function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2.5 mb-3">
      <h1 className="text-[17px] font-semibold">{title}</h1>
      {sub && <span className="text-[12px] text-ink-3">{sub}</span>}
    </div>
  );
}

export function LinkBtn({ href, children, variant = 'default' }: {
  href: string; children: ReactNode; variant?: 'default' | 'pri' | 'ok' | 'sm';
}) {
  const cls = variant === 'pri' ? 'btn btn-pri btn-sm'
    : variant === 'ok' ? 'btn btn-ok btn-sm' : 'btn btn-sm';
  return <Link href={href} className={cls}>{children}</Link>;
}

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString().slice(0, 10) : '—';
export const fmtDateTime = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString().replace('T', ' ').slice(0, 16) : '—';
