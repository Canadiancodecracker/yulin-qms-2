import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { Card, Kpi, PageTitle, Tag, Hint, Empty, fmtDateTime } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function OOSList() {
  await requirePagePermission('specView');
  const list = await prisma.oOS.findMany({
    orderBy: { foundAt: 'desc' },
    include: { batch: true, owner: true, decidedBy: true },
  });

  return (
    <>
      <PageTitle title="OOS 管理" sub="超出规格结果调查与处理" />
      <Hint>
        <b>OOS 判定原则（关键）：</b>仅当检测结果<b>未达最低等级「合格品」标准或客户专用规格</b>时才判定为 OOS。
        未达目标等级但满足更低等级的情形按<b>降级</b>处理，不产生 OOS —— 这样可避免大量假 OOS 导致系统被弃用。
      </Hint>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="OOS 总数" value={list.length} sub="条记录" tone="bad" />
        <Kpi label="待调查" value={list.filter((o) => o.status === '待调查').length} sub="条" tone="warn" />
        <Kpi label="调查中" value={list.filter((o) => o.status === '调查中').length} sub="条" tone="warn" />
        <Kpi label="已关闭" value={list.filter((o) => o.status === '已关闭').length} sub="条" tone="ok" />
      </div>
      <Card title="OOS 列表" noPad>
        {list.length ? (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>OOS 编号</th><th>批号</th><th>检验项目</th><th>规格</th><th className="num">原检测结果</th>
                <th>发现时间</th><th>阶段</th><th>状态</th><th>负责人</th><th>最终决定</th><th>操作</th>
              </tr></thead>
              <tbody>
                {list.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono">{o.no}</td>
                    <td className="font-mono">
                      <Link href={`/batches/${o.batch.code}`} className="text-pri hover:underline">{o.batch.code}</Link>
                    </td>
                    <td>{o.paramName}</td>
                    <td className="font-mono">{o.specText}</td>
                    <td className="num text-bad"><b>{o.originalValue} {o.unit}</b></td>
                    <td className="font-mono text-[11.5px]">{fmtDateTime(o.foundAt)}</td>
                    <td><Tag tone="info">{o.phase}</Tag></td>
                    <td><Tag tone={o.status === '已关闭' ? 'ok' : 'bad'}>{o.status}</Tag></td>
                    <td>{o.owner.name}</td>
                    <td>{o.decision ? <Tag tone="ok">{o.decision}</Tag> : '—'}</td>
                    <td><Link href={`/oos/${o.no}`} className="btn btn-sm btn-pri">调查</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>暂无 OOS 记录</Empty>}
      </Card>
    </>
  );
}
