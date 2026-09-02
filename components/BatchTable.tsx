import Link from 'next/link';
import { Tag, GradeTag, StatusTag, VerdictTag, Empty, fmtDate, fmtDateTime } from './ui';
import type { GradeEvaluation } from '@/lib/engine';

export interface BatchRow {
  id: string; code: string; targetGrade: string; finalGrade: string | null;
  status: string; prodDate: Date; workshop: string; shift: string; team: string;
  quantityTon: number; submittedAt: Date | null;
  submittedBy?: { name: string } | null;
  reviewedBy?: { name: string } | null;
  releasedBy?: { name: string } | null;
  samples?: { code: string; type: string }[];
}

export type Column =
  | 'sample' | 'target' | 'system' | 'verdict' | 'status' | 'analyst' | 'reviewer' | 'releaser'
  | 'prodDate' | 'workshop' | 'shift' | 'qty' | 'submittedAt' | 'blocker' | 'planCount';

const HEAD: Record<Column, string> = {
  sample: '样品编号', target: '目标等级', system: '系统判级', verdict: '结论', status: '状态',
  analyst: '化验员', reviewer: '审核人', releaser: '放行人', prodDate: '生产日期',
  workshop: '车间', shift: '班次', qty: '数量(吨)', submittedAt: '提交时间',
  blocker: '异常 / 卡级项', planCount: '检验项',
};

export function BatchTable({
  rows, evals, columns, tableId, planCounts, actions,
}: {
  rows: BatchRow[];
  evals: Record<string, GradeEvaluation>;
  columns: Column[];
  tableId?: string;
  planCounts?: Record<string, number>;
  actions?: (row: BatchRow, ev: GradeEvaluation) => React.ReactNode;
}) {
  if (!rows.length) return <Empty>该条件下没有批次</Empty>;

  return (
    <div className="tbwrap">
      <table className="tb" id={tableId}>
        <thead>
          <tr>
            <th>批号</th>
            {columns.map((c) => <th key={c} className={c === 'qty' ? 'num' : ''}>{HEAD[c]}</th>)}
            {actions && <th>操作</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => {
            const ev = evals[b.id];
            const sample = b.samples?.find((s) => s.type === '待检样') ?? b.samples?.[0];
            return (
              <tr key={b.id}>
                <td className="font-mono">
                  <Link href={`/batches/${b.code}`} className="text-pri hover:underline">{b.code}</Link>
                </td>
                {columns.map((c) => {
                  switch (c) {
                    case 'sample': return <td key={c} className="font-mono">{sample?.code ?? '—'}</td>;
                    case 'target': return <td key={c}><GradeTag grade={b.targetGrade} /></td>;
                    case 'system': return (
                      <td key={c}>
                        {ev?.verdict === '待检' ? <Tag tone="mute">检验中</Tag> : <GradeTag grade={b.finalGrade ?? ev?.achieved} />}
                      </td>
                    );
                    case 'verdict': return <td key={c}>{ev ? <VerdictTag verdict={ev.verdict} /> : '—'}</td>;
                    case 'status': return <td key={c}><StatusTag status={b.status} /></td>;
                    case 'analyst': return <td key={c}>{b.submittedBy?.name ?? '—'}</td>;
                    case 'reviewer': return <td key={c}>{b.reviewedBy?.name ?? '—'}</td>;
                    case 'releaser': return <td key={c}>{b.releasedBy?.name ?? '—'}</td>;
                    case 'prodDate': return <td key={c} className="font-mono">{fmtDate(b.prodDate)}</td>;
                    case 'workshop': return <td key={c}>{b.workshop}</td>;
                    case 'shift': return <td key={c}>{b.shift}班 · {b.team}</td>;
                    case 'qty': return <td key={c} className="num">{b.quantityTon}</td>;
                    case 'submittedAt': return <td key={c} className="font-mono text-[11.5px]">{fmtDateTime(b.submittedAt)}</td>;
                    case 'planCount': return <td key={c} className="num">{planCounts?.[b.id] ?? '—'}/13</td>;
                    case 'blocker': return (
                      <td key={c} className="text-[11.5px]">
                        {ev?.blocker?.fails.length
                          ? ev.blocker.fails.map((f) => `${f.name} ${f.value}${f.unit}`).join('；')
                          : ev?.warns.length
                            ? `${ev.warns.map((w) => w.name).join('、')}（预警）`
                            : '—'}
                      </td>
                    );
                    default: return <td key={c}>—</td>;
                  }
                })}
                {actions && <td className="whitespace-nowrap">{actions(b, ev)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
