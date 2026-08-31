import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { getParams, getReportValuesBulk } from '@/lib/queries';
import { matchCustomer } from '@/lib/engine';
import { Card, PageTitle, Tag, GradeTag, Hint } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function CustomerSpecs() {
  await requirePermission('specView');
  const [params, customers, released] = await Promise.all([
    getParams(),
    prisma.customer.findMany({ include: { limits: true }, orderBy: { code: 'asc' } }),
    prisma.batch.findMany({ where: { status: '已放行' }, orderBy: { prodDate: 'desc' } }),
  ]);
  const values = await getReportValuesBulk(released.map((b) => b.id));
  const limitText = (l: { paramCode: string; limitLow: number | null; limitHigh: number | null }) => {
    const p = params.find((x) => x.code === l.paramCode);
    return `${p?.name ?? l.paramCode} ${l.limitLow !== null ? `≥${l.limitLow}` : `≤${l.limitHigh}`}${p?.unit ?? ''}`;
  };

  return (
    <>
      <PageTitle title="客户专用规格" sub="客户 + 产品 + 等级 + 规格版本 四维绑定" />
      <Hint>同一批次可同时比对多个客户规格；也可反向按客户查询「哪些批次可发货」。</Hint>

      <Card title="客户规格清单" noPad>
        <table className="tb">
          <thead><tr><th>客户编号</th><th>客户名称</th><th>要求等级</th><th>客户规格版本</th>
            <th>专用限值</th><th className="num">当前可供货批次</th><th>操作</th></tr></thead>
          <tbody>
            {customers.map((c) => {
              const okN = released.filter((b) => matchCustomer(params, c.limits, values[b.id] ?? {}).ok).length;
              return (
                <tr key={c.id}>
                  <td className="font-mono">{c.code}</td>
                  <td><b>{c.name}</b></td>
                  <td><GradeTag grade={c.requiredGrade} /></td>
                  <td className="font-mono">{c.specVersion}</td>
                  <td className="text-[11.5px]">{c.limits.map(limitText).join('；')}</td>
                  <td className="num"><b>{okN}</b> / {released.length}</td>
                  <td><Link href={`/sales/match?c=${c.code}`} className="btn btn-sm">适配分析</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card title="客户适配矩阵（最近 15 个已放行批次 × 全部客户）" noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>批号</th><th>最终等级</th>
              {customers.map((c) => (
                <th key={c.id}>{c.shortName}
                  <div className="text-[10px] font-normal text-ink-3">{c.specVersion}</div></th>
              ))}
            </tr></thead>
            <tbody>
              {released.slice(0, 15).map((b) => (
                <tr key={b.id}>
                  <td className="font-mono">
                    <Link href={`/batches/${b.code}`} className="text-pri hover:underline">{b.code}</Link>
                  </td>
                  <td><GradeTag grade={b.finalGrade ?? b.targetGrade} /></td>
                  {customers.map((c) => {
                    const m = matchCustomer(params, c.limits, values[b.id] ?? {});
                    return <td key={c.id}><Tag tone={m.ok ? 'ok' : 'bad'}>{m.ok ? '符合' : '不符合'}</Tag></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
