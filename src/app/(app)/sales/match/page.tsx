import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, getReportValuesBulk } from '@/lib/queries';
import { matchCustomer } from '@/lib/engine';
import { Card, PageTitle, Tag, GradeTag, Hint, Empty } from '@/components/ui';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function MatchPage({ searchParams }: { searchParams: { c?: string } }) {
  await requirePagePermission('query');
  const [params, customers] = await Promise.all([
    getParams(), prisma.customer.findMany({ include: { limits: true }, orderBy: { code: 'asc' } }),
  ]);
  if (!customers.length) return <><PageTitle title="客户适配查询" /><Empty>暂无客户规格</Empty></>;

  const cust = customers.find((c) => c.code === searchParams.c) ?? customers[0];
  const released = await prisma.batch.findMany({ where: { status: '已放行' }, orderBy: { prodDate: 'desc' }, include: { coas: true } });
  const values = await getReportValuesBulk(released.map((b) => b.id));
  const rows = released.map((b) => ({ b, m: matchCustomer(params, cust.limits, values[b.id] ?? {}) }));
  const okN = rows.filter((r) => r.m.ok).length;

  return (
    <>
      <PageTitle title="客户适配查询" sub="按客户专用规格反查可发货批次" />
      <Card noPad>
        <FilterBar fields={[{ name: 'c', label: '选择客户', type: 'select',
          options: customers.map((c) => c.code), value: cust.code }]} />
        <div className="bd">
          <Hint>
            <b>{cust.name}</b>（{cust.code}）｜ 要求等级 {cust.requiredGrade} ｜ 客户规格版本 {cust.specVersion}<br />
            专用限值：{cust.limits.map((l) => {
              const p = params.find((x) => x.code === l.paramCode);
              return `${p?.name ?? l.paramCode} ${l.limitLow !== null ? `≥${l.limitLow}` : `≤${l.limitHigh}`}${p?.unit ?? ''}`;
            }).join(' ｜ ')}<br />
            <b className="text-ok">{okN}</b> / {released.length} 个已放行批次符合该客户规格。
          </Hint>
        </div>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr><th>批号</th><th>生产日期</th><th>最终等级</th><th className="num">数量(吨)</th>
              <th>适配结果</th><th>不符合 / 缺项</th><th>COA</th></tr></thead>
            <tbody>
              {rows.map(({ b, m }) => (
                <tr key={b.id}>
                  <td className="font-mono">
                    <Link href={`/sales?code=${b.code}`} className="text-pri hover:underline">{b.code}</Link>
                  </td>
                  <td className="font-mono">{b.prodDate.toISOString().slice(0, 10)}</td>
                  <td><GradeTag grade={b.finalGrade ?? b.targetGrade} /></td>
                  <td className="num">{b.quantityTon}</td>
                  <td><Tag tone={m.ok ? 'ok' : 'bad'}>{m.ok ? '✓ 可供货' : '✕ 不符合'}</Tag></td>
                  <td className="text-[11.5px]">
                    {m.rows.filter((r) => r.status !== '符合')
                      .map((r) => `${r.name} ${r.value === null ? '缺项' : `${r.value}${r.unit}`}（要求 ${r.limitText}）`)
                      .join('；') || '—'}
                  </td>
                  <td>{b.coas[0] ? <Link href={`/coa/${b.coas[0].no}`} className="btn btn-sm">COA</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
