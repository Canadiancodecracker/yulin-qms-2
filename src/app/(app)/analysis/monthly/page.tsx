import { requirePermission } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getParams, getReportValuesBulk, evaluateBatches } from '@/lib/queries';
import { stats } from '@/lib/engine';
import { Card, PageTitle, GradeTag, Tag } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function MonthlyPage() {
  await requirePermission('trend');
  const params = await getParams();
  const batches = await prisma.batch.findMany({ orderBy: { prodDate: 'asc' } });
  const values = await getReportValuesBulk(batches.map((b) => b.id));
  const evals = await evaluateBatches(batches, params);

  const months: Record<string, typeof batches> = {};
  for (const b of batches) {
    const k = b.prodDate.toISOString().slice(0, 7);
    (months[k] ??= []).push(b);
  }
  const keys = Object.keys(months).sort();
  const meanOf = (bs: typeof batches, code: string) => {
    const st = stats(bs.map((b) => values[b.id]?.[code]).filter((v): v is number => typeof v === 'number'));
    return st?.mean ?? null;
  };

  return (
    <>
      <PageTitle title="成品月度统计" sub="按生产月份汇总质量指标" />
      <Card title="月度质量汇总" noPad>
        <TableTools tableId="tb-month" filename="月度统计" />
        <div className="tbwrap">
          <table className="tb" id="tb-month">
            <thead><tr>
              <th>月份</th><th className="num">批次数</th><th className="num">产量(吨)</th><th className="num">已放行</th>
              <th className="num">一次达标率</th><th className="num">降级</th><th className="num">OOS</th>
              <th className="num">双氰胺均值</th><th className="num">钙均值</th><th className="num">三聚氰胺均值</th>
              <th className="num">加热减量均值</th><th>主要等级</th>
            </tr></thead>
            <tbody>
              {keys.map((k) => {
                const bs = months[k];
                const tested = bs.filter((b) => evals[b.id]?.verdict !== '待检');
                const ok = tested.filter((b) => evals[b.id]?.verdict === '合格').length;
                const dn = tested.filter((b) => evals[b.id]?.verdict === '降级建议').length;
                const oo = tested.filter((b) => evals[b.id]?.verdict === 'OOS').length;
                const gc: Record<string, number> = {};
                for (const b of tested) { const g = evals[b.id].achieved; if (g) gc[g] = (gc[g] ?? 0) + 1; }
                const top = Object.keys(gc).sort((a, b) => gc[b] - gc[a])[0];
                const f = (v: number | null, d: number) => (v === null ? '—' : v.toFixed(d));
                return (
                  <tr key={k}>
                    <td className="font-mono"><b>{k}</b></td>
                    <td className="num">{bs.length}</td>
                    <td className="num">{bs.reduce((s, b) => s + b.quantityTon, 0).toFixed(1)}</td>
                    <td className="num">{bs.filter((b) => b.status === '已放行').length}</td>
                    <td className="num">{tested.length ? `${((ok / tested.length) * 100).toFixed(1)}%` : '—'}</td>
                    <td className="num">{dn}</td>
                    <td className="num">{oo ? <Tag tone="bad">{oo}</Tag> : '0'}</td>
                    <td className="num">{f(meanOf(bs, 'DCDA'), 3)}</td>
                    <td className="num">{f(meanOf(bs, 'CA'), 0)}</td>
                    <td className="num">{f(meanOf(bs, 'MEL'), 0)}</td>
                    <td className="num">{f(meanOf(bs, 'LOD'), 3)}</td>
                    <td>{top ? <>< GradeTag grade={top} /> ×{gc[top]}</> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="月度批次数">
          <BarChart height={230} digits={0}
            data={keys.map((k) => ({ x: k, y: months[k].length, label: String(months[k].length) }))} />
        </Card>
        <Card title="月度一次达标率 (%)">
          <BarChart height={230} digits={1}
            data={keys.map((k) => {
              const tested = months[k].filter((b) => evals[b.id]?.verdict !== '待检');
              const ok = tested.filter((b) => evals[b.id]?.verdict === '合格').length;
              const v = tested.length ? (ok / tested.length) * 100 : 0;
              return { x: k, y: v, label: `${v.toFixed(1)}%`, color: v >= 90 ? '#2f7d4f' : v >= 75 ? '#a76a00' : '#b3261e' };
            })} />
        </Card>
      </div>
    </>
  );
}
