import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { Card, Kpi, PageTitle, GradeTag, Empty, fmtDate, fmtDateTime } from '@/components/ui';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function CoaList() {
  await requirePagePermission('query');
  const list = await prisma.cOA.findMany({
    orderBy: { issuedAt: 'desc' }, include: { batch: true, approvedBy: true },
  });
  const thisMonth = new Date().toISOString().slice(0, 7);

  return (
    <>
      <PageTitle title="COA 列表" sub="仅依据已放行的正式数据自动生成；销售不可手工修改结果" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="COA 总数" value={list.length} sub="张" />
        <Kpi label="本月签发" value={list.filter((c) => c.issuedAt.toISOString().slice(0, 7) === thisMonth).length} sub="张" tone="ok" />
        <Kpi label="编号规则" value="唯一" sub="COA-DCDA-YYYY-######" tone="mute" />
        <Kpi label="有效期" value="24 个月" sub="自生产日期起" tone="mute" />
      </div>
      <Card title="COA 列表" noPad>
        <TableTools tableId="tb-coa" filename="COA列表" />
        {list.length ? (
          <div className="tbwrap">
            <table className="tb" id="tb-coa">
              <thead><tr><th>COA 编号</th><th>批号</th><th>产品等级</th><th>模板</th>
                <th>签发时间</th><th>批准人</th><th>复验日期</th><th>版本</th><th>操作</th></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono">{c.no}</td>
                    <td className="font-mono">
                      <Link href={`/batches/${c.batch.code}`} className="text-pri hover:underline">{c.batch.code}</Link>
                    </td>
                    <td><GradeTag grade={c.grade} /></td>
                    <td>{c.templateName}</td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(c.issuedAt)}</td>
                    <td>{c.approvedBy.name}</td>
                    <td className="font-mono">{fmtDate(c.retestDate)}</td>
                    <td>{c.version}</td>
                    <td>
                      <Link href={`/coa/${c.no}`} className="btn btn-sm btn-pri">查看</Link>{' '}
                      <Link href={`/verify/${c.no}`} className="btn btn-sm">验真</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>暂无 COA</Empty>}
      </Card>
    </>
  );
}
