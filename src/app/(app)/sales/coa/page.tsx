import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { Card, PageTitle, GradeTag, Empty, fmtDate, fmtDateTime } from '@/components/ui';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function SalesCoa() {
  await requirePagePermission('query');
  const coas = await prisma.cOA.findMany({
    where: { batch: { status: '已放行' } },
    orderBy: { issuedAt: 'desc' }, include: { batch: true },
  });

  return (
    <>
      <PageTitle title="COA 下载" sub="仅已放行批次" />
      <Card title={`可下载的 COA（${coas.length}）`} noPad>
        <TableTools tableId="tb-sc" filename="COA下载列表" />
        {coas.length ? (
          <div className="tbwrap">
            <table className="tb" id="tb-sc">
              <thead><tr><th>批号</th><th>COA 编号</th><th>产品等级</th><th>生产日期</th>
                <th>复验日期</th><th>签发时间</th><th>操作</th></tr></thead>
              <tbody>
                {coas.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono">
                      <Link href={`/sales?code=${c.batch.code}`} className="text-pri hover:underline">{c.batch.code}</Link>
                    </td>
                    <td className="font-mono">{c.no}</td>
                    <td><GradeTag grade={c.grade} /></td>
                    <td className="font-mono">{fmtDate(c.batch.prodDate)}</td>
                    <td className="font-mono">{fmtDate(c.retestDate)}</td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(c.issuedAt)}</td>
                    <td>
                      <Link href={`/coa/${c.no}`} className="btn btn-sm btn-pri">查看 / 打印</Link>{' '}
                      <Link href={`/verify/${c.no}`} className="btn btn-sm">验真</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>暂无可下载的 COA</Empty>}
      </Card>
    </>
  );
}
